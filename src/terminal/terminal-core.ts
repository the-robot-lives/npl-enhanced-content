/**
 * sem-terminal — the terminal core: plugin registry, command dispatch.
 *
 * Knows nothing about SemText. Two generic builtins (`help`, `clear`);
 * everything else arrives through plugins — the bundled `posix-sh` plugin
 * (src/terminal/plugins/posix/) is the POSIX-style command set, the bundled
 * `semtext-demo` plugin carries the document commands. The full plugin
 * contract is src/terminal/PLUGINS.md.
 *
 * Dispatch is pipeline-shaped (`cat f | grep x > out.txt`): the input line
 * is parsed by src/terminal/sh-parse.ts (quoting, $VAR/$? expansion, `~`,
 * glob expansion, `|` stages, `>`/`>>` redirects, aliases), then stages run
 * left to right against a shared ShellState; each stage's `out()` text
 * becomes the next stage's `stdin`, every command sets an exit status
 * (`$?`, echoed on a `status` transcript line), and errors are stderr
 * lines — never thrown. The side effects a command may request are DATA
 * (`ShellAction`: open a document in a window, open the flashcard TUI) for
 * the element to perform; the core stays DOM-free and unit-testable in
 * plain Node.
 */

import { Vfs, type VfsBackend, type VfsNode } from './vfs.js';
import { parseCommandLine, type ShellStage } from './sh-parse.js';
import {
  checkSourceAllowed,
  fetchText,
  importCommandsModule,
  isIntegrityFormat,
  PluginRefusedError,
  resolveSourceUrl,
  splitIntegrityFragment,
  verifyIntegrity,
  type LoadDescriptor,
  type MountedPlugin,
} from './loader.js';
import type { TuiAction } from './tui.js';
import type { App as TerminalApp } from './screen/types.js';

export interface ShellState {
  cwd: string;
  /** Environment variables ($VAR): HOME/PWD/SHELL start set; export/unset mutate. */
  env: Record<string, string>;
  /** Command aliases — the first word of a stage, expanded to leading words. */
  aliases: Record<string, string>;
  /** Executed input lines, oldest first (the `history` builtin reads this). */
  history: string[];
  /** Previous working directory (`cd -`), or null before the first cd. */
  oldpwd: string | null;
  /** Exit status of the last command ($?). Blank lines leave it untouched. */
  lastStatus: number;
}

export type ShellLineKind = 'cmd' | 'stdout' | 'stderr' | 'status' | 'comment';

export interface ShellLine {
  kind: ShellLineKind;
  text: string;
}

/** Data-only request to show content in a window; the element performs it. */
export interface WindowAction {
  kind: 'window';
  filename: string;
  blob: string;
  contentType: string;
}

/** Data-only request to hand the screen to a full-screen app (CORE-V2 §6.4). */
export interface AppSpawnAction {
  kind: 'app';
  /** The app instance the element's AppRunner will spawn. */
  app: TerminalApp;
}

/**
 * Data-only request to drive the shell tabs (CORE-V2 §11.2, `tab` builtin).
 * The element owns the TabModel and the per-tab sessions; the core stays
 * DOM-free — it parses the arguments and emits, the element performs.
 */
export interface TabAction {
  kind: 'tab';
  /** `new` (optional name) · `close` (optional 1-based position) · `rename <name>` · `list`. */
  op: 'new' | 'close' | 'rename' | 'list';
  /** `new`: the tab label; `close`: strip position; `rename`: the new title. */
  target?: string;
}

export type ShellAction = WindowAction | TuiAction | AppSpawnAction | TabAction;

/**
 * Page-supplied S3 request signer (`core.setS3Signer`): given one
 * operation and object key, returns (or resolves to) the URL to fetch —
 * presigned, short-lived, and issued by the page's own backend. The
 * browser bundle NEVER holds static AWS credentials.
 */
export type S3Signer = (op: 'get' | 'put' | 'delete', key: string) => string | Promise<string>;

/** One mountable backend kind, registered by an optional bundle (s3). */
export interface MountKindSpec {
  /** Kind word in `mount <kind> …`, e.g. `s3`. */
  id: string;
  /** One-line help shown by `mount` with no args. */
  help: string;
  /** Parse the arguments; return a ready backend or an error message. */
  create(args: string[]): VfsBackend | string;
}

/** The word a completer is asked about, with the stage's parsed args. */
export interface CompletionContext {
  /** The stage's argument words, with the word under the cursor removed. */
  args: string[];
  /** The text being completed (may be ''). */
  word: string;
  /** All registered command names + aliases, sorted. */
  commands: readonly string[];
  /** The vfs + cwd, for path-aware completers (e.g. cd's dirs only). */
  vfs: Vfs;
  cwd: string;
  /** The expanded home dir (`$HOME`), for `~`-led completions. */
  home: string;
}

