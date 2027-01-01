# Routines

`#/rules` lists them (`rulesPage` in `app-pages.js`). One opens as a drawing: `site/app/routine-page.js`, check `tools/checks/pages/routines.cjs`. The rules themselves are `monitor/automations.mjs`.

- The code says "rule", the pages say "routine". The shape saved did not change with the drawing: `supabase/rules.sql` reads the same one.
- A routine is one trigger, its conditions, and up to five actions side by side. The drawing shows no more than that shape can hold: no loops, branches or waits. Those need the engine and the SQL first.
- A card's words come from `describeRule()`, taken apart, so the card, the list and the dry run cannot disagree.
- The counts on the cards are a replay (`fireRules`) without the conditions, then with them.
- A new trigger takes off what it cannot hold (chat, work order and email need a check) and says so.
- The lines are borders on pseudo-elements. Under 620px of drawing they run top to bottom, by a container query, not by the screen's width.
- What is being changed is `state.ruleDraft`; Cancel clears it.
