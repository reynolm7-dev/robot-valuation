/* Assay backend client: sign-in and data, through Supabase (see supabase/schema.sql for the security rules).
   Every call returns { data } or { error } with a plain-English message, so pages never crash on a network problem.
   While assets/config.js is empty, `configured` is false and pages fall back to email. */
(function () {
  const C = window.ASSAY_CONFIG || {};
  const configured = !!(C.supabaseUrl && C.supabaseAnonKey);
  const libSrc = new URL("vendor/supabase-2.45.4/supabase.js", document.currentScript.src).href;
  let clientP = null;

  function load() {
    if (!configured) return Promise.resolve(null);
    if (clientP) return clientP;
    clientP = new Promise(resolve => {
      const make = () => resolve(window.supabase.createClient(C.supabaseUrl, C.supabaseAnonKey, {
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: "pkce" }
      }));
      if (window.supabase && window.supabase.createClient) return make();
      const s = document.createElement("script");
      s.src = libSrc; s.onload = make; s.onerror = () => resolve(null);
      document.head.append(s);
    });
    return clientP;
  }
  const OFF = { error: "Accounts aren't switched on yet." };
  const NET = { error: "We couldn't reach the server. Check your connection and try again." };
  // Supabase error messages, in plain English
  function plain(err) {
    const m = (err && (err.message || err.error_description || String(err))) || "Something went wrong.";
    if (/invalid login credentials/i.test(m)) return "That email and password don't match. Check them, or use a sign-in link instead.";
    if (/email not confirmed/i.test(m)) return "Please confirm your email first: we sent you a link when you signed up.";
    if (/already registered|already been registered/i.test(m)) return "There's already an account with that email. Sign in instead.";
    if (/password.*(at least|short|weak)/i.test(m)) return "Choose a longer password: at least 10 characters.";
    if (/rate limit|too many/i.test(m)) return "Too many attempts. Please wait a minute and try again.";
    if (/failed to fetch|network/i.test(m)) return NET.error;
    return m;
  }
  async function run(fn) {
    const c = await load(); if (!c) return configured ? NET : OFF;
    try { const r = await fn(c); if (r && r.error) return { error: plain(r.error) }; return { data: r ? r.data : null }; }
    catch (e) { return { error: plain(e) }; }
  }
  const SITE = new URL("../", document.currentScript.src).href;
  const randRef = prefix => {
    const a = new Uint8Array(4); crypto.getRandomValues(a);
    const code = [...a].map(b => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[b % 32]).join("");
    return `${prefix}-${new Date().toISOString().slice(0, 10).replace(/-/g, "")}-${code}`;
  };

  /* Demand log: one anonymous row per search or request, sent in the background. Never blocks or breaks the page:
     if the endpoint is empty or down, nothing happens. Email addresses and phone numbers are removed from free text. */
  const scrub = v => typeof v !== "string" ? v
    : v.replace(/[^\s@<>()]+@[^\s@<>()]+\.[^\s@<>()]+/g, "[email]").replace(/\+?\d[\d\s().\/-]{7,}\d/g, "[number]").slice(0, 500);
  function log(kind, fields) {
    const url = C.sheetEndpoint;
    if (!url) return false;
    try {
      const row = { kind, page: location.pathname.replace(/^.*?\/(shop|checkout|resources)\//, "$1/") };
      for (const [k, v] of Object.entries(fields || {})) if (v !== undefined && v !== null && v !== "") row[k] = k === "ref" ? String(v).slice(0, 40) : scrub(v);   // refs are ours, never scrubbed
      const body = JSON.stringify(row);
      // text/plain avoids a CORS preflight, which Apps Script can't answer
      if (navigator.sendBeacon && navigator.sendBeacon(url, new Blob([body], { type: "text/plain;charset=utf-8" }))) return true;
      fetch(url, { method: "POST", body, mode: "no-cors", keepalive: true }).catch(() => {});
      return true;
    } catch (e) { return false; }
  }

  /* Seller intake: one robot offered for sale, with the seller's contact details, to the private "Seller intake" tab.
     Apps Script can't answer a CORS request, so the reply can't be read: true means it was sent, false that the
     network failed (the page then falls back to email). */
  async function intake(row) {
    const url = C.sheetEndpoint;
    if (!url) return false;
    try { await fetch(url, { method: "POST", body: JSON.stringify({ ...row, kind: "intake" }), mode: "no-cors", keepalive: true }); return true; }
    catch (e) { return false; }
  }

  const B = window.ASSAY_BACKEND = {
    configured,
    newRef: randRef,
    log, scrub, intake,
    async user() { const c = await load(); if (!c) return null; try { const { data } = await c.auth.getSession(); return data.session ? data.session.user : null; } catch (e) { return null; } },
    async onAuth(cb) { const c = await load(); if (c) c.auth.onAuthStateChange((ev, s) => cb(ev, s ? s.user : null)); },

    signUp: ({ email, password, full_name, company, country, role }) => run(c => c.auth.signUp({ email, password,
      options: { data: { full_name, company, country, role }, emailRedirectTo: SITE + "account/" } })),
    signIn: ({ email, password }) => run(c => c.auth.signInWithPassword({ email, password })),
    magicLink: (email, next) => run(c => c.auth.signInWithOtp({ email, options: { shouldCreateUser: false, emailRedirectTo: next || SITE + "account/" } })),
    resetPassword: email => run(c => c.auth.resetPasswordForEmail(email, { redirectTo: SITE + "login/?reset=1" })),
    setPassword: password => run(c => c.auth.updateUser({ password })),
    signOut: () => run(c => c.auth.signOut()),
    deleteAccount: () => run(async c => { const r = await c.rpc("delete_my_account"); if (!r.error) await c.auth.signOut(); return r; }),

    profile: () => run(async c => { const u = (await c.auth.getUser()).data.user; return c.from("profiles").select("full_name, company, country, role").eq("id", u.id).single(); }),
    saveProfile: p => run(async c => { const u = (await c.auth.getUser()).data.user;
      return c.from("profiles").update({ full_name: p.full_name, company: p.company, country: p.country, role: p.role }).eq("id", u.id); }),

    saved: () => run(c => c.from("saved_robots").select("listing_id, created_at").order("created_at", { ascending: false })),
    save: id => run(c => c.from("saved_robots").insert({ listing_id: id })),
    unsave: id => run(c => c.from("saved_robots").delete().eq("listing_id", id)),

    /* row: { kind, listing_id, model_id, robot, payment, extras, name, company, email, country, notes } */
    sendRequest: row => run(c => c.from("requests").insert(row)),
    myRequests: () => run(c => c.from("requests").select("ref, kind, robot, payment, status, created_at").order("created_at", { ascending: false })),
    sendLead: (kind, email, details) => run(c => c.from("leads").insert({ kind, email, details })),

    /* Published listings from the database; null when not configured or empty, so the site uses assets/listings.js */
    async listings() { const r = await run(c => c.from("listings").select("data").eq("published", true).order("sort_order"));
      return r.data && r.data.length ? r.data.map(x => x.data) : null; }
  };
})();
