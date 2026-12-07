/* Robot page (shop/robot.html?id=EX-0001): photos, price against valuation, hallmark, Health Check, compliance pack,
   monthly price, Buy and Save. */
(async function () {
  const A = window.ASSAY, M = A.market, B = window.ASSAY_BACKEND, e = A.esc, money = A.money, num = A.num, $ = A.$;
  await M.load();
  const id = A.param("id"), l = id && M.byId(id), box = $("robot");
  if (!l) {
    document.title = "Robot not found: Assay";
    box.innerHTML = `<h1 class="sr">Robot not found</h1>` + M.emptyState({ label: "Robot not found", text: "This robot isn't listed, or it has been sold. Browse the robots for sale, or tell us what you need and we'll look for one." }) +
      `<div class="actions" style="margin-top:16px;max-width:520px"><a class="btn" href="./#browse">Robots for sale</a><a class="btn secondary" href="./#want">Tell us what you need</a></div>`;
    return;
  }
  const name = `${l.make} ${l.model}`, f = M.CFG.finance, m = M.modelById(l.catalogId), ready = M.isReady(l), V = l.valuation, P = l.price || (V && V.mid);
  document.title = `${name}: Assay`; $("crumb").textContent = name;
  const lo = V ? Math.min(V.low, P) * 0.92 : 0, hi = V ? Math.max(V.high, P) * 1.08 : 1, pos = x => ((x - lo) / (hi - lo) * 100).toFixed(1) + "%";
  const icon = r => r === "pass" || r === "provided" ? `<span class="ok" title="Passed">${M.SVG_CHECK}</span>` : r === "flag" || r === "requested" ? `<span class="warn" title="Needs attention">${M.SVG_FLAG}</span>` : `<span class="bad" title="Missing">${M.SVG_CROSS}</span>`;

  box.innerHTML = `<div class="detail">
    <div>
      ${M.gallery(l)}
      <section class="dsec"><h2>Overview</h2>
        <div class="kv">
          <div><div class="k">Year</div><div class="v">${l.year}</div></div>
          <div><div class="k">Hours</div><div class="v">${l.hours != null ? num(l.hours) : "To confirm"}</div></div>
          <div><div class="k">Location</div><div class="v">${e(l.country)}</div></div>
          ${m ? `<div><div class="k">Payload</div><div class="v">${m.payloadKg} kg</div></div><div><div class="k">Reach</div><div class="v">${num(m.reachMm)} mm</div></div><div><div class="k">Type</div><div class="v">${m.cobot ? "Cobot" : "Industrial"}</div></div>` : ""}
        </div>
        ${m && m.specSource !== "datasheet" ? `<p class="small">${m.specSource === "model-name" ? "Payload and reach taken from the model designation." : "Specs to confirm against the manufacturer's datasheet."}</p>` : ""}
        ${m ? `<p class="small">Typical jobs: ${m.tasks.map(t => e((window.ROBOT_TASKS[t] || {}).label || t)).join(", ")}. <a href="../resources/capabilities.html#${e(m.id)}">Compare capabilities</a></p>` : ""}
      </section>
      <section class="dsec"><h2>Price vs our valuation</h2>
        ${V ? `<div class="range" role="img" aria-label="Valuation range ${money(V.low, l.currency)} to ${money(V.high, l.currency)}${l.price ? "; price " + money(l.price, l.currency) : ""}">
          <div class="band" style="left:${pos(V.low)};width:calc(${pos(V.high)} - ${pos(V.low)})"></div>
          ${l.price ? `<div class="pin" style="left:${pos(l.price)}" title="Price"></div>` : ""}</div>
        <div class="range-labels"><span>Valuation ${money(V.low, l.currency)}–${money(V.high, l.currency)} (mid ${money(V.mid, l.currency)})</span><span>Confidence: ${e(V.confidence)}</span></div>
        <p class="small">${l.price ? M.vsValuation(l).text + ". " : ""}Built from actual sale prices of comparable robots. The full valuation report, with comparables, is available on request. <a href="../resources/valuation/">How we value robots</a></p>`
        : `<p class="small">Not valued yet. We value every robot from actual sale prices of the same model, then show the price against that range.</p>`}
      </section>
      <section class="dsec"><h2>Health Check${l.healthCheck.date ? `, ${e(new Date(l.healthCheck.date + "T12:00:00").toLocaleDateString("en-IE", { day: "numeric", month: "long", year: "numeric" }))}` : ""}</h2>
        ${l.healthCheck.items.length ? `<ul class="list">${l.healthCheck.items.map(i => `<li><span class="dot">${icon(i.result)}</span><span>${e(i.name)}${i.note ? `<span class="note">${e(i.note)}</span>` : ""}</span></li>`).join("")}</ul>` : `<p class="small">Health Check not yet completed.</p>`}
        <p class="small"><a href="../resources/health-checks.html">What a Health Check covers</a></p>
      </section>
      <section class="dsec"><h2>EU compliance pack</h2>
        <ul class="list">${l.compliance.map(c => `<li><span class="dot">${icon(c.status)}</span><span>${e(c.name)} <span class="small">(${e(c.status)})</span>${c.note ? `<span class="note">${e(c.note)}</span>` : ""}</span></li>`).join("")}</ul>
        <p class="small"><a href="../resources/compliance.html">About compliance packs and the 2027 Machinery Regulation</a></p>
      </section>
      <section class="dsec"><h2>Included</h2><p style="margin:0">${l.includes.map(e).join(", ")}</p>${l.notes ? `<p class="small">${e(l.notes)}</p>` : ""}</section>
    </div>
    <aside class="buybox" aria-label="Buy this robot">
      <div>${l.example ? '<span class="badge ex">Example listing: not for sale</span>' : `<span class="idtag">${e(l.id)}</span>`}${ready ? "" : ' <span class="badge b-muted">Coming soon</span>'}</div>
      <h1>${e(name)}</h1>
      <div class="meta"><span>${l.year}</span><span>${M.hoursText(l)}</span><span>${e(l.category)}</span><span>${e(l.country)}</span>${l.source ? `<span>${e(l.source)}</span>` : ""}</div>
      <div>${l.price ? `<div class="price">${money(l.price, l.currency)}</div>` : `<div class="price price--soon">Price after valuation</div>`}
        ${ready ? `<div class="vs"><b>${M.vsValuation(l).text}</b> (${money(V.low, l.currency)} to ${money(V.high, l.currency)})</div>` : ""}</div>
      ${M.hallmark(l)}
      ${ready ? `<div class="fin">About <b>${money(M.monthly(l.price), l.currency)}/month</b> over ${f.termMonths} months, after a ${f.depositPercent}% deposit, at ${f.aprPercent}% APR. Illustrative: partner lenders set the actual terms, subject to status.</div>
        <div class="actions"><a class="btn big" href="${M.buyUrl(l.id)}">Buy this robot</a></div>`
        : `<p class="small" style="margin:0">Buying opens once the Health Check and valuation are done. We'll email you when it's ready.</p>
        <div class="actions"><a class="btn" href="${M.notifyUrl(l.id)}">Notify me</a></div>`}
      <div class="actions"><button type="button" class="secondary saveBtn" id="saveBtn" aria-pressed="false">Save</button><a class="btn secondary" href="./#finder">Will it fit my job?</a></div>
      <div class="msg" id="saveMsg" role="status"></div>
      <p class="small" style="margin:0">No payment is taken on this site. We confirm availability within 1 working day.</p>
    </aside>
  </div>`;
  M.wireGallery(l, box);

  /* Save to account: signed-in users only */
  const btn = $("saveBtn");
  const setSaved = on => { btn.setAttribute("aria-pressed", on); btn.textContent = on ? "Saved" : "Save"; };
  let user = null;
  if (B.configured) {
    user = await B.user();
    if (user) { const r = await B.saved(); if (r.data) setSaved(r.data.some(x => x.listing_id === l.id)); }
  }
  btn.addEventListener("click", async () => {
    if (!B.configured) { $("saveMsg").textContent = "Saving robots needs an account. Accounts open soon."; return; }
    if (!user) { location.href = A.url("login/?next=" + encodeURIComponent(location.pathname + location.search)); return; }
    const on = btn.getAttribute("aria-pressed") === "true";
    btn.disabled = true;
    const r = on ? await B.unsave(l.id) : await B.save(l.id);
    btn.disabled = false;
    if (r.error) { $("saveMsg").textContent = r.error; return; }
    setSaved(!on); $("saveMsg").textContent = on ? "" : "Saved to your account.";
    $("saveMsg").classList.add("ok");
  });
})();
