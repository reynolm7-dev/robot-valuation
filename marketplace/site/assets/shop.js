/* Shop page: the task finder (describe a job, get a shortlist of 3 models with tooling and AI add-ons),
   all robots for sale with filters, and the "Can't find it?" request. */
(async function () {
const A = window.ASSAY, M = A.market, B = window.ASSAY_BACKEND;
const $ = A.$, esc = A.esc, money = A.money, num = A.num, reduceMotion = A.reduceMotion;
const CFG = M.CFG, CATALOG = window.ROBOT_CATALOG || [], TASKS = window.ROBOT_TASKS || {}, ADDONS = window.AI_ADDONS || {};
const ALL = await M.load();
const isReady = M.isReady, emptyState = M.emptyState, modelById = M.modelById;
const stockFor = id => ALL.filter(l => l.catalogId === id && isReady(l)).sort((a, b) => a.price - b.price);
const soonFor = id => ALL.filter(l => l.catalogId === id && !isReady(l));

/* ---------------- Listings ---------------- */
function fillSelect(id, key){ [...new Set(ALL.map(l => l[key]))].sort().forEach(v => $(id).insertAdjacentHTML("beforeend", `<option>${esc(v)}</option>`)); }
function renderListings(){
  const q = $("q").value.trim().toLowerCase(), cat = $("fCat").value, mk = $("fMake").value, ct = $("fCountry").value, passed = $("fPassed").checked;
  const rows = ALL.filter(l => (!q || (l.make + " " + l.model + " " + l.category).toLowerCase().includes(q)) &&
    (!cat || l.category === cat) && (!mk || l.make === mk) && (!ct || l.country === ct) && (!passed || l.healthCheck.status === "passed"));
  const s = $("sort").value;
  const by = (a, b) => s === "hours" ? (a.hours ?? Infinity) - (b.hours ?? Infinity) : s === "value" ? M.vsValuation(a).d - M.vsValuation(b).d : b.year - a.year;
  rows.sort((a, b) => (isReady(b) - isReady(a)) || by(a, b));
  const ready = rows.filter(isReady).length, soon = rows.length - ready;
  $("count").innerHTML = `<span><b>${ready}</b>ready to buy</span>${soon ? `<span><b>${soon}</b>being assayed</span>` : ""}`;
  $("grid").innerHTML = rows.length ? rows.map(M.card).join("") : emptyState({ label: "No robots match", text: "Nothing for sale matches these filters.",
    acts: [["clear", "Clear filters"], ["finder", "Use the task finder"], ["want", "Tell us what you need"]] });
}

function parseTask(text){
  const t = " " + text.toLowerCase() + " ", out = { found: [] };
  const rules = [
    ["pallet", /pallet/], ["weld", /weld/], ["bin", /\bbins?\b|bin[- ]pick|random(ly)? placed|jumbled/],
    ["tend", /cnc|lathe|mill(ing)?\b|machine tend|press\b|injection mou?ld|load(ing)? and unload|tend/],
    ["screw", /screw|fasten|assembl/], ["inspect", /inspect|defect|quality check|measur/],
    ["pack", /\bpack|case[- ]?pack|carton|into boxes/], ["heavy", /engine block|car bod|heavy|\b[1-9]\d{2}\s?kg/],
    ["pick", /pick|place|sort|transfer|conveyor/]
  ];
  for (const [k, re] of rules) if (re.test(t)) { out.task = k; out.found.push(TASKS[k].label); break; }
  const kg = [...t.matchAll(/(\d+(?:[.,]\d+)?)\s*(?:kg|kilo)/g)].map(m => parseFloat(m[1].replace(",", ".")));
  if (kg.length) { out.partKg = Math.max(...kg); out.found.push(out.partKg + " kg parts"); }
  const g = t.match(/(\d+(?:[.,]\d+)?)\s*(?:g|grams?)\b/);
  if (!kg.length && g) { out.partKg = parseFloat(g[1].replace(",", ".")) / 1000; out.found.push(g[1] + " g parts"); }
  const dist = t.match(/(\d+(?:[.,]\d+)?)\s*(mm|cm|m)\b(?!\w)/);
  if (dist) { const v = parseFloat(dist[1].replace(",", ".")); out.reachMm = Math.round(dist[2] === "m" ? v * 1000 : dist[2] === "cm" ? v * 10 : v); out.found.push(num(out.reachMm) + " mm"); }
  if (/next to|alongside|beside|operators?|people|human|collaborat|no fenc|without (a )?fenc|shared space/.test(t)) { out.people = "yes"; out.found.push("next to people"); }
  else if (/guarded|fenced|cell\b|caged|behind (a )?fenc/.test(t)) { out.people = "no"; out.found.push("guarded cell"); }
  if (/precis|accura|tolerance|micron|electronic/.test(t)) { out.precision = "high"; out.found.push("high precision"); }
  if (/mixed|different (items|parts|products)|variety|many (items|products|sku)|any object|household|general[- ]purpose/.test(t)) { out.varied = "yes"; out.found.push("varied items"); }
  const b = t.match(/(?:€|eur|euro|budget)\s*(\d[\d,.]*)\s*(k)?/) || t.match(/(\d[\d,.]*)\s*(k)?\s*(?:€|eur|euro)/);
  if (b) { let v = parseFloat(b[1].replace(/[,]/g, "")); if (b[2]) v *= 1000; if (v > 100) { out.budget = Math.round(v); out.found.push("budget " + money(out.budget)); } }
  return out;
}

function applyParsed(p){
  if (p.task) $("fTask").value = p.task;
  $("fPart").value = p.partKg ? p.partKg : 2;
  $("fTool").value = ""; $("fReach").value = p.reachMm || "";
  $("fPeople").value = p.people || "unsure";
  $("fPrecision").value = p.precision || "standard";
  $("fVaried").value = p.varied || "no";
  $("fBudget").value = p.budget || "";
}

function readInputs(){
  const task = $("fTask").value, T = TASKS[task];
  const tool = $("fTool").value === "" ? T.toolKg : +$("fTool").value;
  const part = Math.max(0, +$("fPart").value || 0);
  return { task, T, part, tool, toolAuto: $("fTool").value === "",
    reqPayload: part + tool, reqReach: Math.max(+$("fReach").value || 0, T.minReach), reachAuto: !$("fReach").value,
    people: $("fPeople").value, precision: $("fPrecision").value, budget: +$("fBudget").value || 0, varied: $("fVaried").value === "yes" };
}


function match(inp){
  const scored = [], excluded = { payload: 0, reach: 0, people: 0, peopleFit: 0 };   // peopleFit: industrial arms that would fit behind guarding
  for (const m of CATALOG){
    if (inp.people === "yes" && !m.cobot) { excluded.people++; if (inp.reqPayload / m.payloadKg <= 0.9 && m.reachMm >= inp.reqReach) excluded.peopleFit++; continue; }
    const u = inp.reqPayload / m.payloadKg;
    if (u > 0.9) { excluded.payload++; continue; }
    if (m.reachMm < inp.reqReach) { excluded.reach++; continue; }
    const why = [], neg = [];
    /* Payload: anything from 30% to 80% use scores the same; a near-limit or much oversized robot loses points.
       Within that band the smaller (cheaper, more compact) robot wins the tie. */
    let s = 70 - (u < 0.3 ? (0.3 - u) * 100 : u > 0.8 ? (u - 0.8) * 150 : 0) - Math.max(0, Math.log2(m.payloadKg / Math.max(inp.reqPayload, 0.1))) * 3;
    why.push(`Payload ${m.payloadKg} kg: your ${inp.reqPayload.toFixed(1)} kg load uses ${Math.round(u * 100)}%`);
    why.push(`Reach ${num(m.reachMm)} mm (${inp.reachAuto ? "typical need" : "you need"} ${num(inp.reqReach)} mm)`);
    if (m.tasks.includes(inp.task)) { s += 15; why.push(`Commonly used for ${TASKS[inp.task].label.toLowerCase()}`); }
    else { s -= 12; neg.push(`Not a typical choice for ${TASKS[inp.task].label.toLowerCase()}`); }
    if (u < 0.2) { s -= 10; neg.push("Much bigger than needed: higher cost and floor space"); }
    if (u > 0.8) neg.push("Close to its payload limit: check the gripper weight carefully");
    if (m.reachMm > inp.reqReach * 2.2) s -= 5;
    if (m.reachMm < inp.reqReach * 1.15) { s -= 6; neg.push("Little spare reach: check the layout carefully"); }
    if (m.cobot) { why.push(inp.people === "yes" ? "Cobot: can work next to people, subject to a risk assessment" : "Cobot: easier to set up and redeploy"); if (inp.people === "unsure") s += 4; }
    else { if (inp.people === "no") { s += 6; why.push("Industrial robot: typically faster in a guarded cell"); } else neg.push("Needs guarding or a safety system near people"); }
    if (inp.precision === "high") { if (m.precise) { s += 8; why.push("Small industrial arm: suited to tight tolerances"); } else neg.push("Check repeatability on the datasheet for tight tolerances"); }
    const stock = stockFor(m.id), soon = soonFor(m.id);
    if (stock.length) s += 10; else if (soon.length) s += 4;
    if (inp.budget && stock.length && stock[0].currency === "EUR" && stock[0].price > inp.budget) { s -= 8; neg.push(`In-stock price ${money(stock[0].price)} is above your budget`); }
    if (m.specSource === "to-confirm") s -= 3;
    scored.push({ m, s, u, why, neg, stock, soon });
  }
  scored.sort((a, b) => b.s - a.s);
  return { top: scored.slice(0, 3), total: scored.length, excluded };
}

function addonsFor(inp){
  const list = [];
  if (ADDONS[inp.task]) list.push(ADDONS[inp.task]);
  if (inp.varied) list.push(ADDONS.vla);   // experimental option shown after any production-ready one
  return list;
}

function specLabel(m){
  return m.specSource === "datasheet" ? `<span class="badge b-good">Specs: manufacturer datasheet</span>`
       : m.specSource === "model-name" ? `<span class="badge b-muted">Specs from model name</span>`
       : `<span class="badge b-warn">Specs to confirm</span>`;
}

let LAST = null;
function openFinder(){ $("finderOut").hidden = false; }

/* Demand log: one row per settled search. The finder re-runs on every field change, so wait until the visitor
   pauses (or leaves the page) and skip a search identical to the last one recorded. */
let logTimer = null, lastLogged = "";
function logSearchNow(){
  clearTimeout(logTimer); logTimer = null;
  if (!LAST) return;
  const { inp, res } = LAST;
  const row = { description: $("task").value.trim(), task: inp.T.label, loadKg: +inp.reqPayload.toFixed(1), reachMm: inp.reqReach,
    safety: inp.people === "yes" ? "next to people" : inp.people === "no" ? "guarded" : "not sure", budget: inp.budget || "",
    top: res.top.map(r => `${r.m.make} ${r.m.model}`).join("; "), inStock: res.top.some(r => r.stock.length) ? "yes" : "no", fits: res.total };
  const sig = JSON.stringify(row);
  if (sig === lastLogged) return;
  lastLogged = sig;
  B.log("search", row);
}
function logSearchSoon(){ clearTimeout(logTimer); logTimer = setTimeout(logSearchNow, 3000); }
addEventListener("pagehide", () => { if (logTimer) logSearchNow(); });
function runFinder(){
  openFinder();
  const inp = readInputs(), res = match(inp), addons = addonsFor(inp);
  LAST = { inp, res, addons };
  $("understood").hidden = false;
  const facts = [["Task", esc(inp.T.label)], ["Load", `${inp.reqPayload.toFixed(1)} kg`, `part ${inp.part} + tool ${inp.tool}${inp.toolAuto ? ", typical" : ""}`], ["Reach", `${num(inp.reqReach)} mm`],
    ["Safety", inp.people === "yes" ? "Next to people" : inp.people === "no" ? "Guarded cell" : "Not sure"]];
  if (inp.precision === "high") facts.push(["Precision", "High"]);
  if (inp.budget) facts.push(["Budget", money(inp.budget)]);
  $("understood").innerHTML = facts.map(([k, v, n]) => `<div><span>${k}</span><b>${v}</b>${n ? `<small>${esc(n)}</small>` : ""}</div>`).join("");
  const load = inp.reqPayload.toFixed(1) + " kg";
  if (!res.top.length){
    $("results").innerHTML = res.excluded.peopleFit
      ? emptyState({ warn: true, label: "Check this", text: `No cobot in our catalogue carries a ${esc(load)} load with spare payload at ${num(inp.reqReach)} mm reach. ${res.excluded.peopleFit} industrial arm${res.excluded.peopleFit === 1 ? "" : "s"} can, working behind guarding or a safety scanner instead of next to people.`,
          acts: [["guarded", "Show guarded options"], ["tune", "Adjust details"]] })
      : emptyState({ label: "No model fits", text: `No model in our catalogue fits a ${esc(load)} load with ${num(inp.reqReach)} mm reach. Check the part and tool weight, or ask us: we'll check with integrators and dealers.`,
          acts: [["tune", "Adjust details"], ["want", "Ask us to source one"]] });
  } else {
    $("results").innerHTML = res.top.map((r, i) => {
      const m = r.m, best = r.stock[0], soon = r.soon[0];
      return `<article class="match ${i === 0 ? "best" : ""}">
        <div class="rank">${i === 0 ? "Best match" : "Option " + (i + 1)}</div>
        ${M.modelImage(m)}
        <div><h3>${esc(m.make)} ${esc(m.model)}</h3><div class="specs"><span>${m.cobot ? "Cobot" : "Industrial robot"}</span><span>${m.payloadKg} kg</span><span>${num(m.reachMm)} mm</span></div></div>
        <div class="meter" title="Share of payload used"><span style="width:${Math.min(100, Math.round(r.u * 100))}%"></span></div>
        <ul class="why">${r.why.map(w => `<li>${esc(w)}</li>`).join("")}${r.neg.map(w => `<li class="neg">${esc(w)}</li>`).join("")}</ul>
        <div class="badges">${specLabel(m)}</div>
        ${m.note ? `<div class="small">${esc(m.note)}</div>` : ""}
        <div class="box"><b>Tooling</b>${esc(inp.T.tool)}</div>
        ${addons.map(a => `<div class="box"><b>AI and vision, ${esc(a.maturity)}</b>${esc(a.name)}. ${esc(a.what)}<br><span class="small">Examples: ${a.examples.map(esc).join(", ")}</span></div>`).join("")}
        ${best ? `<div class="stock">In stock: ${r.stock.length} used from ${money(best.price, best.currency)}${best.example ? " (example)" : ""}</div>`
               : soon ? `<div class="nostock">Coming soon: ${r.soon.length} being assayed now${soon.example ? " (example)" : ""}. Buying opens after its Health Check.</div>`
               : `<div class="nostock">Not in stock. ${m.usedPrice ? "Recent used sales: " + esc(m.usedPrice.text) + "." : "Price on request."} We can source one.</div>`}
        <div class="actions">${best ? `<a class="btn secondary" href="${M.robotUrl(best.id)}">View robot</a><button data-buy-setup="${esc(m.id)}">Buy this setup</button>`
                             : soon ? `<a class="btn secondary" href="${M.robotUrl(soon.id)}">View robot</a><button data-notify="${esc(soon.id)}">Notify me</button>`
                                    : `<button data-buy-setup="${esc(m.id)}">Ask us to source one</button>`}</div>
      </article>`;
    }).join("");
  }
  logSearchSoon();
  const ex = res.excluded, parts = [];
  if (ex.payload) parts.push(`${ex.payload} too weak for the load`);
  if (ex.reach) parts.push(`${ex.reach} with too little reach`);
  if (ex.people) parts.push(`${ex.people} industrial robots, because you'll work next to people`);
  $("excluded").innerHTML = esc(`Checked ${CATALOG.length} models: ${res.total} fit${parts.length ? ", ruled out " + parts.join(", ") : ""}.`) +
    (res.top.length && ex.peopleFit ? ` <button type="button" class="linkbtn" data-act="guarded">Compare guarded options</button>` : "");
}

/* "Buy this setup": checkout gets the model and what the finder worked out */
function buySetup(modelId){
  const inp = LAST && LAST.inp;
  try { sessionStorage.setItem("assay-setup", JSON.stringify({ modelId, taskLabel: inp ? inp.T.label : null, tool: inp ? inp.T.tool : null,
    load: inp ? inp.reqPayload : null, reach: inp ? inp.reqReach : null, addons: LAST ? LAST.addons : [] })); } catch (x) {}
  const best = stockFor(modelId)[0];
  location.href = best ? A.url(`checkout/?listing=${encodeURIComponent(best.id)}&setup=${encodeURIComponent(modelId)}`) : A.url(`checkout/?model=${encodeURIComponent(modelId)}`);
}

/* ---------------- Events ---------------- */
document.addEventListener("click", e => {
  const t = e.target;
  const chip = t.closest("#examples .chip");
  if (chip) { $("task").value = chip.textContent; readAndFind(chip.textContent); return; }
  const bs = t.closest("[data-buy-setup]"); if (bs) { buySetup(bs.dataset.buySetup); return; }
  const nt = t.closest("[data-notify]"); if (nt) { e.preventDefault(); notifyMe(nt.dataset.notify); return; }
  const a = t.closest("[data-act]"); if (a) { doAct(a.dataset.act); return; }
});
function goTo(el, focusEl){ el.scrollIntoView({ behavior: reduceMotion() ? "auto" : "smooth", block: "center" }); (focusEl || el).focus({ preventScroll: true }); }
function doAct(act){
  if (act === "clear") { ["q", "fCat", "fMake", "fCountry"].forEach(id => $(id).value = ""); $("fPassed").checked = false; renderListings(); $("filterBox").open = true; goTo($("browse"), $("q")); }
  else if (act === "finder") goTo($("finder"), $("task"));
  else if (act === "examples") goTo($("examples"), $("examples").querySelector(".chip"));
  else if (act === "tune") { openFinder(); $("tune").open = true; goTo($("tune"), $("fTask")); }
  else if (act === "closeFinder") { $("finderOut").hidden = true; goTo($("finder"), $("task")); }
  else if (act === "guarded") { $("fPeople").value = "no"; runFinder(); showReader(`<div class="src">Guarded options</div>Showing robots for a guarded cell. Industrial arms need fencing or a safety scanner; an integrator designs this with the risk assessment.`, "rules"); goTo($("results")); }
  else if (act === "want") { $("wantMsg").textContent = ""; goTo($("wantForm"), $("wantForm").elements.model); }
}
/* "Tell me when ready": prefill the request form */
function notifyMe(id, scroll = true){
  const l = M.byId(id); if (!l) return;
  const f = $("wantForm");
  f.elements.model.value = `${l.make} ${l.model} (${l.id})`;
  $("wantTitle").textContent = "Notify me when it's ready";
  $("wantLede").textContent = `We'll email you once the ${l.make} ${l.model} has passed its Health Check and buying opens. No payment, no obligation.`;
  f.dataset.kind = "notify"; f.dataset.listing = l.id;
  $("wantMsg").textContent = "";
  if (scroll) goTo(f, f.elements.email); else f.elements.email.focus({ preventScroll: true });
}

let lastParsed = "";
async function readWithAI(text){
  const ctrl = new AbortController(), timer = setTimeout(() => ctrl.abort(), 30000);
  try {
    const r = await fetch(CFG.aiEndpoint || "/api/parse-task", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text }), signal: ctrl.signal });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) return { error: data.error || ("HTTP " + r.status) };
    return { data };
  } catch (e) { return { error: e.name === "AbortError" ? "timed out" : "not reachable" }; }
  finally { clearTimeout(timer); }
}
function showReader(html, cls = ""){ if (html) openFinder(); $("reader").innerHTML = html ? `<div class="reader ${cls}">${html}</div>` : ""; }
function clearResults(){ $("results").innerHTML = ""; $("understood").hidden = true; $("excluded").textContent = ""; }
/* Shown when neither the AI nor the rules can tell what the robot should do */
function notUnderstood(text){
  showReader(""); clearResults(); LAST = null; lastParsed = "";
  $("results").innerHTML = emptyState({ label: "Task not understood", text: text ||
    "We couldn't tell what the robot should do. Say what it picks up, moves, welds or checks, and roughly how heavy it is, or start from an example.",
    acts: [["examples", "See examples"], ["tune", "Choose the task yourself"]] });
}
async function readAndFind(text){
  if (!text && !LAST) { showReader(`<div class="src">Start here</div>Describe the job first, or pick one of the examples.`, "rules"); $("task").focus(); return; }
  if (!text || text === lastParsed) { runFinder(); return; }
  const btn = $("findBtn"); btn.disabled = true; btn.textContent = "Reading your task…";
  showReader(`<div class="src">AI reader</div>Reading your description…`);
  if (!CFG.aiEndpoint) {   // AI reader switched off: read with keyword rules, no network call
    btn.disabled = false; btn.textContent = "Find robots"; lastParsed = text;
    const p = parseTask(text);
    if (!p.task) { notUnderstood(); return; }
    applyParsed(p);
    showReader(`<div class="src">Read by rules</div>We picked out: <b>${p.found.map(esc).join(", ")}</b>. Check the details and correct anything that was missed before trusting the shortlist.<div class="acts"><button type="button" class="linkbtn" data-act="tune">Adjust details</button></div>`, "rules");
    runFinder(); return;
  }
  const ai = location.protocol === "file:" ? { error: "the page is opened as a file" } : await readWithAI(text);
  btn.disabled = false; btn.textContent = "Find robots";
  lastParsed = text;
  if (ai.data) {
    const d = ai.data;
    if (!d.isRobotTask) { notUnderstood("That doesn't look like a job for a robot arm. Say what the robot should pick up, move, weld or check, or start from an example."); return; }
    applyParsed({ task: d.task, partKg: d.partKg || null, reachMm: d.reachMm || null, people: d.people,
      precision: d.precision, varied: d.variedItems ? "yes" : "no", budget: d.budgetEur || null });
    const notes = [...d.assumptions.map(a => "Assumed: " + a), ...(d.partKg ? [] : ["Part weight not stated: using 2 kg. Change it below."]), ...d.questions.map(q => "Worth checking: " + q)];
    showReader(`<div class="src">Read by AI (Claude)</div>${esc(d.summary)}${notes.length ? `<ul>${notes.map(n => `<li>${esc(n)}</li>`).join("")}</ul>` : ""}`);
  } else {
    const p = parseTask(text);
    if (!p.task) { notUnderstood(); return; }
    applyParsed(p);
    showReader(`<div class="src">Reader offline</div>The AI reader is unavailable (${esc(ai.error)}), so we used the rules and picked out: <b>${p.found.map(esc).join(", ")}</b>. Results may miss details such as cycle time.<div class="acts"><button type="button" class="linkbtn" data-act="tune">Adjust details</button></div>`, "warn");
  }
  runFinder();
}
$("findBtn").addEventListener("click", () => readAndFind($("task").value.trim()));
/* The job box grows with what's typed; Enter runs the finder, Shift+Enter adds a line */
$("task").addEventListener("input", e => { e.target.style.height = "auto"; e.target.style.height = e.target.scrollHeight + 2 + "px"; });
$("task").addEventListener("keydown", e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); readAndFind($("task").value.trim()); } });
["fTask", "fPart", "fTool", "fReach", "fPeople", "fPrecision", "fBudget", "fVaried"].forEach(id => $(id).addEventListener("change", () => runFinder()));

