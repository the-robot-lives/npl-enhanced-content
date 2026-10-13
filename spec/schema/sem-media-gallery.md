# Schema — `sem-media-gallery`

Interactive media grid with lightbox (agent-kit demo stub,
`src/lit/sem-media-gallery.ts`). Data-driven from an `items` JSON
attribute. BDD source of truth for
`test/unit/sem-media-gallery.test.ts`. Changes here precede spec changes
precede code.

## Authoring form

```html
<sem-media-gallery items='[{"src":"/img/a.png","caption":"A","mime":"image/png"}]'></sem-media-gallery>
```

- `items`: string (JSON array of `{src, caption, mime}`) — the media to
  render.
- `id`, `kind`, `tags` per the global attribute catalog.

## Rendered form

- Enhanced: shadow DOM with no `<slot>` — once upgraded, the light DOM
  stops rendering naturally (no explicit hide mechanism needed); grid of
  thumbnails opening a lightbox navigated with ArrowLeft / ArrowRight and
  closed with Escape.
- JS-off: server-rendered light-DOM `<img>` children are visible while
  the element is undefined.

## Events

- Listens (does not emit) for the bubbling `sem-media-added` event —
  fired by `sem-upload-drop` — to append new items.
