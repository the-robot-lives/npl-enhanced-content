import { SemElement } from './base.js';
import { DATA_SOURCE, enhanceDataVisualizerElement } from '../reading/data.js';
import { up } from '../shared/mkelem.js';

/**
 * sem-data-visualizer — thin Lit wrapper over src/reading/data.ts.
 * Lifecycle only: waits for its sem-data-source children, then runs the same
 * idempotent enhance the bundle uses (native table, schema JSON, views,
 * per-column sort). Spec: spec/data-visualizer.md.
 */
export class SemDataVisualizer extends SemElement {
  #wired = false;

  updated(): void {
    if (this.#wired) return;
    this.#wired = true;
    void this.whenChildrenReady(DATA_SOURCE).then(() => {
      enhanceDataVisualizerElement(this);
      up(this);
    });
  }
}

SemElement.register('sem-data-visualizer', SemDataVisualizer);
