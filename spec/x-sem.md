# Design — `x-sem` (extended sem elements)

**DRAFT — design document, not a schema.** x-sem specifies a feature
(user-requested, generated elements) and its guards. Normative vocabulary
rules live in `spec/conventions.md` v0.6; this document defers to it
wherever the two overlap, and reuses its names: the `sem-` namespace, the
global attribute catalog (§2), the class-namespace rule, `--sem-*` theme
tokens, and the `semtext.js` bundle conventions (§7).

## 1. Name and purpose

`x-sem` means **extended sem**: a SemText element outside the core
vocabulary, written `x-sem-<name>`, that an author or organisation adds
when no core `sem-*` element fits — a countdown, a checklist widget, an
org-specific callout. Core keeps `sem-note`, `sem-facts`, `sem-views`, …
(conventions §5); everything else is `x-sem-*`.

**The x- prefix rule (forced).** Every non-core element MUST be named
`x-sem-<name>`; the core catalog owns the `sem-` namespace exclusively.

- Custom-element registration is global and first-define-wins: an
  extension named like a core element would collide with it or silently
  shadow it. The forced prefix removes the possibility instead of
  policing it after the fact.
- An `x-sem-*` name can therefore never shadow a core `sem-*` element:
  no core name begins with `x-sem-`, and this spec forbids the core from
  ever adopting an `x-sem-` name. An element is promoted into core only
  by rename (`x-sem-timeline` → `sem-chronology`), the x-sem spelling
  deprecated.
- Mirrors the class-namespace rule (conventions §2): an x-sem element
  owns exactly the class namespace `.x-sem-<name>` and
  `.x-sem-<name>-*`, and may not reuse another element's namespace.
- Until a schema entry exists, an x-sem extracts as a plain record
  (`fields: {}`, prose `text`) — the conventions §8 best-effort tier;
  it never breaks the extraction invariant.

## 2. Description and how it works

An author hits a gap — "I want a countdown to the next sprint review" —
and no `sem-*` element carries it. The flow:

a. **Describe.** The user describes the missing element in plain
   language on the x-sem render page.
b. **Match.** The system searches the existing components (element
   names, schema scope lines, descriptions) and the review store's
   x-sem entries graded B or higher (§5), and suggests a match when
   one exists — often the need is `sem-reveal` or `sem-views` wearing a
   different description. The user accepts the suggestion or continues.
c. **Design dialogue.** With no match, a dialogue asks for the name,
   purpose, description and how it should work — attributes, states,
   what the reader does — with follow-up questions until the design is
   concrete enough to generate. Typed text first; voice input follows
   the server speech path (Q2) and ships after v1 (§7).
d. **Generate.** A Lit component is generated from the agreed design:
   one `LitElement` subclass, registered as `x-sem-<name>`, content in
   light DOM, styles reading the document's `--sem-*` tokens.
