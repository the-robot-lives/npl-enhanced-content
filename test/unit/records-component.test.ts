// @vitest-environment happy-dom
// Unit spec — extraction records for the component-inventory pair
// (spec/schema/sem-component.md, spec/schema/sem-see-also.md; src/extract/
// records.ts RECORD_TYPES entries, 0.9.5).
//
// Feature: sem-component extracts as a component record
//   Scenario: the manifest vocabulary rides fields; labels split; text = authored description
// Feature: sem-see-also extracts as a see-also record
//   Scenario: target metadata rides fields; text = authored label

import { describe, it, expect } from 'vitest';
import { extractRecords } from '../../src/extract/records.js';

describe('extraction — component-inventory pair', () => {
  it('sem-component: fields carry the manifest vocabulary, labels split', () => {
    document.body.innerHTML = `
      <sem-component id="c1" tag="noizu-waitlist" name="Waitlist"
        source="src/waitlist.ts" type="web-component" status="live"
        labels="form telemetry">
        Lightweight waitlist form.
      </sem-component>`;
    const rec = extractRecords(document).find((r) => r.type === 'sem-component');
    expect(rec).toBeTruthy();
    expect(rec!.fields).toMatchObject({
      tag: 'noizu-waitlist',
      name: 'Waitlist',
      source: 'src/waitlist.ts',
      type: 'web-component',
      status: 'live',
    });
    expect(rec!.fields.labels).toEqual(['form', 'telemetry']);
    expect(rec!.text).toContain('Lightweight waitlist form.');
  });

  it('sem-see-also: target metadata rides fields, authored label is the text', () => {
    document.body.innerHTML = `
      <sem-see-also id="s1" reference="component" target="noizu-waitlist"
        preview="tldr" insert-as="link">waitlist intake</sem-see-also>`;
    const rec = extractRecords(document).find((r) => r.type === 'sem-see-also');
    expect(rec).toBeTruthy();
    expect(rec!.fields).toMatchObject({
      reference: 'component',
      target: 'noizu-waitlist',
      preview: 'tldr',
      insertAs: 'link',
    });
    expect(rec!.text).toContain('waitlist intake');
  });
});

describe('extraction — sem-open-questions option parity (SEMTEX-090)', () => {
  it('authored options stay in the record; generated chrome and typed answers do not', async () => {
    const { SemOpenQuestions } = await import('../../src/lit/sem-open-questions.js');
    const host = document.createElement('sem-open-questions');
    host.id = 'oq-x';
    host.innerHTML = `
      <sem-open-question id="q1"><question>Deploy now?</question>
        <sem-option recommended>Approve merge</sem-option>
        <sem-option>Hold</sem-option>
      </sem-open-question>`;
    document.body.appendChild(host);
    if (!(host instanceof SemOpenQuestions)) customElements.upgrade(host);
    await new Promise((r) => setTimeout(r, 0));
    await host.updateComplete;
    await host.updateComplete;
    // simulate a typed answer + copied chrome living in the wired DOM
    const ta = host.querySelector('textarea') as HTMLTextAreaElement;
    ta.value = 'typed secret answer';
    const rec = extractRecords(document).find((r) => r.type === 'sem-open-questions');
    expect(rec).toBeTruthy();
    expect(rec!.text).toContain('Deploy now?');
    expect(rec!.text).toContain('Approve merge'); // authored option = authored content
    expect(rec!.text).toContain('Hold');
    expect(rec!.text).not.toContain('typed secret answer'); // reader state, not record
    expect(rec!.text).not.toContain('Copy answers'); // chrome excluded
    expect(rec!.text).not.toContain('(recommended)'); // chrome-only suffix: buttons never mint
    document.body.innerHTML = '';
  });
});