/** What a command run receives. `state` is shared across pipeline stages. */
export interface CommandContext {
  args: string[];
  /** Text piped in from the previous stage; null in stage one. */
  stdin: string | null;
  vfs: Vfs;
  state: ShellState;
  /**
   * True when this stage's stdout goes to the terminal (last stage, not
   * redirected) — the "is a tty" flag commands use to decide on color.
   */
  color: boolean;
  /** Every registered command, for introspection commands like `which`. */
  commands: ReadonlyMap<string, CommandSpec>;
  /** One output line (and a chunk of piped stdout). */
  out(text: string): void;
  /** One error line — errors are printed, never thrown. */
  err(text: string): void;
  /**
   * TRANSIENT status line (lazy-package loads, SEMTEX-073): shown on the
   * transcript while an async command works, retracted before the exec
   * settles. Unlike `err`, notes never count toward the default exit
   * status and never survive into the final ExecResult lines — a command
   * that succeeded must leave no "loading …" residue behind.
   */
  note?(text: string): void;
  /** Retract the most recent still-outstanding `note` line. */
  unnote?(): void;
  /** Request a side effect (window | tui). */
  emit(action: ShellAction): void;
  /** Set the exit status; default is 1 when stderr was written, else 0. */
  exit(code: number): void;
}

export interface CommandSpec {
  name: string;
  /** Full usage string, shown by `help`, e.g. `ls [-l] [path]`. */
  usage: string;
  /** Run one stage. May return a Promise: the shell then awaits it before
   *  the next pipeline stage reads stdin (CORE-V2 async commands). */
  run(ctx: CommandContext): void | Promise<void>;
  /**
   * Tab-completion candidates for the word at this stage's cursor.
   * Given the args so far (word removed) and the word itself; the shell
   * common-prefix-extends, and lists on a second Tab.
   */
  complete?(ctx: CompletionContext): string[];
  /**
   * Full-screen app handover (CORE-V2 §6.4, additive). When the stage's
   * stdout is a terminal (`ctx.color`) the core calls this INSTEAD of
   * `run`; return the app to spawn, or null to fall back to `run`.
   * Piped/redirected stages never see it — apps are tty-only, and `run`
   * remains the piped fallback so plugins stay usable in pipelines.
   */
  app?(ctx: CommandContext): TerminalApp | null;
}

/** One virtual file-system entry a plugin contributes. */
export interface PluginFileEntry {
  /** Absolute mount path, e.g. /demo/welcome.html. */
  path: string;
  /** Inline content (bundled / JS-object manifests). */
  content?: string;
  /** Fetched relative to the manifest URL (JSON manifests). */
  src?: string;
}

export interface PluginManifest {
  name: string;
  version: string;
  description?: string;
  commands: CommandSpec[];
  files: PluginFileEntry[];
  load?: LoadDescriptor;
}

/** The JSON-manifest shape: commands arrive via the module `load.src`. */
export interface RemoteJsonManifest {
  name: string;
  version: string;
  description?: string;
  load?: LoadDescriptor;
  files?: Array<{ path: string; src?: string; content?: string; integrity?: string | null }>;
}

export interface MountResult {
  ok: boolean;
  error: string | null;
  /** The mounted plugin provenance (ok only). */
  plugin?: MountedPlugin;
}

export interface LoadError {
  plugin: string;
  url: string;
  message: string;
}

export interface ExecResult {
  lines: ShellLine[];
  state: ShellState;
  /** `clear` wipes the transcript instead of appending. */
  clear: boolean;
  actions: ShellAction[];
}

/** Optimal-string-alignment edit distance (insert/delete/substitute/transpose). */
function editDistance(a: string, b: string): number {
  const rows = a.length + 1;
  const cols = b.length + 1;
  const d: number[][] = Array.from({ length: rows }, (_, i) => [i, ...new Array<number>(cols - 1).fill(0)]);
  for (let j = 0; j < cols; j++) d[0]![j] = j;
  for (let i = 1; i < rows; i++) {
    for (let j = 1; j < cols; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i]![j] = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d[i]![j] = Math.min(d[i]![j]!, d[i - 2]![j - 2]! + 1);
      }
    }
  }
  return d[a.length]![b.length]!;
}

