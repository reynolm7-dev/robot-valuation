/* Resources hub and guides: old-anchor redirects, the finance calculator, the lender email link and the sell form.
   Each part runs only on the page that has it. */
(function () {
  const A = window.ASSAY, B = window.ASSAY_BACKEND, $ = A.$;
  // The guides used to be sections of resources/. Send old links (resources/#sell and so on) to their pages.
  const MOVED = { valuations: "how-we-value.html", health: "health-checks.html", compliance: "compliance.html",
    finance: "finance.html", calc: "finance.html#calc", sell: "sell.html", lenders: "lenders.html" };
  const old = location.hash.slice(1);
  if (MOVED[old] && /\/resources\/(index\.html)?$/.test(location.pathname)) { location.replace(MOVED[old]); return; }
  const CFG = window.EXCHANGE_CONFIG || { contactEmail: "", finance: { aprPercent: 9.5, termMonths: 36, depositPercent: 10 } };
  const apr = CFG.finance.aprPercent;
  const pay = (P, aprPct, n) => { const r = aprPct / 100 / 12; return r ? P * r / (1 - Math.pow(1 + r, -n)) : P / n; };
  function calc() {
    const price = Math.max(0, +$("cPrice").value || 0), dep = Math.min(50, Math.max(0, +$("cDep").value || 0)), n = +$("cTerm").value;
    const D = price * dep / 100, P = price - D, pm = pay(P, apr, n), interest = pm * n - P;
    $("cOut").textContent = price ? `About ${A.money(pm)}/month for ${n} months` : "Enter a price";
    $("cNote").textContent = price ? `After a ${dep}% deposit of ${A.money(D)}, at an illustrative ${apr}% APR. Total repaid about ${A.money(pm * n + D)}. Partner lenders set the actual terms, subject to status.` : "";
    if ($("cSplit")) {
      const parts = [["spDep", D, "Deposit, paid up front"], ["spLoan", P, "Borrowed from the lender"], ["spInt", interest, "Interest over the term"]].filter(x => x[1] > 0), tot = parts.reduce((t, x) => t + x[1], 0) || 1;
      $("cSplit").innerHTML = price ? `<div class="spBar">${parts.map(([c, v]) => `<i class="${c}" style="flex:${v / tot}"></i>`).join("")}</div><dl class="spKey">${parts.map(([c, v, t]) => `<div><dt><i class="${c}"></i>${A.money(v)}</dt><dd>${t} (${Math.round(v / tot * 100)}%)</dd></div>`).join("")}</dl>` : "";
    }
    if ($("cTerms")) $("cTerms").innerHTML = price ? `<table class="gtable wide termTable"><thead><tr><th>Term</th><th>Per month</th><th>Interest</th><th>Total paid</th></tr></thead><tbody>${[24, 36, 48, 60].map(t => {
      const m = pay(P, apr, t); return `<tr${t === n ? ' class="sel"' : ""}><th>${t} months</th><td>${A.money(m)}</td><td>${A.money(m * t - P)}</td><td>${A.money(m * t + D)}</td></tr>`; }).join("")}</tbody></table>` : "";
  }
  if ($("calc")) { $("calc").addEventListener("input", calc); calc(); }
  if (CFG.contactEmail && $("lenderMail")) $("lenderMail").href = `mailto:${CFG.contactEmail}?subject=${encodeURIComponent("Lender valuation")}`;

  /* Seller intake (STA-42). Sends to the database when accounts are on, otherwise to the "Seller intake" tab of the
     Assay sheet, otherwise opens an email. Photos always come by email, quoting the reference. */
  const msg = (t, ok = true) => { $("sellMsg").textContent = t; $("sellMsg").classList.toggle("ok", ok); };
  const NEED = { make: "Tell us the make, from the data plate.", model: "Tell us the model.", location: "Tell us where the robot is.",
                 name: "Tell us your name.", email: "Enter a valid email address." };
  if ($("sellForm")) $("sellForm").addEventListener("submit", async ev => {
    ev.preventDefault(); const f = ev.target, btn = f.querySelector("button[type=submit]");
    const bad = [...f.querySelectorAll("input[required]")].find(i => !i.value.trim() || !i.checkValidity());
    if (bad) { msg(NEED[bad.name] || "Fill in the highlighted field.", false); bad.focus(); return; }
    const fd = new FormData(f), v = k => String(fd.get(k) || "").trim();
    if (v("website")) return;   // filled in only by spam bots
    const ref = B.newRef("SL");
    const d = { ref, make: v("make"), model: v("model"), year: v("year"), hours: v("hours"), location: v("location"), qty: v("qty") || "1",
      installed: v("installed"), reason: v("reason"), includes: [fd.get("controller") && "Controller", fd.get("pendant") && "Teach pendant"].filter(Boolean).join(", ") || "Arm only",
      price: v("price"), name: v("name"), company: v("company"), email: v("email"), notes: v("notes") };
    const robot = `${d.make} ${d.model}`;
    btn.disabled = true; msg("Sending…");
    B.log("sell", { model: robot, year: d.year, qty: d.qty, country: d.location, ref });

    let sent = false;
    if (B.configured) { const { email, ...rest } = d; const r = await B.sendLead("sell", email, rest); sent = !r.error; }
    if (!sent) sent = await B.intake(d);
    btn.disabled = false;

    const lines = [`Reference: ${ref}`, `Robot: ${robot}`, `Year: ${d.year || "not known"}`, `Hours: ${d.hours || "not known"}`, `How many: ${d.qty}`,
      `Where: ${d.location}`, `Installed: ${d.installed}`, `Comes with: ${d.includes}`, `Why for sale: ${d.reason}`, `Asking price: ${d.price ? "€" + d.price : "none yet"}`,
      `Name: ${d.name}`, `Company: ${d.company}`, `Email: ${d.email}`, `Notes: ${d.notes}`];
    const guide = new URL("health-checks.html#photos", location.href).href;
    const photoMail = CFG.contactEmail ? `mailto:${CFG.contactEmail}?subject=${encodeURIComponent(`${ref}: photos of ${robot}`)}&body=${encodeURIComponent(`Photos attached: the full arm, the controller with its pendant, and the data plate.\n\n${ref}, ${robot}\n\nHow to take them: ${guide}`)}` : "";
    const fullMail = CFG.contactEmail ? `mailto:${CFG.contactEmail}?subject=${encodeURIComponent(`${ref}: robot to sell, ${robot}`)}&body=${encodeURIComponent(lines.join("\n") + `\n\nPlease attach three photos: the full arm, the controller with its pendant, and the data plate. How to take them: ${guide}`)}` : "";
    if (!sent && !fullMail) { msg("Requests can't be sent yet. Please try again later.", false); return; }

    const e = A.esc;
    $("sellPanel").innerHTML = `<div class="done" role="status" tabindex="-1" id="sellDone">
      <span class="label">Your reference</span><div class="ref">${e(ref)}</div>
      <p style="margin:0">${sent ? `Thanks, ${e(d.name)}. We've got the details of your ${e(robot)}.`
        : `Your email app should open with the details. Send it, with the photos attached.`}</p>
      <ol class="steps">
        <li><span>01</span><span>${sent ? "Email us three photos" : "Attach three photos"}: the full arm, the controller with its pendant, and the data plate. Quote ${e(ref)}. <a href="health-checks.html#photos">How to take them</a>.</span></li>
        <li><span>02</span><span>We reply within 1 working day, value the robot and book the Health Check: a video walk-round, or a visit in the Dublin area.</span></li>
        <li><span>03</span><span>It's listed as coming soon, at your price. Buyers can buy once the Health Check is done.</span></li></ol>
      <div class="actions" style="max-width:560px">${sent ? (photoMail ? `<a class="btn" href="${e(photoMail)}">Email the photos</a>` : "") : `<a class="btn" href="${e(fullMail)}">Open email again</a>`}<a class="btn secondary" href="health-checks.html">About the Health Check</a></div>
      ${sent && CFG.contactEmail ? `<p class="small" style="margin:0">Or send them from any email to ${e(CFG.contactEmail)}.</p>` : ""}
    </div>`;
    $("sellDone").focus({ preventScroll: true });
    $("sellPanel").scrollIntoView({ behavior: A.reduceMotion() ? "auto" : "smooth", block: "start" });
    if (!sent) location.href = fullMail;
  });

  /* ---------- Guide visuals ---------- */
  // The same curve as the valuation desk (site/resources/valuation/): declining balance with a floor.
  const CURVE = { cobot: { rate: 0.135, floor: 0.12, band: [0.111, 0.164], fitted: true }, arm: { rate: 0.094, floor: 0.15, band: [0.058, 0.127], fitted: true }, amr: { rate: 0.22, floor: 0.08 }, humanoid: { rate: 0.35, floor: 0.05 } };
  const resid = (c, age, rate = c.rate) => Math.max(c.floor, Math.pow(1 - rate, Math.max(0, age)));
  const NS = "http://www.w3.org/2000/svg";
  const pct = v => Math.round(v * 100) + "%";

  // A line chart in plain SVG: one y-axis, recessive grid, crosshair tooltip. series: [{ys, cls, label}], band: [lo[], hi[]].
  function lineChart(el, { xs, series, band, yMax, yFmt, xFmt, xTicks, tip }) {
    // Round the axis to a tidy step (1, 2, 2.5 or 5 times a power of ten).
    const raw = yMax / 4, p10 = Math.pow(10, Math.floor(Math.log10(raw))), stepY = [1, 2, 2.5, 5, 10].map(f => f * p10).find(v => v >= raw); yMax = stepY * 4;
    const W = Math.max(280, el.clientWidth), H = W < 520 ? 220 : 280, m = { l: 52, r: 16, t: 12, b: 32 };
    const X = i => m.l + (W - m.l - m.r) * (xs[i] - xs[0]) / (xs[xs.length - 1] - xs[0]), Y = v => m.t + (H - m.t - m.b) * (1 - v / yMax);
    const path = ys => ys.map((v, i) => (i ? "L" : "M") + X(i).toFixed(1) + " " + Y(v).toFixed(1)).join("");
    let g = "";
    for (let k = 0; k <= 4; k++) { const v = stepY * k; g += `<line class="grid" x1="${m.l}" x2="${W - m.r}" y1="${Y(v)}" y2="${Y(v)}"/><text class="ax" x="${m.l - 8}" y="${Y(v) + 4}" text-anchor="end">${yFmt(v)}</text>`; }
    if (W < 520) xTicks = [xTicks[0], xTicks[Math.floor(xTicks.length / 2)], xTicks[xTicks.length - 1]];
    xTicks.forEach((i, k) => { g += `<text class="ax" x="${X(i)}" y="${H - 10}" text-anchor="${k === 0 ? "start" : k === xTicks.length - 1 ? "end" : "middle"}">${xFmt(xs[i])}</text>`; });
    if (band) g += `<path class="band" d="${path(band[1])}${band[0].map((v, i) => "L" + X(band[0].length - 1 - i).toFixed(1) + " " + Y(band[0][band[0].length - 1 - i]).toFixed(1)).join("")}Z"/>`;
    series.forEach(s => { g += `<path class="ln ${s.cls}" d="${path(s.ys)}"/>`; });
    el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true">${g}<g class="hover" display="none"><line class="xh" y1="${m.t}" y2="${H - m.b}"/>${series.map(s => `<rect class="dot ${s.cls}" width="8" height="8"/>`).join("")}</g></svg><div class="tip" hidden></div>`;
    const svg = el.querySelector("svg"), hv = svg.querySelector(".hover"), xh = svg.querySelector(".xh"), dots = svg.querySelectorAll(".dot"), tp = el.querySelector(".tip");
    const show = cx => {
      const r = svg.getBoundingClientRect(), x = (cx - r.left) * W / r.width;
      let i = 0, best = 1e9; xs.forEach((_, k) => { const d = Math.abs(X(k) - x); if (d < best) { best = d; i = k; } });
      hv.removeAttribute("display"); xh.setAttribute("x1", X(i)); xh.setAttribute("x2", X(i));
      series.forEach((s, k) => { dots[k].setAttribute("x", X(i) - 4); dots[k].setAttribute("y", Y(s.ys[i]) - 4); });
      tp.hidden = false; tp.innerHTML = tip(i);
      const left = X(i) * r.width / W; tp.style.left = Math.min(r.width - tp.offsetWidth, Math.max(0, left - tp.offsetWidth / 2)) + "px";
    };
    svg.addEventListener("pointermove", ev => show(ev.clientX));
    svg.addEventListener("pointerleave", () => { tp.hidden = true; hv.setAttribute("display", "none"); });
  }
  const onResize = fn => { let t; addEventListener("resize", () => { clearTimeout(t); t = setTimeout(fn, 150); }); };

  // How we value: the curve for each kind of robot.
  if ($("curveChart")) {
    let cat = "cobot";
    const NOTE = { cobot: "Cobot: 13.5% a year, fitted to 11 used prices of 3 models. Shaded: the range from the lowest and highest estimates of the price when new, 11% to 16.5%. Floor 12% of the price when new.",
      arm: "Industrial arm: 9.4% a year, fitted to 31 used prices of 7 models. Shaded: the range from the lowest and highest estimates of the price when new, 6% to 12.5%. Floor 15%.", amr: "Mobile robot: 22% a year, floor 8%. A placeholder rate until we have enough sales.", humanoid: "Humanoid: 35% a year, floor 5%. A placeholder rate until we have enough sales." };
    const draw = () => {
      const c = CURVE[cat], xs = Array.from({ length: 13 }, (_, i) => i), ys = xs.map(a => resid(c, a));
      const band = c.band && [xs.map(a => resid(c, a, c.band[1])), xs.map(a => resid(c, a, c.band[0]))];
      lineChart($("curveChart"), { xs, series: [{ ys, cls: "s1" }], band, yMax: 1, yFmt: pct, xFmt: a => a === 0 ? "New" : a + " yr", xTicks: [0, 2, 4, 6, 8, 10, 12],
        tip: i => `<b>${i === 0 ? "New" : i + (i === 1 ? " year" : " years")} old</b><span>Keeps ${pct(ys[i])} of its price when new${band ? ` (range ${pct(band[0][i])} to ${pct(band[1][i])})` : ""}</span>` });
      $("curveNote").textContent = NOTE[cat];
      $("curveTable").innerHTML = `<table class="gtable wide"><thead><tr><th>Age</th><th>Share of price when new</th>${band ? "<th>Range</th>" : ""}</tr></thead><tbody>${xs.map(i => `<tr><th>${i === 0 ? "New" : i + " yr"}</th><td>${pct(ys[i])}</td>${band ? `<td>${pct(band[0][i])} to ${pct(band[1][i])}</td>` : ""}</tr>`).join("")}</tbody></table>`;
    };
    document.querySelectorAll("#curveFig .seg button").forEach(b => b.addEventListener("click", () => {
      cat = b.dataset.cat; document.querySelectorAll("#curveFig .seg button").forEach(x => x.setAttribute("aria-pressed", x === b)); draw(); }));
    draw(); onResize(draw);
  }

  // Health Checks: the seals exactly as listings show them.
  document.querySelectorAll("[data-seal]").forEach(el => {
    const ok = el.dataset.seal === "passed", TK = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="square" aria-hidden="true"><path d="M3 8.5 6.5 12 13 4.5"/></svg>', FL = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="square" aria-hidden="true"><path d="M8 3v6M8 12.5v.5"/></svg>';
    const item = (good, t) => `<span class="as-hallmark__item as-hallmark__item--${good ? "ok" : "flag"}">${good ? TK : FL}${t}</span>`;
    el.innerHTML = `<div class="as-hallmark" role="group" aria-label="Example Assay hallmark"><span class="as-hallmark__mark">${A.MARK}Assayed</span><span class="as-hallmark__items">${item(true, "Valued")}${item(ok, ok ? "Health Check" : "Health Check: see notes")}${item(ok, ok ? "EU pack 5/5" : "EU pack 4/5")}</span></div>`;
  });

  // Lenders: robot value against loan balance over the term.
  if ($("ltChart")) {
    const run = () => {
      const c = CURVE[$("ltCat").value], V0 = Math.max(0, +$("ltVal").value || 0), age = Math.max(0, +$("ltAge").value || 0), L = Math.max(0, +$("ltLoan").value || 0), a = Math.max(0, +$("ltApr").value || 0), n = +$("ltTerm").value;
      const r = a / 100 / 12, pm = pay(L, a, n), xs = Array.from({ length: n + 1 }, (_, k) => k);
      const val = xs.map(k => V0 * resid(c, age + k / 12) / resid(c, age)), bal = xs.map(k => Math.max(0, r ? L * Math.pow(1 + r, k) - pm * (Math.pow(1 + r, k) - 1) / r : L - pm * k));
      const yMax = Math.max(...val, ...bal, 1) * 1.08, step = n / 6;
      lineChart($("ltChart"), { xs, series: [{ ys: val, cls: "s1" }, { ys: bal, cls: "s2" }], yMax, yFmt: v => "€" + Math.round(v / 1000) + "k", xFmt: k => k === 0 ? "Today" : "Month " + k, xTicks: [0, 1, 2, 3, 4, 5, 6].map(i => Math.round(i * step)),
        tip: k => `<b>${k === 0 ? "Today" : "Month " + k}</b><span>Robot value ${A.money(val[k])}</span><span>Loan balance ${A.money(bal[k])}</span><span>${val[k] >= bal[k] ? "Value above balance by " + A.money(val[k] - bal[k]) : "Balance above value by " + A.money(bal[k] - val[k])}</span>` });
      const gaps = xs.map(k => val[k] - bal[k]), worst = gaps.indexOf(Math.min(...gaps)), under = xs.filter(k => gaps[k] < 0);
      $("ltOut").innerHTML = `<div><dt>${V0 ? Math.round(L / V0 * 100) + "%" : "–"}</dt><dd>Loan to value today</dd></div><div><dt>${A.money(val[n])}</dt><dd>Projected value at month ${n}</dd></div>` +
        (under.length ? `<div class="bad"><dt>Months ${under[0]} to ${under[under.length - 1]}</dt><dd>Balance above the robot's value</dd></div>` : `<div><dt>${A.money(gaps[worst])}</dt><dd>Smallest margin of value over balance, month ${worst}</dd></div>`);
      $("ltTable").innerHTML = `<table class="gtable wide"><thead><tr><th>Month</th><th>Robot value</th><th>Loan balance</th></tr></thead><tbody>${xs.filter(k => k % 6 === 0 || k === n).map(k => `<tr><th>${k}</th><td>${A.money(val[k])}</td><td>${A.money(bal[k])}</td></tr>`).join("")}</tbody></table>`;
    };
    $("lt").addEventListener("input", run); run(); onResize(run);
  }
})();
