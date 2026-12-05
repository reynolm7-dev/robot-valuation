/* Quick check on Selling with Assay (resources/sell.html): pick a model, give the year and hours, and see a price
   range at once, worked out from that model's own sale and asking prices in assets/comps.js. "Use these details"
   copies them into the form below. The form also reads ?make=&model=&year=&hours= so a link can arrive filled in.
   The curve and the weighting follow the valuation desk (assets/valuation.js) for a robot in good condition;
   tools/checks/quick-value.cjs checks the rates still match it. */
(function () {
  const A = window.ASSAY, $ = A.$, D = window.ASSAY_COMPS, form = $("sellForm");
  if (!form) return;

  // Prefill the form from the address, so a link (or the quick check) can carry the details
  const qs = new URLSearchParams(location.search);
  ["make", "model", "year", "hours"].forEach(k => { const v = qs.get(k); if (v && form.elements[k]) form.elements[k].value = v.slice(0, 80); });

  const box = $("quick");
  if (!box || !D) return;

  // Same rates and floors as the valuation desk. Only arms and cobots: those rates are fitted to market data.
  const RATE = { arm: { rate: 0.094, floor: 0.15 }, cobot: { rate: 0.135, floor: 0.12 } };
  const ASK_DISCOUNT = 0.30, HOURS_PER_YEAR = 4000, NOW = new Date().getFullYear();
  const residual = (cat, age) => Math.max(RATE[cat].floor, Math.pow(1 - RATE[cat].rate, Math.max(0, age)));
  const hoursAdj = (age, hours) => Math.min(1.10, Math.max(0.85, 1 - 0.10 * (hours / (Math.max(1, age) * HOURS_PER_YEAR) - 1)));
  const median = a => { const s = [...a].sort((x, y) => x - y), m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
  const norm = s => String(s).toUpperCase().replace(/[^A-Z0-9]/g, "");
  const round = v => Math.round(v / 100) * 100;

  const MODELS = D.models.map(([make, model, cat]) => ({ make, model, cat, name: make + " " + model, key: norm(make + model), rows: [] }));
  D.rows.forEach(([m, year, price, currency, type]) => MODELS[m].rows.push({ year, eur: price / D.fx[currency], sold: type === "s" }));
  const usable = MODELS.filter(m => RATE[m.cat] && m.rows.length).sort((a, b) => a.name.localeCompare(b.name));
  $("qvModels").innerHTML = usable.map(m => `<option value="${A.esc(m.name)}"></option>`).join("");

  const f = { model: $("qvModel"), year: $("qvYear"), hours: $("qvHours") }, out = $("qvOut"), note = $("qvNote"), go = $("qvGo");
  const find = text => { const k = norm(text); return k ? usable.find(m => m.key === k) : null; };

  function estimate(m, year, hours) {
    const age = Math.max(0, NOW - year);
    const vals = m.rows.map(r => {
      const used = r.sold ? r.eur : r.eur * (1 - ASK_DISCOUNT);
      return used * residual(m.cat, age) / residual(m.cat, r.year ? Math.max(0, NOW - r.year) : age);
    });
    const nSold = m.rows.filter(r => r.sold).length, nEff = nSold + 0.5 * (m.rows.length - nSold);
    const mid = median(vals) * (hours >= 0 ? hoursAdj(age, hours) : 1);
    const spread = Math.max(0.08, 0.20 - 0.02 * nEff) + 0.05;   // a little wider than the desk: condition is unknown here
    return { low: round(mid * (1 - spread)), high: round(mid * (1 + spread)), n: m.rows.length, nSold, nEff };
  }

  function update() {
    const m = find(f.model.value), y = parseInt(f.year.value, 10), hTxt = f.hours.value.replace(/[^\d]/g, "");
    const h = hTxt ? +hTxt : -1, yearOk = y >= 1980 && y <= NOW;
    let price = "", text = "";
    if (!f.model.value.trim()) text = "Pick a model to see a range.";
    else if (!m) text = "We don't have prices for that model yet. Send it below and we'll value it by hand.";
    else if (!yearOk) text = `${m.rows.length} prices for the ${m.name}. Add the year it was built.`;
    else {
      const r = estimate(m, y, h);
      if (r.nEff < 2) text = `Only ${r.n === 1 ? "one price" : r.n + " asking prices"} for the ${m.name}: too few for a range here. Send it below and we'll value it by hand.`;
      else {
        price = `${A.money(r.low)} to ${A.money(r.high)}`;
        const kind = r.nSold === 0 ? "all asking prices" : r.nSold === r.n ? "all actual sales" : `${r.nSold} of them actual sales`;
        text = `From ${r.n} prices for the ${m.name}, ${kind}, for a robot in good condition${h < 0 ? " with typical hours" : ""}. A quick check, not our valuation.`;
      }
    }
    out.textContent = price || "--";
    out.classList.toggle("empty", !price);
    note.textContent = text;
  }
  Object.values(f).forEach(el => el.addEventListener("input", update));
  update();

  go.addEventListener("click", () => {
    const m = find(f.model.value);
    if (m) { form.elements.make.value = m.make; form.elements.model.value = m.model; }
    else if (f.model.value.trim()) form.elements.model.value = f.model.value.trim().slice(0, 80);
    if (f.year.value.trim()) form.elements.year.value = f.year.value.trim().slice(0, 4);
    if (f.hours.value.trim()) form.elements.hours.value = f.hours.value.trim().slice(0, 10);
    const next = [...form.querySelectorAll("input[required]")].find(i => !i.value.trim()) || form.elements.location;
    $("form").scrollIntoView({ block: "start" });
    next.focus({ preventScroll: true });
  });
})();
