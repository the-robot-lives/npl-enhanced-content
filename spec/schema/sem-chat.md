# Schema — `sem-chat`

Endpoint-driven chat transcript + composer (Lit, light DOM) — the one
element in the bundle that speaks to a server. Two modes, one element:
endpoint mode POSTs to a proxy the page author controls (it holds no API
keys and sets no auth headers — the browser's ambient credentials are all
it ever sends, and nothing it sends or receives is persisted); fixture
mode renders rooms, messages, threads and reactions from a `fixtures`
source and makes no network request. Contract per the module header of
`src/lit/sem-chat.ts`; BDD source of truth for
`test/unit/sem-chat.test.ts`. Changes here precede spec changes precede
code.

## Authoring form

```html
<sem-chat endpoint="/api/chat" placeholder="Ask about this page…"></sem-chat>
```

- `endpoint`: string, default none — the POST target; without it (and
  without a `fixtures` source) a send surfaces the inline `role="alert"`
  error instead of a fetch. Read live at send time.
- `model`: string, optional, default none — passed through in the request
  body only when authored (an absent `model` sends no `model` key, so the
  server's default routing applies).
- `placeholder`: string — composer hint. Default `Type a message…`.
- `rooms`: string (JSON array `[{id, name}]`), default none — renders a
  room list beside the thread; clicking one selects it.
- `active-room`: string, optional — room id whose thread is shown;
  defaults to the first room. Switching rooms swaps the thread (reflects).
- `thread-depth`: number, optional — replies nest under their parent up
  to this depth; deeper replies render clamped. Default `2`.
- `reactions`: string (JSON map `{ "<message-id>": { "<emoji>": count } }`),
  default none — seeds the reaction pills; clicking a pill toggles it
  locally (count moves and `aria-pressed` flips).
- `fixtures`: string, default none — fixture source: a same-origin path to
  fetch, an inline JSON string, or an inline JSON script child (a
  `script` element typed `application/json`). Supplies `{ rooms, messages }`
  shaped like the real chat API. While set, the element never fetches
  `endpoint`.
- `id`, `kind`, `tags` per the global attribute catalog.

## Rendered form

- Enhanced: Lit light-DOM transcript (`role="log"`, `aria-live="polite"`),
  labelled composer (Enter sends, Shift+Enter inserts a newline), room
  list as a labelled tablist; generated chrome uses `.sem-chat-*` classes
  (`.sem-chat-rooms`, `.sem-chat-log`, `.sem-chat-msg`,
  `.sem-chat-content`, `.sem-chat-send`).
- JS-off: the transcript is authored markup — `<div class="sem-chat-msg"
  data-role data-room data-parent>` children with a `.sem-chat-content`
  span. The active room's messages render as plain prose; the enhancer
  keeps those nodes (it never fabricates the fallback from JSON),
  annotating depth and hiding non-active rooms.

## Events

- `sem-chat-message`: bubbles + composed; `detail`: `{ role, content }` —
  fires for each completed message: the user's on send, the assistant's
  once the reply has fully arrived.
- `sem-chat-reaction`: bubbles + composed — fires on each reaction toggle.

## Wire contract (endpoint mode)

- POST `{ model?, messages: [{role, content}, …] }` as JSON. The reply
  streams when the response body is a stream and is not
  `application/json` (each chunk is decoded text appended as it arrives);
  a JSON body is read as a plain `{ content }` object. Errors — network
  failures and non-2xx replies — render inline as a `role="alert"`
  message and the composer is re-enabled.
