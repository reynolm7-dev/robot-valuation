/* Account: requests and their status, saved robots, profile, sign out, delete account. */
(async function () {
  const A = window.ASSAY, M = A.market, B = window.ASSAY_BACKEND, e = A.esc, $ = A.$;
  const box = $("acct");
  if (!B.configured) {
    $("acctLede").textContent = "Accounts open soon. Until then you can buy without one: checkout sends your request by email.";
    box.innerHTML = `<div class="actions" style="max-width:520px"><a class="btn" href="../shop/">Go to the shop</a><a class="btn secondary" href="../resources/">Resources</a></div>`;
    return;
  }
  const user = await B.user();
  if (!user) { location.replace(A.url("login/?next=" + encodeURIComponent(location.pathname))); return; }
  await M.load();
  const [prof, reqs, saved] = await Promise.all([B.profile(), B.myRequests(), B.saved()]);
  const p = prof.data || {};
  $("hello").textContent = p.full_name ? `Hello, ${p.full_name.split(" ")[0]}` : "Your account";
  $("acctLede").textContent = `Signed in as ${user.email}.`;
  const STATUS = { new: "Received", confirmed: "Available: confirmed", quoted: "Quote sent", financing: "Finance application", sold: "Sold to you", closed: "Closed" };
  const date = s => new Date(s).toLocaleDateString("en-IE", { day: "numeric", month: "short", year: "numeric" });
  const savedRows = (saved.data || []).map(s => M.byId(s.listing_id)).filter(Boolean);

  box.innerHTML = `<div class="acct">
    <nav aria-label="Account sections"><a href="#requests">Requests</a><a href="#saved">Saved robots</a><a href="#profile">Details</a><a href="#security">Sign-in and privacy</a></nav>
    <div>
      <section class="rsec" id="requests" style="border-top:0;padding-top:0"><h2>Requests</h2>
        ${reqs.error ? `<p class="msg">${e(reqs.error)}</p>` : (reqs.data || []).length ? `<table class="rows"><thead><tr><th>Reference</th><th>Robot</th><th>Payment</th><th>Status</th><th>Sent</th></tr></thead><tbody>
          ${reqs.data.map(r => `<tr><td class="mono">${e(r.ref)}</td><td>${e(r.robot)}${r.kind === "source" ? ' <span class="badge b-muted">To source</span>' : ""}</td><td>${r.payment === "monthly" ? "Monthly" : "In full"}</td><td><span class="as-status ${r.status === "new" ? "as-status--pending" : "as-status--verified"}">${e(STATUS[r.status] || r.status)}</span></td><td class="mono">${date(r.created_at)}</td></tr>`).join("")}
          </tbody></table>` : M.emptyState({ label: "No requests yet", text: "When you send an order or ask us to source a robot, it appears here with its status." }) + `<div class="actions" style="margin-top:16px;max-width:420px"><a class="btn" href="../shop/#finder">Find a robot</a></div>`}
      </section>
      <section class="rsec" id="saved"><h2>Saved robots</h2>
        ${savedRows.length ? `<div class="grid">${savedRows.map(M.card).join("")}</div>` : `<p class="small">Robots you save appear here. Use <b>Save</b> on any robot's page.</p>`}
      </section>
      <section class="rsec" id="profile"><h2>Your details</h2>
        <p>Used to fill in checkout. Change them at any time.</p>
        <form id="profForm" class="form" style="max-width:640px">
          <label>Name<input name="full_name" maxlength="120" autocomplete="name" value="${e(p.full_name || "")}"></label>
          <label>Company<input name="company" maxlength="160" autocomplete="organization" value="${e(p.company || "")}"></label>
          <label>Country<input name="country" maxlength="60" autocomplete="country-name" value="${e(p.country || "")}"></label>
          <label>I'm here to<select name="role">${[["buyer", "Buy robots"], ["seller", "Sell robots"], ["lender", "Value robots (lender)"]].map(([v, t]) => `<option value="${v}"${p.role === v ? " selected" : ""}>${t}</option>`).join("")}</select></label>
          <div class="full"><button type="submit">Save details</button></div>
        </form>
        <div class="msg" id="profMsg" role="status"></div>
      </section>
      <section class="rsec" id="security"><h2>Sign-in and privacy</h2>
        <p>Your password is hashed by Supabase Auth and never stored by Assay. Your details are encrypted at rest and only you (and Assay staff handling your request) can see them. <a href="../privacy.html">Privacy notice</a>.</p>
        <div class="actions" style="max-width:560px"><button type="button" class="secondary" id="outBtn">Sign out</button><button type="button" class="secondary" id="delBtn">Delete my account</button></div>
        <div class="msg" id="secMsg" role="status"></div>
      </section>
    </div></div>`;

  $("profForm").addEventListener("submit", async ev => {
    ev.preventDefault(); const f = ev.target;
    const r = await B.saveProfile({ full_name: f.full_name.value.trim(), company: f.company.value.trim(), country: f.country.value.trim(), role: f.role.value });
    $("profMsg").textContent = r.error || "Saved."; $("profMsg").classList.toggle("ok", !r.error);
  });
  $("outBtn").addEventListener("click", async () => { await B.signOut(); location.replace(A.url("")); });
  $("delBtn").addEventListener("click", async () => {
    if (!confirm("Delete your account? Your sign-in, details and saved robots are removed. Records of requests are kept, unlinked from you, because tax law requires it. This can't be undone.")) return;
    const r = await B.deleteAccount();
    if (r.error) { $("secMsg").textContent = r.error; return; }
    location.replace(A.url("?deleted=1"));
  });
})();
