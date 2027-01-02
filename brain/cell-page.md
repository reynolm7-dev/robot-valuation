# The cell page

`#/cell` (`site/app/cell-page.js`) draws one cell, a robot and the machine it works at, as the page itself. It is the first page of Site,
so the Site workspace opens on it. What belongs where is in `monitor/cell.mjs`, with tests; the pictures come from `tools/floor-art/cells.py`.

- **Every reading has a place.** `partOf` says which part a check is about. A longer cycle shows at the machine the robot tends, and on
  the whole robot where there is none. A new check needs a line there, or it lands on "Whole robot".
- **A part nobody reads says so** ("Not read"), with what would make it readable. Never a figure for it.
- **Vermilion is Act now only, on this page more strictly than elsewhere:** Watch is in ink, told by its shape and its word.
- **Profit here is the saving of `costs()`**, and the bars use the same arithmetic by the hour (`profitOf`), so they add up to the
  figure on the left. "Profit at risk" is a stopped shift by that arithmetic. Output at risk is a different and much larger sum
  (parts times their value): it stands beside it under its own name, and the two must not be mixed.
- **A machine has no profit**, because Halberd has no price for it. Its bars show running time.
- **The approval shows before it is saved.** `runStep` and `takeOn` take `sure`, called when the question is answered and the saving
  starts. A save that fails draws the card as it was.
- `frameSections` in `app.js` wraps every `h2` of a page in a window. `.clpage` is on its list of exceptions.

See [[floor-pictures]], [[next-step]], [[app-css-traps]], [[workspaces]].
