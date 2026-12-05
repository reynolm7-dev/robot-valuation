# UI/UX audit, 5 December 2026

Every page and component on the site, scored from 1 (poor) to 5 (good) on eight criteria. Anything that scored 3 or lower was fixed in this pass. Scores are on a phone (390 px) and a desktop (1440 px), in the dark and light themes.

## How it was measured

- **Layout shift (CLS)** is measured in Chromium with a `layout-shift` observer. Each page is loaded from an empty cache, and the score is taken after the page settles. Google counts under 0.1 as good.
- **Accessibility** is checked with axe-core (WCAG 2.1 AA rules) on 30 page states.
- **Tap targets** are flagged when they are smaller than 44 × 44 px. **Small text** is flagged under 12 px.
- **Layout without JavaScript** is compared with the layout once JavaScript has run, to find space that scripts fill in later.

## The criteria

| Criterion | What a 5 looks like |
|---|---|
| Clarity | You can tell what the page is for, and what to do next, in five seconds |
| Hierarchy | The most important thing is the most visible, and headings run in order |
| Consistency | It uses the same words, components and brand rules as every other page |
| Accessibility | Usable by keyboard and screen reader, has enough contrast, and has no axe failures |
| Responsiveness | Works at phone width, with no sideways scroll and no squashed controls |
| Stability | Nothing jumps while the page loads (CLS under 0.05) |
| Feedback | Every action shows a state: loading, empty, done or error |
| Trust | Its claims are true, and it is clear what is an example and what is real |

## Page scores

Each score is shown as before → after. A bold "after" score means it was fixed in this pass.

| Page | Clarity | Hierarchy | Consistency | Access. | Respons. | Stability | Feedback | Trust |
|---|---|---|---|---|---|---|---|---|
| Robot page | 5 | 4 → **5** | 5 | 4 → **5** | 4 | 1 → **5** | 5 | 5 |
| Account | 4 | 4 | 4 | 5 | 4 → **5** | 1 → **5** | 4 | 5 |
| Checkout | 5 | 5 | 5 | 4 → **5** | 2 → **5** | 1 → **5** | 5 | 5 |
| Shop | 5 | 4 → **5** | 5 | 4 | 3 → **5** | 2 → **5** | 5 | 5 |
| Capabilities | 4 | 4 | 4 | 3 → **5** | 4 | 2 → **5** | 4 | 5 |
| Valuation desk | 4 | 5 | 5 | 2 → **5** | 4 | 3 → **5** | 5 | 5 |
| Home | 5 | 5 | 5 | 4 → **5** | 5 | 3 → **5** | 5 | 5 |
| Finance | 4 | 5 | 5 | 5 | 5 | 5 | 4 | 5 |
| Sell with us | 5 | 5 | 5 | 5 | 5 | 5 | 5 | 5 |
| Login | 5 | 4 → **5** | 5 | 4 → **5** | 5 | 5 | 5 | 5 |
| Privacy and terms | 5 | 5 | 5 | 3 → **5** | 5 | 5 | 5 | 5 |

## Every finding, ranked

Worst first. The rank is severity (how much it hurts a buyer or seller) times reach (how many pages and visits it touches).

