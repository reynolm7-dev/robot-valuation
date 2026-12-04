/**
 * Assay sheet script: one Google Apps Script web app, bound to the sheet "Assay: contacts and demand log", that
 *  - serves the published robots on the "Listings" tab to the website (GET ?listings=1), and
 *  - adds one anonymous row per task-finder search, request and selling enquiry to the "Site log" tab (POST), and
 *  - adds each robot offered on the "Sell a robot" form, with the seller's contact details, to the "Seller intake"
 *    tab, and emails you a copy you can reply to (POST, kind "intake").
 *
 * Set up (free, about 5 minutes):
 *  1. Open the sheet. Extensions > Apps Script.
 *  2. Replace the code with this file and save.
 *  3. Deploy > New deployment > type "Web app". Execute as: Me. Who has access: Anyone. Deploy, and allow access
 *     (Google asks to let the script edit this sheet and send email as you: the email is the copy of each intake).
 *  4. Copy the web app URL (ends in /exec) into sheetEndpoint in site/assets/config.js, then push.
 *  Opening the URL in a browser should show "Assay sheet is running".
 *  To change the code later: Deploy > Manage deployments > edit > Version: New version (the URL stays the same).
 *
 * The URL is public, like any form. It only reveals the public columns of rows ticked "Publish" (never the
 * "Private:" columns or any other tab), it can only add rows to the Site log and Seller intake, it caps text length,
 * refuses unknown kinds, neutralises spreadsheet formulas and stops at MAX_PER_DAY log rows and MAX_INTAKE_PER_DAY
 * intake rows a day.
 */
const LOG_SHEET = "Site log";
const LISTINGS_SHEET = "Listings";
const MAX_PER_DAY = 2000;
const INTAKE_SHEET = "Seller intake";
const MAX_INTAKE_PER_DAY = 50;
const INTAKE_COLS = ["Received", "Ref", "Status", "Make", "Model", "Year", "Hours", "How many", "Where", "Installed",
                     "Comes with", "Why for sale", "Asking price (EUR)", "Name", "Company", "Email", "Notes"];
const INTAKE_KEYS = [null, "ref", null, "make", "model", "year", "hours", "qty", "location", "installed",
                     "includes", "reason", "price", "name", "company", "email", "notes"];
const KINDS = ["search", "order", "request", "want", "notify", "sell"];
const LOG_COLS = ["time", "kind", "page", "description", "task", "loadKg", "reachMm", "safety", "budget", "top", "inStock", "fits",
                  "ref", "model", "listing", "payment", "country", "when", "year", "qty"];

// Listings tab: header text -> field name sent to the website. Columns not named here (such as the
// "Private: …" ones) are never sent.
const LISTING_FIELDS = {
  "ID": "id", "Catalogue model": "catalogId", "Make": "make", "Model": "model", "Kind": "category",
  "Year": "year", "Hours": "hours", "Location": "country", "Currency": "currency", "Price": "price",
  "Value low": "valueLow", "Value mid": "valueMid", "Value high": "valueHigh", "Confidence": "confidence",
  "Includes": "includes", "Source": "source", "Health Check": "healthStatus", "Health Check date": "healthDate",
  "Health Check items": "healthItems", "EU declaration": "euDeclaration", "Manuals": "manuals",
  "Safety backup": "safetyBackup", "Software and licences": "software", "Serial numbers": "serials",
  "Photos": "photos", "Notes": "notes"
};

function doGet(e) {
  if (e && e.parameter && e.parameter.listings) return json({ asOf: new Date().toISOString(), rows: publishedListings() });
  return reply("Assay sheet is running");
}

