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
  function calc() {
    const price = Math.max(0, +$("cPrice").value || 0), dep = Math.min(50, Math.max(0, +$("cDep").value || 0)), n = +$("cTerm").value;
    const P = price * (1 - dep / 100), r = apr / 100 / 12, pm = r ? P * r / (1 - Math.pow(1 + r, -n)) : P / n;
    $("cOut").textContent = price ? `About ${A.money(pm)}/month for ${n} months` : "Enter a price";
    $("cNote").textContent = price ? `After a ${dep}% deposit of ${A.money(price * dep / 100)}, at an illustrative ${apr}% APR. Total repaid about ${A.money(pm * n + price * dep / 100)}. Partner lenders set the actual terms, subject to status.` : "";
  }
  if ($("calc")) { $("calc").addEventListener("input", calc); calc(); }
  if (CFG.contactEmail && $("lenderMail")) $("lenderMail").href = `mailto:${CFG.contactEmail}?subject=${encodeURIComponent("Lender valuation")}`;

  const msg = (t, ok = true) => { $("sellMsg").textContent = t; $("sellMsg").classList.toggle("ok", ok); };
  if ($("sellForm")) $("sellForm").addEventListener("submit", async ev => {
    ev.preventDefault(); const f = ev.target;
    const bad = [...f.querySelectorAll("input[required]")].find(i => !i.checkValidity());
    if (bad) { msg(bad.type === "email" ? "Enter a valid email address." : "Tell us the make and model.", false); bad.focus(); return; }
    const d = Object.fromEntries(new FormData(f)), email = d.email.trim(); delete d.email;
    if (B.configured) {
      const r = await B.sendLead("sell", email, d);
      if (!r.error) { f.reset(); msg(`Thanks. We'll email ${email} within 1 working day and ask for photos.`); return; }
      if (!CFG.contactEmail) { msg(r.error, false); return; }
    }
    if (!CFG.contactEmail) { msg("Requests can't be sent yet. Please try again later.", false); return; }
    const body = [`Make and model: ${d.model}`, `Year: ${d.year}`, `How many: ${d.qty}`, `Country: ${d.country}`, `Notes: ${d.notes}`, `Reply to: ${email}`].join("\n");
    location.href = `mailto:${CFG.contactEmail}?subject=${encodeURIComponent("Robots to sell: " + d.model)}&body=${encodeURIComponent(body)}`;
    msg(`Your email app should open. If it doesn't, email ${CFG.contactEmail} with the make, model, year and photos.`);
  });
})();
