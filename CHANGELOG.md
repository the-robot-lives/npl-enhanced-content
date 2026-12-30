# Changelog

## 2026-12-31
- **docs(spec): interactive realtime sem-open-questions — live wire spec (#145, SEMTEX-091..097 spec'd).** New SemText spec `spec/interactive-forms.html`: agent→form live patch updates (`form.open`/`form.patch`/`close-form`, monotonic rev, extraction reads authored seed only), form→agent structured answers (debounced live + explicit send), transport via a small relay bridging the house AMQP bus to SSE (hosted) / long-poll (file://, token-borne CORS `*`), capability-token security (update token agent-only, 24 h answer token, fail-closed relay), state/conflict rules (user owns field content, agent owns structure). Spec + tickets only — no product code; SEMTEX-091..097 to be filed when the tobor-tobor board recovers.

## 2026-12-30
- **feat(sem-open-questions): multiple-choice options + per-question notes (#144, SEMTEX-090).** Entries accept direct `sem-option` children with a `recommended` marker — single-select button row, recommended first + marked, notes textarea below; choice + notes persist and the copy output gains `Chosen:`/`Notes:` lines (free-form entries unchanged). Funded inside the 198.0 KB strict budget by an `aria()` helper dedup collapsing 80 `setAttribute('aria-label')` sites (202,549 B vs 202,752 B). Suite +11 element tests; spec + BDD feature updated.
- **fix(bundle): trim dist/semtext.js under the 198.0 KB strict budget (SEMTEX-089, #143).** Five `DOMContentLoaded` gates deduplicated into an `onDomReady` helper (`mkelem.ts`) and 21 repeated `data-sem-chrome` attribute writes into a `chrome` helper (`attr.ts`), bringing `dist/semtext.js` under the 198.0 KB strict budget (202846 → 201866 B) without changing bundler options or budgets. Behaviour-preserving: readyState check, once-listener semantics and immediate-run-after-load preserved; clears the shared strict-budget breach that made every open PR's e2e red.
- **fix(test): replace ReDoS-flagged legacy oracle regex with transliterated parser (#142).** The refresh-splicer differential test kept the legacy `OPEN_TAG_RE` verbatim as its oracle, so CodeQL flagged the catastrophic nested quantifier even in test code (alert surfaced by the semtext.dev #266 scan of the vendored copy). The oracle is now a hand-written transliteration with identical semantics (greedy attrs, quoted → unquoted → name-only fallback, `\s*` around `=`, `\s+` separators, `\s*>` close), pinned by a 27-entry golden-vector table recorded from the removed regex before deletion plus the existing 3×5000 seeded random corpus.
- **fix(reader): keep view-menu trigger clear of unpinned reader bar (#140).** The view-menu trigger pinned below `--sem-reader-offset`, a height written for the pinned bar state — at page top (bar unpinned, wrapping at narrow widths) the fixed trigger landed on the bar's second row, measured overlap at 375px and 768px. reader.ts now also mirrors the bar's live viewport bottom edge into `--sem-reader-bar-bottom` at the same measure() points; the vocabulary trigger takes `max(offset, bar-bottom)`, leaving pinned geometry unchanged. Found by the semtext.dev display suite (draft #266).
- **fix(security): CodeQL #79/#80/#81 — selector escaping + linear rewrites (#141).** Upstream fixes for the semtext.dev PR #266 scan of the vendored copy: `see-also` now escapes backslashes as well as quotes in the component selector (`js/incomplete-sanitization` — an unescaped `\` escaped the closing quote and threw); the `cache-splicer` `OPEN_TAG_RE` nested-quantifier regex is replaced by an equivalent linear scan (`js/redos`), differential-tested against the legacy regex on a 5000-case seeded corpus; `referenceSlug` is a linear scan with identical outputs (`js/polynomial-redos`). Unit suites extended for all three.
- **feat(sem-view-menu): theme-owned floating view chrome (#139, SEMTEX-083).** The element had zero vocabulary CSS — an unstyled default button sitting in page flow, its panel pushing content down when opened. The theme now owns positioning per `spec/schema/sem-view-menu.md` ("the element itself carries no layout — theme CSS positions it"): host pinned fixed at the viewport top, clearing the sticky reader bar via its measured `--sem-reader-offset` (the same bound `shared/popover.ts` reads); panel dropping beneath the trigger — z-index 45 over the bar's 40, the vocabulary's dropdown shadow, `[hidden]` handled by the global rule; every colour from theme tokens so it reads in every theme; chrome hidden in print. CSS only — the 198 KB script cap is untouched. Visual verification (real-document fixtures, failing-first checks, all themes/sizes) lands in the semtext.dev display suite (draft #266).
- **fix(sem-open-questions): re-grow textarea heights on viewport resize (#138, SEMTEX-082).** Auto-grow wrote a px height that is a snapshot of one width; narrowing the viewport re-wrapped text taller behind the stale height and clipped saved answers. Entries now re-grow on window resize; the listener is removed in disconnectedCallback. Element suite extended to 13 tests covering grow, restore, resize and cleanup.
## 2026-12-10
- **release: 0.9.7 — sqlsim checkpoint-fresh stats, active-only rule loads, full rule columns, cluster objects (#128; → stage #133, → main #134).** Version bump 0.9.6 → 0.9.7 carrying #128's sqlsim engine fixes (checkpoint-fresh `stats_mysql_*` reads, active-only rule loads, full rule columns, cluster objects in the simulator engines) with new unit coverage (`sqlsim-gaps`, `sqlsim-cluster`, `sqlsim-admin-vars`).
- **feat(ci): publish-cdn through Cloudflare Access (#127; → stage #129, → main #130, published 0.9.6).** Every publish since 2026-12-02 failed because `minio.noizu.com` sits behind Cloudflare Access and `mc` got a 302 to the Access login page (the #121 mc-410 fix addressed a different regression and couldn't help). Ported tobor-kit's pattern: new `scripts/cdn-s3.py` signs S3 requests with the MinIO keys (SigV4) and injects `CF-Access-Client-Id`/`-Secret` headers after signing via a boto3 `before-send` hook, host-locked to `minio.noizu.com`, errors print only S3 codes. New repo secrets `CF_ACCESS_CLIENT_ID`/`CF_ACCESS_CLIENT_SECRET` carry a dedicated Access service token ("semtext CDN publisher (npl-enhanced-content CI)", terraform zero-trust `cloudflare-access-semtext-cdn.tf`, wired into the MinIO Access app's `additional_policy_ids`); `CDN_MINIO_ACCESS_KEY`/`CDN_MINIO_SECRET_KEY` reused unchanged. Workflow: mc replaced by setup-python 3.12 + boto3 1.40.20; object layout unchanged (immutable `<version>/` with identical-payload skip + refuse-overwrite, mutable `latest/` with `sync --delete`, SRI manifest uploaded last as the release marker).

## 2026-12-02
- **fix(cdn): publish-cdn Install-mc step — dl.min.io 410 (#121, SEMTEX-074 follow-up).** The first CDN-publish release (main run 46804180941) failed at `Install mc`: `https://dl.min.io/client/mc/release/linux-amd64/mc` now serves HTTP 410 Gone (MinIO retired the unversioned community download path). The step now pins the `mc.linux-amd64` release asset (`RELEASE.2025-08-13T08-35-41Z`) from the minio/mc GitHub releases. Tests/build/bump-chart were all green on the failed run — only the mc download regressed upstream.

## 2026-12-01
- **sqlsim: query-rule routing on the 6033 user plane (SEMTEX-075).** 6033 statements now match the RUNTIME `mysql_query_rules` chain (active=1 rules in rule_id order; `match_digest` against the ProxySQL-style digest, `match_pattern` against raw text; `apply=1` stops the chain, `apply=0` continues) and fall back to the user's `default_hostgroup`. Routing is observable via `stats_mysql_query_rules.hits`, a new `Queries` column on `stats_mysql_connection_pool` and resolved-hostgroup `stats_mysql_query_digest` rows, so a LabRunner checkpoint can prove routing happened; memory-only rules never route until `LOAD MYSQL QUERY RULES TO RUNTIME` (the three-layer lesson made observable). `mysql_query_rules` gains `active` + `match_digest` columns. Tests: `test/unit/sqlsim-routing.test.ts` (11); docs: `docs/SQL-SIM.md`.
- **CDN payload: shell + sqlsim + SRI manifest (SEMTEX-074).** The gated `publish-cdn` job now ships `semtext-js-shell.js` (+ its manifest and the lazy `nano-app.js` chunk the shell's import graph needs) and `semtext-sqlsim.js` under the immutable `/<version>/` prefix, and emits a per-file `sri-manifest.json` (sha384) so hosts can pin `integrity` attributes; `docs/integration-quickstart.md` gains a Next.js client-component embed recipe (dynamic script injection, required `crossOrigin` for SRI, CSP lines).
- **CI green on develop: SEMTEX-073 (#117).** cypress-io/github-action v6→v7 (v6 wait-on/got@11 crashed on runner Node 24.20+ with ERR_SOCKET_CLOSED_BEFORE_CONNECTION, cypress-io/github-action#1873 — it had masked all real e2e failures since ~11-17); extraction collisions fixed (`agent-kit-ref`/`agent-kit-ticket-ref` and `semext-*` no longer mint plain records); stale semext zero-record assertion narrowed to the deliberate `semext-draftamo-diagram`; built-page nano fix — the build now mirrors the `nano-app.js` chunk to `dist/terminal/apps/nano/` + `dist/demo/terminal/apps/nano/`, the paths rollup's specifier rewrite actually resolves (first `nano` on any built page 404'd and exited 1 since the 11-11 ES-chunk split); shell-spec fixes (real `demo/index.html`, special-char typing, cold-load timeouts). Budget raises with written justification: semtext.js 175→196 KB (sem-tui #90), semtext-agent 24→32 KB (#113); sqlsim lazy chunk 43.1 KB.

- **sqlsim: the SQL simulator plugins for <sem-shell> (#114).** Four
  plugin bundles (`proxysql-admin`, `mysql`, `psql`, `sqlsim-bash`) over
  an in-memory ProxySQL simulator (src/terminal/plugins/sqlsim/): the
  three-layer memory/runtime/disk model with LOAD/SAVE semantics, port
  routing (6032 admin / 6033 user / 3306 direct) and the recorded
  evidence strings (ERROR 1045 denial, batch `-N -e`, `dbfile_bytes`);
  a versioned lab-event contract (`sem-shell:command|checkpoint|
  lab-complete|hint`, contractVersion 1, bubbles+composed for the
  THERRO-138 grader); the `lab` attribute (bundled `add-backend` lab or
  inline JSON) with transcript announcements through the role=log live
  region; demo page web/demo/sql-sim.html; docs/SQL-SIM.md.
- **fix(sqlsim): address the Robot Reviews findings on #114 (SEMTEX-071
  follow-up).** Aggregate SELECTs on the user plane (`COUNT(*)`,
  `COUNT(col)`, `SUM/MIN/MAX` over the matching rows, before LIMIT;
  mixed aggregate+column SELECT answers ERROR 1140; headers spell
  aggregates as written and honor aliases); checkpoint WHERE strings
  that fail to parse now fail CLOSED with a console.warn instead of
  match-all; `sem-shell:command` detail redacts inline passwords
  (`-p<pw>`, `-p <pw>`, `--password=`, `--password <pw>`, `PGPASSWORD=`,
  `MYSQL_PWD=` -> `***`; quoted values redact whole; port `-P` untouched) while the runner hook keeps the raw line;
  backend `users` table state persists per session (fresh copy per
  resolve made UPDATEs evaporate) with `resetBackends()` for labs/
  tests; `lab` spec lookup defends against prototype poisoning
  (Object.hasOwn); a rejected `execLine` promise still grades the lab
  and dispatches its command event (status 1) with sem-terminal
  swallowing the rethrown rejection; smaller review warnings: nullable
  prototype-accessor guards, `sqlsimMounted` from actual plugin mounts,
  unknown-lab stderr instead of silence, `@@port` per plane (6032/6033/
  5432), SHOW DATABASES per database, atomic UPDATE SET evaluation,
  bare `\dt`, mysql headers as written, curl host-only error.
- **fix(sqlsim): second Robot Reviews pass on #115 (SEMTEX-071
  follow-up).** Descriptor lookup no longer caches a pre-finalize miss
  and the `plugins` getter mirrors the raw store until Lit installs the
  real accessor; swallowed exec rejections leave a debug-level trace;
  curl skips option VALUES when picking the URL (`curl -u user:secret
  http://x` no longer names `user:secret` as the host); aggregates mix
  with constants/sysvars (`SELECT COUNT(*), 1`) — only a bare column
  alongside an aggregate is ERROR 1140; SUM over an empty/all-NULL set
  returns NULL like MySQL; docs/CHANGELOG redaction lists gain the
  space-separated `--password <pw>` form.## 2026-11-24

- **feat(semext): `semext-draftamo-diagram` native JSON export/rehydration (THEROB-170, epic THEROB-130).** The element syncs a hidden `<semext-draftamo-data>` payload child — the native, versioned graph JSON (`v: 1`, `kind`, optional `label`, `nodes`, `edges`) — as the LAST child of the host and outside the `data-sem-chrome` container, so an exported document keeps it through `serialize()` + `sanitizeHtml()` (element carrier, not script). Authored diagrams re-emit after every re-render (compare-before-write, no churn); with no authored children `parseDiagram` hydrates from the payload — authored children win over a stale one and re-sync it; an invalid payload warns once and renders nothing. New `graphToJson`/`graphFromJson` strict v1 codec (`draftamo-diagram-model.ts`): null on any invalid input, never throws. Extraction mints ONE `semext-draftamo-diagram` record whose `graph` field carries the same v1 JSON; the node/edge/data children mint nothing, so records are identical with JS on or off; JS-off the payload is `display:none` (vocabulary CSS). Spec `spec/schema/semext/draftamo-diagram.md` "Data payload (export & rehydration)". Tests: 8 new scenarios, 21/21 green (#113).
- **feat(semext): `semext-draftamo-diagram` camera toolbar + input feed (THEROB-169, epic THEROB-130 S4).** The 3D view gains camera controls, every one feature-detected against the mounted bundle (`viewer-src` is version-pinned — a bundle predating a member hides that control instead of rendering a dead button): new `draftamo-diagram-camera-ui.ts` toolbar factory (reset pairs `resetCameraPose` with `frameTo(null)`; fit frames the whole model; fly/orbit toggle drives `setCameraMode` with `aria-pressed`; preset select gated on `setCameraPose`, which v0.2.0 does not export — hidden until a bundle ships it; `?` help hint, Escape closes scoped to the bar; `role=toolbar` + aria-labels). The bundle attaches zero DOM listeners, so the element feeds it: chrome keydown/keyup add/remove pressed `KeyboardEvent.code`s on `viewer.keys` (typing targets never feed; teardown detaches and clears), viewer-host wheel deltas go to `wheelFly` (passive). Viewer host is keyboard-reachable and named (`role=img` + the shared accessible name, `tabIndex=0`). `prefers-reduced-motion` forces `animate: false`; camera failures warn, never throw out of a click handler. Adapter `ViewerInstance` gains the all-optional camera block mirroring the real bundle API. Tests: 8 new S4 scenarios, 18/18 green (#112).

## 2026-11-17

- **feat(semext): `semext-draftamo-diagram` `viewer-src` — lazy 3D path (THEROB-168, epic THEROB-130 S3 slice 2).** Optional `viewer-src` attribute: the 2D SVG renders first (fallback stays warm), then the Draftamo viewer bundle is lazily imported and the native `GraphDocument` 3D view replaces it atomically (construction + `setDocument` + `start` all complete before the swap); import/construction failure warns once and the SVG simply remains; stale-mount token guards re-entrant loads; teardown on disconnect. New `draftamo-diagram-3d-adapter.ts` (DiagramModel → viewer `GraphDocument`, derived fields only: node kind `class`, zero metrics, `trd3d` position/dimensions from the shared 2D `layout()` boxes, edge `depends_on`; injectable importer for tests). No-`viewer-src` behavior was unchanged as of slice 2; slice 3 then made the absent attribute default to the release-published CDN bundle. The 3D bundle build + loader live in the draftamo repo (companion PR therobotdrafts#64). Adapter tests 4/4 (fixture on #105 namespaced parts), element tests 5/5. Bot-review round: mount rework — host attached before viewer construction (no zero-size canvas), no teardown between token capture and construction (failure warn can't be silenced), failure disposes the orphan and restores the 2D SVG, teardown before the SVG re-render so a mounted loop can't rAF against a wiped host. Slice 3: `viewer-src` now defaults to the release-pinned CDN bundle (`https://cdn.derobot.is/draftamo/v<release>/draftamo-viewer.js`, immutable object; bumps only in the release that publishes it — `latest/` stays reachable via explicit `viewer-src`); `viewer-src=""` forces 2D-only; a failed/blocked load warns once and the 2D SVG remains.
- **feat(core): `sem-badge` — inline status chip (THEROB-188).** `<sem-badge variant="success|warning|danger|info|neutral">text</sem-badge>`: glyph + text, never colour alone; vocabulary CSS only so JS-off reads the same, unknown variant → `neutral`. Spec `spec/schema/sem-badge.md`, schema entry, element, `test/unit/sem-badge.test.ts`.
- **feat(agent-kit): `agent-kit-ref` — inline doc/artifact reference (THEROB-116).** `<agent-kit-ref kind="doc|artifact" id="<uuid>">Title</agent-kit-ref>`: authored text is the chip label and JS-off view; upgraded it is `role="link"`, focusable, and emits `agent-kit:ref-follow` {kind, id} on click/Enter/Space; invalid kind or UUID stays inert with one warning; fetches and navigates nothing (the host decides). New `spec/schema/agent-kit/ref.md`, schema entry, `elements.json`, vocabulary CSS, demo line, `test/unit/agent-kit-ref.test.ts`. Named `agent-kit-*` rather than `sem-ref` because it is bound to tobor records (precedent: `agent-kit-ticket-ref`).

- **fix(semext): `semext-draftamo-diagram` children are `<semext-draftamo-node>` / `<semext-draftamo-edge>` (THEROB-116).** Bare `<node>` is already a defined part of `sem-site-tree`/`sem-file-tree`, so inline diagrams drew orphan-part validator warnings; the diagram now declares its own namespaced parts in `semtext.schema.json` (`partOf`), and the vocabulary CSS, schema doc, demo and tests follow.

- **feat(semext): `semext-draftamo-diagram` — inline Draftamo diagram (THEROB-116).** The diagram XML is the authored children (`<node id label?>text</node>`, `<edge from to label?>`); no share link, no iframe, no fetch. Enhanced: SVG box-and-arrow layout by rank in a `data-sem-chrome` container (`role=img`, name `Diagram (uml-class): Hello → World`), authored children hidden but kept for extraction. JS-off: children read `Hello → World`. New `spec/schema/semext/draftamo-diagram.md`, `semtext.schema.json` entry, `elements.json` regenerated, vocabulary CSS, `web/demo/semext.html` section, `test/unit/semext-draftamo-diagram.test.ts`.

## 2026-11-11

- **fix(shell): clean prompt — no rule above the input, just a blinking cursor.** The `.sem-shell-input` `border-top` drew a horizontal rule above the command prompt; removed it (and the `:focus` border-colour rule) so the prompt is the `$` label and a blinking accent caret (`caret-color: var(--sem-term-accent)`), terminal-style.

- **fix(vanilla/target): deep link resolves once, not on every mutation re-scan.** `settleTarget()` re-ran the hash-target `scrollIntoView({block:'start'})` on every 50ms enhancement re-scan; a page with live content (autoplaying `sem-shell` demos, carousels) mutates forever, so the reader was yanked to the hash target constantly. Latch the initial resolution (`resolved`): re-scans and pending settle timers no longer re-scroll once landed (or when there is no hash); `hashchange` resets the latch for a new target. Preserves the 0.9.1 slow-page retry (re-arms until the first successful resolution). +3 regression tests.

- **shell element UX + theme batch (feature/shell-element).** Wheel/touch scroll passthrough, keyboard copy, history persistence + 5000-line cap, caret-preserving Tab completion, `run()` + `sem-shell-ready`/`sem-shell-command`, sandboxed `open`, forced-colors live swap, one `--sem-term-*` palette (4.5:1 tested), title-bar/tab/replay chrome fixes.

- **shell docs reconciled with shipped code; DEFERRED.md added.** PLUGINS.md (async `run`, `app`/`tab` actions, packages + `supersede`, `vfs.attachBackend`/`vfs.storageErrors`, loader trust model + CDN policy), CORE-V2.md (status, async §6.5, lazy-chunk reality vs invariant 1, report-only budget, as-built paths), WASM-POC.md, `docs/arch/bundles.md`, ROADMAP shell size rows; new `docs/terminal/DEFERRED.md`. Docs only (feature/shell-docs).

- **shell packages batch (feature/shell-packages):** lazy-load `loading <pkg>…` status line on first use (3.4); net defaults to fetch with `credentials: 'omit'` (sync XHR only as fallback, false cookie/boot comments fixed) (4.8); awk loop (1e6 iterations) and jq call-step (1e6) runaway budgets (4.9).

- **shell storage — coalesced localStorage, paginated S3, OIDC popup handoff.** localStorage persists coalesce into one microtask per tick and skip subtrees owned by other mounted backends; S3 listings follow continuation tokens (recursive rm/hydrate complete past 1000 keys), reject NaN/non-positive caps, normalise the mountpoint; the `noopener` OIDC popup returns its code over a `semtext-s3-auth` BroadcastChannel (reference `web/demo/shell-oidc-redirect.html`).

- **shell core — grouped help + did-you-mean, loader origin-policy fix, atomic mountPlugin, S3 mount attach restored (feature/shell-core).**
  `help` groups by plugin and takes `<cmd>`; unknown commands suggest the nearest name; the loader classifies resolved URLs (HTTPS://, `/\host`, `//host` no longer bypass; cross-origin needs https + hex/SRI integrity, also for files[].src); mountPlugin validates before mounting, throwing completers and live `ctx.commands` closed; `mount` attaches the backend again (new `Vfs.seed` for hydration), refuses occupied/`/` mountpoints; writes to read-only mounts warn.
- **shell 2.4 — menu focus return, tab/tabpanel ARIA, flashcard role (#102).**
  Closing the context menu now focuses the prompt input (else the
  hidden canvas input, else the host with a tabindex fallback) instead
  of dropping to `<body>`; tab close buttons are siblings of the
  `role=tab` (no nested interactive), tabs carry ids + `aria-controls`
  and the shell content region is a `role=tabpanel` labelled by the
  active tab; the inline flashcard widget is `role=group`, not dialog.

- **sem-media-prompt — active media-generation prompt record.** New sem-tier
  Lit component, the active sibling of the passive `semext-media-prompt`:
  the authored `.media.prompt` YAML is the record (parsed with the refresh
  CLI's own `parseMediaPrompt`, extracted to `src/shared/media-prompt.js`),
  generations display through the existing `sem-media-gallery`, evals
  through `sem-eval`. An author-pointed `endpoint` enables Generate
  (POST `{model?,prompt,negative?,aspect?,seed?}` →
  `{output:{assets,evals}}`, `sem-media-added` per asset, `status` reflected
  idle→generating→generated|error); `fixtures` make it local-only and never
  fetch; with neither it is authored-only — no fabricated output. Edit mode
  adds a YAML textarea emitting `sem-media-prompt-change`; all chrome lives
  in one extraction-skipped `data-sem-chrome` container, `renderText(opts)`
  serves the tui driver. Lazy-chunk-only (8172B ≤ 8KB; core gains only the
  record/chrome registration); spec at `spec/schema/sem-media-prompt.md`,
  elements.json regenerated; `test:fast` npm script (vitest related,
  coverage off) for the per-change fast lane.

- **focus: nested markdown renders once.** `semtext focus --format md` on a
  document with nested headings emitted every child section twice — the
  flattened parent entry rendered its whole-subtree `raw` span, then each
  child rendered again (a 13-section playbook doc came out ≈522 lines, two
  byte-identical copies). The focus doc assembly now slices each section's
  raw to its OWN span (stops at the first child heading); json contract
  unchanged (14 sections stay 14). `outline` text also miscounted markdown
  nesting ("12 nested" for 13 children): markdown `blocks` is self-excluded
  while the shared renderer assumed the XHTML self-included convention —
  both CLIs now pass the convention through. (+6 regression tests; full
  unit suite green.) (#99)

- **shell 1.3 — lazy packages load on first use, not at boot (#100).**
  `createLazyPackage` no longer starts the `semtext-pkg-<pkg>.js` chunk
  import at module evaluation: the first non-help invocation of a
  package command kicks it (one shared in-flight promise per package),
  awaits it, and runs the real spec in the same call — `echo '{}' | jq .`
  now resolves cold in one line with real jq output; the
  "still loading — try again" hint is gone. Superseded names (the
  mountPackages safety net) run the base command immediately and kick
  the same load in the background — pipe semantics unchanged; failed
  loads keep the honest per-chunk error (stub path, exit 1) and a
  once-per-name note over the base (wrapper path). The supersede
  wrapper now forwards Promises from both the package spec and the
  base — the same silent-drop truncation the shell-v3 round fixed in
  the lazy stub wrapper (CORE-V2 async commands).
  `mountPackages` takes an injectable package list so tests drive the
  exact wrapper.

- **visible demo stop control + no focus theft (WCAG 2.2.2 / 2.4.3).**
  While a scripted demo runs, the top-right slot shows a `stop demo`
  button and an "Esc to take over" hint (new `demoRunning` state drives
  it; `stopDemo()` stops boot playback or the start-script autostart);
  when idle the slot is the replay button as before. Ending a demo —
  playback stop, app exit, TUI close — now re-focuses the prompt ONLY
  when the reader is already inside the shell (`refocusIfEngaged()`),
  so a demo finishing off-focus no longer yanks the page back or pops
  a soft keyboard. (+3 unit tests; the fetch-flow replay test waits for
  the demo to end before clicking replay.)

- **unique prompt-input ids per element.** `id="sem-shell-input"` /
  `for="sem-shell-input"` were fixed literals, so the landing's three
  shells shared one id (broken label association, ambiguous lookups).
  Each instance now gets `sem-shell-input-<n>` from a module sequence;
  the label's `for` follows. (+1 unit test: three shells, three ids.)

- **one accessible transcript, author labels kept (WCAG).** Once JS paint
  is up the DOM mirror is the single `role=log` live region: `#setPaint`
  sets `aria-hidden` on `.sem-shell-transcript` for both paint values and
  the CSS stands it down under `[data-paint]` (no-JS keeps the authored
  transcript readable); the mirror's nested `aria-live` div is gone (it
  made screen readers announce every line twice). The host gets
  `role="region"` and a default name only when the author gave none —
  `applyAccessibleDefaults()` is a protected hook so `<sem-shell>`'s
  default no longer loses to the base class's write order. (+4 unit tests.)

- **keyboard trap removed — the shell is always escapable (WCAG 2.1.2).**
  Tab on an empty prompt line and Shift+Tab keep their native focus
  meaning (the hidden input surface now honours the discipline's verdict
  for Tab instead of blanket-consuming every key); the hidden canvas input
  is `tabindex=-1` (never an invisible tab stop); F6 exits a live
  full-screen app cleanly through `AppRunner.requestExit()` (exit 0, the
  app's own teardown path — distinct from Ctrl+C's interrupt/130) and
  keeps its browser focus-panes meaning in prompt mode. (+5 unit tests.)

- **quiet boot — one clean `shell ready` line, no CDN-refusal demo.**
  The shell's first paint collapses the 14 per-plugin/per-package mount
  lines + hint into a single `shell ready — N plugins, M packages, K
  commands (type help)` stdout line (mount failures still surface as
  stderr); the deliberate `cdn.noizu.com` CDN-refusal demo block and its
  `#cdnDemoShown` field are deleted (removed once in v0.7.2 e218d23,
  reintroduced in c317853, now permanent per owner 2026-11-11); the
  replay hint prints only when a replayable script is actually attached
  (`SemTerminal.replayable`, via `markScripted`), so an unscripted boot
  emits exactly one stdout line and zero stderr. (#92)

- `nano` fix: build `nano-app.js` as an ES module (was IIFE with no
  exports — the LazyNano stub's `import('./nano-app.js')` resolved but
  `mod.NanoEditor` was undefined, so `new undefined()` threw inside the
  import's success handler and nano could never start from the built
  bundle); the LazyNano constructor now maps both failure modes (missing
  usable `NanoEditor` export / throwing constructor) to the same null
  editor as a rejected import, so the existing start() path reports
  'nano: editor chunk failed to load' and exits 1. Budget 24 → 32 KB
  (ES chunk keeps every export; measured 27.3 raw / 8.0 gz vs IIFE 17.9),
  `docs/arch/bundles.md` nano rows corrected, 4 new unit tests
  (test/unit/nano-command.test.ts). (#91)

- **0.9.6 — `sem-reference` real handler (AUTO-ID, footnote chrome) +
  `sem-procedure` / `sem-step` / `sem-tldr` / `sem-summary` renders.**
  `sem-reference` and `sem-step` graduate out of `sem-stubs.ts`. An
  id-less reference derives `id = <sem-references id || "refs">-` +
  `referenceSlug(cite || href)` (lowercase, non-`[a-z0-9]` runs → `-`,
  trimmed; `src/shared/reference-id.ts`, exported as
  `SemText.referenceSlug` / `referenceId` / `deriveReferenceId`), marked
  `data-sem-minted-id`; extraction reports the same derived id in both
  tiers. The component stamps `data-ordinal` (badge-styled counter), a
  `cite` `title` tooltip and emits `sem:reference-ready`;
  `src/reading/references.ts` no longer skips id-less refs and links a
  URL `cite`. `sem-procedure` prepends a `.sem-procedure-meta` progress
  line ("1 of 4 done · 1 blocked", extraction chrome) + `data-blocked`;
  `sem-step` stamps `data-ordinal` + `aria-current="step"`; `sem-tldr` /
  `sem-summary` become labelled notes (`role="note"` + `aria-label`, via
  `src/lit/callout.ts`). Validator: id-less reference = `info auto-id`
  (no cite/href = error, collision = warning; info not counted as a
  warning); schema `id` no longer required; spec prose for references
  (§ Auto-id), procedure, tldr, summary, extraction chrome list; demo
  `web/demo/auto-id-renders.html` + e2e `sem-reference-auto-id.cy.js`;
  unit suites for slug/auto-id/numbering/renders/validator.
  `elements.json` regenerated. Bundle budget 173 → 175 KB (measured
  174.8 raw / 54.0 gzipped, was 172.1 / 53.2). — → stage (#95), → main (#96) (main tree-identical to develop; no back-merge needed)
- **`semtext focus` + `.sem.md` support: purpose-driven collapse lands in
  the agent toolkit and both CLIs.** New `.sem.md` parser
  (`src/agent/markdown-sections.ts`, re-exported through the agent
  bundle): ATX sections own content until a same-or-higher heading
  (fence-aware), optional `<sem-section id/kind/tags>` markers bind
  authored ids (else mint `x-sec-*`), authored `<sem-tldr>` is carried
  verbatim, `kind="hard-rule"`/`data-pin` pins a section; outline /
  expand / filter accept `.md`/`.sem.md` in both CLIs alongside XHTML.
  `semtext focus <file> --purpose "<text>"` keeps purpose-serving
  sections verbatim and collapses the rest to TL;DR reveals: task match
  (exact normalized → cache, else one batched `:choice` over top-5
  token-Jaccard neighbours with a `none` option), content-addressed
  TL;DR cache keyed by collapsed-body sha256 with drift detection
  (index prior sha → unified diff → ONE batched `:boolean`: no ⇒ rebind
  the old summary, yes ⇒ tweak it), ONE batched `:score` relevance round
  on a 10-level rubric, pinned/`--keep` always relevant. Flags:
  `--notes` (task footnotes), `--track-refs` (referenced-file drift),
  `--write-back` (idempotent `<sem-tldr data-auto data-digest>` upkeep,
  path-confined), `--write-notes`, `--no-llm` (cache-only fallback),
  `--refresh`, `--dry-run` (planned-call JSON, no network/cache),
  `--classifier alibaba|jev`, `--threshold`, `--keep`, `--format
  md|html|text|json`, `--verbose`. Config via
  `$XDG_CONFIG_HOME/semtext/config.yaml` (tiny YAML subset — no new
  deps), precedence flag > env > config > default; cache under
  `$XDG_CACHE_HOME/semtext` (tasks.jsonl, sections/, notes/, index/),
  atomic writes. Credential errors name the env vars (never values) and
  suggest `--no-llm`. Pipe exit contract 0/1/2, agent JSON-default with
  2/1. Docs: `docs/focus.md`; US-405 notes the future MCP wrapper
  (PENDING). 60 new unit specs (markdown-sections, focus core, CLI
  contracts over both binaries).
- **Terminal render mode: `<sem-tui>` wrapper + `render-mode="tui"` on any
  SemText element.** Every element can now present itself as terminal
  text — box-drawing callouts, `▸/▾` disclosure carets honoring
  `collapsed`/`open`, `├─ └─` tree glyphs for nested records, aligned
  table columns, `[TL;DR]` labels, `[sem-xyz: summary]` placeholders for
  non-textual elements — reusing the pipe CLI's extraction recipe
  (`src/extract/records.ts` + `parseTreeContainer`) through a new pure
  module `src/shared/text-render/`. Mode resolution: own
  `render-mode`/`tui` attribute > nearest `<sem-tui>` frame's current
  mode > rich; the outermost tui element renders the whole subtree and
  nested sem-* never double-frame. `<sem-tui>` adds `cols` (default 80),
  `theme` (dark/light/amber/green via `--sem-tui-*` custom properties)
  and an optional `toggle` Rich/Terminal switch (real button,
  `aria-pressed`, bubbling `sem-render-mode-change`). The terminal view
  mounts `<pre class="sem-tui" part="tui" aria-label=…>` while authored
  children are CSS-hidden — nothing moves, so extraction stays
  byte-identical and flipping back restores rich wiring. New document
  driver `src/lit/shared/render-mode.ts` (installed from the core
  barrel); new element registered in the lazy manifest, schema
  (`spec/schema/sem-tui.md` + global `render-mode`/`tui` attributes) and
  `elements.json`; demo `web/demo/sem-tui.html`; docs `docs/sem-tui.md`.

## 2026-10-26

- docs: doc-sweep (pointers-check, layout, arch, schema, threat-model)

## 2026-10-21

- **`sem-component` + `sem-see-also`: component-inventory cards and
  related-reference entries land upstream (#86).** Component-eval
  platform item 9. `sem-component` renders a `components/manifest.yaml`
  entry as a card (tag/name/type/status/source/labels; authored children
  are the description record; head prepended, meta appended, authored
  DOM never moved). `sem-see-also` renders one related target — a
  section id, a component tag, or a file — as a link with a shared
  popover hover preview, a click-through into the factored shared modal
  shell (`src/shared/modal.ts`; `data-modal.ts` now delegates to it),
  a View-all new-tab affordance, and the `#ref=<id>` deep link alongside
  `#dv=` (new `ref` key in `src/data/deeplink.ts`). Extraction
  (`buildComponent`/`buildSeeAlso`), schema defs + prose contracts,
  conventions, vocabulary CSS, `web/demo/component-cards.html` fixture,
  e2e (`sem-component`, `sem-see-also-hover/-modal/-deep-link`) and unit
  tests (modal-shell, data-deeplink, both elements) ride along.

## 2026-10-18

- **sem-bind port: the live-data runtime + hydrated progress/procedure
  elements land upstream.** Faithful port of the semtext.dev subtree delta
  (#182, #184 — landed there 2026-10-18): `src/lit/bind.ts` (parse →
  fetch → hydrate runtime — bind declarations incl. relative-URL
  resolution against the document base, KV-definition plan hydration,
  popup-login token flow, polling, per-element payload intake);
  `sem-progress` + `sem-procedure` graduated out of `sem-stubs.ts` into
  their own modules and grew the bind intake alongside the already-real
  plan/runbook/workflow hydration; bind chrome (per-step status markers,
  choice/fork rendering, never-blank state line, progress caption) added
  to `themes/_vocabulary.css`; the unit tier gained the sem-bind
  parse/attach/hydrate suites (58 tests); demo page
  `web/demo/sem-bind.html` + payload fixtures under `web/demo/data/`.
  Bundle budget 154 → 165 KB to absorb the runtime (measured 164.5 raw /
  51.2 gzipped; see `scripts/build.mjs` + ROADMAP "Size budgets").

- **post-0.9.x cypress hardening: quiz-details rescan claim + site shim
  removal + deflaked specs.** `vanilla/details` never claimed its root
  (`data-sem-upgraded`), so the 50 ms rescan re-ran the pass forever and a
  just-revealed span (`sem-highlight sem-revealed`) still matched the
  pass's own input selector — every reveal was replaced back to
  `.sem-occluded` on the tick after it happened (retry-based checks saw
  it, same-tick probes didn't); roots now claimed like facts.ts.
  `web/site/index.html` dropped its page-local
  `makeCardsKeyboardOperable` shim — 0.9.1 deck wiring owns Enter/Space,
  so shim + runtime double-toggled `.sem-flipped` to a net no-flip. Specs
  fixed to the shipped meter contract: quiz wrong pick is a retry (score
  `0/0` until the correct pick), and chip-index assertions no longer pin
  the unseeded demo deck's per-load random order (#82).

- **validate scope excludes web/demo.** `npm run validate` on pristine
  develop reported 18 pre-existing errors, all confined to `web/demo/*`
  pages lagging the current vocabulary; demos are frozen historical
  examples, so the default scope narrows to `web/site/**` + `spec/*`
  (scope fix, not a content fix) — everything outside demo stays gated (#81).

## 2026-10-18 (0.9.3 — first family-complete versioned snapshot)

- **Re-cut release.** #68 landed after 0.9.2 and set `package.json` back to
  0.9.1 (its branch was cut before the 0.9.2 rename) — this release takes
  0.9.3 to clear both taken numbers and because its whole point is the
  artifact set: `dist/v0.9.3/` is the FIRST versioned snapshot that carries
  the Phase-7 families (`semext.js/-lazy/-manifest` + chunks,
  `agent-kit.js/-lazy/-manifest` + chunks). No runtime source changes.
- **stamp-version + publish-cdn carry the families** (found re-vendoring
  0.9.2): `stamp-version.mjs` copied only core + npl into
  `dist/v<version>/`, so the `semext-*` / `agent-kit-*` lazy surface had no
  immutable versioned URL; its FILES/DIRS lists now include the six family
  bundles + `semext-chunks/` + `agent-kit-chunks/`, covered by
  `stamp-version.test.mjs`. The `publish-cdn` payload stages the same set —
  npl was missing there too.

## 2026-10-18 (0.9.1 — SEMTEX high-bug wave)

- **Late DOM now upgrades (MutationObserver rescan).** The bundle scanned once at
  DOMContentLoaded; content a host rendered afterwards (client-side routes, hydration,
  CMS injection) stayed unenhanced — the root cause behind SEMTEX-001 (sem-views tabs
  navigating instead of switching), SEMTEX-005/006/007 (sem-reveal / sem-details /
  sem-source div-alias and data-summary forms dead), and SEMTEX-008 (tag-form
  sem-progress). `src/index.ts` now observes `document.documentElement` (childList,
  subtree), debounces 50 ms, and re-runs the three scans over the whole document; the
  observer is quiet after its own chrome insertions.
- **Re-scan idempotency guards.** `views` guards on its generated `.sem-views-tabs` bar,
  `progress` on `.sem-progress-track` (NOT the element marker — the tag form's claim stub
  stamps `data-sem-upgraded` at connect, before the handler runs), `audience` and
  `target` wire document-level listeners once (`WeakSet` for scoped audiences). Covered
  by `test/unit/rescan-idempotency.test.ts`.
- **sem-facts deck rework (SEMTEX-003 / SEMTEX-004).** One shared wiring
  (`src/vanilla/facts-deck.ts`) serves both tiers and both deck views: flashcards show
  ONE card in a seeded shuffled order, flip on click/Enter/Space, record ✓ Got it /
  ✗ Wrong verdicts that advance to the next unanswered card, carry a numbered-chip INDEX
  (prev/next kept, the `n/N` count dropped) and end with a "You got X of N" summary +
  Restart; quiz shuffles its options, keeps the question open on a wrong pick (✗ spent),
  and auto-advances 500 ms after the correct pick. Fixed the sparse-array trap
  (`new Array(n).every()` skips holes and read "all answered" at first render) with
  `.fill(undefined)`; Restart got its own listener (it lives outside the chrome row).
- **sem-question ships (SEMTEX-009).** The glossary element was plain HTML — no
  component, `shipped: false`. New `src/lit/sem-question.ts` (+ `sem-option` claim stub):
  seeded-shuffled thin-bordered option buttons, keep-picking-until-correct, optional
  `retry`. Barrel + manifest updated via the entry graph.
- **Default theme tokens (`:where(html)`).** `_vocabulary.css` declared no palette, so
  unmounted pages rendered `.sem-occluded` invisible and modals borderless/transparent
  (SEMTEX-006/020 visual half). A zero-specificity default block now provides bg,
  surface, fg, muted, border, accent, note, correct/wrong and occluded tokens; any
  `[data-sem-theme]` mount still wins regardless of load order.
- **e2e spec updated** to the chips-index contract (`test/e2e/sem-facts.cy.js`); the
  disabled-spent-pick re-click uses `:enabled`. Unit suite 182 files / 2859 tests green;
  Playwright integration smoke green (views, flashcards, quiz, progress, question,
  tokens, reveal/details aliases) with zero console errors.
## 2026-10-18 (0.9.2 — Phase 7 vocabulary release)

- **Version note:** 0.9.1 is claimed by the in-flight SEMTEX bug-fix wave
  (`fix/semext-091`, branch-pushed, PR pending as this lands) — this
  vocabulary release takes the next free number to keep the train
  single-filed.

- **First versioned release of the Phase 7 surface** (landed on `develop` through #56/#61–#66,
  previously only on the branch): the 108-tag vocabulary — 19 static knowledge/doc containers
  (`sem-kb`, `sem-howto`, `sem-runbook`, `sem-faq(s)`, `sem-changelog(s)`, `sem-tsg(s)`,
  `sem-guard-rail(s)`, `sem-plan`, `sem-requirement`, `sem-rubric`, `sem-eval`, `sem-philosophy`,
  `sem-summary`, `sem-mockup`, `sem-threat-model`, `sem-tldr`), the interactive
  workflow/site/file-tree containers, nine service-backed `semext-*` embeds and 22 `agent-kit-*`
  cards — plus `bin/semtext-refresh.mjs` (`npm run refresh`, #65) and the conventions generator
  (`npm run gen:conventions`, #66). Every element ships a Lit component (display stubs register
  and claim `data-sem-upgraded`; no CSS-only elements). `elements.json` regenerated from the
  spec (108 tags, no gaps).
- **Fix forward — `gen:conventions` emitted an unbalanced §7** (the #66 regression that left the
  `unit` lane red on `develop`): the distribution container closed before the danger note, then
  re-opened nothing and emitted a second `</sem-properties>` — the stray close made every
  `spec/conventions.html` round-trip test fail byte-exactness. The generator now holds the note
  and emits it after the container close (properties 1/2/3/5 inside, note after — the
  hand-authored shape); `spec/conventions.html` regenerated (4 opens / 4 closes) and the
  freshness gate passes.

## 2026-10-18 (0.9.0 — fallback tier removal)

- **Authoring refresh tooling (Phase 7):** `bin/semtext-refresh.mjs` (`npm run refresh`) — a pure cache-region
  splicer (`src/tools/cache-splicer.js`: marker-only rewrites, byte-identical prose, timestamp-normalized
  `--check`, `--seed` authoring, malformed-marker errors) plus lazy fail-soft adapters (`src/tools/adapters.js`:
  agentkit / docptr / styleguide / annotate / media) wired through `src/tools/refresh-cli.js`; 64 new unit tests,
  no new dependencies, no dist-bundle impact.
- **Breaking (0.8.3 → 0.9.0): the standalone fallback tier is gone.** The retired
  artifacts (`dist/semtext-fallback.js`, the `./fallback`/`./reading`/`./extract`/`./md`
  package exports, the `sem:inline fallback` marker, its budget row) had already left the
  build on the one-bundle line — 0.9.0 removes their last references: the CI CDN-payload
  `cp` now copies the files the build actually emits (`semtext.js`, `semtext-lazy.js`,
  `semtext-manifest.json`, plus `semtext-editor.js`), `stamp-version.mjs` FILES drops the
  retired names, and the docs (PROJ-SCHEMA, PROJ-LAYOUT, PROJ-ARCH, arch/bundles,
  arch/vocabulary, ROADMAP invariants) tell the one-bundle story.
- **`data-sem-fallback` removed (not deprecated).** Nothing external sets it. `renderError`
  no longer stamps it, `sem-data-visualizer` no longer clears it, the sem-reveal
  `::before`-suppression rule gates on `[data-sem-upgraded]` alone (JS-off documents keep
  the caption — the no-JS readability invariant is unchanged and still e2e-asserted), the
  spec contradiction (conventions said gone, data-visualizer/sem-data-source listed it) is
  resolved in favour of "removed as of 0.9.0", and `src/reading/source.ts`'s no-snapshot
  warning now says "load semtext.js first".
- **`src/fallback/` renamed to `src/vanilla/`** — the dir was misnamed ever since the
  standalone tier retired: its handlers (sem-views/progress/audiences, deep links, the
  sem-source snapshot pass, alias mirror) are core, not degradation. `FallbackHandler` →
  `VanillaHandler`; the fallback-tag-form/lit-sem-reveal/properties test suites renamed to
  vanilla-*. Lit-free rule unchanged. Editor `schema/fallback.ts` (descriptors — unrelated)
  untouched.
- **Editor style blocks no longer carry an `id`.** The shell and insert style-injection
  sites set `style.id` (`sem-ed-shell-css` / `sem-ed-insert-css`); under Hologram's
  hydration-era head reconciliation those id-carrying blocks vanish, which left semtext.dev's
  Instrument editor unstyled on prod (site workaround: semtext.dev#110). The ids are dropped
  (presence guards use the `data-sem-editor-css` + `data-sem-ed-block` attributes, which
  already carried the uniqueness), so the site workaround can go later.

## 2026-10-18

- conventions.html is now generated (feat/gen-conventions-html, PR 4a of the vocabulary epic): scripts/gen-conventions-html.mjs regenerates spec/conventions.html from spec/conventions.md (npm run gen:conventions / gen:conventions:check; deterministic, no new deps), splicing verbatim hand-page segments (17 live sem-source examples, consumers views, notes, tier-status, references) around mechanically rendered prose — md wins on content, so the hand page's reworded paragraphs, §2 catalog placement, and the DRAFT/XHTML intro split collapse to the .md's structure, while the q1/q4 sem-notes (md carries them inline), banner comments, and entity prettification are dropped and 10 agent-kit schema references are added. Generation fails (exit 1) if any pinned/aliased anchor would go missing — the build-standalone llms.txt invariant anchor `8-machine-readability-contract`, the cypress spec-page pins, the mis-slugged `#appendix-a--…` outline target (aliased to the real 4-dash heading id) — and a vitest suite (test/unit/gen-conventions-html.test.mjs) pins determinism, alias preservation, and the exit-1 drift path; CI's unit job runs `gen:conventions:check` after build so a stale page fails the run. spec-pages.cy.js 14/14 against the regenerated page (incl. the .md-row table-parity and nojs extraction invariant); full build green incl. the standalone anchor assertion.
- agent-kit bundle (feat/agent-kit-bundle, family C, based on feat/cached-embed-base): the 22 `agent-kit-*` tags over the cached-embed base — 6 ticket records (`agent-kit-issue`/`-epic`/`-bug`/`-user-story`/`-task`/`-sub-task` sharing title/description/state/labels/last-updated parts), `agent-kit-ticket-ref` (board column entries), user/agent persona cards, `agent-kit-acceptance-criteria` (given/when/then criteria), `agent-kit-custom-assert` (expr → expect), `agent-kit-board` (heading columns of ticket-refs), organization/project reference cards, `agent-kit-chatroom` (authored chat log), media trio `agent-kit-asset`/`-artifact`/`-review` (lazy-loaded image + mime chip; type chip + inert version chips + snapshot stamp; verdict-colored review chip + comment count), and the testing quartet `agent-kit-test-suite`/`-test-case`/`-cypress`/`-cucumber` (branch totals with pass/fail attr badges, step counters, script cards promoting inline `text/plain` scripts via CSS so real JS-off browsing keeps the authored source — the `.nojs` build artifact strips all scripts by hard invariant, documented in script-cards.md). Every element is a registered Lit component over CachedEmbedElement (`livePolicy: 'never'` throughout — no client creds; authored JSON snapshots only); attribute-borne labels render via CSS ::before/::after so JS-off == JS-on extraction (CHROME_CLASSES union keeps chrome subtrees out of records). Contracts spec/schema/agent-kit/*.md; schema $defs +47; vocabulary CSS appended as marked agent-kit sections; demo web/demo/agent-kit.html (built twin + nojs); elements.json 76 → 108 tags, 0 gaps; unit 15 new specs, e2e 20 new specs (extraction invariant per batch); budgets proposed for agent-kit.js (39.9 raw / 12.5 gz) 48.0 KB and agent-kit-lazy.js (4.6 / 1.9) 6.0 KB — build:strict wired with LAZY_TARGETS.
- interactive containers (feat/sem-interactive, family A part 2): three lazy elements — `<sem-workflow>`/`<sem-step>` (steps carrying `action`/`description`/`gate`/`check`/`if-no`/`output`; JS-off a CSS-ordered list with workflow-scoped ordinals + `attr()` gate ⛨ / check ▸ badges, JS-on an `if-no` step grows an `aria-expanded` collapsible branch) and the twin trees `<sem-site-tree>` (nested bare `<node path label kind collapsed>`; JS-off a static nested list purely via CSS) / `<sem-file-tree>` (`mode="text"` — the authored `<pre>` IS the record, parsed from box-drawing or smallest-indent-unit whitespace, trailing `/` marks a dir) over ONE shared engine (`src/lit/sem-tree.ts`: pure `parseStructuredTree`/`parseTreeText`/`parseTreeContainer`/`flattenTree`/`filterTree`/`findInTree`/`ancestorsOf` + a `TreeHost` base; per-node collapse with `aria-expanded`, filter keeping ancestor chains, find with `data-match` + Enter-cycled current). Schema: $defs for all four tags + a NEW per-parent `childForms` mechanism in the validator (workflow>sem-step requires `action`; tree>node requires `path` — sem-procedure steps and stray nodes keep their old contracts, proven both ways); contracts spec/schema/sem-workflow.md + sem-site-tree.md + sem-file-tree.md; vocabulary CSS appended as a marked section (dual `:is()` selectors, tokens only; gate badge takes the step ::after status slot, check rides the ordinal ::before); demo web/demo/workflows-trees.html + an append-only index.html entry (plain paragraph — no new records for extraction.cy.js); conventions.md/.html (family row, §5 "Interactive containers" section with live samples, Appendix A rows, three schema references); elements.json regenerated (58 tags / 47 schema files, 0 gaps); unit tests (both tree parsers + equivalence, filter keeps-ancestors, find marking/cycling, workflow step model, 12 childForm validator specs) and e2e (sem-workflow.cy.js / sem-site-tree.cy.js / sem-file-tree.cy.js — JS-off static rendering, expand/collapse, filter/find, and the extraction invariant deep-equal across script tiers). Lazy chunks: sem-workflow.js 1294 B, sem-site-tree.js 166 B, sem-file-tree.js 166 B (each ≤2KB budget; the trees share a 5.3 KB engine chunk) — core bundle carries the registrations per the no-CSS-only-tags contract (`lit-all-tags-registered.test.ts`), measured 150.1 raw / 46.6 gz, so the `semtext.js` budget moves 144 → 152 KB (scripts/build.mjs comment + ROADMAP "Size budgets" entry, matching the recorded 96 → 126 → 144 history).
- family A containers (feat/sem-containers): the 15 static knowledge/doc containers — 19 tags — land as no-logic Lit display stubs in the core bundle (no CSS-only elements): sem-kb, sem-runbook, sem-howto (`<name>`/`<tags>` children), sem-requirement (kind/status/priority enums), sem-threat-model, sem-guard-rails/sem-guard-rail (severity info/warn/block rails), sem-mockup (mode text/html), sem-rubric (max-score chip), sem-eval (status chip), sem-philosophy, sem-summary, sem-plan (status chip; NOT the sem-workflow lane), sem-tsgs/sem-tsg, sem-faqs/sem-faq (exactlyOne question/answer; never a disclosure), sem-changelogs/sem-changelog (date/impacted heading chrome). Contracts spec/schema/sem-<el>.md; schema $defs +61 defs total with the bare `name` part extended to sem-howto/sem-tsg; vocabulary CSS appended as the marked "sem-containers family A" section (labels/chips ::before/::after, outside textContent — JS-off identical); validator pair enforcement unit-tested (validate-containers.test.mjs 13/13); e2e sem-containers-a/-b prove registered stubs + extraction invariant vs the .nojs artifact; demo web/demo/containers.html (all 15) linked from index.html; elements.json regenerated — 74 tags, 0 gaps; editor count pins re-derived from loadSchema() on merge with the cached-embed base (PR #55) rather than re-pinned; EDITOR.md count + companion list updated; semtext.js size budget raised 144 → 145 KB post-measure (family A = +1.2 KB on a base grown to 143.1 by parallel lanes; ROADMAP Size budgets + scripts/build.mjs history).
- family B service-backed embeds (feat/semext-embeds, based on feat/cached-embed-base): the nine `semext-*` tags over the cached-embed base — `semext-docptr` (pointer snapshot card), `semext-styleguide-theme`/`-themes` (token cards + wrapper, multi-tag contract), `semext-annotate` (the ONE client live read, `livePolicy: 'anonymous-read'`, one anonymous GET of `<endpoint>/threads?site&page`, untrusted bodies rendered as text only, fail soft to the authored view), `semext-sig-metrics`/`-traces`/`-logs`/`-synthetic-monitor` (cached snapshots + plain `https://apm.noizu.com/?query=…`/`?monitor=…` deep links — no client credentials, no guessed API paths), and `semext-media-prompt` (authored `.media.prompt` + read-only `semtext:cache:*` output-region scan, "not generated yet" placeholder). Contracts in `spec/schema/semext/*.md`, schema `$defs` + `cachedEmbed` preset in `semtext.schema.json`, fixtures in `src/lit/fixtures/semext/`, chrome CSS in `themes/_vocabulary.css`, demo page `web/demo/semext.html` (built twin + nojs), `sem:inline ext` standalone marker, `semext` LAZY_TARGETS `allowEmpty` dropped (9 chunks register), semext.js budget enforced for real: 36.3 raw / 12.1 gzipped vs 48 KB. elements.json 55 → 64 tags. Unit suite 165 files / 2635 tests; e2e 433 green (annotate live lane mocked via cy.intercept; extraction invariant holds — semext mints no records).
- release: package version 0.8.2 → 0.8.3 (package.json + lockfile root; `specVersion` stays "0.7") carrying the exprRegex escaping contract fix (#50) — semtext.dev re-vendors `/semtext/v0.8.3/` and repoints /editor on release.

- security: `exprRegex` (terminal fs package, `expr :`/`match` BRE matching) rewritten as a scanner with an explicit backslash contract — `\\` is a literal backslash, `\<char>` a literal char, trailing `\` literal; the old replace-chain passed user backslashes through raw, so a pattern like `a\b` became a JS word boundary (CodeQL js/incomplete-sanitization, flagged on the dist vendored into semtext.dev#94) and a literal `§` in the pattern collided with the placeholder alphabet and turned into a group. Deliberate GNU deviation: the `\b`/`\w`/`\d` extension escapes are literal characters — only documented BRE syntax (`. * [ ^ $`, `\( \)` groups) stays active. Unit tests pin the contract (46/46 in packages-fs; suite 2541/2541, tsc clean).

- annotate round-2 runtime integration (epic.editor → develop): the round-2 sweep lands on the shell-v3 line — sem-reveal click-to-reveal gating, the four round-2 definition cards (`sem-tag-def`/`sem-tag-attr`, `sem-api-call`/`sem-api-param`) with extraction parity, 18 claim stubs, the editor late-lane wiring fix (#40), regenerated elements.json (54 tags) and the conventions.html twin. Version resolution: develop's shell-v3 line (0.8.0) supersedes the epic's 0.7.3, so the merged package version is **0.8.1** — semtext.dev should pin `/semtext/v0.8.1/` (not v0.7.3). Conflict resolutions: `sem-shell.ts` takes the shell-v3 boot path wholesale (autostart + view resolve survive in `connectedCallback`; the round-2 shell work was CSS-only in the vocabulary theme) — which also restores the boot-time refused-CDN demo that v0.7.2 had removed: shell-v3 reintroduced it deliberately (per-session plugin mounts, `#cdnDemoShown` guard) and develop's test pins it (`boots with the local mount and the refused CDN demo plugin` — integrity stderr, zero network), so the v0.7.2 test is superseded; `_vocabulary.css` keeps both additive blocks (round-2 definition-card chrome + shell-v3 tab-strip CSS); `npl-alias-lazy.test.ts` keeps both poll helpers (`until` + `tickUntil` — the same CI-race fix landed independently on each line); `stamp-version.mjs` takes the 0.8 FILES list.

- editor instrument shell (feat/editor-instrument): `<sem-editor>` rewritten to the Instrument frame (EDITOR.md §5) — the `sem-window` prototype chrome is gone; the frame is one rounded panel with a top bar (editable doc name + saved/dirty dot wired to IO via `WireIoOptions.onSaved`/`AutosaveOptions.onSaved` + `beforeunload` guard, centered Visual/Code/Split radiogroup, Undo/Redo with `aria-keyshortcuts`, outline/properties toggles, Export/Open), a **semantic outline tree** (`role="tree"` over `sem-*`/`heading`/h1–h6/`section` only, content-derived labels — heading words, descriptor title + variant/label/name/title/first-text qualifier — collapse + roving keyboard, resizable rail persisted in localStorage, "No blocks yet — use Add block" empty state), a **docked inspector** (`src/editor/shell/inspector.ts` — schema-driven fields applying one op per change: enum select with custom reveal, bare-attr boolean checkboxes, number/text inputs, Advanced disclosure for unknown attrs, "All properties…" modal escape), a **status bar** (mode · word/element counts · problems button fed by the new `CodeViewHost.onIssues` seam with a jump-to-offset problems panel · read-only flag · saved time), and split side-by-side at ≥900px **container** width with the code pane pinned dark (site tokens with literal fallbacks, Nocturne standalone) and two-way selection sync (`rangeOf` ⇄ `elementAtOffset` under the 250ms drive window); <700px the outline/inspector become bottom sheets and toolbar labels hide; bare "+" gaps are labelled **"Add block"** pills (focus keeps them visible; hover reveal gated on `hover: hover`); read-only mode disables the verbs and skips insert wiring. Unit suite 1925/1925 (shell test file rewritten to the Instrument contract), tsc clean; editor bundle 312.0 KB / 87.6 KB gzip — report-only budget (uncapped per user decision 2026-10-17).
- release: package version 0.8.1 → 0.8.2 (package.json + lockfile root; `specVersion` stays "0.7") so semtext.dev pins `/semtext/v0.8.2/` on release.

## 2026-10-17 (annotate sweep)

- sem-shell: removed the boot demo that hard-coded `loadPluginFromUrl('https://cdn.noizu.com/semtext/plugins/extra/manifest.json')` — every boot printed a refused-CDN stderr line (cdn.derobot.is hosts no semtext assets, so the demo was dishonest); the integrity rule itself is unchanged and the plugin-docs page copy still describes it. Unit test renamed and pinned to "no refused-CDN boot line, no demo fetch, loadErrors empty".
- sem-code: flat authoring form — the listing may now be authored as the element's own text; `enhanceCodeElement` adopts it into `<pre><code>` (one leading newline + trailing whitespace trimmed; skipped when a `<pre>` child already exists, when the element has element children, or when the text is empty). The Lit view waits for children generally (settles on DOMContentLoaded when parsed before the definition lands). Extraction reads the flat host text with the same trims so records byte-match the adopted DOM; validator childRule relaxed to atMostOne `<pre>`; docs (sem-code.md, conventions.md, sem-reader.md scope wording), editor snippets and the generated elements.json updated.
- package version 0.7.1 → 0.7.2; `stamp-version.mjs` now also stamps `semtext-editor.js` into `dist/v0.7.2/` (semtext.dev's editor page pins it per version — 0.7.1 only carried it by a dist-root fallback).
- sem-reveal: the component form now actually hides its body behind the control — closed state renders the control (`aria-expanded="false"`, `aria-controls`, focusable, Enter/Space + click) and marks the body `inert` + `aria-hidden`; the theme adds the blur/clip affordance (the box keeps its layout by design — extraction unaffected); reveal is one-way (control retired, body restored, `data-revealed` set). Class form (authored `<details>`) unchanged. Unit + e2e updated to assert the marker/inert contract (Cypress counts a blurred box as visible — layout-keeping hides need attribute assertions, not visibility ones).
- round-2 definitions: four new schema elements — `<sem-tag-def>`/`<sem-tag-attr>` (markup-tag definition cards: header tag/name/group, description prose, one shared definition table per attribute — name/type/required/default/allowed/description — and children chips) and `<sem-api-call>`/`<sem-api-param>` (API-call cards: `METHOD endpoint` header with status chip, params grouped by `in` as query → header → body → response tables). Spec (spec/schema/*.md + semtext.schema.json $defs), extraction (structured records with attributes/params arrays; authored rows stay in the DOM hidden under `sem-tagdef-source`/`sem-apicall-source` chrome so JS-on extraction deep-equals JS-off per spec/extraction.md §5), Lit components (light-DOM cards over the new shared `def-card.ts` table builder), theme vocabulary CSS (JS-off attr() headings + component chrome), demo fixtures, docs (conventions.md, PROJ-SCHEMA.md, authoring-guide.md), regenerated elements.json (stale v0.6-era artifact — now 54 tags / 43 schema files at specVersion 0.7, sem-browser promoted from lookup seed to tag), 18 custom-element stubs so every index tag answers `customElements.get()`, unit tests (7 new; stale pins fixed for the regen: schema-load 49→54, insert catalog 52→57, descriptors 54→55, v0.7 nested examples lifted in desc-data) and e2e specs (11 new; demo fixture sem-tag-attr `collapsed` now carries `required` to match the schema example).
- spec page + contract sweep:- editor: a code lane (`<sem-editor-code>`) appended AFTER the editor wired — Hologram-style programmatic mounts where hydration re-renders the host container — is now wired on appearance (childList observer armed only when no lane existed at wire time; the next openDocument still rebinds the lane to the new context). Site-lane finding from /tmp/semtext-runtime-handoff.md; the site works around it today by slotting the lane before connect, which stays the documented contract. The handoff's bare-`lit` module error does NOT come from the runtime bundles — verified: no bare specifier in any dist file (root, chunks/, npl-chunks/, the stamped snapshot) nor in the served v0.7.2 artifacts (all IIFE, relative imports only); it originates in the site's own module graph.
 `spec/conventions.html` twin brought in step with the .md (family row, new sem-tag-def / sem-api-call entries + schema references, reveal section rewritten to the round-2 hidden-until-acted contract, alias rows, sem-reveal removed from the "defines no custom element" lists); superseded e2e pins flipped to the new contracts — spec-pages (reveal mounts via `.sem-reveal-control`), print-and-motion (every reveal starts closed; print opens all, afterprint closes what it opened), sem-chronology (claim stub answers customElements.get; class form stays unclaimed).
- package version 0.7.2 → 0.7.3 (package.json + lockfile root — the lockfile root was left at 0.7.1 by the last release, caught and corrected here) so semtext.dev pins `/semtext/v0.7.3/` on release.
## 2026-10-17

- shell-v3 integration (epic.shell-v3, round-3 integrator lane): the find/sed wedge fixed — sed's `s///` flag loop never advanced on g/i/I/p so ANY `sed 's/x/y/g'` spun the (sync, uninterruptible) pipeline forever, which is why the 33-spec find/sed suite had been describe.skip'ped; flags advance now and the suite ships UNSKIPPED with GNU semantics pinned (implicit -print when no action, -size rounds up to whole units with the nominal 4096-byte dir block, -delete rmdirs, children sort by leading-dot-stripped byte key), plus a global 5s vitest timeout so no future wedge hangs the shared worker; sh-lexer quoting pinned (6 specs: glob metachars survive single/double quotes, quoted mid-word segments disable globbing); supersedes fallback net + text package declares its four supersedes; wasm worker renamed worker-main.js → worker-wasm.js (loader + build + docs) and stamp-version now stamps EVERY opt-in bundle (semtext-pkg-*, worker-*, agent + editor) with a --root override + 6 sandbox specs; edited comment bodies escape dash runs (`--` → `- -`) so `-->` can never terminate a comment early — authored bytes round-trip untouched (CommentNode.edited hook); async commands end to end (CORE-V2): CommandSpec.run may return a Promise, execLine chains the pipeline after it while all-sync lines still return the ExecResult object (zero caller churn), the lazy stub wrapper forwards the resident command's Promise (it silently dropped it — the fetch body never reached the next pipe stage), and the net package gained fetchTransport + configureNet({ transportAsync }) with curl/wget/http dispatching async only when configured (credentials never attached, allowlist gates before dispatch, NetError exit codes unchanged); version 0.7.1 → 0.8.0. Deferred, reported: byte-accurate pipes (bytes.ts), VFS mtime/write-seq + symlinks + modes (6+12), git round 2 (out of scope). vitest 153 files / 2505 green, tsc clean, e2e sem-shell 12 + start-script 3 + editor 11 all green vs the 0.8.0 build; reader budgets hold (semtext.js 133.9/144 KB, npl.js 49.7/52, agent 20.5/24, nano 17.9/24; report-only overages unchanged: js-shell 290.4/256, editor 277/256, pkg-jq 84.2/64); wasm-poc suite CI-hardened on first exposure (bounded waits 9c2dab8; interactive specs JSPI-gated 71f87bc — Node 22 CI batch-degrades, browsers unaffected). — → develop (#34), → stage (#35)

- editor ci-fix (epic.editor, PR #23): the code pane's external `source` push is now display-only — `set source` no longer schedules the 300 ms reparse. wireDocument pushes `codeEl.source = ctx.doc.serialize()` on open; the pane reparsed that push, `host.adopt` got a fresh document object (`next !== editor.doc` is always true), and `openDocument` re-opened the whole editor ~300 ms after boot — on CI-slow runners the second boot landed mid-test, tearing down controllers (slot `contenteditable` stripped between `should('exist')` and `cy.type()`) and re-projecting the canvas so the plus zones were rebuilt and the insert panel's `priorFocus` restore silently skipped (the two deterministic e2e failures); the same mechanism explains the "removes a fact" flake (the re-open re-adopted the stale boot-time source). A push now also cancels any pending user reparse for overwritten text and clears a stale `aria-invalid` (a pushed value is model truth); user input (typing, Tab) still drives parse+adopt. Proven in a `--cpus=1` cypress/included container where the failures reproduced 3/4 pre-fix: post-fix editor.cy.js 10×/10× green, full CI shard 3× green, vitest 1890/1890 (2 new regression tests pin display-only pushes), tsc clean.

- release: package version 0.7.0 → 0.7.1 (package.json + lockfile root; `specVersion` stays "0.7" — bump WITH the spec, not with releases) so the editor cutover publishes a NEW immutable snapshot `/semtext/v0.7.1/` — v0.7.0 is already published and its alias URLs must keep resolving today's bytes; doc/header references updated (stamp-version, build-standalone, build-deploy.md). dist stamps dist/v0.7.1 + version.json {0.7.1, 0.7}.

- editor epic (epic.editor, §9 integration): the SemText editor ships — shell + controller + insert/dnd/io + descriptors behind a lazy edit-hook (core pays a 506-byte queue + one dynamic import; reader-path regression guard keeps the visualizer identical with no editor); demo editor page + cypress e2e walkthrough; build budgets: shell + editor bundles report-only (opt-in tools, uncapped per user decision — editor measured 276.6 KB), every reader budget stays a hard fail (semtext.js 133.9/144 KB, npl.js 49.7/52 KB, agent 20.5/24 KB); vitest 1890/1890 (documented extension-manifest artifact failure only), tsc clean, cypress 403/403 e2e; aria-live announce + modal focus-restore hardening; live-capture comment stripping completed for CodeQL (— → develop (#23), → stage (#24/#27/#29), CodeQL fixes (#26/#28)); → main (#25), back-merge (#33).
- release: align the bundle version with the spec draft — package version 0.1.0 → 0.7.0 (package.json + lockfile root), matching the spec/conventions.md "DRAFT v0.7" marker so published URLs become /semtext/v0.7.0/ (v0.1.0 stays as an old immutable path); package.json `specVersion` "0.6" → "0.7" (labels the demo pages' `spec-version` markers and version.json) and spec/schema/semtext.schema.json's `x-semtext.specVersion` + derived-from note bumped 0.6 → 0.7 to match the conventions header; doc references updated (docs/arch/build-deploy.md, stamp-version/build-standalone headers). Plugin manifests and helm Chart.yaml deliberately untouched (independent component versions / release-automation territory). dist stamps dist/v0.7.0 + version.json {0.7.0, 0.7} — vitest 1260/1260, tsc clean, build:strict budgets green. — → develop (#19), → stage (#20), → main (#21), back-merge (#22).
- build: versioned asset snapshots (feature/asset-versioning) — `npm run build` (and `build:strict`) now end with `scripts/stamp-version.mjs`, which copies the runtime set verbatim (five IIFE bundles, both lazy loaders + manifests + chunk dirs, `semtext.css`, `themes/`) into `dist/v<package-version>/` and writes `dist/version.json` (`{version, specVersion, epoch, files}`) for consumers; bundle bytes are never rewritten and the unversioned `dist/` root is untouched (package `exports`, Dockerfile, cypress all keep working). semtext.dev's sync reads the stamp to publish immutable `/semtext/v<semver>/` URLs. Supersedes the `?v=`-query approach of PR #2 (closed, superseded — with versioned directories the lazy loaders already resolve their chunks inside the pinned snapshot via `import.meta.url`, no loader changes needed). — → develop (#15), → stage (#16), → main (#17), back-merge (#18).

## 2026-10-14

- shell-v2 round 2.1 (fix/shell-r2.1): the landing's `start-script="/demo/…"` site-path shells never played — the path parsed inline as a one-comment script; `looksLikeScriptPath` now routes path values through a fetch and the fetched body plays as demo-format (defensive URL resolution for non-http bases, no re-attach after disconnect, failed fetch leaves the static transcript); canvas-mode layout fixed — the r2 sheet hid a `.sem-term-transcript` class nothing renders so the DOM transcript stayed in flow (rows scrolled under the titlebar, and with a flex frame the surface squeezed to 0); the transcript hides by its real `.sem-shell-transcript` class and canvas mode lays out top-down (element 24rem default, frame border-box flex column, surface flex:1) so the first metrics measure reads the real box; §8.5 context menu styled for the first time (body-appended popover never matched the descendant selectors); build ships `web/demo/scripts/**` verbatim; e2e `sem-shell-start-script.cy.js` (fetch-below-fold plays, .nojs twin, canvas-in-frame geometry); vitest 1260/1260, tsc clean, budgets: shell 238.1/256 KB — → develop (#11), → stage (#12), → main (#13), back-merge main → develop (#14). build-push green this round (REGISTRY_* fix held); bump-chart bf4a5ba = sha-c7c66fb.

- shell-v2 round 2 (epic.shell-v2, CORE-V2 §4–§12): screen model + ANSI feed + line discipline + AppRunner (core-screen), keys/chords/mouse/paste/hidden-input (input), canvas paint pipeline + DOM a11y mirror (canvas), OSC titles + tab model + window-chrome strip (osc-tabs), `sem-scroll` virtual scrollbar (scroll), §8.5 context menu + `renderer` view preference (dom-menu), bat full-screen pager app (bat), `semtext tui` app port with colour TUI (tui), full integration on `sem-terminal` (paint path, menu host, tab/title chrome, bat registration, alt-screen demo transcript); release leg folded the lane CSS into the vocabulary, flipped InputModel.attach onto the paint surface + data-paint through the view delegate, added the §8.5 context-menu e2e (12/12) and merged develop (docs-overhaul #3–#6) — vitest 1255/1255, tsc clean, budgets: semtext.js 132.7/144 KB, shell 237.2/256 KB, npl.js 49.0/52 KB, fallback 13.0/64 KB — → develop (#7), → stage (#8), → main (#9), back-merge main → develop (#10). build-push on main still red: docker login ops.noizu.com unauthorized despite the new REGISTRY_* secrets (lead handling).

- fix: e2e release-blockers — extraction ignores runtime-minted view ids
  (`data-sem-minted-id`) so JS-on records equal the JS-off baseline; the
  source-fence dedent skips sentinel placeholder lines (flush-left pre
  content keeps its authored fence); the table filter gains
  scroll-margin-top so focus-scroll clears the pinned reader bar; the
  sem-table spec drives the filter through its real input handler
  (cypress actionability misjudges the sticky chrome); conventions.html
  resynced to the normative conventions.md (table rows, heading ids, one
  escaped class-form snippet) — → stage (#4), → main (#5); deploy blocked
  (registry secrets missing on the-robot-lives repo; see release report).
- s3 backend: self-hosted oidc sign-in (authorization-code + PKCE, STS
  AssumeRoleWithWebIdentity), SigV4 request signing in-browser, temporary
  session store (sessionStorage by default) with silent pre-expiry
  refresh, `mount --logout`, static credential flags refused. Vectors:
  the AWS SigV4 doc example reproduced byte-for-byte; oidc suites cover
  discovery/exchange/refresh/store/postMessage over stubbed fetch.

Dated work log — newest first, one line per landed change.

## 2026-10-14

- feat(shell): epoch-1 shell lane — vfs mutations (`mkdir -p`, `rm -r/-f`, `rmdir`, `cp`, copy/rename as copy+rm on the wire), pure Tab-completion engine `src/terminal/complete.ts` (commands/paths/`~`/quoting, per-command hooks), storage backends `src/terminal/backends/` (local-storage with pre-boot payload peek so a reload restores the user's tree, s3 public/presign/signer, https-only, no credentials in URLs, capped hydration) with write-through flush errors surfaced once via `storageErrors`/`onError`; sem-terminal gains the ANSI hook (streaming `AnsiStateMachine` + `ansiSpans`, reset on clear/Ctrl+L) and `PLUGINS.md` gains the Tab-completion and storage-backend contracts. Cards plugin demo paths unified on `/demo/` (plugin, manifest, files, tests) so the landing start-script's `render-card demo/render-demo.card` resolves. Build: `sem:inline shell` marker (scripts/build-standalone.mjs) — shell/shell-storage/script demo pages were inlining the reader bundle (no upgrade at all); e2e `sem-shell.cy.js` (11: prompt/pipes/redirects/mkdir/cp/127, Tab, history, Escape takeover, storage reload+reset, no-JS transcript, s3 via cy.intercept) and the script-autostart Escape step (readonly inputs refuse cy.type; dispatch instead) both green.


- spec!: the class form of `<incorrect-statement>` is the unprefixed `.incorrect-statement` (user decision, v0.7) — it matches the tag name exactly, superseding the `.sem-incorrect-statement` alias noted in the entry below; conventions Appendix A gains the explicit exception (and §2 names it), schema `classAliases`, extraction, vocabulary CSS selectors, demos, site page, viewer sample, unit fixture and e2e expectations updated; sem-facts schema example alias line updated in place (file carries concurrent edits, not committed here); elements.json sem-facts objects regenerated.

- spec!: rename `sem-distractor` to `incorrect-statement` (breaking, no backward-compatible alias) — v0.7 conventions note; child tag of `sem-fact` is now unprefixed like `statement`/`conclusion`, class alias `.sem-incorrect-statement` (Appendix A rule: bare child parts map to `.sem-<part>`, per the `<highlight>` precedent), extraction field `distractors` → `incorrectStatements` on the `sem-fact` record, schema `semtext.schema.json` element key + `sem-fact.children` updated, no-JS label content `"distractor · "` → `"incorrect statement · "`, selector helper call sites move `sel('distractor')` → `part('incorrect-statement')`; demos, site page, viewer sample, terminal plugin demo, e2e/unit tests, fixtures, PROJ-SCHEMA, PRD, ROADMAP updated; elements.json regenerated. Quiz-decoy prose keeps the concept word "distractor" where it names the quiz role, not the element.

## 2026-10-13

- fix(data): harden src/data/table.ts against CodeQL js/polynomial-redos (#53 release gate) — the delimiter-row check now splits cells instead of the nested-`\s*` DELIM regex (super-linear backtracking on uncontrolled page tables), and trailing-whitespace strip uses `trimEnd()`; behaviour verified identical on GFM edge cases, suite 692/692.
- feat(integration): land the npl-preview integration branch — merges feat/lit-provider-picker, feat/lit-quota-meter, feat/data-viz-phase6, feat/viewer-m2, feat/elements-reference, feat/semtext-prompt, feat/semtext-cli-tui, feat/dataviz-reference, feat/element-descriptions, feat/lazy-opt-in (lit-sem-chat, semtext-lazy, js-shell, cli-harden, theme-contrast already contained). Wiring fixes: extension vendor artifacts now built by `npm run build`; data-visualizer demo marker `reading`→`bundle`; body paint on html-carried theme mounts (colour-mode e2e contract); viewer-strip fixture stops fetching stylesheets; semtext.js budget 96→126 KB for the data-viz tiers; null-key guard in src/data/yaml.ts for tsc; Dockerfile ships the namespace/lazy/CLI dist artifacts; symlink-cycle guard in semtext-agent realpath. Branch `feat/npl-everything` (squash of integration/npl-preview).
- feat(data-visualizer): phase 6 — modal viewer + deep links (spec §10): the Expand control teleports a container's rendered children into a full-page `role="dialog"`/`aria-modal` panel (focus trap, `Esc` closes, children restore in order; `data-sem-modal-open` keeps the enhance idempotent while open); deep links in the `src/shared/state.ts` hash form — `#view=<name>&bucket=<source>`, `#dv=<id>&view=<name>`, `#dv=<id>&q=<encoded>` (DV-Q5), `&modal=1` reopens the modal when the link was minted there — applied on load by the enhance and, for late file/API sources, at render; the Copy-link chrome mints from live state (active view, edited query, modal) through `setParam` so foreign hash segments survive verbatim (`src/data/deeplink.ts`, `src/reading/data-modal.ts`). Demo ids `fleet-views` / `ops-combined`; print CSS hides the chrome. Size budgets raised deliberately: reading 55→61 KB (measured 59.5), Lit 85→91 KB (measured 89.7) — ROADMAP "Size budgets". Unit tier: 145/145 passing (`test/unit/data-deeplink.test.ts` adds 16); e2e 370/370 across 27 specs.
- feat(data-visualizer): phase 1 — `sem-data-visualizer` / `sem-data-source` (inline Markdown-table sources): column-schema inference (string/number/integer/boolean/date/null + nullable) exposed as `application/json` (`.sem-data-schema`), native-table render with per-column typed sort (`aria-sort` cycle, extraction-safe `data-sem-source-index` stamps), `data-views`/`data-view` parsing + default column selection (`hidden` keeps data in DOM), clear inline errors for non-table bodies and unbuilt formats. Design: `spec/data-visualizer.md` (phases 2-6 designed); schema defs in `spec/schema/semtext.schema.json`; vocabulary CSS `.sem-data-*`. Size budgets raised deliberately: reading 19.5→27 KB (measured 25.6), Lit 56→63 KB (measured 55.8) — ROADMAP "Size budgets". Unit tier: 72/72 passing (`test/unit/data-visualizer.test.ts`). Demo section in `web/demo/reading-lit.html` (#data-h) — `npm run build` needed before `npm run serve` shows it.
- feat(cli): workspace path guard for semtext-agent — `--out` / edit `--in-place` targets and the edit `--content-file` read must resolve inside the working directory (symlinks followed, real target checked, refused with exit 1); `xslt --out` now actually writes to the given path; `write --in-place` removed from the help (it never worked) and rejected with a usage error; vitest-detection fix so a missing xslt-processor falls back to xsltproc instead of erroring (#feat/cli-harden).
- feat(lit): `sem-quota-meter` — rolling-usage meter component (used/limit clamped to [0,limit], 75%/90% colour tiers via `--sem-quota-meter-*` tokens, optional `resets-at` relative line on a per-minute timer cleared at disconnect, `role="meter"` ARIA, no credential access). Unit spec `test/unit/quota-meter.test.ts` (11 tests). Bundle +2.4 KB raw / +0.7 KB gzip. Branch `feat/lit-quota-meter`.