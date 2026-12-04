/* Checkout (checkout/?listing=ID, or ?model=ID to ask us to source a model): add-ons, payment, details, send.
   The request is saved to our database when accounts are on (signed in or as a guest), otherwise sent by email.
   Nothing is charged: a sale only happens once the buyer, seller and lender sign the written terms. */
(async function () {
  const A = window.ASSAY, M = A.market, B = window.ASSAY_BACKEND, e = A.esc, money = A.money, num = A.num, $ = A.$;
  const CFG = M.CFG, ADDONS = window.AI_ADDONS || {};
  await M.load();
  const lid = A.param("listing"), mid = A.param("model");
  let setup = null; try { setup = JSON.parse(sessionStorage.getItem("assay-setup") || "null"); } catch (x) {}
  let l = lid ? M.byId(lid) : null;
  if (l && !M.isReady(l)) l = null;                       // only assayed robots can be bought
  const m = M.modelById(mid || (l && l.catalogId));
  if (setup && m && setup.modelId !== m.id) setup = null;   // finder context only applies to the same model
  const box = $("co");

  if (!l && !m) {
    $("coTitle").textContent = "Nothing to check out";
    $("steps").hidden = true;
    box.innerHTML = M.emptyState({ label: lid ? "Not available to buy" : "No robot chosen", text: lid
      ? "This robot isn't available to buy yet: buying opens once its Health Check and valuation are done. You can ask us to tell you when it's ready."
      : "Choose a robot in the shop first, or describe the job and we'll suggest one." }) +
      `<div class="actions" style="margin-top:16px;max-width:560px"><a class="btn" href="../shop/#browse">Robots for sale</a>${lid ? `<a class="btn secondary" href="${M.notifyUrl(lid)}">Notify me</a>` : `<a class="btn secondary" href="../shop/#finder">Find a robot for a job</a>`}</div>`;
    return;
  }

  const kind = l ? "order" : "source";
  const robot = l ? `${l.make} ${l.model}, ${l.year}, ${M.hoursText(l)}` : `${m.make} ${m.model}`;
  const addons = setup ? (setup.addons || []) : [];
  const tool = setup ? setup.tool : null;
  $("coTitle").textContent = l ? `Buy: ${l.make} ${l.model}` : `Request: ${m.make} ${m.model}`;
  document.title = `${$("coTitle").textContent}: Assay`;

  box.innerHTML = `<div class="co">
  <form id="coForm" novalidate>
    ${l && l.example ? `<p class="notice warn" style="margin-top:0"><b>Example listing.</b> This robot illustrates the format and is not for sale. You can still try the checkout.</p>` : ""}
    ${!l ? `<p class="notice" style="margin-top:0">Not in stock. We'll source a ${e(m.make + " " + m.model)} from lenders, integrators and dealers and come back with options and prices.</p>` : ""}
    <section class="cosec" aria-labelledby="s1"><h2 id="s1"><span class="step">1</span>Add to your order</h2>
      ${setup && setup.taskLabel ? `<p class="small" style="margin-top:0">For your task: <b>${e(setup.taskLabel)}</b>${setup.load ? `, ${Number(setup.load).toFixed(1)} kg load` : ""}${setup.reach ? `, ${num(setup.reach)} mm reach` : ""}</p>` : ""}
      <div class="opts">
        <label class="opt"><input type="checkbox" name="tooling" ${tool ? "checked" : ""}><span>Quote for tooling<span class="note">${e(tool || "Gripper or tool to suit your parts")}</span></span></label>
        ${addons.map((a, i) => `<label class="opt"><input type="checkbox" name="ai${i}" ${a.maturity.startsWith("Pilot") ? "" : "checked"}><span>${a.maturity.startsWith("Pilot") ? "Discuss a pilot" : "Quote for AI / vision"}: ${e(a.name)} <span class="badge ${a.maturity.startsWith("Pilot") ? "b-warn" : "b-good"}">${e(a.maturity)}</span><span class="note">Examples: ${a.examples.map(e).join(", ")}</span></span></label>`).join("")}
        <label class="opt"><input type="checkbox" name="integrator"><span>Introduce me to an integrator for installation<span class="note">Cell design, safety risk assessment and commissioning</span></span></label>
      </div>
    </section>
    <section class="cosec" aria-labelledby="s2"><h2 id="s2"><span class="step">2</span>How would you like to pay?</h2>
      <div class="opts">
        <label class="opt"><input type="radio" name="pay" value="full" checked><span>Pay in full<span class="note">Invoice after we confirm availability. Bank transfer.</span></span></label>
        <label class="opt"><input type="radio" name="pay" value="monthly"><span>Pay monthly${l ? `: about ${money(M.monthly(l.price), l.currency)}/month` : ""}<span class="note">Through a partner lender, subject to approval. ${l ? `Illustrative: ${CFG.finance.termMonths} months, ${CFG.finance.depositPercent}% deposit, ${CFG.finance.aprPercent}% APR.` : "We'll send options with the quote."}</span></span></label>
      </div>
    </section>
    <section class="cosec" aria-labelledby="s3"><h2 id="s3"><span class="step">3</span>Your details</h2>
      <p class="small" id="acctNote" style="margin-top:0"></p>
      <div class="form">
        <label>Name<input name="name" required maxlength="120" autocomplete="name"></label>
        <label>Company<input name="company" required maxlength="160" autocomplete="organization"></label>
        <label>Email<input name="email" type="email" required maxlength="254" autocomplete="email"></label>
        <label>Country<input name="country" required maxlength="60" autocomplete="country-name"></label>
        <label class="full">Anything else?<textarea name="notes" maxlength="2000" rows="3" placeholder="e.g. delivery date, cycle time, existing equipment"></textarea></label>
      </div>
      <p class="small">Your details are used only for this request: see the <a href="../privacy.html" target="_blank" rel="noopener">privacy notice</a>. Sending this doesn't create a contract or reserve the robot (<a href="../terms.html#orders" target="_blank" rel="noopener">terms</a>).</p>
      <div class="msg" id="coMsg" role="alert"></div>
      <div class="actions" style="max-width:520px"><button type="submit" class="big" id="sendBtn">${l ? "Send order request" : "Send request"}</button><a class="btn secondary" href="${l ? M.robotUrl(l.id) : "../shop/#finder"}">Back</a></div>
    </section>
  </form>
  <aside class="summary2" aria-label="Order summary">
    <h2>Summary</h2>
    ${l ? M.media(l, false) : M.modelImage(m)}
    <div><b>${e(l ? l.make + " " + l.model : m.make + " " + m.model)}</b><div class="meta">${l ? `<span>${l.year}</span><span>${M.hoursText(l)}</span><span>${e(l.country)}</span>` : `<span>${m.cobot ? "Cobot" : "Industrial robot"}</span><span>${m.payloadKg} kg</span><span>${num(m.reachMm)} mm</span>`}</div></div>
    ${l ? M.hallmark(l) : ""}
    <div>
      <div class="line"><span>Robot</span><span>${l ? money(l.price, l.currency) : "Quote to follow"}</span></div>
      <div class="line"><span>Add-ons</span><span id="sumAdd">None</span></div>
      <div class="line"><span>Payment</span><span id="sumPay">In full</span></div>
      <div class="line total"><span>Today</span><span>€0</span></div>
    </div>
    <p class="small" style="margin:0">No payment is taken on this site. Delivery, warranty and when ownership passes are set in the written terms of sale.</p>
  </aside></div>`;

  const form = $("coForm");
  const summary = () => {
    const d = new FormData(form), n = ["tooling", "integrator", ...addons.map((_, i) => "ai" + i)].filter(k => d.get(k)).length;
    $("sumAdd").textContent = n ? `${n} quote${n === 1 ? "" : "s"} requested` : "None";
    $("sumPay").textContent = d.get("pay") === "monthly" ? (l ? `~${money(M.monthly(l.price), l.currency)}/mo` : "Monthly") : "In full";
  };
  form.addEventListener("change", summary); summary();

  /* Signed in: fill in the details from the account */
  let user = null;
  if (B.configured) {
    user = await B.user();
    if (user) {
      const p = await B.profile();
      if (p.data) { form.elements.name.value = p.data.full_name || ""; form.elements.company.value = p.data.company || ""; form.elements.country.value = p.data.country || ""; }
      form.elements.email.value = user.email || "";
      $("acctNote").textContent = "Filled in from your account. This request will appear in your account.";
    } else $("acctNote").innerHTML = `<a href="../login/?next=${encodeURIComponent(location.pathname + location.search)}">Sign in</a> to fill this in and track the request, or continue as a guest.`;
  } else $("acctNote").remove();

  function extras(d) {
    return { tooling: d.get("tooling") ? (tool || "to suit parts") : null, integrator: !!d.get("integrator"),
      ai: addons.filter((_, i) => d.get("ai" + i)).map(a => a.name), task: setup ? setup.taskLabel : null,
      load_kg: setup ? setup.load : null, reach_mm: setup ? setup.reach : null, example: !!(l && l.example) };
  }
  function emailText(ref, d, x) {
    return [`Reference: ${ref}`, l ? `Robot: ${robot}, listing ${l.id}${l.example ? " (EXAMPLE LISTING)" : ""}` : `Robot requested: ${robot} (not in stock)`,
      l ? `Price: ${money(l.price, l.currency)}` : null, x.task ? `Task: ${x.task}` : null, x.tooling ? `Add: tooling quote (${x.tooling})` : null,
      ...x.ai.map(n => `Add: AI / vision (${n})`), x.integrator ? "Add: integrator introduction" : null,
      `Payment: ${d.get("pay") === "monthly" ? "monthly through a partner lender" : "pay in full"}`,
      `Name: ${d.get("name")}`, `Company: ${d.get("company")}`, `Email: ${d.get("email")}`, `Country: ${d.get("country")}`, d.get("notes") ? `Notes: ${d.get("notes")}` : null].filter(Boolean).join("\n");
  }

  form.addEventListener("submit", async ev => {
    ev.preventDefault();
    const bad = [...form.querySelectorAll("input[required]")].find(i => !i.checkValidity());
    if (bad) { $("coMsg").textContent = bad.name === "email" ? "Enter a valid email address." : `Please fill in your ${bad.name}.`; bad.focus(); return; }
    const d = new FormData(form), x = extras(d), ref = B.newRef(l ? "ORD" : "REQ");
    const row = { ref, kind, listing_id: l ? l.id : null, model_id: m ? m.id : null, robot: robot.slice(0, 160), payment: d.get("pay"), extras: x,
      name: String(d.get("name")).trim(), company: String(d.get("company")).trim(), email: String(d.get("email")).trim(), country: String(d.get("country")).trim(), notes: String(d.get("notes") || "").trim() || null };
    B.log(l ? "order" : "request", { ref, model: m ? `${m.make} ${m.model}` : robot.slice(0, 160), listing: l ? l.id : "",
      inStock: l ? (l.example ? "example listing" : "yes") : "sourced", payment: row.payment, country: row.country, task: x.task || "" });
    let saved = false;
    if (B.configured) {
      $("sendBtn").disabled = true; $("sendBtn").textContent = "Sending…"; $("coMsg").textContent = "";
      const r = await B.sendRequest(row);
      $("sendBtn").disabled = false; $("sendBtn").textContent = l ? "Send order request" : "Send request";
      if (r.error && !CFG.contactEmail) { $("coMsg").textContent = r.error; return; }
      saved = !r.error;
    }
    const text = emailText(ref, d, x);
    const mail = CFG.contactEmail ? `mailto:${CFG.contactEmail}?subject=${encodeURIComponent(`${ref}: ${l ? "Order request" : "Robot request"}, ${l ? l.make + " " + l.model : m.make + " " + m.model}`)}&body=${encodeURIComponent(text)}` : "";
    try { sessionStorage.removeItem("assay-setup"); } catch (x) {}
    [...$("steps").children].forEach(li => li.classList.add("on"));
    $("coTitle").textContent = "Request sent";
    document.querySelector(".pageHead .lede").textContent = "";
    box.innerHTML = `<div class="done" role="status">
      <span class="label">Your reference</span><div class="ref">${e(ref)}</div>
      ${saved ? `<p style="margin:0">We've received your request. We'll confirm availability by email to <b>${e(row.email)}</b> within 1 working day.</p>`
              : `<p style="margin:0">Your email app should open with this request. Send it and we'll confirm availability within 1 working day. If it doesn't open, copy the request below and email it to ${e(CFG.contactEmail)}.</p>`}
      <ol class="steps"><li><span>01</span><span>We confirm the robot is available${l ? "" : " or find one"} and check the details with the seller.</span></li>
        <li><span>02</span><span>${d.get("pay") === "monthly" ? "We send a finance application from a partner lender." : "We send an invoice and the terms of sale."}</span></li>
        <li><span>03</span><span>You sign the terms of sale; delivery and any add-ons are arranged.</span></li></ol>
      ${saved ? "" : `<pre class="summary" id="orderPre">${e(text)}</pre><div class="actions" style="max-width:520px"><button type="button" class="secondary" id="copyBtn">Copy request</button>${mail ? `<a class="btn secondary" href="${e(mail)}">Open email again</a>` : ""}</div>`}
      <div class="actions" style="max-width:560px">${user ? `<a class="btn" href="../account/#requests">See it in your account</a>` : `<a class="btn" href="../shop/">Back to the shop</a>`}<a class="btn secondary" href="../resources/">Resources</a></div>
    </div>`;
    if (!saved && mail) location.href = mail;
    const cp = $("copyBtn"); if (cp) cp.addEventListener("click", async () => { try { await navigator.clipboard.writeText(text); cp.textContent = "Copied"; } catch (x) { cp.textContent = "Select the text above to copy"; } });
    window.scrollTo({ top: 0, behavior: A.reduceMotion() ? "auto" : "smooth" });
  });
})();
