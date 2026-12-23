# Halberd design direction

Stage 5 of the design discovery, December 2026. This direction is for approval. No code changes follow from it until it is approved and an implementation plan is agreed.

The interactive version, with the four concept screens at full size, is kept as a private artifact. The screens are also in this folder:
[live](img/25-direction-live.svg), [Money lens](img/25-direction-money.svg), [planning](img/25-direction-plan.svg) and [robot workspace](img/25-direction-robot.svg). All robot names, temperatures and costs in them are sample data.

## The direction in one paragraph

Halberd opens on the live factory, painted as an isometric tempera floor. Problems appear where they happen, as an engineer's vermilion marks. Selecting one shows the evidence, Halberd's explanation and the actions without leaving the floor. Plans are drawn in lapis ink on parchment. Approvals create tasks for people; nothing commands a robot.

## Principles

- The factory is the interface; decisions are the entry points into action.
- The factory shows you what is happening. Halberd explains why, predicts what happens next and helps you decide what to do.
- Always present, rarely intrusive.
- Signature, not persona. (Changed on 22 December 2026: the assistant now has a name and a picture, George. See decision 10.)

Product principles:

- **Factory first.** The live plan takes most of the screen. Every other view is a lens on it or a room behind it.
- **Decisions visible.** Critical issues sit on their machine or robot.
- **Priority alongside.** A Needs you panel holds the three to five most important items, in the same order as the marks.
- **Act in context.** Evidence, explanation and actions open in place. Simple items are approved from the card.
- **Observed and inferred look different.** Measured facts are plain type. Inferred, predicted or recommended content is italic, with a thin rule and its basis ("Predicted, from 6 weeks of joint data"). Simulated content is dashed.
- **No invented motion.** Real sites send hourly summaries, not live positions. The floor is still and changes animate once.
- **Approval makes tasks for people.** Nothing commands a robot or changes a PLC. Direct control would need a separate, explicitly authorised and safety-validated control system.
- **Calm until it matters.** One vermilion element dominates at a time.

## The 15 agreed decisions

1. Factory first: the live plan fills most of the screen.
2. Decisions visible: critical issues are marks on their machines or robots.
3. Priority alongside: a compact panel with the 3 to 5 most important items.
4. Act in context: evidence, AI explanation and actions without navigating away.
5. Isometric floor: low cut-away walls, labels only on hover and on issues, robots as recognisable small solids, the selected area sharp while the rest recedes.
6. Card, then panel: hover or tap pins a card (approve if simple); Why grows it into a docked side panel joined by a line. Step into area is kept for area-wide problems.
7. Still floor plus timeline: changes animate once; the timeline replays the past and previews simulated plans (dashed).
8. Lenses plus rooms: Live, Money, Maintenance and Safety are lenses on the floor, each with a full view; Reports, Connections and Settings sit behind a small menu; a command bar reaches everything.
9. AI is always present, rarely intrusive: ambient, contextual and conversational levels. No permanent chat sidebar, no AI text everywhere, no recommendations without evidence, no auto-executing consequential actions.
10. Signature, not persona: no name, avatar or sparkle icon. **Reversed by the founder on 22 December 2026:** the assistant is George, a small robot arm in a stone niche at the foot of the menu, after Saint George. George opens when pressed and stays shut otherwise, so decision 9 still holds. There is still no sparkle icon. George answers from written rules on the site's own data, says what each line rests on, and only suggests.
11. Uccello tempera palette: dusty flat fields for the floor, full saturation for robot bodies and marks, robot types told apart by body colour.
12. The vermilion intervention: a mark, a fine red line to the consequence, hatching, and tonal emphasis. Attention is a gold annotation, warning a terracotta triangle with an ink edge, critical vermilion.
13. Robot workspace as Machine, then Day, then Record, with linked selection.
14. Drag, Try, Task on an editable floor, plus a fleet design workspace grown from the Factory Workspace.
15. Painting becomes drawing when planning, in under 0.5 s, with a live inset and Back to live.

## Visual identity

| Role | Colour |
|---|---|
| Ground | `#ead9d0` |
| Floor | `#d8aaa2` |
| Wall, lit and shade | `#b97a70`, `#a0655d` |
| Ink | `#3a2421` |
| Arms (ochre) | `#c79a3e` |
| Mobile robots (olive) | `#5e7a3c` |
| Humanoids (blue) | `#2f3f7a` |
| Machines (terracotta) | `#b5523b` |
| Attention (antique gold) | `#a8842f` |
| Critical (vermilion) | `#c8242b` |
| Parchment, for plans | `#f3ead6` |
| Lapis ink, for plans and machine drawings | `#243a86` |

