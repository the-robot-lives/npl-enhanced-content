/**
 * Generated chrome class names for sem-open-questions — the one canonical
 * list, shared by the element (purge selector + className assignment) and
 * the extractor (CHROME_CLASSES), so neither can drift from the other.
 * Dependency-free on purpose: src/extract/records.ts imports it and stays
 * free of Lit code (same rule as draftamo-diagram-model).
 */
export const OPEN_QUESTIONS_CHROME = [
  'sem-open-questions-bar',
  'sem-open-questions-copy',
  'sem-open-questions-status',
  'sem-open-questions-answer',
  // options chrome (sem-form-upgrade): row container, choice button,
  // recommended marker, selected state
  'sem-open-questions-options',
  'sem-open-questions-option',
  'sem-open-questions-option-rec',
  'sem-open-questions-option-chosen',
] as const;
