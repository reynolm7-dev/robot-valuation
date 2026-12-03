/* Sign in, create an account, sign-in link by email, password reset. ?next=/path returns there after signing in. */
(async function () {
  const A = window.ASSAY, B = window.ASSAY_BACKEND, $ = A.$;
  const msg = (t, ok = false) => { $("authMsg").textContent = t; $("authMsg").classList.toggle("ok", ok); };
  /* Only return to a page on this site */
  const next = (() => { const n = A.param("next"); try { const u = new URL(n || "", location.origin); return n && u.origin === location.origin ? u.href : A.url("account/"); } catch (e) { return A.url("account/"); } })();
  if (!B.configured) { $("authOff").hidden = false; $("authOn").hidden = true; return; }

  const tab = which => {
    const up = which === "up";
    $("tabIn").setAttribute("aria-selected", !up); $("tabUp").setAttribute("aria-selected", up);
    $("inForm").hidden = up; $("upForm").hidden = !up; msg("");
  };
  $("tabIn").addEventListener("click", () => tab("in"));
  $("tabUp").addEventListener("click", () => tab("up"));
  if (A.param("mode") === "signup") tab("up");

  const busy = (form, on, text) => { const b = form.querySelector("button[type=submit]"); b.disabled = on; if (text) b.textContent = text; };
  const check = form => { const bad = [...form.querySelectorAll("input[required]")].find(i => !i.checkValidity() || (i.type === "password" && i.value.length < 10) || !i.value.trim());
    if (!bad) return true; msg(bad.type === "email" ? "Enter a valid email address." : bad.type === "password" ? "Passwords need at least 10 characters." : "Please fill in every field."); bad.focus(); return false; };

  /* Arriving from a password-reset email */
  B.onAuth((ev) => { if (ev === "PASSWORD_RECOVERY") { $("inForm").hidden = true; $("upForm").hidden = true; document.querySelector(".tabs").hidden = true; $("resetForm").hidden = false; } });
  if (A.param("reset")) { const u = await B.user(); if (u) { $("inForm").hidden = true; document.querySelector(".tabs").hidden = true; $("resetForm").hidden = false; } }
  else if (await B.user()) { location.replace(next); return; }

  $("inForm").addEventListener("submit", async e => {
    e.preventDefault(); const f = e.target; if (!check(f)) return;
    busy(f, true, "Signing in…");
    const r = await B.signIn({ email: f.email.value.trim(), password: f.password.value });
    busy(f, false, "Sign in");
    if (r.error) return msg(r.error);
    location.replace(next);
  });
  $("magicBtn").addEventListener("click", async () => {
    const em = $("inForm").email; if (!em.checkValidity() || !em.value) { msg("Enter your email first, then ask for a link."); em.focus(); return; }
    const r = await B.magicLink(em.value.trim(), next);
    msg(r.error ? r.error : `If there's an account for ${em.value.trim()}, a sign-in link is on its way. It works once, for one hour.`, !r.error);
  });
  $("forgotBtn").addEventListener("click", async () => {
    const em = $("inForm").email; if (!em.checkValidity() || !em.value) { msg("Enter your email first, then we'll send a reset link."); em.focus(); return; }
    const r = await B.resetPassword(em.value.trim());
    msg(r.error ? r.error : `If there's an account for ${em.value.trim()}, a link to reset the password is on its way.`, !r.error);
  });
  $("upForm").addEventListener("submit", async e => {
    e.preventDefault(); const f = e.target; if (!check(f)) return;
    busy(f, true, "Creating your account…");
    const r = await B.signUp({ email: f.email.value.trim(), password: f.password.value, full_name: f.full_name.value.trim(), company: f.company.value.trim(), country: f.country.value.trim(), role: f.role.value });
    busy(f, false, "Create account");
    if (r.error) return msg(r.error);
    if (r.data && r.data.session) { location.replace(next); return; }
    f.reset(); msg("Almost done: we've emailed you a link to confirm your address. Open it to finish creating your account.", true);
  });
  $("resetForm").addEventListener("submit", async e => {
    e.preventDefault(); const f = e.target; if (!check(f)) return;
    busy(f, true, "Saving…");
    const r = await B.setPassword(f.password.value);
    busy(f, false, "Save new password");
    if (r.error) return msg(r.error);
    msg("Password changed. Taking you to your account…", true); setTimeout(() => location.replace(A.url("account/")), 900);
  });
})();
