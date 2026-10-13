# Schema — `sem-upload-drop`

Drag-and-drop / file-picker upload with simulated progress (agent-kit demo
stub, `src/lit/sem-upload-drop.ts`). Accepts files, validates type and
size, then runs a three-step simulated progress (presign, upload,
register) and emits `sem-media-added` with the result. BDD source of
truth for `test/unit/sem-upload-drop.test.ts`. Changes here precede spec
changes precede code.

## Authoring form

```html
<sem-upload-drop accept="image/png,image/jpeg" max-bytes="5242880"></sem-upload-drop>
```

- `accept`: string — comma-separated MIME types (e.g.
  `image/png,image/jpeg`) the drop/file-picker validates against.
- `max-bytes`: number — maximum file size in bytes. (The explicit
  attribute name matters: Lit lowercases property names but never dashes
  them — without it the element would observe `maxbytes`.)
- `id`, `kind`, `tags` per the global attribute catalog.

## Rendered form

- Enhanced: shadow DOM drop zone with the three-step progress readout;
  hidden until defined via `:host(:not(:defined))`.
- JS-off: nothing is authored for this element — it renders nothing until
  upgraded.

## Events

- `sem-media-added`: bubbles; `detail`: `{ src, caption, mime }` — the
  registered upload; `sem-media-gallery` listens for it to append the
  item.