function publishedListings() {
  const cache = CacheService.getScriptCache(), hit = cache.get("listings");
  if (hit) return JSON.parse(hit);
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(LISTINGS_SHEET);
  if (!sh) return [];
  const values = sh.getDataRange().getValues();
  const head = values[0].map(h => String(h).trim());
  const pub = head.indexOf("Publish");
  const rows = [];
  for (let r = 1; r < values.length; r++) {
    if (pub < 0 || values[r][pub] !== true) continue;
    const out = {};
    head.forEach((h, c) => {
      const key = LISTING_FIELDS[h];
      if (!key) return;
      let v = values[r][c];
      if (v instanceof Date) v = Utilities.formatDate(v, "Europe/Dublin", "yyyy-MM-dd");
      if (v !== "" && v !== null) out[key] = typeof v === "string" ? v.slice(0, 2000) : v;
    });
    if (out.id) rows.push(out);
  }
  cache.put("listings", JSON.stringify(rows), 60);   // a minute: edits show on the site within about a minute
  return rows;
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) return reply("busy");
  try {
    const d = JSON.parse((e && e.postData && e.postData.contents) || "{}");
    if (d.kind === "intake") return intake(d);
    if (KINDS.indexOf(d.kind) < 0) return reply("ignored");
    if (!underLimit("count", MAX_PER_DAY)) return reply("limit");

    const ss = SpreadsheetApp.getActiveSpreadsheet();
    let sh = ss.getSheetByName(LOG_SHEET);
    if (!sh) { sh = ss.insertSheet(LOG_SHEET); sh.appendRow(LOG_COLS); sh.setFrozenRows(1); }
    sh.appendRow(LOG_COLS.map(c => c === "time" ? new Date() : c === "ref" ? keep(String(d.ref || "").replace(/[^A-Z0-9-]/gi, "").slice(0, 40)) : clean(d[c])));
    return reply("ok");
  } catch (err) {
    return reply("error");
  } finally {
    lock.releaseLock();
  }
}

// Counts rows per day under a script property, so a flood of requests can't fill the sheet.
function underLimit(name, max) {
  const props = PropertiesService.getScriptProperties();
  const today = Utilities.formatDate(new Date(), "Europe/Dublin", "yyyy-MM-dd");
  const n = props.getProperty(name + "Day") === today ? Number(props.getProperty(name) || 0) : 0;
  if (n >= max) return false;
  const set = {}; set[name + "Day"] = today; set[name] = String(n + 1);
  props.setProperties(set);
  return true;
}

// One robot offered for sale. Unlike the Site log, this keeps the seller's name and email: it is how we reply.
function intake(d) {
  if (d.website) return reply("ignored");                                   // spam trap on the form
  const email = String(d.email || "").trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !d.make || !d.model || !d.name) return reply("incomplete");
  if (!underLimit("intake", MAX_INTAKE_PER_DAY)) return reply("limit");
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(INTAKE_SHEET);
  if (!sh) { sh = ss.insertSheet(INTAKE_SHEET); sh.appendRow(INTAKE_COLS); sh.setFrozenRows(1); }
  const row = INTAKE_KEYS.map((k, i) => i === 0 ? new Date() : i === 2 ? "New" : keep(d[k]));
  sh.appendRow(row);
  try {
    const robot = keep(d.make) + " " + keep(d.model);
    MailApp.sendEmail({
      to: Session.getEffectiveUser().getEmail(),
      replyTo: email,
      subject: "Robot to sell: " + robot + " (" + keep(d.ref) + ")",
      body: INTAKE_COLS.map((c, i) => c + ": " + (row[i] instanceof Date ? row[i].toISOString() : row[i])).join("\n") +
            "\n\nReply to this email to answer the seller. The row is on the Seller intake tab."
    });
  } catch (err) { /* the row is saved; the email copy is a convenience */ }
  return reply("ok");
}

// Like clean(), but keeps email addresses and phone numbers (for the Seller intake tab only).
function keep(v) {
  if (v === undefined || v === null) return "";
  let s = String(v).slice(0, 1500).trim();
  if (/^[=+\-@]/.test(s)) s = "'" + s;
  return s;
}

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
function json(obj) { return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON); }