| Rank | Finding | Where | Score | Fix | After |
|---|---|---|---|---|---|
| 1 | The page jumped down 65 px once the header was drawn by script, and everything moved under the reader's thumb | Every page except home | 1 | The space for the header is reserved in CSS before any script runs | 5 |
| 2 | The robot page jumped while the listing loaded (CLS 0.86 on a phone) | Robot page | 1 | The loading state holds a full screen of space | 5 |
| 3 | Checkout jumped twice: first the header, then the longer robot title (CLS 0.69 on a phone) | Checkout | 1 | Header space and two lines for the title are reserved | 5 |
| 4 | The account page jumped (CLS 0.47 on a phone) because of an empty intro, a margin that collapsed through the box, and a short loading box | Account | 1 | Intro and panel space reserved, and the margin fixed | 5 |
| 5 | Phone shop: the filters were open in the HTML, then closed by script, so the robots jumped up 450 px (CLS 0.39) | Shop | 2 | Filters start closed; script opens them only on wide screens, where they sit beside the robots | 5 |
| 6 | The headline wrapped to 3 lines in the fallback font and 2 in Barlow, so the hero jumped when the font arrived | Home, all headings | 2 | Fallback fonts now match Barlow's width (size-adjust 88% and 68%). Line widths are set in em, not ch. The font CSS is preloaded | 5 |
| 7 | Capabilities tables filled in after first paint, pushing the jobs table about (CLS 0.28) | Capabilities | 2 | The table renders at once from built-in data, and space is held until it does | 5 |
| 8 | Valuation desk: the spec row filled in late (CLS 0.16 on a phone) | Valuation desk | 3 | Spec row space reserved | 5 |
| 9 | Checkout checkboxes squashed to 13 px wide on phones | Checkout | 2 | Checkboxes no longer shrink | 5 |
| 10 | The comparables table scrolls sideways but couldn't be reached by keyboard (axe: serious) | Valuation desk | 2 | It is focusable and labelled "Comparables, scrolls sideways" | 5 |
| 11 | Footer column headings were h3 straight after the page's h1, so screen-reader heading navigation skipped a level | Robot page, login | 3 | Footer headings are h2 with the same look | 5 |
| 12 | Capabilities: the last column header was empty, so screen readers read nothing | Capabilities | 3 | It has a hidden label, "Links" | 5 |
| 13 | Capabilities: model images had the model name as alt text right next to the same name | Capabilities | 3 | Row images use empty alt text; full-size images keep theirs | 5 |
| 14 | Phone shop: the count of robots wrapped under the heading only once it was filled in | Shop | 3 | The heading and count always stack on phones, and the heading is left-aligned | 5 |
| 15 | Empty 56 px gap under the account intro | Account | 3 | The empty count takes no space | 5 |
| 16 | "Add your own prices" toggle was 20 px tall | Valuation desk | 3 | 44 px tall | 5 |
| 17 | "Include prices without a year" label was under 44 px tall | Valuation desk | 3 | 44 px tall | 5 |
| 18 | Comparables checkboxes were 18 px with no label to tap | Valuation desk | 3 | 24 px (WCAG 2.2 minimum) | 4 |
| 19 | "All robots in the shop" and "All resources" links were 20 px tall | Home | 3 | Tap area extended 12 px above and below without moving the layout | 5 |
| 20 | Privacy and terms header links were 15 px tall | Privacy, terms | 3 | 44 px tall | 5 |
| 21 | Photo credit and manufacturer-image credit text was 11 px | Home, checkout | 3 | 12 px | 4 |
| 22 | Phone finance chart and desk chart move slightly as they draw (CLS 0.03) | Finance, valuation | 4 | Left as is: under the 0.05 bar | 4 |
| 23 | Shop "Health Check passed only" checkbox is 18 px | Shop | 4 | Left as is: the whole 44 px label is the target | 4 |
| 24 | Checkout titles for unlisted models run to 3 lines on phones ("Request: Universal Robots UR5e (now UR7e)") | Checkout | 4 | Left as is: it reads clearly, and the reserve covers 2 of the 3 lines | 4 |

## Layout shift, before and after

| Page | Phone before | Phone after | Desktop before | Desktop after |
|---|---|---|---|---|
| Robot page | 0.858 | 0.016 | not measured | 0.006 |
| Checkout | 0.690 | 0.000 | not measured | 0.000 |
| Account | 0.472 | 0.021 | 0.211 | 0.002 |
| Shop | 0.391 | 0.006 | 0.321 | 0.004 |
| Capabilities | 0.035 | 0.001 | 0.282 | 0.005 |
| Valuation desk | 0.156 | 0.031 | 0.105 | 0.029 |
| Finance | 0.145 | 0.001 | 0.032 | 0.032 |
| Home | 0.052 | 0.028 | 0.097 | 0.006 |

## Accessibility, before and after

axe-core across 30 page states: desktop in the dark and light themes, and phone in the dark theme. The browser's own 404 page from the test server is excluded; the site's real 404 page passed.

| Rule | Impact | Before | After |
|---|---|---|---|
| scrollable-region-focusable | serious | 1 | 0 |
| heading-order | moderate | 9 | 0 |
| empty-table-header | minor | 2 | 0 |
| image-redundant-alt | minor | 3 | 0 |

## Still open

- Comparables checkboxes are 24 px, which meets WCAG 2.2 AA but not the 44 px the rest of the site uses. Making the whole row the tap target would get it to 5.
- On the live site the phone home page measures 0.03 to 0.09, depending on how fast the fonts arrive. That is still under 0.1, but the hero can move by up to 40 px when Barlow replaces the fallback font. Self-hosting the fonts would remove that.
- The finance chart draws after load. It could render as static SVG at build time.

# Desktop pass, 5 December 2026

The same matrix, scored from a computer: laptop and monitor widths of 1024, 1280, 1440, 1920 and 2560 px, using a mouse and keyboard.