/* "Can't find it?" and "Tell me when ready": saved to our database when accounts are on, otherwise sent by email */
function sent(id, text, ok = true){ const m = $(id); m.textContent = text; m.classList.toggle("ok", ok); }
$("wantForm").addEventListener("submit", async e => {
  e.preventDefault();
  const f = e.target, d = new FormData(f), kind = f.dataset.kind || "want";
  const details = { model: d.get("model"), budget: d.get("budget"), country: d.get("country"), when: d.get("when"), listing: f.dataset.listing || null };
  B.log(kind, { model: details.model, budget: details.budget, country: details.country, when: details.when, listing: details.listing, inStock: "no" });
  if (B.configured) {
    const btn = f.querySelector("button[type=submit]"); btn.disabled = true; btn.textContent = "Sending…";
    const r = await B.sendLead(kind, String(d.get("email")).trim(), details);
    btn.disabled = false; btn.textContent = "Send request";
    if (!r.error) { sent("wantMsg", `Thanks. We've got your request and will email ${d.get("email")} within 1 working day.`); f.reset(); delete f.dataset.kind; delete f.dataset.listing; return; }
    if (!CFG.contactEmail) { sent("wantMsg", r.error, false); return; }
  }
  if (!CFG.contactEmail) { sent("wantMsg", "Requests can't be sent yet. Please try again later.", false); return; }
  const body = ["Make/model: " + details.model, "Budget: " + details.budget, "Country: " + details.country, "Needed by: " + details.when, "Reply to: " + d.get("email")].join("\n");
  location.href = `mailto:${CFG.contactEmail}?subject=${encodeURIComponent((kind === "notify" ? "Notify me: " : "Want to buy: ") + details.model)}&body=${encodeURIComponent(body)}`;
  sent("wantMsg", `Your email app should open with this request. If it doesn't, email ${CFG.contactEmail} with the robot you need.`);
});

