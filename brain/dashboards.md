# Dashboards and reports

`#/dashboards`: your dashboard and measures, the reports to print, and products and lines compared. Code:
`monitor/reports.mjs`, `monitor/measures.mjs`, `site/app/dashboards-page.js`; check `tools/checks/pages/dashboards.cjs`.

- The pilot report (`#/dashboards/pilot`) is written from the hours and the findings record only, so it works on a real
  site with nothing kept and nothing typed. It is linked from the trial scorecard and from Reports.
- A trial is the first 28 days from the first reading. The demo, and a site whose oldest held reading is 38 days old or
  more (the app loads 42), show the last 28 days, say from when they count, and keep older answered findings.
- A real site's "now" is today. No reading is never 0: say there are none. Stop events are held 14 days (40 at most), so
  older stops are reported as not checked for a shared sign.
- The four worth figures stay apart. Estimated losses of two findings on one robot can overlap, and the report says so.
- Printed pages are standalone HTML shown in a frame: black on white, table heads repeat, rows and findings don't split.
  Small-screen rules in them are `screen and`, or paper gets the phone layout.
- A measure is one total, one operation and another total, from lists (`measures.mjs`). Nothing typed is run. Shares and
  averages can be shown but not worked on; only like totals are subtracted or shared.
- Dashboards and measures are records (`dashboard`, `measure-def`); a real site without the records table doesn't show
  those tabs.
- The weekly note is text to copy. Halberd sends nothing.
