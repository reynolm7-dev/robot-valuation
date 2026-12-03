/* Account: requests with a status track, saved robots, details, sign out and delete account. */
(async function () {
  const A = window.ASSAY, M = A.market, B = window.ASSAY_BACKEND, e = A.esc, $ = A.$;
  const box = $("acct");
  const TICK = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="square" aria-hidden="true"><path d="M3 8.5 6.5 12 13 4.5"/></svg>';

  if (!B.configured) {
    $("acctLede").textContent = "Accounts open soon. Until then you can buy without one: checkout sends your request by email, and we reply within 1 working day.";
    box.innerHTML = `<section class="acctSoon" aria-labelledby="soonH"><h2 id="soonH">With an account you'll be able to</h2>
      <ul class="ticks">${["Save robots and come back to them", "Follow each request from received to sold", "Check out with your details already filled in", "Request valuations, if you're a lender"].map(t => `<li>${TICK}<span>${t}</span></li>`).join("")}</ul>
      <div class="actions"><a class="btn" href="../shop/">Go to the shop</a><a class="btn secondary" href="../resources/">Resources</a></div></section>`;
    return;
  }
  const user = await B.user();
  if (!user) { location.replace(A.url("login/?next=" + encodeURIComponent(location.pathname))); return; }
  await M.load();
  const [prof, reqs, saved] = await Promise.all([B.profile(), B.myRequests(), B.saved()]);
  const p = prof.data || {}, list = reqs.data || [];
  const savedRows = (saved.data || []).map(s => M.byId(s.listing_id)).filter(Boolean);
  const open = list.filter(r => !["sold", "closed"].includes(r.status)).length;
  const ROLE = { buyer: "Buying robots", seller: "Selling robots", lender: "Valuing robots (lender)" };

  $("hello").textContent = p.full_name ? `Hello, ${p.full_name.split(" ")[0]}` : "Your account";
  $("acctLede").textContent = `Signed in as ${user.email}${p.company ? `, ${p.company}` : ""}.`;
  $("acctCount").innerHTML = `<span><b>${open}</b>open ${open === 1 ? "request" : "requests"}</span><span><b>${savedRows.length}</b>saved ${savedRows.length === 1 ? "robot" : "robots"}</span>`;

  // The order steps, in sequence. Finance only applies to monthly payment.
  const steps = r => [["new", "Received"], ["confirmed", "Confirmed"], ["quoted", "Quote sent"], ...(r.payment === "monthly" ? [["financing", "Finance"]] : []), ["sold", "Sold"]];
  const NEXT = {
    new: "We're checking the robot is available and will confirm within 1 working day.",
    confirmed: "The robot is available. We'll send a quote with delivery and any add-ons.",
    quoted: "Your quote is in your email. Reply to it to go ahead.",
    financing: "The partner lender is reviewing your application and will contact you.",
    sold: "The robot is yours. We'll be in touch about delivery.",
    closed: "This request is closed. Reply to any of our emails to reopen it.",
  };
  const date = s => new Date(s).toLocaleDateString("en-IE", { day: "numeric", month: "short", year: "numeric" });
  function track(r) {
    if (r.status === "closed") return `<p class="reqClosed"><span class="as-status as-status--pending">Closed</span></p>`;
    const st = steps(r), at = Math.max(0, st.findIndex(([k]) => k === r.status));
    return `<ol class="track" aria-label="Progress">${st.map(([k, t], i) =>
      `<li class="${i < at ? "done" : i === at ? "now" : ""}"${i === at ? ' aria-current="step"' : ""}><span class="tk">${i < at ? TICK : ""}</span><span>${t}</span></li>`).join("")}</ol>`;
  }
  function req(r) {
    const l = r.listing_id && M.byId(r.listing_id);
    return `<article class="req">
      <div class="reqHead"><h3>${e(r.robot)}</h3>${r.kind === "source" ? '<span class="badge b-muted">To source</span>' : ""}</div>
      <p class="reqMeta"><span class="mono">${e(r.ref)}</span><span>${r.payment === "monthly" ? "Pay monthly" : "Pay in full"}</span><span>Sent ${date(r.created_at)}</span>${l ? `<a href="${A.url("shop/robot.html?id=" + encodeURIComponent(l.id))}">View robot</a>` : ""}</p>
      ${track(r)}
      <p class="reqNext">${e(NEXT[r.status] || "")}</p></article>`;
  }
  const action = { seller: ["../resources/sell.html", "Sell a robot"], lender: ["../resources/valuation/", "Open the valuation desk"] }[p.role] || ["../shop/#finder", "Find a robot"];

  box.innerHTML = `<div class="guide acctBody">
    <nav class="toc" aria-label="Account sections"><p>Your account</p><ul><li><a href="#requests">Requests</a></li><li><a href="#saved">Saved robots</a></li><li><a href="#profile">Your details</a></li><li><a href="#security">Sign-in and privacy</a></li></ul>
      <a class="btn tocBtn" href="${action[0]}">${action[1]}</a></nav>
    <div class="gbody acctMain">
      <section id="requests" aria-labelledby="reqH"><h2 id="reqH">Requests</h2>
        ${reqs.error ? `<p class="msg">${e(reqs.error)}</p>` : list.length ? `<div class="reqs">${list.map(req).join("")}</div>`
          : `<p>When you send an order or ask us to source a robot, it appears here and you can follow it to delivery.</p><div class="actions"><a class="btn" href="../shop/#finder">Find a robot</a></div>`}
      </section>
      <section id="saved" aria-labelledby="savH"><h2 id="savH">Saved robots</h2>
        ${savedRows.length ? `<div class="grid">${savedRows.map(M.card).join("")}</div>` : `<p>Robots you save appear here. Use <b>Save</b> on any robot's page.</p>`}
      </section>
      <section id="profile" aria-labelledby="profH"><h2 id="profH">Your details</h2>
        <p>Used to fill in checkout. Change them at any time.</p>
        <form id="profForm" class="form">
          <label>Name<input name="full_name" maxlength="120" autocomplete="name" value="${e(p.full_name || "")}"></label>
          <label>Company<input name="company" maxlength="160" autocomplete="organization" value="${e(p.company || "")}"></label>
          <label>Country<input name="country" maxlength="60" autocomplete="country-name" value="${e(p.country || "")}"></label>
          <label>I'm here for<select name="role">${Object.entries(ROLE).map(([v, t]) => `<option value="${v}"${p.role === v ? " selected" : ""}>${t}</option>`).join("")}</select></label>
          <div class="full"><button type="submit">Save details</button></div>
        </form>
        <div class="msg" id="profMsg" role="status"></div>
      </section>
      <section id="security" aria-labelledby="secH"><h2 id="secH">Sign-in and privacy</h2>
        <table class="gtable"><tbody>
          <tr><th>Email</th><td>${e(user.email)}</td></tr>
          <tr><th>Password</th><td>Hashed by our sign-in provider. Assay never sees or stores it.</td></tr>
          <tr><th>Your data</th><td>Encrypted at rest and stored in the EU. Only you, and Assay staff handling your requests, can see it. <a href="../privacy.html">Privacy notice</a>.</td></tr>
        </tbody></table>
        <div class="actions"><button type="button" class="secondary" id="outBtn">Sign out</button></div>
        <div class="danger">
          <h3>Delete your account</h3>
          <p>Removes your sign-in, details and saved robots. Records of requests are kept, unlinked from you, because tax law requires it. This can't be undone.</p>
          <button type="button" class="dangerBtn" id="delBtn">Delete my account</button>
        </div>
        <div class="msg" id="secMsg" role="status"></div>
      </section>
    </div></div>`;

  $("profForm").addEventListener("submit", async ev => {
    ev.preventDefault(); const f = ev.target;
    const r = await B.saveProfile({ full_name: f.full_name.value.trim(), company: f.company.value.trim(), country: f.country.value.trim(), role: f.role.value });
    $("profMsg").textContent = r.error || "Details saved."; $("profMsg").classList.toggle("ok", !r.error);
  });
  $("outBtn").addEventListener("click", async () => { await B.signOut(); location.replace(A.url("")); });
  $("delBtn").addEventListener("click", async () => {
    if (!confirm("Delete your account? Your sign-in, details and saved robots are removed. Records of requests are kept, unlinked from you, because tax law requires it. This can't be undone.")) return;
    const r = await B.deleteAccount();
    if (r.error) { $("secMsg").textContent = r.error; return; }
    location.replace(A.url("?deleted=1"));
  });
})();