/* ---------------- Init ---------------- */
Object.entries(TASKS).forEach(([k, v]) => $("fTask").insertAdjacentHTML("beforeend", `<option value="${k}">${esc(v.label)}</option>`));
fillSelect("fCat", "category"); fillSelect("fMake", "make"); fillSelect("fCountry", "country");
["q", "fCat", "fMake", "fCountry", "sort", "fPassed"].forEach(id => $(id).addEventListener("input", renderListings));
$("exampleBanner").hidden = !ALL.some(l => l.example);
if (A.param("q")) $("q").value = A.param("q").slice(0, 80);
renderListings();
if (!matchMedia("(max-width: 900px)").matches) $("filterBox").open = true;   // closed in the HTML so phones load without a jump; open beside the robots on wider screens
if (!CFG.aiEndpoint) $("findNote").textContent = "Your description is read with keyword rules: check the fields before searching. Matching uses payload, reach, safety and typical uses. It's a shortlist, not engineering sign-off.";
/* Arriving from the prompt dock (?task=...) or a "Tell me when ready" link (?notify=ID) */
const task = (A.param("task") || "").slice(0, 600).trim();
if (task) { $("task").value = task; await readAndFind(task); $("finderOut").scrollIntoView({ block: "start" }); }
const nid = A.param("notify"); if (nid) { notifyMe(nid, false); $("want").scrollIntoView({ block: "start" }); }
})();
