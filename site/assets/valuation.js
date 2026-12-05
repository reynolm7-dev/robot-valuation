/* Valuation desk (resources/valuation/): pick a model, weigh it against real sale and asking prices
   (assets/comps.js, built from comparables.csv in the private data repo), and print an indicative report.
   The model below is the same one described in resources/how-we-value.html. */
(function () {
  const A = window.ASSAY, $ = A.$, e = A.esc, D = window.ASSAY_COMPS;

  /* ---------- Model assumptions ----------
     Arm and cobot rates are fitted with tools/fit_rates.py (December 2026 data). AMR and humanoid rates are
     PLACEHOLDERS: starting guesses, not market data. */
  const CATEGORIES = {
    arm:      { label: "Industrial arm",                rate: 0.094, floor: 0.15,
                calibration: "fitted to 31 used prices (15 actual sales) of 7 FANUC, Yaskawa and ABB models, against estimated prices when new. Plausible range 6–12.5% a year" },
    cobot:    { label: "Collaborative robot (cobot)",   rate: 0.135, floor: 0.12,
                calibration: "fitted to 11 used prices (8 actual sales) of Universal Robots UR3e, UR5e and UR10e cobots, against estimated prices when new. Plausible range 11–16.5% a year" },
    amr:      { label: "Autonomous mobile robot (AMR)", rate: 0.22, floor: 0.08 },
    humanoid: { label: "Humanoid",                      rate: 0.35, floor: 0.05 },
  };
  const CONDITION = { excellent: 1.05, good: 1.0, fair: 0.88, poor: 0.70 };
  const BRAND = { 1: 1.0, 2: 0.92, 3: 0.82 };
  const BRAND_LABEL = { 1: "Major brand, active resale market", 2: "Established brand", 3: "Niche or unknown brand" };
  const MAJOR = ["FANUC", "ABB", "KUKA", "Yaskawa", "Universal Robots", "Epson", "Kawasaki"];
  const HOURS_PER_YEAR = 4000; // two-shift operation
  const NOW = new Date().getFullYear();
  const DEFAULTS = { category: "cobot", make: "Universal Robots", model: "UR5e", year: 2021, hours: 12000, currency: "EUR",
    newPrice: 32000, condition: "good", brand: "1", horizon: 3, advance: 60, askDiscount: 30, comps: "", client: "", preparer: "" };
  const FIELDS = Object.keys(DEFAULTS);

  const residual = (cat, age) => { const c = CATEGORIES[cat]; return Math.max(c.floor, Math.pow(1 - c.rate, Math.max(0, age))); };
  const hoursAdj = (age, hours) => Math.min(1.10, Math.max(0.85, 1 - 0.10 * (hours / (Math.max(1, age) * HOURS_PER_YEAR) - 1)));
  const median = a => { const s = [...a].sort((x, y) => x - y), m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
  const pct = v => (v * 100).toFixed(0) + "%";
  const pct1 = v => { const x = v * 100; return (Number.isInteger(x) ? x.toFixed(0) : x.toFixed(1)) + "%"; };
  const fmt = (v, cur) => A.money(Math.round(v / 100) * 100, cur);
  const norm = s => String(s).toUpperCase().replace(/[^A-Z0-9]/g, "");

  /* ---------- Price data ---------- */
  const CHANNEL = { ebay: "eBay", dealer: "dealer", auction: "auction", HGR: "HGR" };
  const SRC = D ? D.sources : [];
  const MODELS = D ? D.models.map(([make, model, cat], i) => ({ i, make, model, cat, rows: [], key: norm(make + model), mkey: norm(model) })) : [];
  if (D) D.rows.forEach(r => {
    const [m, year, price, currency, type, date, src, url, condition, includes, channel] = r;
    MODELS[m].rows.push({ year, price, currency, type: type === "s" ? "sold" : "asking", date, src, url: D.urls[url], condition, includes, channel: CHANNEL[channel] || channel });
  });
  MODELS.forEach(m => {
    m.n = m.rows.length; m.nSold = m.rows.filter(r => r.type === "sold").length;
    m.rows.sort((a, b) => (b.year || 0) - (a.year || 0) || b.price - a.price);
    m.rows.forEach((r, j) => r.id = m.i + ":" + j);
  });
  const toCur = (v, from, to) => D ? v / D.fx[from] * D.fx[to] : v;

  let current = null;        // the model picked from the data
  let picked = new Set();    // ids of data rows in use
  let useMode = "all";

  /* ---------- Model search ---------- */
  const q = $("q"), list = $("qList");
  let opts = [], active = -1;
  function search(text) {
    const t = text.trim().toUpperCase().split(/\s+/).filter(Boolean).map(norm).filter(Boolean);
    const hits = t.length ? MODELS.filter(m => t.every(w => m.key.includes(w))) : MODELS.slice();
    return hits.sort((a, b) => (t.length && b.mkey.startsWith(t[t.length - 1]) - a.mkey.startsWith(t[t.length - 1])) || b.n - a.n).slice(0, 12);
  }
  function showList() {
    opts = search(q.value);
    active = opts.length ? 0 : -1;
    list.innerHTML = opts.length ? opts.map((m, k) => `<li role="option" id="opt${k}" data-k="${k}"${k === active ? ' aria-selected="true"' : ""}>
      <b>${e(m.make)} ${e(m.model)}</b><span>${m.n} price${m.n === 1 ? "" : "s"}${m.nSold ? ", " + m.nSold + " sold" : ""}</span></li>`).join("")
      : `<li class="none">No price data for that model yet. Type the make and model in the form below, and add your own prices.</li>`;
    list.hidden = false; q.setAttribute("aria-expanded", "true");
    q.setAttribute("aria-activedescendant", active >= 0 ? "opt" + active : "");
  }
  function hideList() { list.hidden = true; q.setAttribute("aria-expanded", "false"); q.removeAttribute("aria-activedescendant"); }
  function move(d) {
    if (!opts.length) return;
    active = (active + d + opts.length) % opts.length;
    list.querySelectorAll("[role=option]").forEach((li, k) => li.setAttribute("aria-selected", k === active));
    q.setAttribute("aria-activedescendant", "opt" + active);
    list.querySelector("#opt" + active).scrollIntoView({ block: "nearest" });
  }
  q.addEventListener("input", showList);
  q.addEventListener("focus", showList);
  q.addEventListener("keydown", ev => {
    if (ev.key === "ArrowDown") { ev.preventDefault(); list.hidden ? showList() : move(1); }
    else if (ev.key === "ArrowUp") { ev.preventDefault(); move(-1); }
    else if (ev.key === "Enter") { if (active >= 0 && !list.hidden) { ev.preventDefault(); choose(opts[active]); } }
    else if (ev.key === "Escape") hideList();
  });
  list.addEventListener("mousedown", ev => { const li = ev.target.closest("[role=option]"); if (li) { ev.preventDefault(); choose(opts[+li.dataset.k]); } });
  document.addEventListener("click", ev => { if (!$("pick").contains(ev.target)) hideList(); });

  function choose(m, keepInputs) {
    current = m; hideList();
    q.value = m.make + " " + m.model;
    if (!keepInputs) {
      $("make").value = m.make; $("model").value = m.model; $("category").value = m.cat;
      $("brand").value = MAJOR.includes(m.make) ? "1" : "2";
      const yrs = m.rows.filter(r => r.year).map(r => r.year);
      if (yrs.length) $("year").value = Math.round(median(yrs));
    }
    newAuto = !keepInputs;
    setUse(useMode, true);
  }
  /* Until it's typed in, the price when new is estimated from the prices in use: each one divided by
     the share of new the curve expects at its age, then the median. */
  let newAuto = false;
  function autoNew() {
    if (!newAuto || !current) return;
    const i = inputs(), ests = current.rows.filter(r => picked.has(r.id) && r.year).map(r => {
      const p = toCur(r.price, r.currency, i.currency) * (r.type === "sold" ? 1 : 1 - i.askDiscount);
      return p / residual(i.cat, Math.max(0, NOW - r.year));
    });
    if (ests.length) $("newPrice").value = Math.round(median(ests) / 1000) * 1000;
  }

  /* Which data rows count: the toggle row picks a set, each checkbox can then be changed by hand. */
  function setUse(mode, fromPick) {
    useMode = mode;
    document.querySelectorAll("[data-use]").forEach(b => b.setAttribute("aria-pressed", b.dataset.use === mode));
    picked = new Set();
    if (current) {
      const y = +$("year").value || NOW, undated = $("undated").checked;
      current.rows.forEach(r => {
        if (!r.year && !undated) return;
        if (mode === "sold" && r.type !== "sold") return;
        if (mode === "near" && r.year && Math.abs(r.year - y) > 4) return;
        picked.add(r.id);
      });
    }
    render(fromPick);
  }
  document.querySelectorAll("[data-use]").forEach(b => b.addEventListener("click", () => setUse(b.dataset.use)));
  $("undated").addEventListener("change", () => setUse(useMode));

  /* ---------- Your own prices ---------- */
  function parseOwn(text) {
    return text.split(/\n/).map(l => l.trim()).filter(Boolean).map(l => {
      const p = l.split(",").map(x => x.trim());
      let type = "asking";
      if (p.length && /^(sold|asking)$/i.test(p[p.length - 1])) type = p.pop().toLowerCase();
      if (p.length < 4) return null;
      const desc = p.slice(0, p.length - 3).join(", ");
      const yearText = p[p.length - 3], price = +p[p.length - 2], newText = p[p.length - 1];
      const range = yearText.match(/^((?:19|20)\d{2})\s*[-–]\s*((?:19|20)\d{2})$/);
      const year = range ? (+range[1] + +range[2]) / 2 : +yearText;
      const sameModel = /^(|-|same)$/i.test(newText);
      const newPrice = sameModel ? null : +newText;
      if (!year || !price || (!sameModel && !newPrice)) return null;
      return { desc, year, yearText, price, newPrice, sameModel, type, own: true };
    }).filter(Boolean);
  }

  /* ---------- The valuation ---------- */
  function inputs() {
    const v = id => $(id).value;
    return {
      cat: v("category"), make: v("make"), model: v("model"), year: +v("year") || NOW, hours: +v("hours") || 0,
      newPrice: +v("newPrice") || 0, cond: v("condition"), brand: v("brand"),
      horizon: Math.max(1, Math.min(10, +v("horizon") || 3)), advance: Math.max(0, Math.min(100, +v("advance") || 0)) / 100,
      currency: v("currency"), client: v("client"), preparer: v("preparer"),
      askDiscount: Math.max(0, Math.min(80, +v("askDiscount") || 0)) / 100,
    };
  }
  function compute() {
    autoNew();
    const i = inputs();
    const age = Math.max(0, NOW - i.year);
    const r = residual(i.cat, age), h = hoursAdj(age, i.hours), c = CONDITION[i.cond], b = BRAND[i.brand];
    const modelValue = i.newPrice * r * h * c * b;

    // Data rows of the picked model count as the same model: their price when new cancels out.
    const fromData = current ? current.rows.filter(x => picked.has(x.id)).map(x => ({
      desc: `${SRC[x.src].name}${x.channel ? ", " + x.channel : ""}`, year: x.year, yearText: x.year ? String(x.year) : "not stated",
      price: toCur(x.price, x.currency, i.currency), orig: x, newPrice: null, sameModel: true, type: x.type })) : [];
    const comps = fromData.concat(parseOwn($("comps").value)).map(cp => {
      const cAge = cp.year ? Math.max(0, NOW - cp.year) : age;   // no year: taken as the subject's age
      const usedPrice = cp.type === "sold" ? cp.price : cp.price * (1 - i.askDiscount);
      const compNew = cp.sameModel ? i.newPrice : cp.newPrice;
      const ratio = compNew ? usedPrice / compNew : 0;
      const implied = ratio * residual(i.cat, age) / residual(i.cat, cAge);
      return { ...cp, cAge, usedPrice, ratio, implied, value: implied * i.newPrice * c };
    });
    const n = comps.length;
    const nSold = comps.filter(x => x.type === "sold").length, nAsking = n - nSold;
    const nEff = nSold + 0.5 * nAsking;
    const compValue = n ? median(comps.map(x => x.value)) : null;
    const w = n ? Math.min(0.7, 0.15 * nEff) : 0;
    const mid = n ? (1 - w) * modelValue + w * compValue : modelValue;
    const spread = Math.max(0.08, 0.20 - 0.02 * nEff);
    const low = mid * (1 - spread), high = mid * (1 + spread);
    const fAge = age + i.horizon, fHours = i.hours + i.horizon * HOURS_PER_YEAR;
    const futureScale = residual(i.cat, fAge) / residual(i.cat, age) * hoursAdj(fAge, fHours) / h;
    const future = mid * futureScale;
    const confidence = nSold >= 4 ? "Medium–High" : nEff >= 1 ? "Medium" : "Low";
    const sources = new Set(fromData.map(x => x.orig.src));
    return { i, age, r, h, c, b, modelValue, comps, nSold, nAsking, compValue, w, mid, low, high, spread, future, fAge, confidence, sources };
  }

  /* ---------- Market chart: prices by year built against the curve ---------- */
  function niceStep(max) { const raw = max / 4, p = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / p; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p; }
  function drawChart(res) {
    const box = $("mktChart"), i = res.i, cur = i.currency;
    const pts = current ? current.rows.filter(r => r.year).map(r => {
      const p = toCur(r.price, r.currency, cur);
      return { r, x: r.year, y: r.type === "sold" ? p : p * (1 - i.askDiscount), on: picked.has(r.id) };
    }) : [];
    const own = res.comps.filter(c => c.own && c.sameModel).map(c => ({ x: c.year, y: c.usedPrice, on: true, own: c }));
    const all = pts.concat(own);
    const W = box.clientWidth || 640, narrow = W < 520, H = narrow ? 260 : 320, P = { l: narrow ? 52 : 64, r: 16, t: 16, b: 34 };
    const yrs = all.map(p => p.x).concat([i.year]);
    let x0 = Math.min(...yrs) - 1, x1 = Math.min(NOW, Math.max(...yrs) + 1);
    if (x1 - x0 < 6) { x1 = Math.min(NOW, x0 + 6); x0 = x1 - 6; }
    const curve = []; for (let y = x0; y <= x1; y += 0.25) curve.push([y, i.newPrice * residual(i.cat, NOW - y) * res.c * res.b]);
    const yMaxRaw = Math.max(res.high, ...all.map(p => p.y), ...curve.filter(c => c[0] >= Math.min(...yrs) - 1).map(c => c[1]) ) * 1.08;
    const step = niceStep(yMaxRaw), yMax = Math.ceil(yMaxRaw / step) * step;
    const X = v => P.l + (v - x0) / (x1 - x0) * (W - P.l - P.r), Y = v => P.t + (1 - Math.min(v, yMax) / yMax) * (H - P.t - P.b);
    const short = v => v >= 1000 ? A.money(v / 1000, cur).replace(/[.,]0+$/, "") + "k" : A.money(v, cur);
    let g = "";
    for (let v = 0; v <= yMax + 1e-6; v += step) g += `<line class="grid" x1="${P.l}" x2="${W - P.r}" y1="${Y(v)}" y2="${Y(v)}"/><text class="ax" x="${P.l - 8}" y="${Y(v) + 4}" text-anchor="end">${short(v)}</text>`;
    const span = x1 - x0, xs = narrow ? Math.ceil(span / 3) : span > 16 ? 4 : 2;
    for (let v = Math.ceil(x0 / xs) * xs; v <= x1; v += xs) g += `<text class="ax" x="${X(v)}" y="${H - P.b + 20}" text-anchor="${v === x1 ? "end" : "middle"}">${v}</text>`;
    const path = curve.map(([a, v], k) => (k ? "L" : "M") + X(a).toFixed(1) + " " + Y(v).toFixed(1)).join("");
    const mark = p => {
      const cx = X(p.x).toFixed(1), cy = Y(p.y).toFixed(1), cls = (p.on ? "" : " off");
      const sold = p.own ? p.own.type === "sold" : p.r.type === "sold";
      return sold ? `<rect class="pt sold${cls}" x="${cx - 5}" y="${cy - 5}" width="10" height="10"/>` : `<circle class="pt ask${cls}" cx="${cx}" cy="${cy}" r="5"/>`;
    };
    // Same year and price: nudge sideways so stacked records stay visible
    const seen = {}; all.forEach(p => { const k = p.x + ":" + Math.round(p.y / (yMax / 60)); seen[k] = (seen[k] || 0) + 1; if (seen[k] > 1) p.x += (seen[k] % 2 ? 1 : -1) * Math.ceil((seen[k] - 1) / 2) * 0.18; });
    const sx = X(i.year);
    const you = `<line class="youBar" x1="${sx}" x2="${sx}" y1="${Y(res.high)}" y2="${Y(res.low)}"/><line class="youCap" x1="${sx - 8}" x2="${sx + 8}" y1="${Y(res.high)}" y2="${Y(res.high)}"/><line class="youCap" x1="${sx - 8}" x2="${sx + 8}" y1="${Y(res.low)}" y2="${Y(res.low)}"/>
      <rect class="youMid" x="${sx - 6}" y="${Y(res.mid) - 6}" width="12" height="12" transform="rotate(45 ${sx} ${Y(res.mid)})"/>
      <text class="youLab" x="${sx + (sx > W - 140 ? -14 : 14)}" y="${Y(res.high) - 10}" text-anchor="${sx > W - 140 ? "end" : sx < P.l + 60 ? "start" : "middle"}">${fmt(res.mid, cur)}</text>`;
    box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">${g}<path class="ln s2" d="${path}"/>${all.filter(p => !p.on).map(mark).join("")}${all.filter(p => p.on).map(mark).join("")}${you}
      <g class="hover" display="none"><circle class="ring" r="10"/></g></svg><div class="tip" hidden></div>`;
    const svg = box.querySelector("svg"), tip = box.querySelector(".tip"), hov = svg.querySelector(".hover"), ring = hov.querySelector("circle");
    const targets = all.map(p => ({ p, cx: X(p.x), cy: Y(p.y) })).concat([{ you: true, cx: sx, cy: Y(res.mid) }]);
    svg.addEventListener("pointermove", ev => {
      const b = svg.getBoundingClientRect(), mx = (ev.clientX - b.left) * W / b.width, my = (ev.clientY - b.top) * H / b.height;
      let best = null, bd = 24 * 24;
      targets.forEach(t => { const d = (t.cx - mx) ** 2 + (t.cy - my) ** 2; if (d < bd) { bd = d; best = t; } });
      if (!best) { hov.setAttribute("display", "none"); tip.hidden = true; return; }
      hov.removeAttribute("display"); ring.setAttribute("cx", best.cx); ring.setAttribute("cy", best.cy);
      if (best.you) tip.innerHTML = `<b>This robot, built ${i.year}</b><span>${fmt(res.low, cur)} to ${fmt(res.high, cur)}</span>`;
      else if (best.p.own) tip.innerHTML = `<b>${e(best.p.own.desc)}</b><span>${best.p.own.yearText}, ${best.p.own.type}, ${fmt(best.p.own.price, cur)}</span>`;
      else { const r = best.p.r; tip.innerHTML = `<b>${r.year}, ${r.type === "sold" ? "sold" : "asking"} ${A.money(r.price, r.currency)}</b><span>${e(SRC[r.src].name)}${r.channel ? ", " + e(r.channel) : ""}${r.date && r.type === "sold" ? ", " + r.date : ""}</span><span>${best.p.on ? "Counted" : "Not counted"}${r.condition ? ", " + e(r.condition.toLowerCase()) : ""}</span>`; }
      tip.hidden = false;
      const left = best.cx / W * b.width;
      tip.style.left = Math.min(Math.max(0, left - tip.offsetWidth / 2), b.width - tip.offsetWidth) + "px";
      tip.style.top = Math.max(0, best.cy / H * b.height - tip.offsetHeight - 14) + "px";
    });
    svg.addEventListener("pointerleave", () => { hov.setAttribute("display", "none"); tip.hidden = true; });
    const undated = current ? current.rows.filter(r => !r.year).length : 0;
    $("mktNote").textContent = current
      ? `${current.n} price${current.n === 1 ? "" : "s"} for the ${current.make} ${current.model}: ${current.nSold} sold, ${current.n - current.nSold} asking.` + (undated ? ` ${undated} without a year aren't plotted.` : "")
      : "No model picked from the data. Search above, or add your own prices.";
  }

  /* ---------- Price table ---------- */
  function drawTable(res) {
    const t = $("compTable"), cur = res.i.currency;
    if (!current) { t.innerHTML = `<tbody><tr><td class="empty">Pick a model above to see its prices.</td></tr></tbody>`; return; }
    t.innerHTML = `<thead><tr><th scope="col"><span class="vh">Use</span></th><th scope="col" class="num">Year</th><th scope="col">Type</th><th scope="col" class="num">Price</th><th scope="col" class="num">Counted as</th><th scope="col">Condition</th><th scope="col">Source</th></tr></thead><tbody>` +
      current.rows.map(r => {
        const on = picked.has(r.id), p = toCur(r.price, r.currency, cur), used = r.type === "sold" ? p : p * (1 - res.i.askDiscount);
        return `<tr class="${on ? "" : "off"}"><td><input type="checkbox" data-id="${r.id}" ${on ? "checked" : ""} aria-label="Use the ${r.year || "undated"} ${r.type} price of ${e(A.money(r.price, r.currency))}"></td>
          <td class="num">${r.year || "—"}</td><td>${r.type === "sold" ? `<b class="tSold">Sold</b>${r.date ? `<span class="d">${e(r.date)}</span>` : ""}` : "Asking"}</td>
          <td class="num">${A.money(r.price, r.currency)}</td><td class="num">${fmt(used, cur)}</td><td>${e(r.condition || "")}${r.includes ? `<span class="d">${e(r.includes)}</span>` : ""}</td>
          <td><a href="${e(r.url)}" rel="noopener" target="_blank">${e(SRC[r.src].name)}</a>${r.channel ? `<span class="d">${e(r.channel)}</span>` : ""}</td></tr>`;
      }).join("") + `</tbody>`;
  }
  $("compTable").addEventListener("change", ev => {
    const id = ev.target.dataset.id; if (!id) return;
    ev.target.checked ? picked.add(id) : picked.delete(id);
    document.querySelectorAll("[data-use]").forEach(b => b.setAttribute("aria-pressed", "false"));
    render();
  });

  /* ---------- The printed report ---------- */
  const SVG_CHECK = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="square" aria-hidden="true"><path d="M3 8.5 6.5 12 13 4.5"/></svg>';
  const SVG_FLAG = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="square" aria-hidden="true"><path d="M8 3v6M8 12.5v.5"/></svg>';
  function seal(res) {
    const item = (ok, text) => `<span class="as-hallmark__item as-hallmark__item--${ok ? "ok" : "flag"}">${ok ? SVG_CHECK : SVG_FLAG}${e(text)}</span>`;
    const items = [];
    if (res.nSold) items.push(item(true, `${res.nSold} actual sale${res.nSold === 1 ? "" : "s"}`));
    if (res.nAsking) items.push(item(true, `${res.nAsking} asking price${res.nAsking === 1 ? "" : "s"}, discounted`));
    if (!res.comps.length) items.push(item(false, "No comparables: model only"));
    items.push(item(!!CATEGORIES[res.i.cat].calibration, CATEGORIES[res.i.cat].calibration ? "Rate fitted to sales" : "Placeholder rate"));
    return `<div class="as-hallmark" role="group" aria-label="What this valuation rests on"><span class="as-hallmark__mark">${A.MARK}Assayed</span><span class="as-hallmark__items">${items.join("")}</span></div>`;
  }
  function report(res) {
    const { i } = res, cur = i.currency, C = CATEGORIES[i.cat];
    const ref = "RV-" + NOW + "-" + (i.make + i.model + i.year).replace(/[^A-Za-z0-9]/g, "").slice(0, 8).toUpperCase();
    const today = new Date().toLocaleDateString("en-IE", { day: "numeric", month: "long", year: "numeric" });
    const rows = res.comps.length ? res.comps.slice().sort((a, b) => (b.year || 0) - (a.year || 0)).map(cp => `<tr>
        <td>${e(cp.desc)}</td><td>${cp.type === "sold" ? "Sold" : "Asking"}${cp.sameModel ? "" : ", other model"}</td><td class="num">${e(cp.yearText)}</td>
        <td class="num">${cp.orig ? A.money(cp.orig.price, cp.orig.currency) : fmt(cp.price, cur)}</td><td class="num">${fmt(cp.usedPrice, cur)}</td><td class="num">${fmt(cp.value, cur)}</td></tr>`).join("")
      : `<tr><td colspan="6">No comparables used. The value rests on the depreciation model alone.</td></tr>`;
    const srcNames = [...res.sources].map(s => SRC[s].name);
    $("report").innerHTML = `
      <div class="repBrand">${A.LOGO}<em>Indicative valuation report</em></div>
      <div class="repHead">
        <div><h2>${e(i.make)} ${e(i.model)}</h2><div class="repSub">${e(C.label)}, built ${i.year}</div></div>
        <div class="repMeta">Ref ${ref}<br>${today}${i.client ? "<br>For: " + e(i.client) : ""}${i.preparer ? "<br>By: " + e(i.preparer) : ""}</div>
      </div>
      <div class="repSeal">${seal(res)}</div>
      <p class="repBanner">Indicative desk valuation, not a formal appraisal. ${C.calibration
        ? "The " + pct1(C.rate) + " a year depreciation rate for this category is " + e(C.calibration) + ". That's a small sample, so treat it as a first estimate."
        : "The depreciation rate for this category is a placeholder assumption until it's calibrated against market data."}</p>
      <div class="repTiles">
        <div class="main"><div class="k">Fair market value today</div><div class="v">${fmt(res.mid, cur)}</div><div class="s">Range ${fmt(res.low, cur)} to ${fmt(res.high, cur)}</div></div>
        <div><div class="k">Projected value in ${i.horizon} years</div><div class="v">${fmt(res.future, cur)}</div><div class="s">At age ${res.fAge}, two-shift use</div></div>
        <div><div class="k">Illustrative maximum advance</div><div class="v">${fmt(res.low * i.advance, cur)}</div><div class="s">${pct(i.advance)} of the low estimate</div></div>
      </div>
      <p class="repConf">Confidence <span class="conf">${res.confidence}</span> <span>${res.nSold} sold, ${res.nAsking} asking${res.nAsking ? " (less " + pct(i.askDiscount) + ")" : ""}, range ±${pct(res.spread)}</span></p>

      <h3>The robot</h3>
      <table class="repKv">
        <tr><th>Kind</th><td>${e(C.label)}</td><th>Age</th><td>${res.age} years (built ${i.year})</td></tr>
        <tr><th>Make and model</th><td>${e(i.make)} ${e(i.model)}</td><th>Operating hours</th><td>${A.num(i.hours)}</td></tr>
        <tr><th>Price when new</th><td>${fmt(i.newPrice, cur)}${newAuto && current ? " (estimated from the comparables)" : ""}</td><th>Condition</th><td>${i.cond[0].toUpperCase() + i.cond.slice(1)}</td></tr>
        <tr><th>Brand resale</th><td colspan="3">${BRAND_LABEL[i.brand]}</td></tr>
      </table>

      <h3>Build-up of value</h3>
      <table>
        <tr><th>Step</th><th class="num">Factor</th><th class="num">Value</th></tr>
        <tr><td>Price when new</td><td class="num"></td><td class="num">${fmt(i.newPrice, cur)}</td></tr>
        <tr><td>Age (${res.age} years, ${pct1(C.rate)} a year declining, floor ${pct(C.floor)})</td><td class="num">× ${res.r.toFixed(3)}</td><td class="num">${fmt(i.newPrice * res.r, cur)}</td></tr>
        <tr><td>Hours against ${A.num(HOURS_PER_YEAR)} a year</td><td class="num">× ${res.h.toFixed(3)}</td><td class="num">${fmt(i.newPrice * res.r * res.h, cur)}</td></tr>
        <tr><td>Condition</td><td class="num">× ${res.c.toFixed(2)}</td><td class="num">${fmt(i.newPrice * res.r * res.h * res.c, cur)}</td></tr>
        <tr><td>Brand resale</td><td class="num">× ${res.b.toFixed(2)}</td><td class="num">${fmt(res.modelValue, cur)}</td></tr>
        ${res.comps.length ? `<tr><td>Median of ${res.comps.length} comparable${res.comps.length === 1 ? "" : "s"}, aged to this robot</td><td class="num">weight ${pct(res.w)}</td><td class="num">${fmt(res.compValue, cur)}</td></tr>` : ""}
        <tr class="total"><td>Fair market value</td><td></td><td class="num">${fmt(res.mid, cur)}</td></tr>
      </table>

      <h3>Comparables</h3>
      <div class="scrollX" tabindex="0" role="region" aria-label="Comparables, scrolls sideways"><table>
        <tr><th>Source</th><th>Type</th><th class="num">Year</th><th class="num">Price</th><th class="num">Counted as</th><th class="num">For this robot</th></tr>
        ${rows}
      </table></div>
      ${srcNames.length ? `<p class="repNote">Prices from ${e(srcNames.join(", "))}, collected ${e(D.asOf)}. Prices in other currencies converted at approximate rates (1 EUR = ${D.fx.USD} USD = ${D.fx.GBP} GBP). A price without a year is taken as the same age as this robot.</p>` : ""}

      <h3>Method and limitations</h3>
      <p class="repNote">The value uses a declining-balance depreciation curve for each kind of robot, adjusted for hours, condition and how easily the brand resells. Asking prices are first reduced by ${pct(i.askDiscount)}, because used robots usually sell below their listed price. Each comparable is moved along the curve to this robot's age; for the same model, the price when new cancels out. Comparables are blended in with a weight of up to 70%, and an actual sale counts twice as much as an asking price. The robot has not been inspected, and software licences, warranty transfer, integration and removal costs have not been assessed. This report is for discussion only. It is not a regulated valuation, and it is not advice on whether to lend or invest.</p>`;
  }

  /* ---------- Page ---------- */
  function specs() {
    if (!D) { $("deskSpecs").hidden = true; return; }
    const sold = D.rows.filter(r => r[4] === "s").length;
    $("deskSpecs").innerHTML = `<div><dt>${A.num(D.rows.length)}</dt><dd>Prices of used robots, ${A.num(sold)} of them actual sales</dd></div>
      <div><dt>${A.num(D.models.length)}</dt><dd>Models, from FANUC and ABB arms to cobots, mobile robots and humanoids</dd></div>
      <div><dt>${D.sources.length}</dt><dd>Public price sources, collected ${e(D.asOf)}</dd></div>`;
    $("sources").innerHTML = `<ul class="srcList">${D.sources.map(s => `<li><a href="https://${e(s.site)}/" rel="noopener" target="_blank">${e(s.name)}</a><span>${e(s.about)}</span></li>`).join("")}</ul>
      <p class="small">Parts, units sold for parts, whole cells and consumer robots are left out, and so are prices far outside the rest for the same model. Every price links to the page it came from. ${e(D.fxNote)}</p>`;
  }
  function render() {
    const res = compute();
    drawChart(res); drawTable(res); report(res);
    const own = parseOwn($("comps").value).length;
    $("ownCount").textContent = own ? `(${own})` : "";
    $("pickNote").textContent = current ? `Using prices for the ${current.make} ${current.model}. Edit the form to match your robot.` : "";
  }
  function fill(vals) { FIELDS.forEach(k => { if (vals[k] !== undefined) $(k).value = vals[k]; }); }
  function stateUrl() {
    const u = new URL(location.href); u.search = "";
    if (current) u.searchParams.set("m", current.make + " " + current.model);
    FIELDS.filter(k => !["comps", "client", "preparer", "make", "model", "category"].includes(k)).forEach(k => { if (String($(k).value) !== String(DEFAULTS[k])) u.searchParams.set(k, $(k).value); });
    return u.href;
  }

  $("category").innerHTML = Object.entries(CATEGORIES).map(([k, v]) => `<option value="${k}">${v.label}</option>`).join("");
  fill(DEFAULTS);
  FIELDS.forEach(k => { const el = $(k); el.addEventListener("input", () => { if (k === "newPrice") newAuto = false; if (k === "year" && useMode === "near") setUse("near"); else render(); }); });
  $("print").addEventListener("click", () => window.print());
  $("reset").addEventListener("click", () => { fill(DEFAULTS); $("undated").checked = false; useMode = "all"; const m = MODELS.find(x => x.key === norm(DEFAULTS.make + DEFAULTS.model)); m ? choose(m, true) : render(); history.replaceState(null, "", location.pathname); });
  $("share").addEventListener("click", () => {
    const url = stateUrl(), b = $("share");
    const done = ok => { b.textContent = ok ? "Link copied" : "Copy failed"; setTimeout(() => b.textContent = "Copy link", 1800); };
    history.replaceState(null, "", url);
    navigator.clipboard ? navigator.clipboard.writeText(url).then(() => done(true), () => done(false)) : done(false);
  });
  let rt; addEventListener("resize", () => { clearTimeout(rt); rt = setTimeout(render, 120); });

  specs();
  // Start from a link (?m=FANUC R-2000iB/210F&year=2008...) or the default model
  const params = new URLSearchParams(location.search);
  FIELDS.forEach(k => { if (params.has(k)) $(k).value = params.get(k); });
  const want = norm(params.get("m") || DEFAULTS.make + DEFAULTS.model);
  const start = MODELS.find(m => m.key === want);
  if (start) {
    current = start; q.value = start.make + " " + start.model;
    $("make").value = start.make; $("model").value = start.model; $("category").value = start.cat;
    if (!params.has("brand")) $("brand").value = MAJOR.includes(start.make) ? "1" : "2";
    newAuto = !params.has("newPrice") && !!params.get("m");
    const yrs = start.rows.filter(r => r.year).map(r => r.year);
    if (params.get("m") && !params.has("year") && yrs.length) $("year").value = Math.round(median(yrs));
    setUse("all");
  } else render();
})();