/** A live, read-only window onto a Map (no set/delete/clear exposed). */
function readOnlyView<K, V>(map: Map<K, V>): ReadonlyMap<K, V> {
  const view: ReadonlyMap<K, V> = {
    get: (k) => map.get(k),
    has: (k) => map.has(k),
    get size() {
      return map.size;
    },
    forEach: (cb, thisArg) => map.forEach((v, k) => cb.call(thisArg, v, k, view)),
    keys: () => map.keys(),
    values: () => map.values(),
    entries: () => map.entries(),
    [Symbol.iterator]: () => map[Symbol.iterator](),
  };
  return Object.freeze(view);
}

const NAME_PATTERN = /^[a-z][a-z0-9-]*$/;

/**
 * The registry + dispatcher. One terminal session owns one; the element
 * (`sem-terminal.ts`) wraps it with input/history/DOM. Shell tabs share ONE
 * VFS per element: each session core is constructed over the same `Vfs`
 * (constructor injection), so files and mounts are common while cwd, env,
 * history and aliases stay per-session.
 */
export class TerminalCore {
  readonly vfs: Vfs;
  state: ShellState = {
    cwd: '/',
    env: { HOME: '/', PWD: '/', SHELL: 'semtext-sh' },
    aliases: {},
    history: [],
    oldpwd: null,
    lastStatus: 0,
  };
  readonly commands = new Map<string, CommandSpec>();
  /** Command name → owning plugin name (help grouping). */
  #owners = new Map<string, string>();
  /** Read-only live view of `commands` handed to command contexts. */
  #commandsView: ReadonlyMap<string, CommandSpec> = readOnlyView(this.commands);
  readonly plugins: MountedPlugin[] = [];
  readonly loadErrors: LoadError[] = [];
  /** Page-supplied S3 signer (setS3Signer); used by s3 mounts for writes. */
  s3Signer: S3Signer | null = null;
  /** Mountable backend kinds, registered by optional modules (the s3 backend). */
  readonly mountKinds = new Map<string, MountKindSpec>();
  /** Async line subscribers (onLine) — backend hydration reports here. */
  #lineHandlers = new Set<(line: ShellLine) => void>();

