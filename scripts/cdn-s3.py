#!/usr/bin/env python3
"""Minimal S3 publisher transport through Cloudflare Access; credentials stay in env.

Ported from tobor-kit's scripts/cdn-s3.py: boto3 SigV4 against the
Access-fronted https://minio.noizu.com, with the CF-Access service-token
headers added after signing (the edge consumes them before forwarding).
Scoped to the cdn-semtext-dev bucket and the <version>/ + latest/ prefixes.
"""
import argparse
from fnmatch import fnmatchcase
import mimetypes
import os
from pathlib import Path
import re
import shutil
import sys
from urllib.parse import urlsplit

ENDPOINT = 'https://minio.noizu.com'
BUCKET = 'cdn-semtext-dev'

VERSION_SEGMENT = re.compile(r'^[0-9]+(\.[0-9]+)+$')


def scoped_key(bucket, key):
    if bucket != BUCKET or not key or key.startswith('/'):
        raise ValueError('Object is outside the semtext CDN scope')
    top = key.split('/', 1)[0]
    if top != 'latest' and not VERSION_SEGMENT.match(top):
        raise ValueError('Object is outside the semtext CDN scope')
    return key


class Filter(argparse.Action):
    """Ordered --exclude/--include filters (aws-cli semantics: last match wins)."""
    def __call__(self, parser, namespace, value, option_string=None):
        filters = list(getattr(namespace, 'filters', None) or [])
        filters.append((option_string.lstrip('-'), value))
        namespace.filters = filters


def included(relative, filters):
    keep = True
    for kind, pattern in filters or ():
        if fnmatchcase(relative, pattern):
            keep = kind == 'include'
    return keep


def client():
    import boto3
    from botocore.config import Config
    headers = {name: os.environ[variable] for name, variable in (
        ('CF-Access-Client-Id', 'CF_ACCESS_CLIENT_ID'),
        ('CF-Access-Client-Secret', 'CF_ACCESS_CLIENT_SECRET'))}
    if not all(headers.values()):
        raise ValueError('Cloudflare Access credentials are missing')
    result = boto3.client('s3', endpoint_url=ENDPOINT, region_name='us-east-1',
                          config=Config(signature_version='s3v4', s3={'addressing_style': 'path'},
                                        retries={'max_attempts': 2, 'mode': 'standard'},
                                        connect_timeout=15, read_timeout=60,
                                        request_checksum_calculation='when_required',
                                        response_checksum_validation='when_required'))

    def access_headers(request, **_):
        target = urlsplit(request.url)
        if target.scheme != 'https' or target.netloc != 'minio.noizu.com':
            raise ValueError('Refusing to forward Access credentials to another host')
        # Added after SigV4 signing: the edge may consume these before forwarding.
        request.headers.update(headers)

    result.meta.events.register('before-send.s3.*', access_headers)
    return result


