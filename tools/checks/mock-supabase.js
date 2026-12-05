/* Test double for supabase-js v2, enough for the Assay site. Data lives in localStorage("mockdb"). Enforces "own rows". */
(function(){
  const load = () => JSON.parse(localStorage.getItem("mockdb") || '{"users":[],"profiles":[],"saved_robots":[],"requests":[],"leads":[],"listings":[],"session":null}');
  const save = db => localStorage.setItem("mockdb", JSON.stringify(db));
  const uid = () => { const db = load(); return db.session ? db.session.user.id : null; };
  const listeners = [];
  const emit = (ev) => { const db = load(); listeners.forEach(f => f(ev, db.session)); };
  const OWN = { profiles: "id", saved_robots: "user_id", requests: "user_id", leads: "user_id" };
  function q(table) {
    const st = { op: "select", filters: [], single: false, order: null };
    const api = {
      select(){ if (st.op !== "insert") st.op = st.op === "select" ? "select" : st.op; return api; },
      insert(row){ st.op = "insert"; st.row = row; return api; },
      update(v){ st.op = "update"; st.val = v; return api; },
      delete(){ st.op = "delete"; return api; },
      eq(c, v){ st.filters.push([c, v]); return api; },
      order(c, o){ st.order = [c, o && o.ascending === false]; return api; },
      single(){ st.single = true; return api; },
      then(res, rej){ try { res(run()); } catch (e) { rej(e); } }
    };
    function run(){
      const db = load(), me = uid(), own = OWN[table];
      let rows = db[table];
      const visible = r => table === "listings" ? r.published : (me && own && r[own] === me);
      const match = r => st.filters.every(([c, v]) => r[c] === v);
      if (st.op === "insert") {
        if (table === "saved_robots" && !me) return { error: { message: "permission denied" } };
        const row = Object.assign({ created_at: new Date().toISOString() }, st.row);
        if (own && own !== "id" && !("user_id" in st.row)) row.user_id = me;
        if (table === "requests") { row.status = "new"; if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(row.email)) return { error: { message: "violates check constraint" } }; }
        if (table === "saved_robots" && db.saved_robots.some(r => r.user_id === me && r.listing_id === row.listing_id)) return { error: { message: "duplicate key" } };
        db[table].push(row); save(db); return { data: null, error: null };
      }
      if (st.op === "update") { db[table].filter(r => visible(r) && match(r)).forEach(r => Object.assign(r, st.val)); save(db); return { data: null, error: null }; }
      if (st.op === "delete") { db[table] = db[table].filter(r => !(visible(r) && match(r))); save(db); return { data: null, error: null }; }
      rows = rows.filter(r => visible(r) && match(r));
      if (st.order) rows.sort((a, b) => (a[st.order[0]] > b[st.order[0]] ? 1 : -1) * (st.order[1] ? -1 : 1));
      if (st.single) return rows.length === 1 ? { data: rows[0], error: null } : { data: null, error: { message: "not found" } };
      return { data: rows, error: null };
    }
    return api;
  }
  window.supabase = { createClient(url, key) {
    if (!url || !key) throw new Error("missing config");
    return {
      from: q,
      rpc: async (name) => { if (name !== "delete_my_account") return { error: { message: "no fn" } }; const db = load(), me = uid(); if (!me) return { error: { message: "not signed in" } };
        db.users = db.users.filter(u => u.id !== me); db.profiles = db.profiles.filter(p => p.id !== me); db.saved_robots = db.saved_robots.filter(r => r.user_id !== me);
        db.requests.forEach(r => { if (r.user_id === me) r.user_id = null; }); save(db); return { data: null, error: null }; },
      auth: {
        async getSession(){ return { data: { session: load().session }, error: null }; },
        async getUser(){ const s = load().session; return { data: { user: s ? s.user : null }, error: null }; },
        onAuthStateChange(cb){ listeners.push(cb); return { data: { subscription: { unsubscribe(){} } } }; },
        async signUp({ email, password, options }){ const db = load();
          if (db.users.some(u => u.email === email)) return { data: {}, error: { message: "User already registered" } };
          if (password.length < 10) return { data: {}, error: { message: "Password should be at least 10 characters" } };
          const user = { id: crypto.randomUUID(), email }; db.users.push({ ...user, password });
          const m = options.data; db.profiles.push({ id: user.id, full_name: m.full_name, company: m.company, country: m.country, role: m.role });
          db.session = { user }; save(db); emit("SIGNED_IN"); return { data: { user, session: db.session }, error: null }; },
        async signInWithPassword({ email, password }){ const db = load(), u = db.users.find(x => x.email === email && x.password === password);
          if (!u) return { data: {}, error: { message: "Invalid login credentials" } };
          db.session = { user: { id: u.id, email: u.email } }; save(db); emit("SIGNED_IN"); return { data: { session: db.session }, error: null }; },
        async signInWithOtp(){ return { data: {}, error: null }; },
        async resetPasswordForEmail(){ return { data: {}, error: null }; },
        async updateUser(){ return { data: {}, error: null }; },
        async signOut(){ const db = load(); db.session = null; save(db); emit("SIGNED_OUT"); return { error: null }; }
      }
    };
  } };
})();
