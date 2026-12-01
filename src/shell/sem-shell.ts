import type { PropertyValues } from 'lit';
import { SemElement } from '../lit/base.js';
import { SemTerminal } from '../terminal/sem-terminal.js';
import type { ShellLine, TerminalCore } from '../terminal/terminal-core.js';
import { lineText } from '../terminal/screen/screen.js';
import { demoPlugin } from '../terminal/plugins/demo/plugin.js';
import { BUNDLED_LABS, sqlSimOf, sqlSimPlugins } from '../terminal/plugins/sqlsim/plugin.js';
import { LabRunner, type LabSpec } from '../terminal/plugins/sqlsim/engine/lab.js';
import { dispatchLabEvent, LAB_CONTRACT_VERSION, redactCommand } from '../terminal/plugins/sqlsim/engine/events.js';
import { posixPlugin } from '../terminal/plugins/posix/plugin.js';
import { cardsPlugin } from '../terminal/plugins/cards/plugin.js';
import { PACKAGES, applyPackageMan, mountPackages } from '../terminal/packages/manifest.js';
import { attachAutostart } from '../terminal/script/autostart.js';
import type { AutostartHandle } from '../terminal/script/autostart.js';
import { looksLikeScriptPath, resolveScriptValue } from '../terminal/script/demo-format.js';
import type { DemoDriver } from '../terminal/script/demo-runner.js';
import {
  nullViewControl,
  readStoredView,
  resolveViewChoice,
  writeStoredView,
  type DomMenuViewControl,
  type RendererChoice,
} from '../terminal/menu/index.js';

/**
 * sem-shell — the SemText demo terminal: <sem-terminal> configured with the
 * bundled plugins and nothing more.
 *
 * Two JS-object manifests mount locally (no fetch):
 *
 *   - posix-sh   the POSIX-style command set over the virtual file system
 *                (src/terminal/plugins/posix/): ls, cat, bat, grep, pipes,
 *                redirects, $?, export/alias/history...
 *   - semtext-demo the /demo documents and the semtext/open commands
 *                (src/terminal/plugins/demo/)
 *
 * Real remote plugins are the parent element's job:
 * `<sem-terminal plugins="https://cdn/…/manifest.json#sha256-… …">`.
 *
 * In-view autostart: the `start-script` attribute names a demo (a script in
 * src/terminal/script/landing-scripts.ts), inlines a demo-format line
 * script, or carries the `script` attribute's JSON. The demo plays the
 * first time the element is half in view, pauses out of view and on a
 * hidden tab, and plays once per page load (src/terminal/script/README.md).
 * Escape hands the terminal back at any point. Unlike `script` — which
 * plays at boot — `start-script` waits for a reader: a landing page's tabs
 * stay still until each shell is actually looked at.
 */
export class SemShell extends SemTerminal {
  /**
   * `renderer` — the visible paint (CORE-V2 §8.5b): `"canvas"` (the
   * default spelling) or `"dom"` (pins the mirror's paint — a printable
   * docs page, a bug report that must show the DOM view). Observed live
   * (property and attribute); still bounded by §8.5a — if the canvas was
   * refused (forced-colors, failed 2d context) the DOM view shows
   * regardless. `...SemTerminal.properties` — Lit subclasses that declare
   * `static properties` shadow the parent's table without the spread.
   */
  static properties = {
    ...SemTerminal.properties,
    // reflect: the pin is author-visible state — setting `.renderer` updates
    // the attribute too (§8.5b: observed live as property AND attribute).
    renderer: { type: String, reflect: true },
    // the lab attribute: a BUNDLED_LABS id (lab="add-backend") or inline JSON.
    lab: { type: String },
  };

  declare renderer: string;
  declare lab: string;

  #shellBooted = false;
  /**
   * The RAW `plugins` attribute value — named sqlsim tokens (`sqlsim`,
   * `proxysql-admin`, `mysql`, `psql`, `bash`) plus any real URLs. The
   * accessor below hands only the URLs up to SemTerminal's loader. Stored
   * OUTSIDE the instance (WeakMap): the parent's constructor assigns
   * `plugins` before SemShell's field initializers run, so a `#private`
   * field would be unbranded at that moment.
   */
  static #rawPluginsStore = new WeakMap<SemShell, string>();
  /** Lab runners per session core (SEMTEX-071; the `lab` attribute). */
  static #labRunners = new WeakMap<TerminalCore, LabRunner>();

