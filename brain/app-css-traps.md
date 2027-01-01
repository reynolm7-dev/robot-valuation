# Traps in the app's stylesheet

Things that have gone wrong in `site/app/app.css` more than once.

- **An svg takes the full width.** The base rule is `svg { width: 100%; height: auto }`, which beats `width` and `height`
  attributes. Inside `.tline` there is a 640px minimum as well. A small mark needs a width, a height and `min-width: 0` of
  its own.
- **`min-width` on `td input` also hits tick boxes.** In Settings it laid the working days over each other, so a tap on
  Monday changed Tuesday. Leave tick boxes out (`:not([type="checkbox"])`). `tools/checks/sweep.cjs` checks each one.
- **A grid row for the wide layout still holds on a phone** if its rule stands after the phone rule or weighs more. The
  Overview's details panel was squeezed to nothing that way. Put a wide-only layout inside `@media (min-width: …)`.
- **Check that a class name is free** before using it: `.spark` meant two things, and one squeezed the other.
- **A phone's window grows to fit a page that is too wide**, so `scrollWidth <= innerWidth` always passes there. Compare
  with the size the test asked for (`page.viewportSize()`).
- **Hidden headings widen the page** when they sit in a scrolling table: the wrapper must be `position: relative`.
- **Base `button` centres its content.** A button drawn as a list row needs `justify-content: flex-start`.
- **`:is()` weighs as much as its heaviest entry.** Use `:where()` for lists of exceptions.
- **The `font:` shorthand resets `font-variant-numeric`.** Set the lining figures after it.
- Table headings on phones (`table.stack-sm`) are written by `headTables()` in `app.js` from the table's own head: don't
  add `data-label` by hand.
- `[hidden]` is `display: none !important` in `app.css`. A rule that shows a hidden thing needs `!important` too, or it does nothing and nobody is told: the demo's bar pushed the page down 45 px that way, and the layout shift check only caught it on some runs.