def run(argv):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--endpoint-url', choices=[ENDPOINT], required=True)
    services = parser.add_subparsers(dest='service', required=True)
    api = services.add_parser('s3api').add_subparsers(dest='operation', required=True)
    get = api.add_parser('get-object')
    get.add_argument('--bucket', required=True)
    get.add_argument('--key', required=True)
    get.add_argument('target')
    s3 = services.add_parser('s3').add_subparsers(dest='operation', required=True)

    cp = s3.add_parser('cp')
    cp.add_argument('source')
    cp.add_argument('target')
    cp.add_argument('--recursive', action='store_true')
    cp.add_argument('--exclude', action=Filter, dest='filters')
    cp.add_argument('--include', action=Filter, dest='filters')
    cp.add_argument('--cache-control', required=True)
    cp.add_argument('--content-type')
    cp.add_argument('--only-show-errors', action='store_true')

    sync = s3.add_parser('sync')
    sync.add_argument('source')
    sync.add_argument('target')
    sync.add_argument('--delete', action='store_true',
                      help='Delete remote keys under the target prefix that the source no longer has')
    sync.add_argument('--exclude', action=Filter, dest='filters')
    sync.add_argument('--include', action=Filter, dest='filters')
    sync.add_argument('--cache-control', required=True)
    sync.add_argument('--content-type')
    sync.add_argument('--only-show-errors', action='store_true')

    ls = s3.add_parser('ls')
    ls.add_argument('target')
    ls.add_argument('--recursive', action='store_true')

    args = parser.parse_args(argv)
    if args.operation == 'get-object':
        key = scoped_key(args.bucket, args.key)
        response = client().get_object(Bucket=BUCKET, Key=key)
        with response['Body'] as body, open(args.target, 'wb') as output:
            shutil.copyfileobj(body, output)
        return

    target = urlsplit(args.target)
    if target.scheme != 's3':
        raise ValueError('Upload target must be an S3 object')
    if args.operation == 'ls':
        prefix = scoped_key(target.netloc, target.path.lstrip('/')).rstrip('/') + '/'
        paginator = client().get_paginator('list_objects_v2')
        for page in paginator.paginate(Bucket=BUCKET, Prefix=prefix):
            for obj in page.get('Contents', []):
                print(obj['Key'], obj['Size'])
        return

    prefix = scoped_key(target.netloc, target.path.lstrip('/')).rstrip('/') + '/'
    source = Path(args.source)
    remote = client()

    if args.operation == 'cp':
        if args.recursive:
            if not source.is_dir():
                raise ValueError('Recursive copy source must be a directory')
            paths = [(path.relative_to(source).as_posix(), path)
                     for path in sorted(source.rglob('*')) if path.is_file()]
            paths = [(relative, path) for relative, path in paths if included(relative, args.filters)]
        else:
            paths = [('', source)]
        for relative, path in paths:
            key = prefix + relative if relative else prefix.rstrip('/')
            scoped_key(BUCKET, key)
            content_type = args.content_type or mimetypes.guess_type(path.name)[0] or 'application/octet-stream'
            if path.suffix == '.js':
                content_type = 'text/javascript'
            with path.open('rb') as body:
                remote.put_object(Bucket=BUCKET, Key=key, Body=body,
                                  ContentType=content_type, CacheControl=args.cache_control)
        return

    # sync: mc mirror parity — upload everything the source has; with --delete,
    # also drop remote keys under the prefix that the source no longer has.
    # Excluded keys (e.g. the SRI manifest) are protected from deletion and
    # re-uploaded separately by the caller.
    if not source.is_dir():
        raise ValueError('Sync source must be a directory')
    uploads = {}
    for path in sorted(source.rglob('*')):
        if not path.is_file():
            continue
        relative = path.relative_to(source).as_posix()
        if included(relative, args.filters):
            uploads[relative] = path
    for relative, path in uploads.items():
        content_type = args.content_type or mimetypes.guess_type(path.name)[0] or 'application/octet-stream'
        if path.suffix == '.js':
            content_type = 'text/javascript'
        with path.open('rb') as body:
            remote.put_object(Bucket=BUCKET, Key=prefix + relative, Body=body,
                              ContentType=content_type, CacheControl=args.cache_control)
    if args.delete:
        paginator = remote.get_paginator('list_objects_v2')
        stale = []
        for page in paginator.paginate(Bucket=BUCKET, Prefix=prefix):
            for obj in page.get('Contents', []):
                relative = obj['Key'][len(prefix):]
                if relative in uploads or not included(relative, args.filters):
                    continue  # uploaded now, or excluded (protected from deletion)
                stale.append(obj['Key'])
        for start in range(0, len(stale), 1000):
            remote.delete_objects(Bucket=BUCKET, Delete={
                'Objects': [{'Key': key} for key in stale[start:start + 1000]], 'Quiet': True})


if __name__ == '__main__':
    try:
        run(sys.argv[1:])
    except Exception as error:
        # Never print exception text or a traceback: SDK messages may include headers.
        response = getattr(error, 'response', {})
        code = response.get('Error', {}).get('Code') if isinstance(response, dict) else None
        safe_codes = {'NoSuchKey', '404', 'AccessDenied', '403', 'InvalidAccessKeyId', 'SignatureDoesNotMatch'}
        print('S3 request failed (' + (code if code in safe_codes else type(error).__name__) + ')', file=sys.stderr)
        sys.exit(1)