Type: Cormorant Garamond 600 for area names, titles and large figures; Cormorant italic for Halberd's annotations; Source Sans 3 for measured facts, labels and controls.

Severity never relies on colour alone: attention is an annotation, warning a triangle, critical a diamond, each with an ink edge.

## Navigation

- **Horizon bar:** Halberd, site and shift, the four lenses, the command bar (Ask or jump, ⌘K) and a small menu for rooms.
- **Lenses:** Live, Money, Maintenance and Safety repaint the same floor. Each has a full view one step away.
- **Floor:** card on hover or tap, side panel on Why, Step into area for area-wide problems.
- **Needs you:** three to five items in the order of the marks.
- **Timeline:** the day so far, and a dashed preview of a simulated plan.
- **Rooms:** Reports, Conversations, Connections, Routines, Settings.
- **Workspaces:** robot workspace and fleet design workspace, opened over the floor.

## Where today's pages go

| Today | New direction |
|---|---|
| Overview and Map | The floor home, Live lens |
| Fleet | Live lens full view; each robot opens its robot workspace |
| Tasks | Needs you, plus a Tasks full view |
| Production | Live lens, timeline and a Production full view |
| Maintenance | Maintenance lens and full view |
| Safety | Safety lens and full view |
| Financials | Money lens and full view |
| Intelligence | Ambient marks and annotations; the page is removed |
| Agent | Command bar, plus a Conversations room |
| Reports | Reports room |
| Connections, Routines, Settings | Setup rooms behind the small menu |
| Factory Workspace | Fleet design workspace, in the drawing look |

## Interaction principles

- Card, then panel; simple items approved on the card.
- Selection is tonal: the selected area stays sharp, the rest dims.
- Linked views: a joint shows its diagnostics, an event moves the timeline, an answer sits beside its evidence.
- Drag, Try, Task: drag changes a proposal; Try simulates capacity, utilisation and production against current; Make task sends it for review, approval and assignment and tracks it until the data confirms.
- Painting becomes drawing for planning; a live inset shows new critical faults.
- Everything reachable from the keyboard and the command bar.
- Undo for simulated changes; one clear confirmation for real tasks.
- Phone: Needs you first, floor below, card as a bottom sheet, no planning.

## Motion

| Change | Duration |
|---|---|
| Card appears | about 150 ms |
| Panel docks | 250 to 300 ms |
| Camera glides to an area | about 400 ms |
| Painting to drawing | under 500 ms |
| New fault mark | once, about 350 ms |

Under reduced motion every change is an instant crossfade. Small working cues change with the data, not on a timer.

## Artwork

- No paintings in the app. The app uses its own drawings, made in code.
- The public site may use the UK and France public-domain copies already saved in `docs/design-references/renaissance/`, with credits. Italian state holdings are linked, never copied.
- A drawing of a real maker's robot carries a no-affiliation note.

## Design system components

Horizon bar; lens switcher; floor renderer; three mark types and hatching; consequence line; pinned card and side panel; AI annotation (and its dashed simulated variant); Needs you list; timeline strip; robot drawing; day lane; proposal bar and Try result; live inset; command bar; task confirmation.

## Technology

| Need | Recommendation |
|---|---|
| Isometric floor | Own SVG renderer; canvas only past about 500 objects |
| Motion | Web Animations API (the content policy allows only the app's own scripts) |
| Icons | A few Lucide icons copied in as SVG |
| Charts | Keep the existing charts module |
| Maps and 3D | None needed for the home screen |
| Simulation | Keep the separate simulation layer from phase 5 |
| Performance | Home interactive within 1.5 s on a mid laptop; selection under 100 ms |

## Open decisions

| Decision | Proposal |
|---|---|
| Dark theme | Tempera at evening on a deep umber ground, or light only |
| Typography | Keep Cormorant and Source Sans; test the italic at small sizes |
| Phone | Needs you first; card as a bottom sheet; no planning |
| Motion timings | Tune on the built floor, then fix as tokens |
| Real customer layouts | Draw in the design workspace; until then generate from areas and robots |
| Robot drawings | One per robot type first; real models later with the no-affiliation note |
| Tempera contrast | Text always on a paper plate; every mark has an ink edge and a shape |
