/* Listings: the cards, hallmark, photos and gallery shared by the landing page, shop, robot page, checkout and account.
   Needs core.js (window.ASSAY) and the data files listings.js and catalog.js. */
(function () {
  const A = window.ASSAY, e = A.esc, money = A.money, num = A.num;
  const CFG = window.EXCHANGE_CONFIG || { contactEmail: "", finance: { aprPercent: 9.5, termMonths: 36, depositPercent: 10 } };
  const CATALOG = window.ROBOT_CATALOG || [];
  const M = A.market = { CFG, ALL: (window.EXCHANGE_LISTINGS || []).slice() };

  /* Where listings come from, in order:
     1. the database, when accounts are on and it has published listings;
     2. the "Listings" tab of the Assay sheet (config sheetEndpoint, tools/assay-sheet.gs), kept in this browser for
        5 minutes, and used as the last good copy if the sheet can't be reached;
     3. the examples in assets/listings.js.
     Example listings are shown next to real ones until there are 3 real robots, then they go. */
  const SHEET_TTL = 5 * 60 * 1000, SHEET_WAIT = 4000, CACHE_KEY = "assay-listings";
  const store = { get() { try { return JSON.parse(localStorage.getItem(CACHE_KEY)); } catch (x) { return null; } },
                  set(v) { try { localStorage.setItem(CACHE_KEY, JSON.stringify(v)); } catch (x) {} } };
  async function fromSheet(url) {
    const cached = store.get();
    if (cached && Array.isArray(cached.rows) && Date.now() - cached.t < SHEET_TTL) return cached.rows;
    try {
      const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), SHEET_WAIT);
      const res = await fetch(url + (url.includes("?") ? "&" : "?") + "listings=1", { signal: ctl.signal, credentials: "omit" });
      clearTimeout(timer);
      const body = res.ok ? await res.json() : null;
      if (body && Array.isArray(body.rows)) { store.set({ t: Date.now(), rows: body.rows }); return body.rows; }
    } catch (x) { /* network error or timeout: fall back below */ }
    return cached && Array.isArray(cached.rows) ? cached.rows : null;
  }
  M.load = async () => {
    const B = window.ASSAY_BACKEND, C = window.ASSAY_CONFIG || {};
    if (B && B.configured) { const db = await B.listings(); if (db) { M.ALL = db; return M.ALL; } }
    if (C.sheetEndpoint) {
      const rows = await fromSheet(C.sheetEndpoint);
      if (rows) {
        const seen = new Set(), real = [];
        rows.forEach(r => { const l = M.fromRow(r); if (l && !seen.has(l.id)) { seen.add(l.id); real.push(l); } });
        const examples = (window.EXCHANGE_LISTINGS || []).filter(l => l.example);
        M.ALL = real.length >= 3 ? real : real.concat(examples);
      }
    }
    return M.ALL;
  };

  /* One row of the Listings tab (see tools/assay-sheet.gs for the columns) -> a listing. Bad rows are skipped with a
     console warning and never break the page. */
  const COMPLIANCE = [["euDeclaration", "EU declaration of incorporation"], ["manuals", "Manufacturer manuals"],
    ["safetyBackup", "Safety-configuration backup"], ["software", "Software version and licences"], ["serials", "Serial numbers (arm and controller)"]];
  const lines = v => String(v == null ? "" : v).split(/\r?\n|;\s*(?=\S)/).map(s => s.trim()).filter(Boolean);
  const numOrNull = v => { if (v === "" || v == null) return null; const n = Number(String(v).replace(/[^\d.-]/g, "")); return isFinite(n) ? n : NaN; };
  const statusNote = (v, allowed, dflt) => {   // "missing: DCS settings not exported" -> { status, note }
    const m = String(v == null ? "" : v).trim().match(/^([a-zA-Z]+)\s*[:\-–]?\s*(.*)$/);
    const status = m && allowed.includes(m[1].toLowerCase()) ? m[1].toLowerCase() : dflt;
    return m && m[2] ? { status, note: m[2] } : { status };
  };
  M.fromRow = r => {
    const bad = why => { console.warn(`Assay sheet: skipped listing ${r && r.id ? r.id : "(no ID)"}: ${why}`); return null; };
    if (!r || typeof r !== "object") return null;
    const id = String(r.id || "").trim();
    if (!/^[A-Za-z0-9-]{2,20}$/.test(id)) return bad("ID must be letters, numbers and dashes, like AS-0001");
    if (!r.make || !r.model) return bad("make and model are required");
    const year = numOrNull(r.year);
    if (!(year >= 1980 && year <= new Date().getFullYear() + 1)) return bad("year is missing or not a year");
    const currency = String(r.currency || "EUR").trim().toUpperCase();
    if (!["EUR", "GBP", "USD"].includes(currency)) return bad("currency must be EUR, GBP or USD");
    const price = numOrNull(r.price), hours = numOrNull(r.hours);
    const [lo, mid, hi] = [r.valueLow, r.valueMid, r.valueHigh].map(numOrNull);
    if ([price, hours, lo, mid, hi].some(n => Number.isNaN(n))) return bad("price, hours and values must be numbers");
    const hasValue = lo != null && mid != null && hi != null;
    if (hasValue && !(lo <= mid && mid <= hi)) return bad("values must be low ≤ mid ≤ high");
    const catalogId = String(r.catalogId || "").trim();
    if (catalogId && !CATALOG.some(m => m.id === catalogId)) return bad(`catalogue model "${catalogId}" isn't in catalog.js`);
    const hs = statusNote(r.healthStatus, ["passed", "flagged", "pending"], "pending").status;
    const items = lines(r.healthItems).map(s => { const [name, result, ...note] = s.split("|").map(x => x.trim());
      return { name, result: /^flag/i.test(result || "") ? "flag" : "pass", ...(note.join(" | ") ? { note: note.join(" | ") } : {}) }; }).filter(i => i.name);
    const photos = lines(r.photos).map(s => { const [src, caption, alt] = s.split("|").map(x => x.trim());
      return { src, ...(caption ? { caption } : {}), ...(alt || caption ? { alt: alt || caption } : {}) }; })
      .filter(p => /^https:\/\//.test(p.src) || /^photos\/[\w./-]+$/.test(p.src));
    return {
      id, catalogId: catalogId || null, example: false,
      make: String(r.make).trim(), model: String(r.model).trim(), category: String(r.category || "Industrial arm").trim(),
      year, hours, country: String(r.country || "Ireland").trim(), currency, price,
      valuation: hasValue ? { low: lo, mid, high: hi, confidence: String(r.confidence || "Medium").trim() } : null,
      includes: String(r.includes || "").split(",").map(s => s.trim()).filter(Boolean),
      photos, source: String(r.source || "").trim(),
      healthCheck: { status: hs, date: r.healthDate ? String(r.healthDate).slice(0, 10) : null, items: hs === "pending" ? [] : items },
      compliance: COMPLIANCE.map(([k, name]) => ({ name, ...statusNote(r[k], ["provided", "missing", "requested"], "requested") })),
      notes: String(r.notes || "").trim()
    };
  };
  M.byId = id => M.ALL.find(l => l.id === id);
  M.modelById = id => CATALOG.find(m => m.id === id);
  M.robotUrl = id => A.url("shop/robot.html?id=" + encodeURIComponent(id));
  M.buyUrl = id => A.url("checkout/?listing=" + encodeURIComponent(id));
  M.notifyUrl = id => A.url("shop/?notify=" + encodeURIComponent(id) + "#want");

  M.monthly = price => { const f = CFG.finance, P = price * (1 - f.depositPercent / 100), r = f.aprPercent / 100 / 12, n = f.termMonths;
    return r ? P * r / (1 - Math.pow(1 + r, -n)) : P / n; };
  /* Assayed = valued, priced and Health Checked. Only assayed robots can be bought; the rest show as "Coming soon". */
  M.isReady = l => !!(l.valuation && l.price && l.healthCheck && l.healthCheck.status !== "pending");
  M.hoursText = l => l.hours != null ? num(l.hours) + " h" : "hours to confirm";
  M.vsValuation = l => {
    if (!l.valuation || !l.price) return { text: "Valuation pending", d: Infinity };
    const d = (l.price - l.valuation.mid) / l.valuation.mid;
    if (Math.abs(d) < 0.03) return { text: "In line with our valuation", d };
    return d < 0 ? { text: Math.round(-d * 100) + "% below our valuation", d } : { text: Math.round(d * 100) + "% above our valuation", d };
  };
  M.SVG_CHECK = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="square" aria-hidden="true"><path d="M3 8.5 6.5 12 13 4.5"/></svg>';
  M.SVG_FLAG = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="square" aria-hidden="true"><path d="M8 3v6M8 12.5v.5"/></svg>';
  M.SVG_CROSS = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="square" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8"/></svg>';

  /* The Assay hallmark: what was checked on this listing. No hallmark until the Health Check has happened. */
  M.hallmark = l => {
    const got = l.compliance.filter(x => x.status === "provided").length, all = l.compliance.length;
    if (!M.isReady(l)) return `<div class="badges">${l.healthCheck.status === "pending" ? `<span class="as-status as-status--pending">Health Check booked</span>` : ""}${l.valuation ? "" : `<span class="as-status as-status--pending">Valuation pending</span>`}<span class="as-status ${got === all ? "as-status--verified" : "as-status--flagged"}">EU pack ${got}/${all}</span></div>`;
    const item = (ok, text) => `<span class="as-hallmark__item as-hallmark__item--${ok ? "ok" : "flag"}">${ok ? M.SVG_CHECK : M.SVG_FLAG}${e(text)}</span>`;
    return `<div class="as-hallmark" role="group" aria-label="Assay hallmark: what was checked"><span class="as-hallmark__mark">${A.MARK}Assayed</span><span class="as-hallmark__items">${
      item(true, "Valued")}${item(l.healthCheck.status === "passed", l.healthCheck.status === "passed" ? "Health Check" : "Health Check: see notes")}${item(got === all, `EU pack ${got}/${all}`)}</span></div>`;
  };

  /* Photos: a photo of this exact robot (kind "robot", the default) or, for example listings only, an openly licensed
     photo of the same model (kind "model"), always labelled and credited. */
  M.isModelPhoto = p => p.kind === "model";
  M.creditHtml = p => {
    if (!M.isModelPhoto(p)) return "";
    const src = /^https:\/\//.test(p.sourceUrl || "") ? ` · <a href="${e(p.sourceUrl)}" target="_blank" rel="noopener">source</a>` : "";
    return `Photo of this model, not this robot${p.credit ? " · " + e(p.credit) : ""}${p.license ? " · " + e(p.license) : ""}${src}`;
  };
  M.photosOf = l => Array.isArray(l.photos) ? l.photos.filter(p => p && typeof p.src === "string" && p.src.trim()) : [];
  M.photoUrl = p => /^https:\/\//.test(p.src) ? p.src : A.url(p.src.replace(/^\/+/, ""));
  M.media = (l, link = true) => {
    const ph = M.photosOf(l), tag = link ? "a" : "div", href = link ? ` href="${M.robotUrl(l.id)}" aria-label="${e(l.make + " " + l.model)}: details"` : "";
    if (!ph.length) return `<${tag} class="media media--empty"${href}${link ? "" : ' role="img" aria-label="No photos yet"'}><div>${A.MARK}<span class="label">${l.healthCheck.status === "pending" ? "Photos after Health Check" : "Photos on request"}</span></div></${tag}>`;
    return `<${tag} class="media"${href}><img src="${e(M.photoUrl(ph[0]))}" alt="${e(ph[0].alt || ph[0].caption || l.make + " " + l.model)}" loading="lazy" decoding="async">${M.isModelPhoto(ph[0]) ? '<span class="ptag">Model photo</span>' : ""}${ph.length > 1 ? `<span class="pcount">${ph.length} photos</span>` : ""}</${tag}>`;
  };
  M.gallery = l => {
    const ph = M.photosOf(l);
    if (!ph.length) return `<div class="media media--empty" role="img" aria-label="No photos yet"><div>${A.MARK}<span class="label">${l.healthCheck.status === "pending" ? "Photos after Health Check" : "Photos on request"}</span></div></div>
      <p class="small">Photos of the actual robot (the full arm, the controller and pendant, and the data plate) are added after the Health Check.</p>`;
    return `<div class="gallery">
      <div class="frame">
        <div class="track" id="galTrack" tabindex="0" aria-label="Photos of this robot, ${ph.length} in total. Use the arrow keys to move between them.">
          ${ph.map((p, i) => `<figure><img src="${e(M.photoUrl(p))}" alt="${e(p.alt || p.caption || "Photo " + (i + 1))}" ${i ? 'loading="lazy"' : ""} decoding="async"></figure>`).join("")}
        </div>
        ${ph.length > 1 ? `<button type="button" class="nav-btn prev" data-gal="-1" aria-label="Previous photo">‹</button><button type="button" class="nav-btn next" data-gal="1" aria-label="Next photo">›</button>` : ""}
      </div>
      <div class="meta-row"><span id="galCap">${e(ph[0].caption || "")}</span><span id="galCount">1 / ${ph.length}</span></div>
      <div class="credit" id="galCredit">${M.creditHtml(ph[0])}</div>
      ${ph.length > 1 ? `<div class="thumbs">${ph.map((p, i) => `<button type="button" class="thumb" data-thumb="${i}" aria-label="Show photo ${i + 1}${p.caption ? ": " + e(p.caption) : ""}"${i ? "" : ' aria-current="true"'}><img src="${e(M.photoUrl(p))}" alt="" loading="lazy" decoding="async"></button>`).join("")}</div>` : ""}
    </div>`;
  };
  M.wireGallery = (l, scope) => {
    const tr = A.$("galTrack"); if (!tr) return;
    const ph = M.photosOf(l), at = () => Math.round(tr.scrollLeft / Math.max(1, tr.clientWidth));
    const thumbs = [...scope.querySelectorAll("[data-thumb]")];
    const show = () => { const i = Math.min(ph.length - 1, Math.max(0, at())); A.$("galCount").textContent = `${i + 1} / ${ph.length}`; A.$("galCap").textContent = ph[i].caption || ""; A.$("galCredit").innerHTML = M.creditHtml(ph[i]);
      thumbs.forEach((t, j) => j === i ? t.setAttribute("aria-current", "true") : t.removeAttribute("aria-current")); };
    const to = i => tr.scrollTo({ left: i * tr.clientWidth, behavior: A.reduceMotion() ? "auto" : "smooth" });
    tr.addEventListener("scroll", () => requestAnimationFrame(show), { passive: true });
    tr.addEventListener("keydown", ev => { if (ev.key === "ArrowRight") { ev.preventDefault(); to(at() + 1); } if (ev.key === "ArrowLeft") { ev.preventDefault(); to(at() - 1); } });
    scope.querySelectorAll("[data-gal]").forEach(b => b.addEventListener("click", () => to(at() + +b.dataset.gal)));
    thumbs.forEach(t => t.addEventListener("click", () => to(+t.dataset.thumb)));
  };
  /* A photo that fails to load is replaced with a plain note, never a broken-image icon. */
  document.addEventListener("error", ev => {
    const img = ev.target;
    if (img && img.tagName === "IMG" && img.closest(".media, .gallery")) img.outerHTML = '<div class="photo-missing">Photo unavailable</div>';
  }, true);

  /* Manufacturer image of a model (model pages only, never as a listing photo), labelled and credited */
  M.modelImage = (m, cls = "") => {
    const im = m && (window.MODEL_IMAGES || {})[m.id];
    if (!im) return "";
    return `<figure class="mimg ${cls}"><img src="${e(A.url(im.src))}" alt="${e(m.make + " " + m.model)}${im.note ? " (" + e(im.note) + ")" : ""}" loading="lazy" decoding="async" width="600" height="600"><figcaption>Manufacturer image${im.note ? " · " + e(im.note) : ""} · © ${e(im.credit)}</figcaption></figure>`;
  };

  /* A listing card: photo, price against valuation, hallmark, monthly price, and links to the robot page and checkout */
  M.card = l => {
    const tag = `<div class="idtag">${l.example ? '<span class="badge ex">Example</span>' : e(l.id)}</div>`;
    const head = `<div class="head"><div><h3><a href="${M.robotUrl(l.id)}" class="cardlink">${e(l.make)} ${e(l.model)}</a></h3>
          <div class="meta"><span>${l.year}</span><span>${M.hoursText(l)}</span><span>${e(l.category)}</span><span>${e(l.country)}</span></div></div>${tag}</div>`;
    if (!M.isReady(l)) return `<article class="card card--soon">
        ${M.media(l)}
        <div><span class="badge b-muted">Coming soon</span></div>
        ${head}
        <div>${l.price ? `<div class="price">${money(l.price, l.currency)}</div>` : `<div class="price price--soon">Price after valuation</div>`}
          <div class="vs">${l.valuation ? `Our valuation ${money(l.valuation.low, l.currency)}–${money(l.valuation.high, l.currency)}` : "We value every robot from actual sale prices before it's sold."}</div></div>
        ${M.hallmark(l)}
        <div class="fin">Buying opens once it's assayed.</div>
        <div class="actions"><a class="btn secondary" href="${M.robotUrl(l.id)}">Details</a><a class="btn secondary" href="${M.notifyUrl(l.id)}" data-notify="${e(l.id)}">Tell me when ready</a></div>
      </article>`;
    return `<article class="card">
        ${M.media(l)}
        ${head}
        <div><div class="price">${money(l.price, l.currency)}</div><div class="vs"><b>${M.vsValuation(l).text}</b> (${money(l.valuation.low, l.currency)} to ${money(l.valuation.high, l.currency)})</div></div>
        ${M.hallmark(l)}
        <div class="fin">From <b>${money(M.monthly(l.price), l.currency)}/mo</b> over ${CFG.finance.termMonths} months, illustrative</div>
        <div class="actions"><a class="btn secondary" href="${M.robotUrl(l.id)}">Details</a><a class="btn" href="${M.buyUrl(l.id)}">Buy</a></div>
      </article>`;
  };
  /* acts: [[action, button text], ...]; each page handles data-act clicks */
  M.emptyState = ({ label, text, acts = [], warn = false }) =>
    `<div class="state${warn ? " warn" : ""}" role="status"><span class="label">${e(label)}</span><p>${text}</p>${acts.length ? `<div class="acts">${acts.map(([a, t], i) =>
      `<button type="button" class="${warn && i === 0 ? "" : "secondary"}" data-act="${a}">${e(t)}</button>`).join("")}</div>` : ""}</div>`;
  /* Robots you can buy first, then coming soon */
  M.sorted = rows => rows.slice().sort((a, b) => (M.isReady(b) - M.isReady(a)) || b.year - a.year);
})();
