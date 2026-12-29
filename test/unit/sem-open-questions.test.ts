// @vitest-environment happy-dom
// Unit spec — src/lit/sem-open-questions.ts (SEMTEX-082)
//
// Feature: the open-question form renders, persists and copies answers
//   Scenario: one labelled input per question, label from the question text
//   Scenario: answers persist across re-render via the shared localStorage accessor
//   Scenario: copy emits plain-text Question/Answer pairs and confirms via the live region
//   Scenario: question text stays in the light DOM (readable without JavaScript)

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { SemOpenQuestions, SemOpenQuestion } from '../../src/lit/sem-open-questions.js';
import { readLocal, removeLocal } from '../../src/shared/state.js';

const KEY = 'semtext.open-questions.oq-spec';
const AUTHORING = `
  <sem-open-question id="q1"><question>First probe?</question></sem-open-question>
  <sem-open-question id="q2"><question>Second probe?</question></sem-open-question>`;

async function mount(): Promise<SemOpenQuestions> {
  const el = document.createElement('sem-open-questions');
  el.setAttribute('id', 'oq-spec');
  el.innerHTML = AUTHORING;
  document.body.appendChild(el);
  if (!(el instanceof SemOpenQuestions)) customElements.upgrade(el);
  await new Promise((resolve) => setTimeout(resolve, 0));
  await el.updateComplete;
  await el.updateComplete;
  return el;
}

describe('sem-open-questions', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    removeLocal(KEY);
  });
  afterEach(() => { document.body.innerHTML = ''; });

  it('registers both tags', () => {
    expect(customElements.get('sem-open-questions')).toBe(SemOpenQuestions);
    expect(customElements.get('sem-open-question')).toBe(SemOpenQuestion);
  });

  it('renders one textarea per question, labelled from the question text', async () => {
    const el = await mount();
    const boxes = Array.from(
      el.querySelectorAll('.sem-open-questions-answer'),
    ) as HTMLTextAreaElement[];
    expect(boxes).toHaveLength(2);
    expect(boxes[0].getAttribute('aria-label')).toBe('First probe?');
    expect(boxes[1].getAttribute('aria-label')).toBe('Second probe?');
  });

  it('persists answers across re-render via the shared localStorage accessor', async () => {
    const el = await mount();
    const first = el.querySelector('.sem-open-questions-answer') as HTMLTextAreaElement;
    first.value = 'survivor';
    first.dispatchEvent(new Event('input'));
    expect(readLocal(KEY)).toContain('survivor');
    const again = await mount(); // a fresh element over the same key
    const box = again.querySelector('.sem-open-questions-answer') as HTMLTextAreaElement;
    expect(box.value).toBe('survivor');
  });

  it('copy emits plain-text Question/Answer pairs and confirms via the live region', async () => {
    const el = await mount();
    const box = el.querySelectorAll('.sem-open-questions-answer')[1] as HTMLTextAreaElement;
    box.value = 'the second one';
    box.dispatchEvent(new Event('input'));
    let wrote = '';
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async (t: string) => { wrote = t; } },
      configurable: true,
    });
    const copy = el.querySelector('.sem-open-questions-copy') as HTMLButtonElement;
    copy.click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(wrote).toContain('Question: First probe?');
    expect(wrote).toContain('Question: Second probe?');
    expect(wrote).toContain('Answer: the second one');
    const status = el.querySelector('.sem-open-questions-status') as HTMLElement;
    expect(status.getAttribute('aria-live')).toBe('polite');
    expect(status.textContent).not.toBe('');
  });

  it('question text stays in the light DOM (readable without JavaScript)', async () => {
    const el = await mount();
    expect(el.hasAttribute('data-sem-upgraded')).toBe(true);
    expect(el.querySelectorAll('sem-open-question > question')).toHaveLength(2);
    expect(el.textContent).toContain('First probe?');
    expect(el.textContent).toContain('Second probe?');
  });

  it('falls back to the entry text when the <question> child is missing', async () => {
    const el = document.createElement('sem-open-questions');
    el.setAttribute('id', 'oq-spec');
    el.innerHTML = `
      <sem-open-question id="q1">Bare entry probe?</sem-open-question>
      <sem-open-question id="q2"><question></question>Empty-child probe?</sem-open-question>
      <sem-open-question id="q3"></sem-open-question>`;
    document.body.appendChild(el);
    if (!(el instanceof SemOpenQuestions)) customElements.upgrade(el);
    await new Promise((resolve) => setTimeout(resolve, 0));
    await el.updateComplete;
    await el.updateComplete;
    const boxes = Array.from(
      el.querySelectorAll('.sem-open-questions-answer'),
    ) as HTMLTextAreaElement[];
    expect(boxes).toHaveLength(2); // q3 (no text anywhere) is skipped
    expect(boxes[0].getAttribute('aria-label')).toBe('Bare entry probe?');
    expect(boxes[1].getAttribute('aria-label')).toBe('Empty-child probe?');
  });

  it('a re-wired entry never echoes a typed answer into the label', async () => {
    // A host that clones wired DOM carries the generated textarea inside
    // the entry; the fallback read must strip chrome before labelling.
    const el = document.createElement('sem-open-questions');
    el.setAttribute('id', 'oq-spec');
    el.innerHTML = `
      <sem-open-question id="q1">Bare first probe?<textarea class="sem-open-questions-answer">typed answer</textarea></sem-open-question>`;
    document.body.appendChild(el);
    if (!(el instanceof SemOpenQuestions)) customElements.upgrade(el);
    await new Promise((resolve) => setTimeout(resolve, 0));
    await el.updateComplete;
    await el.updateComplete;
    const boxes = Array.from(
      el.querySelectorAll('.sem-open-questions-answer'),
    ) as HTMLTextAreaElement[];
    const fresh = boxes[boxes.length - 1];
    expect(fresh.getAttribute('aria-label')).toBe('Bare first probe?');
    expect(fresh.getAttribute('aria-label')).not.toContain('typed answer');
    const stale = boxes[0];
    expect(stale.getAttribute('aria-label')).toBeNull(); // chrome, not label text
  });
});