  constructor(vfs?: Vfs) {
    this.vfs = vfs ?? new Vfs();
    this.#register(
      {
        name: 'help',
        usage: 'help [command] — list commands by plugin, or show one',
        run: (ctx) => {
          const want = ctx.args[0];
          if (want !== undefined) {
            const spec = this.commands.get(want) ?? this.commandSpec(want);
            if (!spec) {
              ctx.err(`help: no such command: ${want}`);
              const guess = this.suggest(want);
              if (guess) ctx.err(`help: did you mean '${guess}'?`);
              return;
            }
            ctx.out(spec.usage);
            ctx.out(`  provided by ${this.#owners.get(spec.name) ?? '(unknown)'}`);
            return;
          }
          const groups = new Map<string, CommandSpec[]>();
          for (const spec of this.commands.values()) {
            const owner = this.#owners.get(spec.name) ?? '(unknown)';
            const group = groups.get(owner);
            if (group) group.push(spec);
            else groups.set(owner, [spec]);
          }
          const owners = [...groups.keys()].sort((x, y) =>
            x === '(builtin)' ? -1 : y === '(builtin)' ? 1 : x.localeCompare(y),
          );
          ctx.out('commands (`help <command>` for one):');
          for (const owner of owners) {
            ctx.out(`${owner}:`);
            for (const spec of groups.get(owner)!.sort((x, y) => x.name.localeCompare(y.name))) {
              ctx.out('  ' + spec.usage);
            }
          }
        },
      },
      '(builtin)',
    );
    this.#register(
      {
        name: 'clear',
        usage: 'clear — wipe the transcript (also Ctrl+L)',
        run: () => {},
      },
      '(builtin)',
    );
    this.#register(
      {
        name: 'mount',
        usage: 'mount [kind …] — list storage backends, or mount one (`mount s3 <url> <mountpoint>`)',
        run: (ctx) => {
          const kind = ctx.args[0];
          if (kind === '--logout') {
            const target = ctx.args[1];
            if (!target) {
              ctx.err('mount --logout: missing mountpoint');
              return;
            }
            const mountpoint = ctx.vfs.resolve(ctx.state.cwd, target);
            const backend = ctx.vfs.mounts.get(mountpoint) ?? null;
            if (!backend || !ctx.vfs.detachBackend(mountpoint)) {
              ctx.err(`mount --logout: nothing mounted at ${mountpoint}`);
              return;
            }
            (backend as { dispose?: () => void }).dispose?.();
            ctx.out(`logged out of ${mountpoint} (temporary session dropped)`);
            return;
          }
          if (!kind) {
            ctx.out('storage backends:');
            if (ctx.vfs.mounts.size === 0) ctx.out('  (none)');
            for (const [mountpoint, backend] of ctx.vfs.mounts) {
              const describe = (backend as { describe?: () => string }).describe?.() ?? '';
              ctx.out(`  ${mountpoint}  ${backend.id}${describe}${backend.writable ? '' : ' (read-only)'}`);
            }
            const kinds = [...this.mountKinds.keys()];
            ctx.out(`mountable kinds: ${kinds.length > 0 ? kinds.join(', ') : '(none loaded)'}`);
            return;
          }
          const factory = this.mountKinds.get(kind);
          if (!factory) {
            ctx.err(`mount: unknown backend kind "${kind}"`);
            const kinds = [...this.mountKinds.keys()];
            if (kinds.length > 0) ctx.err(`mount: available kinds: ${kinds.join(', ')}`);
            return;
          }
          const backend = factory.create(ctx.args.slice(1));
          if (typeof backend === 'string') {
            ctx.err(`mount: ${backend}`);
            return;
          }
          if (backend.mountpoint === '/') {
            (backend as { dispose?: () => void }).dispose?.();
            ctx.err('mount: refusing to mount over / (pick a subdirectory mountpoint)');
            return;
          }
          if (ctx.vfs.mounts.has(backend.mountpoint)) {
            (backend as { dispose?: () => void }).dispose?.();
            ctx.err(`mount: ${backend.mountpoint} is already a mountpoint (umount it first)`);
            return;
          }
          ctx.vfs.attachBackend(backend);
          const detachDropped = (): void => {
            this.vfs.detachBackend(backend.mountpoint);
            (backend as { dispose?: () => void }).dispose?.();
          };
          ctx.out(`${kind}: mounted at ${backend.mountpoint}${backend.writable ? '' : ' (read-only)'}`);
          const startHydrate = (): void => {
            if (typeof (backend as { hydrate?: unknown }).hydrate !== 'function') return;
            ctx.out(`${kind}: hydrating ${backend.mountpoint} ...`);
            const hydrate = (
              backend as {
                hydrate?: (
                  put: (path: string, content: string) => void,
                  report: (line: ShellLine) => void,
                ) => Promise<void>;
              }
            ).hydrate!;
            const put = (path: string, content: string): void => {
              try {
                this.vfs.seed(backend.mountpoint + (path.startsWith('/') ? path : `/${path}`), content);
              } catch {
                // Paths crossing the mount edge stay unseeded; hydration keeps going.
              }
            };
            hydrate
              .call(backend, put, (line) => this.emitLine(line))
              .catch((cause: unknown) => {
                this.emitLine({
                  kind: 'stderr',
                  text: `${kind}: ${backend.mountpoint}: ${cause instanceof Error ? cause.message : String(cause)}`,
                });
              });
          };
          const ensureSession = (backend as { ensureSession?: unknown }).ensureSession;
          if (typeof ensureSession === 'function') {
            // oidc: attach now, authenticate async — hydration waits for it.
            (ensureSession as (report: (line: ShellLine) => void) => Promise<boolean>)
              .call(backend, (line) => this.emitLine(line))
              .then((signedIn: boolean) => {
                if (signedIn) {
                  startHydrate();
                } else {
                  detachDropped();
                  this.emitLine({ kind: 'stderr', text: `${kind}: ${backend.mountpoint}: mount dropped (not signed in)` });
                }
              })
              .catch((cause: unknown) => {
                detachDropped();
                this.emitLine({
                  kind: 'stderr',
                  text: `${kind}: ${backend.mountpoint}: ${cause instanceof Error ? cause.message : String(cause)}`,
                });
              });
            return;
          }
          startHydrate();
        },
      },
      '(builtin)',
    );
    this.#register(
      {
        name: 'umount',
        usage: 'umount <mountpoint> — detach a storage backend',
        run: (ctx) => {
          const target = ctx.args[0];
          if (!target) {
            ctx.err('umount: missing mountpoint');
            return;
          }
          const mountpoint = ctx.vfs.resolve(ctx.state.cwd, target);
          const backend = ctx.vfs.mounts.get(mountpoint) ?? null;
          if (!backend || !ctx.vfs.detachBackend(mountpoint)) {
            ctx.err(`umount: nothing mounted at ${mountpoint}`);
            return;
          }
          (backend as { dispose?: () => void }).dispose?.();
          ctx.out(`umounted ${mountpoint}`);
        },
      },
      '(builtin)',
    );
    this.#register(
      {
        name: 'storage',
        usage: 'storage [status|reset] — storage status, or reset persisted state',
        run: (ctx) => {
          const sub = ctx.args[0] ?? 'status';
          if (sub === 'status') {
            ctx.out(`storage errors recorded: ${ctx.vfs.storageErrors.length}`);
            for (const error of ctx.vfs.storageErrors.slice(-5)) {
              ctx.out(`  ${error.op} ${error.path} (${error.backend}): ${error.message}`);
            }
            return;
          }
          if (sub === 'reset') {
            const backend = ctx.vfs.backendFor('/');
            const reset = (backend as { reset?: unknown } | null)?.reset;
            if (typeof reset !== 'function') {
              ctx.err('storage reset: no resettable backend mounted at /');
              return;
            }
            ctx.out((reset as (vfs: Vfs) => string).call(backend, ctx.vfs));
            return;
          }
          ctx.err(`storage: unknown subcommand "${sub}" (want status|reset)`);
        },
      },
      '(builtin)',
    );
    this.#register(
      {
        name: 'tab',
        usage: 'tab [new [name] | close [n] | rename <name> | list] — shell tabs (`tabs` is an alias)',
        run: (ctx) => {
          const sub = ctx.args[0] ?? 'list';
          if (sub === 'new') {
            const name = ctx.args.slice(1).join(' ').trim();
            ctx.emit({ kind: 'tab', op: 'new', target: name === '' ? undefined : name });
            return;
          }
          if (sub === 'close') {
            const position = ctx.args[1]?.trim();
            if (position !== undefined && !/^\d+$/.test(position)) {
              ctx.err('tab close: the position must be a strip number (see `tab list`)');
              return;
            }
            ctx.emit({ kind: 'tab', op: 'close', target: position });
            return;
          }
          if (sub === 'rename') {
            const name = ctx.args.slice(1).join(' ').trim();
            if (name === '') {
              ctx.err('tab rename: missing name (`tab rename <name>`)');
              return;
            }
            ctx.emit({ kind: 'tab', op: 'rename', target: name });
            return;
          }
          if (sub === 'list') {
            ctx.emit({ kind: 'tab', op: 'list' });
            return;
          }
          ctx.err(`tab: unknown subcommand "${sub}" (want new | close | rename | list)`);
        },
      },
      '(builtin)',
    );
    this.state.aliases['tabs'] = 'tab'; // the plural spelling (§11.2)
  }

  /** Register one command; refuses duplicates (unless the mount declared
   *  them supersedable) and malformed names. */
  #register(spec: CommandSpec, plugin: string, replace?: ReadonlySet<string>): void {
    if (!NAME_PATTERN.test(spec.name)) {
      throw new Error(`invalid command name "${spec.name}" [${plugin}]`);
    }
    if (this.commands.has(spec.name) && !replace?.has(spec.name)) {
      throw new Error(`command "${spec.name}" already registered [${plugin}]`);
    }
    if (typeof spec.run !== 'function') {
      throw new Error(`command "${spec.name}" has no run function [${plugin}]`);
    }
    this.commands.set(spec.name, spec);
    this.#owners.set(spec.name, plugin);
  }

  /** Closest command/alias name to `word` (edit distance ≤ 2), or null. */
  suggest(word: string): string | null {
    let best: string | null = null;
    let bestDistance = Infinity;
    for (const name of this.commandNames()) {
      const d = editDistance(word, name);
      if (d < bestDistance) {
        best = name;
        bestDistance = d;
      }
    }
    return best !== null && bestDistance <= 2 && bestDistance < Math.max(word.length, 2) ? best : null;
  }

  hasCommand(name: string): boolean {
    return this.commands.has(name);
  }

  /** Supply the S3 request signer used by `mount s3` (page-side API). */
  setS3Signer(signer: S3Signer): void {
    this.s3Signer = signer;
  }

  /** Subscribe to async lines (hydration, storage warnings) → unsubscribe. */
  onLine(handler: (line: ShellLine) => void): () => void {
    this.#lineHandlers.add(handler);
    return () => this.#lineHandlers.delete(handler);
  }

  /** Emit one async line — storage backends report progress through this. */
  emitLine(line: ShellLine): void {
    for (const handler of [...this.#lineHandlers]) handler(line);
  }

  /** Every registered command name + alias name, sorted, unique. */
  commandNames(): string[] {
    const names = new Set<string>([...this.commands.keys(), ...Object.keys(this.state.aliases)]);
    return [...names].sort((a, b) => a.localeCompare(b));
  }

  /** Spec for one command word (aliases resolve first), for completion. */
  commandSpec(name: string): CommandSpec | undefined {
    const direct = this.commands.get(name);
    if (direct) return direct;
    const expanded = this.#expandAliases([name])[0] ?? name;
    return this.commands.get(expanded);
  }

  /**
   * Mount a JS-object manifest: all commands are checked before any is
   * registered, then files mount (last write wins). All-or-nothing per
   * plugin — a failed mount changes nothing. `opts.supersede` names
   * commands this manifest may REPLACE when already registered (the mount
   * still fails on any other collision) — the packages round's
   * package-supersedes-base rule rides on it; omitted, behaviour is
   * exactly the historical all-or-nothing refusal.
   */
  mountPlugin(manifest: PluginManifest, opts?: { supersede?: readonly string[] }): MountResult {
    const label = manifest?.name ?? '(unnamed)';
    const supersede = new Set(opts?.supersede ?? []);
    try {
      if (typeof manifest?.name !== 'string' || manifest.name === '') {
        throw new Error('plugin manifest needs a name');
      }
      if (typeof manifest.version !== 'string' || manifest.version === '') {
        throw new Error(`plugin manifest ${label} needs a version`);
      }
      const commands = manifest.commands ?? [];
      const seen = new Set<string>();
      for (const spec of commands) {
        if (!NAME_PATTERN.test(spec.name)) {
          throw new Error(`invalid command name "${spec.name}" [${label}]`);
        }
        if (typeof spec.run !== 'function') {
          throw new Error(`command "${spec.name}" has no run function [${label}]`);
        }
        if ((this.commands.has(spec.name) && !supersede.has(spec.name)) || seen.has(spec.name)) {
          throw new Error(`command "${spec.name}" already registered [${label}]`);
        }
        seen.add(spec.name);
      }
      // Validate EVERYTHING before mutating anything: all-or-nothing.
      const files = manifest.files ?? [];
      const paths = new Set<string>();
      for (const entry of files) {
        if (typeof entry?.content !== 'string') {
          throw new Error(`file ${entry?.path} has no inline content (src loads only from a manifest URL)`);
        }
        if (typeof entry.path !== 'string') throw new Error(`file entry needs a path [${label}]`);
        this.vfs.validateMountPath(entry.path);
        paths.add(entry.path.replace(/\/+$/, ''));
      }
      for (const path of paths) {
        for (const other of paths) {
          if (other !== path && other.startsWith(path + '/')) {
            throw new Error(`file ${path} is also a directory of ${other} [${label}]`);
          }
        }
      }
      for (const entry of files) this.vfs.mountFile(entry.path, entry.content as string);
      for (const spec of commands) this.#register(spec, label, supersede);
      const plugin: MountedPlugin = { name: manifest.name, version: manifest.version };
      this.plugins.push(plugin);
      return { ok: true, error: null, plugin };
    } catch (cause) {
      return { ok: false, error: cause instanceof Error ? cause.message : String(cause) };
    }
  }

  /**
   * Fetch + mount one manifest URL. Manifest URL rules: absolute https
   * needs an integrity fragment and is refused (pre-fetch) without one;
   * relative/same-origin loads freely. Failures print nothing here — they
   * are recorded (this.loadErrors) and returned so the caller decides how
   * to surface them; one plugin failing never stops the others.
   */
  async loadPluginFromUrl(url: string): Promise<MountResult> {
    const { base, integrity } = splitIntegrityFragment(url);
    let pluginName = '(unknown)';
    try {
      checkSourceAllowed({ src: base, integrity }, 'manifest');
      if (integrity !== null && !isIntegrityFormat(integrity)) {
        throw new PluginRefusedError(`bad integrity format in ${url} (want sha256-<64 hex> or sha256-<base64>)`);
      }
      const text = await fetchText(base);
      if (integrity !== null && !(await verifyIntegrity(text, integrity))) {
        throw new PluginRefusedError(`refused: integrity mismatch for manifest ${base}`);
      }
      const json = JSON.parse(text) as RemoteJsonManifest;
      const name = typeof json?.name === 'string' ? json.name : '(unnamed)';
      pluginName = name;
      const mounted = await this.#mountRemote(json, base, name, url);
      return { ok: true, error: null, plugin: mounted };
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : String(cause);
      this.loadErrors.push({ plugin: pluginName, url, message });
      return { ok: false, error: message };
    }
  }

  /** Files resolve inline or relative to the manifest; commands via load.src. */
  async #mountRemote(json: RemoteJsonManifest, baseUrl: string, name: string, url: string): Promise<MountedPlugin> {
    checkSourceAllowed(json.load, `manifest ${name}`, baseUrl);
    const commands = (json.load?.src ? await importCommandsModule(json.load, baseUrl) : []) as CommandSpec[];
    const files: PluginFileEntry[] = [];
    for (const entry of json.files ?? []) {
      if (entry.content !== undefined) {
        files.push({ path: entry.path, content: entry.content });
        continue;
      }
      const target = resolveSourceUrl(entry.src ?? '', baseUrl).toString();
      checkSourceAllowed({ src: target, integrity: entry.integrity }, `manifest ${name} file ${entry.path}`);
      if (entry.integrity != null && !isIntegrityFormat(entry.integrity)) {
        throw new PluginRefusedError(`bad integrity format for file ${entry.path} [${name}]`);
      }
      const text = await fetchText(target);
      if (entry.integrity != null && !(await verifyIntegrity(text, entry.integrity))) {
        throw new PluginRefusedError(`refused: integrity mismatch for file ${target} [${name}]`);
      }
      files.push({ path: entry.path, content: text });
    }
    const result = this.mountPlugin({ name, version: json.version, description: json.description, commands, files });
    if (!result.ok) throw new Error(result.error ?? 'mount failed');
    return result.plugin!;
  }

  /**
   * Alias expansion: the first word of a stage may name an alias, whose
   * (space-split) value becomes the stage's leading words. An alias never
   * re-expands itself, and the chain stops after five hops.
   */
  #expandAliases(argv: string[]): string[] {
    let words = argv;
    const seen = new Set<string>();
    for (let hop = 0; hop < 5; hop++) {
      const alias = this.state.aliases[words[0]];
      if (alias === undefined || seen.has(words[0])) break;
      seen.add(words[0]);
      const leading = alias.split(/\s+/).filter((w) => w !== '');
      if (leading.length === 0) break;
      words = [...leading, ...words.slice(1)];
    }
    return words;
  }

  /**
   * Run one input line — `cmd args | cmd args > file` pipelines included.
   * The first line is always the echo of what was typed; parse errors,
   * unknown commands and failing commands come back as stderr lines; every
   * executed command appends a `status` line with its exit status; actions
   * accumulate for the element to perform. Never throws.
   */
  execLine(input: string): ExecResult | Promise<ExecResult> {
    const lines: ShellLine[] = [{ kind: 'cmd', text: `${this.state.cwd} $ ${input}` }];
    const result: ExecResult = { lines, state: this.state, clear: false, actions: [] };
    if (input.trim() !== '') this.state.history.push(input);
    const parsed = parseCommandLine(input, this.state, this.vfs);
    if (!parsed.ok) {
      lines.push({ kind: 'stderr', text: `sh: ${parsed.error}` });
      this.state.lastStatus = 2;
      lines.push({ kind: 'status', text: `exit ${this.state.lastStatus}` });
      return result;
    }
    // Stages run synchronously until one of them returns a Promise
    // (CORE-V2 async commands, integration TODO 2) — an all-sync line
    // still returns the ExecResult object itself, so every existing
    // caller is untouched. From the first async stage on, the rest of
    // the pipeline continues in a promise chain.
    let ran = false;
    let spawnedApp = false;
    let stdin: string | null = null;
    for (let i = 0; i < parsed.stages.length; i++) {
      const step = this.#runStage(parsed.stages[i]!, stdin, result, i === parsed.stages.length - 1);
      if (step instanceof Promise) {
        return step.then((first) => {
          if (first.ran) ran = true;
          if (first.spawnedApp) spawnedApp = true;
          stdin = first.stdout;
          return this.#runStageRest(parsed.stages, i + 1, stdin, result, { ran, spawnedApp });
        });
      }
      if (step.ran) ran = true;
      if (step.spawnedApp) spawnedApp = true;
      stdin = step.stdout;
    }
    if (ran && !result.clear && !spawnedApp) lines.push({ kind: 'status', text: `exit ${this.state.lastStatus}` });
    this.state.env.PWD = this.state.cwd;
    return result;
  }

  /** Async continuation: stages `from..end`, chaining each stage's output. */
  async #runStageRest(
    stages: ShellStage[],
    from: number,
    stdin: string | null,
    result: ExecResult,
    acc: { ran: boolean; spawnedApp: boolean },
  ): Promise<ExecResult> {
    for (let i = from; i < stages.length; i++) {
      const step = await this.#runStage(stages[i]!, stdin, result, i === stages.length - 1);
      if (step.ran) acc.ran = true;
      if (step.spawnedApp) acc.spawnedApp = true;
      stdin = step.stdout;
    }
    if (acc.ran && !result.clear && !acc.spawnedApp) result.lines.push({ kind: 'status', text: `exit ${result.state.lastStatus}` });
    result.state.env.PWD = result.state.cwd;
    return result;
  }

  /**
   * One pipeline stage: expand aliases, build the CommandContext, run the
   * command (its `run` may return a Promise), apply redirects. Returns the
   * stage's stdout plus the bookkeeping flags the line loop needs.
   */
  #runStage(
    stage: ShellStage,
    stdin: string | null,
    result: ExecResult,
    isLast: boolean,
  ): { stdout: string; ran: boolean; spawnedApp: boolean } | Promise<{ stdout: string; ran: boolean; spawnedApp: boolean }> {
    const lines = result.lines;
    const argv = this.#expandAliases(stage.argv);
    const redirect = stage.redirect;
    if (argv.length === 0 && !redirect) return { stdout: stdin ?? '', ran: false, spawnedApp: false }; // empty stage: stdin passes through
    if (argv[0] === 'clear') {
      result.clear = true;
      return { stdout: '', ran: false, spawnedApp: false };
    }
    let stdout = '';
    const isTty = isLast && redirect === null;
    let explicitStatus: number | null = null;
    let stderrLines = 0;
    const notes: ShellLine[] = [];
    const ctx: CommandContext = {
      args: argv.slice(1),
      stdin,
      vfs: this.vfs,
      state: this.state,
      color: isTty,
      commands: this.#commandsView,
      out: (text) => {
        stdout += text + '\n';
        if (isTty) lines.push({ kind: 'stdout', text }); // piped/redirected stages stay off the transcript
      },
      err: (text) => {
        stderrLines++;
        lines.push({ kind: 'stderr', text });
      },
      note: (text) => {
        notes.push({ kind: 'stderr', text });
        lines.push(notes[notes.length - 1]);
      },
      unnote: () => {
        const line = notes.pop();
        if (!line) return;
        const at = lines.indexOf(line);
        if (at !== -1) lines.splice(at, 1);
      },
      emit: (action) => result.actions.push(action),
      exit: (code) => {
        explicitStatus = code;
      },
    };
    const finish = (r: { ran: boolean; spawnedApp: boolean }): { stdout: string; ran: boolean; spawnedApp: boolean } => {
      if (redirect !== null) {
        const targetPath = this.vfs.resolve(this.state.cwd, redirect.target);
        try {
          const previous = redirect.mode === '>>' ? (this.vfs.read(targetPath) ?? '') : '';
          this.vfs.mountFile(targetPath, previous + stdout);
        } catch (cause) {
          stderrLines++;
          lines.push({ kind: 'stderr', text: `sh: ${redirect.target}: ${cause instanceof Error ? cause.message : String(cause)}` });
        }
      }
      this.state.lastStatus = explicitStatus ?? (stderrLines > 0 ? 1 : 0);
      return { stdout, ...r };
    };
    if (argv.length === 0) {
      // `> file` with no command: truncate or create, like sh.
      stdout = '';
      return finish({ ran: true, spawnedApp: false });
    }
    const spec = this.commands.get(argv[0]);
    if (!spec) {
      lines.push({ kind: 'stderr', text: `sh: command not found: ${argv[0]}` });
      const guess = this.suggest(argv[0]);
      if (guess) lines.push({ kind: 'stderr', text: `sh: did you mean '${guess}'?` });
      this.state.lastStatus = 127;
      return { stdout: '', ran: true, spawnedApp: false };
    }
    try {
        // Full-screen app handover (CORE-V2 §6.4): tty-only, additive —
        // app may decline (null) or the stage may be piped (no ctx.color),
        // in which case `run` remains the fallback path.
        const spawned = isTty ? spec.app?.(ctx) ?? null : null;
        if (spawned !== null) {
          result.actions.push({ kind: 'app', app: spawned });
          explicitStatus = 0; // the app reports its own exit status (§6.2)
          return finish({ ran: true, spawnedApp: true });
        }
        const outcome = spec.run(ctx);
        if (outcome instanceof Promise) {
          return outcome.then(
            () => finish({ ran: true, spawnedApp: false }),
            (cause: unknown) => {
              stderrLines++;
              lines.push({ kind: 'stderr', text: `${argv[0]}: ${cause instanceof Error ? cause.message : String(cause)}` });
              return finish({ ran: true, spawnedApp: false });
            },
          );
        }
        return finish({ ran: true, spawnedApp: false });
      } catch (cause) {
        stderrLines++;
        lines.push({ kind: 'stderr', text: `${argv[0]}: ${cause instanceof Error ? cause.message : String(cause)}` });
        return finish({ ran: true, spawnedApp: false });
    }
  }
}

/** Node-type helpers re-exported for plugin authors' convenience. */
export type { VfsNode };
