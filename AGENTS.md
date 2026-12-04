# Notes for agents

## UI

- Avoid horizontal scrolling. A sideways trackpad swipe over content that
  scrolls horizontally can trigger the browser's history back/forward
  gesture instead, navigating away by accident. Lay content out to fit the
  width (wrap, stack, or switch layout at a breakpoint) rather than adding
  `overflow-x: auto`.
- Don't join inline items with a dot connector (`a · b · c`). Separate them
  with spacing (`gap`), grouping with wider gaps between groups, or with
  structure (a second line, a smaller or muted style). The `···` that marks
  collapsed lines in diffs is not a separator and stays.