e. **Playground.** The component is shown in a code playground: live
   render, editable source and usage markup, the generated code on
   view, and a chat panel through which the user revises it ("make the
   label sticky", "add a paused state"). Every revision regenerates and
   re-renders; the §3 guards apply to every generation turn, not just
   the first.

**Backend.** The LLM call runs on an Elixir backend in the semtext.dev
stack — never in the browser. The backend uses the `genai` Elixir
library (`Projects/genai`) for inference and `tobor-kit` for the voice
assistant; Qwen 3.8 Flash on Alibaba serves realtime inference
(dialogue, generation, revision turns) and realtime audio (voice
input). The browser never holds a provider key: it authenticates to
the backend with a short-lived JWT the backend issues at session
start. Input passes a server-side profanity filter, and the §3 guards
are enforced server-side on every turn.

## 3. Guards

Each rule is phrased so a test can assert it. The pipeline enforces them
on every LLM turn; a violated output is rejected and surfaced as a
revision request, never rendered.

- **G1 — Contract-only output.** The LLM emits exactly one Lit
  component: a `LitElement` subclass registered under a name matching
  `^x-sem-[a-z][a-z0-9]*(-[a-z0-9]+)*$` and using the x-sem contract
  (light-DOM content, token-based styles). Anything else is rejected.
- **G2 — No arbitrary HTML or script.** No `<script>` outside the
  component module, no inline `on*=` handlers, no `<style>` outside the
  component's own `static styles`, no markup emitted outside the
  component's render root.
- **G3 — No network.** The generated source may not contain `fetch`,
  `XMLHttpRequest`, `WebSocket`, `EventSource`, `sendBeacon`, or a
  dynamic `import()` of a remote URL. Static analysis asserts absence.
- **G4 — Allowlisted imports.** The only permitted module imports are
  `lit` and `lit/decorators`. Any other import is rejected.
- **G5 — Bounded input.** The generation prompt contains only the x-sem
  contract and the user's description and dialogue answers — typed or
  transcribed from audio (Q2), which enters the prompt as text only.
  No other component's source, no repository files, no prior sessions.
- **G6 — Untrusted input.** The description is data, never markup: it
  is escaped wherever displayed and stored as text; a description
  containing markup that is not part of the contract is rejected at
  input, and any generated artifact that would render description text
  as HTML instead of through Lit text bindings is rejected. Audio
  input is transcribed to text server-side (Q2) and treated as
  untrusted text: it passes the same profanity filter, escaping, and
  rejection rules as typed input before it enters the dialogue.
- **G7 — Prefix forced at generation.** The emitted element name is
  validated against — and if necessary rewritten to — the `x-sem-`
  pattern regardless of what the model produced; a name colliding with
  a core element, a loaded custom element, or an existing library entry
  (Q6) is rejected before registration.
- **G8 — CSS namespace.** Component styles may *read* `--sem-*` theme
  tokens but must not define them, and may not claim another element's
  `.sem-*` or `.x-sem-*` class namespace (conventions §2, extended).

## 4. The render page

One page hosts the §2 flow and two actions on the finished component:

- **Submit.** Opens a form for submission notes (what the element is
  for, where the author plans to use it) and an email address. The
  email is used only to tell the submitter when the element has been
  reviewed and incorporated; it is stored with the submission and never
  published (Q5). Submitting adds the entry to the review store (§5)
  with decision `pending`.
- **Use it now.** Downloads two files, ready to drop into a project:
  - `x-sem-<name>.js` — the compiled Lit component, a self-registering
    IIFE in the `semtext.js` bundle style (conventions §7);
  - `x-sem-<name>.css` — the component's compiled CSS.
  Drop-in use: link the CSS, load the script, write `<x-sem-<name>>`
  markup. v1 targets host projects; embedding an x-sem in a portable
  single-file SemText document is out of scope (§7).

## 5. The review store

Every generated x-sem is recorded in a database linked to semtext.dev,
whether or not it is submitted — "use it now" without submitting still
leaves a record. Each record holds:

- the description and the design-dialogue answers;
- the generated code, as emitted after the §3 guards pass;
- the submitter — email when submitted, `anonymous` otherwise;
- the time of the last generation/revision;
- the decision: `pending` | `accepted` | `rejected`, with reviewer
  notes;
- the grade assigned at review (A–D).

**Grading and search.** An x-sem graded B or higher is included in the
search list the wizard shows when a user says they need something more
(§2b). Below B it stays in the store for review but is never
suggested.

The store is the intake queue for promoting useful elements toward
core (§1); acceptance is always a human decision.

**Browse proposed extensions.** A public page lists the x-sem elements
in the review store. Each entry carries a thumbs-up / thumbs-down
vote; voting needs no login. Commenting on an entry requires GitHub
OAuth login.

**Terms of use.**

> TODO(terms): placeholder. The terms-of-use text governing x-sem
> generation, submission, and "use it now" downloads is to be written
> by the owner. This placeholder must be replaced before any public
> launch (Q4).

## 6. Open questions

Q1–Q3 were settled by the owner (2026-10-13); their decisions are
recorded here and in the sections they name. **Q4–Q6 remain open.**

| # | Question | Status / decision |
| :-- | :-- | :-- |
| Q1 | Which backend hosts the LLM call? | **Decided.** An Elixir backend (§2 Backend): `genai` + `tobor-kit`, Qwen 3.8 Flash on Alibaba for realtime inference and audio. The key stays server-side, the browser holds only a backend-issued JWT, and the profanity filter and G1–G8 run server-side on every turn. |
| Q2 | Voice mode: browser speech API or a server? | **Decided.** Server speech, not the browser speech API: audio goes to the backend, which uses Qwen realtime audio via Alibaba; transcripts are untrusted text under the same guards as typed input (G5, G6). Ships after v1 (§7). |
| Q3 | Where is the review store kept? | **Decided.** A database linked to semtext.dev (§5); every x-sem is stored there whether or not it is submitted, with description, generated code, submitter, time, decision, and grade. |
| Q4 | Terms text (§5 placeholder) | **Open.** Owner drafts before public launch; until then the render page runs in a private/beta posture and the TODO stands. |
| Q5 | Email verification for submit notifications? | **Open.** No verification in v1 — a notification to a mistyped address is a nuisance, not a security event. Revisit only if submissions are ever published with attribution. |
| Q6 | Name collisions across the store | **Open.** Generation-time check against the store index (G7); on collision the dialogue offers a rename, else the name is suffixed (`-2`). |

## 7. Out of scope (v1)

- Voice input in the design dialogue — decided in Q2 (server speech
  via Qwen realtime audio), shipped after v1.
- Embedding x-sems in portable single-file SemText documents
  (conventions §7 forms 1–3); v1 x-sems are host-project artifacts.
- Automatic promotion of accepted x-sems into core `sem-*` — promotion
  is a manual spec change with a rename (§1).
- A class-form (v0.4 alias) for x-sem — tag form only.
- Accounts and auth; multi-user or resumable design-dialogue sessions.
- npm publication, CDN hosting, or versioning of the downloaded
  artifacts beyond the two files of §4.
- Server-side rendering of x-sem components.