## What was measured

- **Width:** no sideways scroll at any width. Content is held to a 1180 px column, centred, at every width up to 2560 px.
- **Line length:** text blocks over about 88 characters a line are flagged. Long lines are hard to track back to the next line.
- **Keyboard:** Tab through the first 60 controls on every page. Each must show a focus ring and end up on screen, not under the sticky header or the bottom bar.
- **Mouse:** every clickable thing shows the hand cursor, and lists and tables react on hover.
- **First screen:** what a laptop (1024 × 768) and a monitor (1440 × 900) show before any scrolling.

## Page scores, on a computer

Each score is shown as before → after. A bold "after" score means it was fixed in this pass.

| Page | Clarity | Hierarchy | Consistency | Keyboard | Mouse | Use of width | First screen | Trust |
|---|---|---|---|---|---|---|---|---|
| Home | 5 | 5 | 5 | 3 → **5** | 5 | 5 | 5 | 5 |
| Shop | 5 | 5 | 5 | 3 → **5** | 4 → **5** | 5 | 3 → **4** | 5 |
| Robot page | 5 | 5 | 5 | 5 | 5 | 5 | 5 | 5 |
| Checkout | 5 | 3 → **5** | 5 | 5 | 5 | 4 → **5** | 3 → **5** | 5 |
| Valuation desk | 4 | 5 | 5 | 5 | 3 → **5** | 3 → **5** | 4 | 5 |
| Capabilities | 4 | 4 | 4 → **5** | 5 | 3 → **5** | 3 → **5** | 4 | 5 |
| Finance, sell, lenders, guides | 5 | 5 | 5 | 5 | 4 → **5** | 4 → **5** | 5 | 5 |
| Resources | 5 | 5 | 5 | 5 | 5 | 4 | 5 | 5 |
| Account | 4 | 4 | 4 | 5 | 5 | 3 | 5 | 5 |
| Login, privacy, terms | 5 | 5 | 4 | 5 | 5 | 5 | 5 | 5 |

## Every desktop finding, ranked

| Rank | Finding | Where | Score | Fix | After |
|---|---|---|---|---|---|
| 1 | On pages with the bottom "describe a job" bar, a field reached with Tab scrolled to the bottom edge, under the bar | Home, shop and every page with the bar | 2 | The page keeps 96 px clear above the bar when it scrolls to a focused field | 5 |
| 2 | Checkout title was held at two lines' height, leaving a blank band under one-line titles | Checkout | 3 | 56 px title on desktop, which fits even the longest request on one line, with one line's height held | 5 |
| 3 | On a laptop the robots for sale started low, because the example jobs filled two or three rows | Shop | 3 | Two examples at 1024 to 1279 px and three from 1280 px, on one row; phones still see all six. The first robot is 40 px higher | 4 |
| 4 | Report notes and footnotes ran to 120 to 164 characters a line | Valuation desk, capabilities | 3 | Notes and small print are held to 80 characters a line | 5 |
| 5 | Rows in the wide capabilities and comparables tables gave no hover cue, so it was easy to lose your row | Capabilities, valuation desk | 3 | The row under the mouse is shaded | 5 |
| 6 | "Source one" and "1 in stock" wrapped onto two lines in the capabilities table | Capabilities | 3 | They stay on one line | 5 |
| 7 | Dropdowns, toggles and checkbox labels showed the arrow cursor, not the hand | Valuation desk, capabilities, finance, sell, lenders, shop | 3 | Hand cursor on all of them | 5 |
| 8 | The model count wasn't flush with the right edge like the shop's count | Capabilities | 4 | Right-aligned | 5 |
| 9 | The account page uses half the width at 1440 px and above | Account | 3 | Left as is: it is a holding page until accounts open, and a 640 px column reads well | 3 |
| 10 | The tool tiles on Resources have a tall empty area above each title | Resources | 4 | Left as is: it gives the three tools room and matches the guide rows below | 4 |
| 11 | The 404 page has no site header | 404 | 4 | Left as is: it links to home and the shop, and works from any folder depth | 4 |

## Already good on desktop

These were checked and needed no change:
- The robot's buy box, the checkout summary, the shop filters and the "On this page" lists all stay in view while you scroll.
- The photo gallery works with the arrow keys.
- The model picker on the valuation desk works with the arrow keys, Enter and Escape.
- Every control shows a visible focus ring.
- Pages never scroll sideways, from 1024 to 2560 px.
- Layout shift stays under 0.035 on every page.
- axe still reports no issues.
