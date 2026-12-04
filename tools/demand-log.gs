/**
 * Assay demand log: receives one row per task-finder search, request and selling enquiry from the website
 * (site/assets/backend.js, B.log) and adds it to the "Site log" tab of the demand-log Google Sheet.
 *
 * Set up (free, about 5 minutes):
 *  1. Open the sheet "Assay: contacts and demand log". Extensions > Apps Script.
 *  2. Replace the code with this file and save.
 *  3. Deploy > New deployment > type "Web app". Execute as: Me. Who has access: Anyone. Deploy, and allow access.
 *  4. Copy the web app URL (ends in /exec) into logEndpoint in site/assets/config.js, then push.
 *  To change the code later: Deploy > Manage deployments > edit > Version: New version (the URL stays the same).
 *
 * The URL is public, like any form. It can only add rows, it caps text length, refuses unknown kinds,
 * neutralises spreadsheet formulas and stops at MAX_PER_DAY rows a day, so a flood can't fill the sheet.
 */
const SHEET = "Site log";
const MAX_PER_DAY = 2000;
const KINDS = ["search", "order", "request", "want", "notify", "sell"];
const COLS = ["time", "kind", "page", "description", "task", "loadKg", "reachMm", "safety", "budget", "top", "inStock", "fits",
              "ref", "model", "listing", "payment", "country", "when", "year", "qty"];

function doPost(e) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) return reply("busy");
  try {
    const d = JSON.parse((e && e.postData && e.postData.contents) || "{}");
    if (KINDS.indexOf(d.kind) < 0) return reply("ignored");
    const props = PropertiesService.getScriptProperties();
    const today = Utilities.formatDate(new Date(), "Europe/Dublin", "yyyy-MM-dd");
    const count = props.getProperty("day") === today ? Number(props.getProperty("count") || 0) : 0;
    if (count >= MAX_PER_DAY) return reply("limit");
    props.setProperties({ day: today, count: String(count + 1) });

    const ss = SpreadsheetApp.getActiveSpreadsheet();
    let sh = ss.getSheetByName(SHEET);
    if (!sh) { sh = ss.insertSheet(SHEET); sh.appendRow(COLS); sh.setFrozenRows(1); }
    sh.appendRow(COLS.map(c => c === "time" ? new Date() : clean(d[c])));
    return reply("ok");
  } catch (err) {
    return reply("error");
  } finally {
    lock.releaseLock();
  }
}

// A quick check in the browser: opening the URL should show "Assay demand log is running".
function doGet() { return reply("Assay demand log is running"); }

function clean(v) {
  if (v === undefined || v === null) return "";
  if (typeof v === "number") return isFinite(v) ? v : "";
  let s = String(v).slice(0, 500)
    .replace(/[^\s@<>()]+@[^\s@<>()]+\.[^\s@<>()]+/g, "[email]")
    .replace(/\+?\d[\d\s().\/-]{7,}\d/g, "[number]");
  if (/^[=+\-@]/.test(s)) s = "'" + s;   // never let a row become a formula
  return s;
}

function reply(text) { return ContentService.createTextOutput(text).setMimeType(ContentService.MimeType.TEXT); }
