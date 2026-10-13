/**
 * cdata — read a verbatim CDATA source out of an element.
 *
 * sem-code's listing may be authored inside a CDATA section
 * (spec/schema/sem-code.md): `<pre><code><![CDATA[ ... ]]></code></pre>`.
 * XML/XHTML parsing yields CDATASection nodes whose data IS the listing
 * verbatim — entities are never decoded and whitespace is content. The
 * HTML parser has no CDATA: the same authoring arrives as a bogus comment
 * whose data is `[CDATA[ ... ]]`. Both forms are recognised and unwrapped
 * to the same string; an element carrying neither reports absent and the
 * caller falls back to its plain-text read, so non-CDATA content behaves
 * exactly as before.
 *
 * As with a real CDATA section, the content cannot itself contain `]]>`
 * (XML would end the section there; the HTML comment form ends early at
 * the first `>`) — that is an authoring constraint, not a reader choice.
 */

const CDATA_OPEN = '[CDATA[';

export function cdataSource(el: Element): string | null {
  let out: string | null = null;
  for (const n of Array.from(el.childNodes)) {
    if (n.nodeType === 4 /* Node.CDATA_SECTION_NODE */) {
      out = (out ?? '') + (n.nodeValue || '');
    } else if (n.nodeType === 8 /* comment — HTML-parsed CDATA */) {
      const d = n.nodeValue || '';
      if (d.startsWith(CDATA_OPEN) && d.endsWith(']]')) {
        out = (out ?? '') + d.slice(CDATA_OPEN.length, -2);
      }
    }
  }
  return out;
}