  /** Which bundled sqlsim manifests the raw tokens ask for. */
  static #sqlsimTokens(raw: string): string[] {
    const tokens = (raw ?? '').split(/\s+/).filter((token) => token !== '');
    if (tokens.includes('sqlsim')) return ['proxysql-admin', 'mysql-sim', 'psql-sim', 'sqlsim-bash'];
    const nameByToken: Record<string, string> = {
      'proxysql-admin': 'proxysql-admin',
      mysql: 'mysql-sim',
      psql: 'psql-sim',
      bash: 'sqlsim-bash',
    };
    const picked: string[] = [];
    for (const token of tokens) {
      const name = nameByToken[token];
      if (name !== undefined && !picked.includes(name)) picked.push(name);
    }
    return picked;
  }

  /**
   * Named (non-URL) tokens are OURS: the accessor filters them out before
   * the parent's `plugins` handling sees the value, so SemTerminal's
   * per-session loader never tries to FETCH `sqlsim` as a URL (SEMTEX-071).
   * SemTerminal declares `plugins` as a field (Lit installs the real
   * prototype accessor at finalize), so the parent's accessor is reached
   * through its descriptor rather than `super` — which TS forbids on a
   * parent class field.
   */
  /**
   * Lit installs the `plugins` accessor on SemTerminal.prototype lazily
   * (at finalize), so the descriptor is looked up on first use, not at
   * class-definition time.
   */
  static #protoPlugins: PropertyDescriptor | null = null;
  /** Nullable — the accessor may not be installed yet (pre-finalize).
   * A NOT-YET-installed descriptor is returned but NOT cached (Robot
   * Reviews #115): caching the miss would pin the pre-finalize result
   * forever and leave the later-installed accessor unreachable. */
  static #parentPluginsDescriptor(): PropertyDescriptor | null {
    if (SemShell.#protoPlugins === null) {
      const found = Object.getOwnPropertyDescriptor(SemTerminal.prototype, 'plugins');
      if (found) SemShell.#protoPlugins = found;
      return found ?? null;
    }
    return SemShell.#protoPlugins;
  }

  // @ts-expect-error — SemTerminal declares `plugins` as a field; Lit installs
  // a real prototype accessor at finalize and this override wraps it (SEMTEX-071).
  override get plugins(): string {
    const descriptor = SemShell.#parentPluginsDescriptor();
    // Pre-finalize there is no parent accessor yet; mirror what the setter
    // stored so the pair stays in sync until Lit installs the real one
    // (Robot Reviews #115).
    if (!descriptor?.get) return SemShell.#rawPluginsStore.get(this) ?? '';
    return String(descriptor.get.call(this));
  }
  override set plugins(value: string) {
    SemShell.#rawPluginsStore.set(this, value ?? '');
    const named = ['sqlsim', 'proxysql-admin', 'mysql', 'psql', 'bash'];
    const filtered = (value ?? '')
      .split(/\s+/)
      .filter((token) => token !== '' && !named.includes(token))
      .join(' ');
    SemShell.#parentPluginsDescriptor()?.set?.call(this, filtered);
  }
  #autostart: AutostartHandle | null = null;
  #autoRunning = false;
  /** Only the first session gets the boot novelty lines (§11.2: tabs are quiet). */
  #firstSessionHooked = false;
  /**
   * The first session still owes its replay hint — emitted only once a
   * replayable script is actually attached (the boot `script` attr, an
   * inline start-script, or a fetched start-script file). No script ⇒
   * no hint: the boot paint stays one clean line.
   */
  #bootHintOwed = false;
  /**
   * The fetched start-script FILE body (r2 follow-up): kept so the replay
   * button can re-attach the same demo — `#hasScript` alone can't, the
   * autostart handle consumed the fetched text.
   */
  #fetchedScript: string | null = null;

  /** The view the element paints right now (§8.5). */
  #view: RendererChoice = 'dom';
  /** False until the canvas renderer proves available (§8.5a bounds everything). */
  #canvasAvailable = false;
  /**
   * Injected storage for tests; default is the browsing session's
   * sessionStorage (§8.5c — per element, per session, never a cookie).
   */
  viewStorage: Storage | null | undefined;
  /**
   * The integrator's seam (r2-canvas): applies the view choice to the live
   * renderer (`useDomView()` / `useCanvasView()`). Until a canvas renderer
   * is wired, the DOM transcript is the only paint and this stays null.
   */
  viewDelegate: ((choice: RendererChoice) => void) | null = null;
  /**
   * What the terminal's context menu reads (the r2 dom-menu patch on
   * sem-terminal casts this off the element). Answers for the moment of
   * the call, so the menu's switch label and availability are always live.
   */
  readonly semView: DomMenuViewControl = {
    current: () => this.#view,
    switchTo: (next) => this.#setView(next),
    canvasAvailable: () => this.#canvasAvailable,
  };

  connectedCallback(): void {
    super.connectedCallback();
    if (this.#shellBooted) return;
    this.#shellBooted = true;
    // The author's aria-label (e.g. per-tab demo names on the landing)
    // wins; the default only fills the gap (§2.2: never overwrite it).
    this.applyAccessibleDefaults();
    // Plugin mounting happens in configureSessionCore — EVERY session core
    // (each tab) needs the bundled command set, and the base class hooks
    // session 1 during its own connectedCallback above.
    this.#attachAutostart();
    this.#resolveView();
  }

  /**
   * Per-session command setup (§11.2): the bundled manifests mount on every
   * tab's core, so `help`/`ls`/`bat` work everywhere. The boot novelty —
   * the one quiet `shell ready` line and, when a script exists, the replay
   * hint — stays with the FIRST session; a new tab is a fresh shell, not a
   * fresh demo. Mount failures surface as stderr (they never happen at
   * boot; if one does, it must be loud).
   */
  protected override configureSessionCore(core: TerminalCore, emit: (lines: ShellLine[]) => void): void {
    const lines: ShellLine[] = [];
    // Base plugins first — packages mount AFTER them (packages round): each
    // package is its own manifest via mountPackages, which lets a package
    // supersede a base command (declared in the stub's `supersedes`, or
    // last-wins with a warning) so a name clash never kills a mount. `man`
    // picks up the packages' pages (applyPackageMan is identity for
    // manifests that carry no `man` command). Registration is appending to
    // src/terminal/packages/manifest.ts — nothing else changes here.
    let plugins = 0;
    let packages = 0;
    let commands = 0;
    for (const manifest of [posixPlugin, demoPlugin, cardsPlugin]) {
      const mounted = core.mountPlugin(applyPackageMan(manifest));
      if (mounted.ok) {
        plugins += 1;
        commands += manifest.commands.length;
      } else {
        lines.push({ kind: 'stderr', text: `plugin ${manifest.name}: ${mounted.error}` });
      }
    }
    for (const pm of mountPackages(core)) {
      const pkg = PACKAGES.find((p) => p.name === pm.pkg);
      const count = pkg?.commands.length ?? 0;
      if (pm.ok) {
        packages += 1;
        commands += count;
      } else {
        lines.push({ kind: 'stderr', text: `package ${pm.pkg}: ${pm.error}` });
      }
    }
    // sqlsim (SEMTEX-071): named tokens in `plugins` (or the shorthand
    // `sqlsim`) mount the four SQL-simulation manifests on this core, all
    // sharing ONE simulator via the per-core registry.
    let sqlsimMountedCount = 0;
    for (const manifest of sqlSimPlugins(core)) {
      const wanted = SemShell.#sqlsimTokens(SemShell.#rawPluginsStore.get(this) ?? '');
      if (!wanted.includes(manifest.name)) continue;
      const mounted = core.mountPlugin(manifest, { supersede: ['curl', 'wget'] });
      if (mounted.ok) {
        plugins += 1;
        commands += manifest.commands.length;
        sqlsimMountedCount += 1;
      } else {
        lines.push({ kind: 'stderr', text: `plugin ${manifest.name}: ${mounted.error}` });
      }
    }
    // The lab (SEMTEX-071): `lab` is a BUNDLED_LABS id or inline JSON. The
    // runner grades every exec'd line — wrapped as an INSTANCE property so
    // the prototype method is untouched — and announces passes into the
    // transcript (role=log aria-live=polite announces them for free).
    const runner = this.#hookLab(core);
    const sqlsimMounted = sqlsimMountedCount > 0;
    if (runner !== null || sqlsimMounted) {
      const original = core.execLine.bind(core);
      core.execLine = (value: string) => {
        const result = original(value);
        const report = (outcome: { state: { lastStatus: number } } | null): void => {
          const status = outcome?.state.lastStatus ?? 1;
          // The command event crosses the shadow boundary — redact inline
          // passwords before it leaves the element (Robot Reviews SEMTEX-071).
          const command = redactCommand(value);
          dispatchLabEvent(this, 'sem-shell:command', {
            command,
            status,
            contractVersion: LAB_CONTRACT_VERSION,
          });
          if (runner !== null) runner.onCommand(value, status);
        };
        if (result instanceof Promise) {
          // A REJECTED exec still reports (status defaults to 1) and then
          // rethrows — the lab never misses a line and callers keep their
          // error semantics (Robot Reviews SEMTEX-071).
          return result.then(
            (outcome) => {
              report(outcome);
              return outcome;
            },
            (error: unknown) => {
              report(null);
              throw error;
            },
          );
        }
        report(result);
        return result;
      };
    }
    lines.push({
      kind: 'stdout',
      text: `shell ready — ${plugins} plugins, ${packages} packages, ${commands} commands (type help)`,
    });
    if (!this.#firstSessionHooked) {
      this.#firstSessionHooked = true;
      this.#bootHintOwed = true;
      this.#emitBootHint();
    }
    emit(lines);
  }

  /** The shell's default accessible name — only when the author gave none. */
  protected override applyAccessibleDefaults(): void {
    if (!this.hasAttribute('aria-label')) this.setAttribute('aria-label', 'SemText shell');
    if (!this.hasAttribute('role')) this.setAttribute('role', 'region');
  }

  /**
   * Resolve the `lab` attribute (SEMTEX-071): a BUNDLED_LABS id like
   * `add-backend`, or inline JSON (a LabSpec). Returns null when unset or
   * unresolvable — the attribute is optional and must never break boot.
   */
  #hookLab(core: TerminalCore): LabRunner | null {
    const raw = (this.lab ?? '').trim();
    if (raw === '') return null;
    let spec: LabSpec | null = null;
    if (raw.startsWith('{')) {
      try {
        spec = JSON.parse(raw) as LabSpec;
      } catch {
        spec = null;
      }
    } else {
      // Object.hasOwn — prototype poisoning: `lab="constructor"` etc. must
      // not resolve to inherited Object.prototype members (Robot Reviews).
      spec = Object.hasOwn(BUNDLED_LABS, raw) ? (BUNDLED_LABS[raw] ?? null) : null;
    }
    if (spec === null) {
      // Say so instead of failing silently (Robot Reviews SEMTEX-071): the
      // attribute is optional and still never breaks boot.
      this.appendLines([{ kind: 'stderr', text: `sem-shell: unknown lab "${raw}" (not a bundled lab id or valid inline JSON)` }]);
      return null;
    }
    const runner = new LabRunner(
      this,
      // one simulator per core — the same instance the commands use
      sqlSimOf(core),
      spec,
      (text, kind) => {
        this.appendLines([{ kind: kind === 'comment' ? 'comment' : 'status', text }]);
      },
    );
    SemShell.#labRunners.set(core, runner);
    return runner;
  }

  /**
   * Live `renderer` changes (§8.5b: observed, property and attribute) —
   * the author's pin re-applies over any stored session switch.
   */
  protected updated(changed: PropertyValues): void {
    super.updated(changed);
    if (changed.has('renderer')) this.#resolveView();
  }

  disconnectedCallback(): void {
    this.#autostart?.dispose();
    this.#autostart = null;
    super.disconnectedCallback();
  }

  /* ------------------------------------------------------------------ *
   * the visible paint (CORE-V2 §8.5)
   * ------------------------------------------------------------------ */

  /** The view the element currently paints — `"canvas"` or `"dom"`. */
  get viewChoice(): RendererChoice {
    return this.#view;
  }

  /** Whether the canvas renderer proved available (§8.5a). */
  get canvasAvailable(): boolean {
    return this.#canvasAvailable;
  }

  /**
   * The canvas renderer constructed cleanly (§8.5a) — re-resolve: the
   * default flips dom → canvas unless the author pinned `renderer="dom"`
   * or the user's stored switch already chose the text view.
   */
  markCanvasAvailable(): void {
    this.#canvasAvailable = true;
    this.#resolveView();
  }

  /**
   * The canvas was refused — forced-colors or a failed 2d context
   * (§8.5a). The DOM view shows for the runtime; the forced fallback is
   * NOT the user's switch and is never persisted.
   */
  markCanvasUnavailable(): void {
    this.#canvasAvailable = false;
    this.#resolveView();
  }

  /** Boot / attribute-change decision (menu/view.ts precedence). */
  #resolveView(): void {
    this.#view = resolveViewChoice({
      attr: this.getAttribute('renderer'),
      stored: readStoredView(this.#sessionStorage(), this.id || 'default'),
      canvasAvailable: this.#canvasAvailable,
    });
    this.#applyView();
  }

  /** A user switch (§8.5c): apply + persist for the browsing session. */
  #setView(next: RendererChoice): void {
    if (next === 'canvas' && !this.#canvasAvailable) return; // bounded by §8.5a
    this.#view = next;
    writeStoredView(this.#sessionStorage(), this.id || 'default', next);
    this.#applyView();
  }

  #applyView(): void {
    this.viewDelegate?.(this.#view);
  }

  #sessionStorage(): Storage | null {
    if (this.viewStorage !== undefined) return this.viewStorage;
    try {
      return this.ownerDocument?.defaultView?.sessionStorage ?? null;
    } catch {
      return null;
    }
  }

  /* ------------------------------------------------------------------ *
   * in-view autostart (src/terminal/script/)
   * ------------------------------------------------------------------ */

  /**
   * A script attached itself (the boot `script`/`playback` flow, an inline
   * start-script, or a fetched start-script file) — the owed replay hint
   * may now fire. No script attached ⇒ the hint never prints.
   */
  protected override markScripted(): void {
    super.markScripted();
    this.#emitBootHint();
  }

  /** The replay hint: printed once, only when replay actually exists. */
  #emitBootHint(): void {
    if (!this.#bootHintOwed || !this.replayable) return;
    this.#bootHintOwed = false;
    this.appendLines([{ kind: 'stdout', text: 'press replay to watch the demo.' }]);
  }

  #attachAutostart(): void {
    const value = this.getAttribute('start-script');
    if (value === null) return;
    // A site-path value names a fetchable demo-format file (the landing's
    // `/demo/scripts/<tab>.txt`). r2 parsed such values inline as a single
    // comment step, so the demos never typed. Fetch, then attach with the
    // body; a failed fetch leaves the static transcript untouched.
    if (looksLikeScriptPath(value)) {
      void this.#fetchStartScript(value);
      return;
    }
    this.#autostart = attachAutostart(this, this.#demoDriver(), {
      onRunning: (running) => this.#autoRunningChanged(running),
    });
    // The attribute resolved to a real script → the replay button shows
    // (the boot playback path marks itself the same way).
    if (resolveScriptValue(value) !== null) this.markScripted();
  }

  async #fetchStartScript(path: string): Promise<void> {
    try {
      // A relative path resolves against the document; a non-http base
      // (about:blank in tests, sandboxed docs) keeps the raw path.
      let url: URL | string = path;
      try {
        url = new URL(path, this.ownerDocument?.baseURI ?? location.href);
      } catch {
        /* keep the raw path */
      }
      const response = await fetch(url);
      if (!response.ok) return;
      const body = (await response.text()).trim();
      if (body === '') return;
      // A late fetch after a disconnect (which nulls the handle) must not
      // re-attach into a detached element; nor double-attach on reconnect.
      if (this.#autostart !== null || !this.isConnected) return;
      this.#fetchedScript = body;
      this.markScripted(); // r2 follow-up: the FETCH flow never set #hasScript
      this.#autostart = attachAutostart(this, this.#demoDriver(), {
        script: body,
        onRunning: (running) => this.#autoRunningChanged(running),
      });
    } catch {
      // No fetchable script (offline, 404, blocked): the static fallback
      // transcript stays; never throw from a landing page.
    }
  }

  /**
   * The replay button. A fetched start-script file re-attaches its saved
   * body (the autostart handle consumed the text; the attribute alone is
   * just a path). Any other scripted flow — the boot `script`/`playback`
   * attributes, or an inline start-script — falls back to the terminal's
   * boot playback restart.
   */
  protected override replayScript(): void {
    if (this.#fetchedScript === null) {
      super.replayScript();
      return;
    }
    this.#autostart?.dispose();
    this.#autostart = null;
    this.#autostart = attachAutostart(this, this.#demoDriver(), {
      script: this.#fetchedScript,
      onRunning: (running) => this.#autoRunningChanged(running),
    });
  }

  /** The script owns the keyboard while it runs; the reader takes it back. */
  #autoRunningChanged(running: boolean): void {
    if (running === this.#autoRunning) return;
    this.#autoRunning = running;
    this.demoRunning = running; // drives the visible stop control (§2.5)
    const input = this.#shellInput();
    if (input === null) return;
    input.readOnly = running;
    // Never yank focus back when the demo ends off-focus (§2.5).
    if (!running) this.refocusIfEngaged();
  }

  /** The visible "stop demo" control: stop the autostart, else boot playback. */
  override stopDemo(): void {
    if (this.#autostart !== null) {
      this.#autostart.dispose();
      this.#autostart = null;
      this.#autoRunningChanged(false);
      this.appendLines([{ kind: 'comment', text: 'demo stopped — the terminal is yours.' }]);
      return;
    }
    super.stopDemo();
  }

  /**
   * The demo drives the element the way a reader does: real DOM events on
   * the prompt form and the input line (and the TUI view while open) — no
   * reaching into private terminal state. Enter submits through the form;
   * every other key lands on the surface that has it.
   */
  /** The prompt input; the parent keeps its own accessor private. */
  #shellInput(): HTMLInputElement | null {
    return this.querySelector('.sem-shell-input') as HTMLInputElement | null;
  }

  #demoDriver(): DemoDriver {
    const keyDown = (key: string): KeyboardEvent =>
      new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
    const tapTui = (key: string): void => {
      const view = this.querySelector('.sem-tui') as HTMLElement | null;
      view?.dispatchEvent(keyDown(key));
    };
    const tapInput = (key: string): void => {
      this.#shellInput()?.dispatchEvent(keyDown(key));
    };
    const submitForm = (): void => {
      const form = this.querySelector('.sem-shell-prompt') as HTMLFormElement | null;
      form?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    };
    return {
      type: (text: string): void => {
        if (this.tui !== null) {
          for (const ch of Array.from(text)) tapTui(ch);
          return;
        }
        const input = this.#shellInput();
        if (input !== null) input.value += text;
      },
      pressKey: (key: string): void => {
        if (this.tui !== null) {
          tapTui(key);
          return;
        }
        if (key === 'Enter') {
          submitForm();
          return;
        }
        tapInput(key);
      },
      run: submitForm,
      comment: (text: string): void => {
        this.appendLines([{ kind: 'comment', text }]);
      },
      open: (): boolean => this.tui !== null,
      stopped: (): boolean => this.#autostart === null,
      // @expect is a contains check — while an app holds the alt surface
      // it must assert what is ON SCREEN (the bat lane's integrate patch).
      transcript: (): string[] => {
        if (this.appLive) {
          const rows: string[] = [];
          for (let row = 0; row < this.screen.rows; row++) {
            const line = this.screen.alternate.lines[row];
            if (line !== undefined) rows.push(lineText(line));
          }
          return rows;
        }
        return this.lines.map((line) => line.text);
      },
    };
  }
}

SemElement.register('sem-shell', SemShell);
