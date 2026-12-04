# Notes for agents

## UI

- Avoid horizontal scrolling. A sideways trackpad swipe over content that
  scrolls horizontally can trigger the browser's history back/forward
  gesture instead, navigating away by accident. Lay content out to fit the
  width (wrap, stack, or switch layout at a breakpoint) rather than adding
  `overflow-x: auto`.
