/* Assay site shell, shared by every page: site root, small helpers, header with navigation, footer, theme switch,
   account state and the bottom prompt dock. Load after config.js and backend.js, before the page's own script. */
(function () {
  const here = document.currentScript.src;
  const ROOT = new URL("../", here).href;                       // the site's home, wherever it is hosted
  const A = window.ASSAY = window.ASSAY || {};
  A.root = ROOT;
  A.url = p => new URL(p, ROOT).href;                           // a site path such as "shop/" -> absolute URL
  A.$ = id => document.getElementById(id);
  A.esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  A.money = (v, cur) => new Intl.NumberFormat("en-IE", { style: "currency", currency: cur || "EUR", maximumFractionDigits: 0 }).format(v);
  A.num = v => Number(v).toLocaleString("en-IE");
  A.reduceMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  A.param = k => new URLSearchParams(location.search).get(k);
  A.MARK = '<svg viewBox="0 0 64 64" aria-hidden="true"><g fill="currentColor" fill-rule="evenodd"><path d="M2.5 2.5H61.5V61.5H2.5ZM4.5 4.5V59.5H59.5V4.5Z"/><path d="M0 0h5.5v5.5h-5.5ZM1.85 1.85v1.8h1.8v-1.8Z"/><path d="M0 58.5h5.5v5.5h-5.5ZM1.85 60.35v1.8h1.8v-1.8Z"/><path d="M58.5 0h5.5v5.5h-5.5ZM60.35 1.85v1.8h1.8v-1.8Z"/><path d="M58.5 58.5h5.5v5.5h-5.5ZM60.35 60.35v1.8h1.8v-1.8Z"/><path transform="translate(19.05 9.8) scale(1.85)" d="M0 24V5L5 0H9L14 5V24H8V16.5H6V24ZM6 12.5H8V7L7 6L6 7Z"/></g></svg>';   // the square plate: seals, small sizes
  A.LOGO = '<svg class="plate" viewBox="0 0 93 33" aria-hidden="true"><g fill="currentColor" fill-rule="evenodd"><path d="M1.5 1.5H91.5V31.5H1.5ZM2.6 2.6V30.4H90.4V2.6Z"/><path d="M0 0h3v3h-3ZM1 1v1h1v-1Z"/><path d="M0 30h3v3h-3ZM1 31v1h1v-1Z"/><path d="M90 0h3v3h-3ZM91 1v1h1v-1Z"/><path d="M90 30h3v3h-3ZM91 31v1h1v-1Z"/><path transform="translate(7.1 4.5)" d="M0 24V5L5 0H9L14 5V24H8V16.5H6V24ZM6 12.5H8V7L7 6L6 7Z"/><path transform="translate(23.3 4.5)" d="M3 0H11L14 3V7H5.5V9.2H11L14 12.2V21L11 24H3L0 21V17H8.5V14.8H3L0 11.8V3Z"/><path transform="translate(39.5 4.5)" d="M3 0H11L14 3V7H5.5V9.2H11L14 12.2V21L11 24H3L0 21V17H8.5V14.8H3L0 11.8V3Z"/><path transform="translate(55.7 4.5)" d="M0 24V5L5 0H9L14 5V24H8V16.5H6V24ZM6 12.5H8V7L7 6L6 7Z"/><path transform="translate(71.9 4.5)" d="M0 0H6V8.5L7 9.5L8 8.5V0H14V11L11 14V24H3V14L0 11Z"/></g></svg>';   // the riveted name plate: header and footer

  const page = document.body.dataset.page || "";
  const NAV = [["monitoring", "#monitoring", "Monitoring"], ["shop", "shop/", "Shop"], ["sell", "resources/sell.html", "Sell with us"], ["resources", "resources/", "Resources"]];
  const e = A.esc;

  /* Header */
  const head = document.createElement("header");
  head.className = "bar";
  head.innerHTML = `<a class="skip" href="#main">Skip to content</a><div class="wrap">
    <a class="logo" href="${A.url("")}" aria-label="Assay home">${A.LOGO}</a>
    <nav class="nav" id="siteNav" aria-label="Main">${NAV.map(([k, p, t]) => `<a href="${A.url(p)}"${k === page || (k === "resources" && page === "valuation") ? ' aria-current="page"' : ""}>${e(t)}</a>`).join("")}</nav>
    <div class="barTools">
      <button class="themeBtn" id="themeBtn" type="button">Light</button>
      <a class="acctBtn" id="acctBtn" href="${A.url("login/")}">Sign in</a>
      <button class="menuBtn" id="menuBtn" type="button" aria-expanded="false" aria-controls="siteNav">Menu</button>
    </div></div>`;
  document.body.prepend(head);
  /* Landing: the header sits on the hero photo and turns solid once the page scrolls or the menu opens */
  if (page === "home") {
    head.classList.add("over");
    const solid = () => head.classList.toggle("solid", scrollY > 40 || head.classList.contains("open"));
    addEventListener("scroll", solid, { passive: true }); solid();
    head.addEventListener("click", () => setTimeout(solid));
  }
  A.$("menuBtn").addEventListener("click", () => { const o = head.classList.toggle("open"); A.$("menuBtn").setAttribute("aria-expanded", o); A.$("menuBtn").textContent = o ? "Close" : "Menu"; });

  /* Theme switch: Vault (dark) and Porcelain (light), remembered on this device */
  const btn = A.$("themeBtn"), root = document.documentElement;
  const label = () => { const light = root.dataset.theme === "porcelain"; btn.textContent = light ? "Dark" : "Light"; btn.setAttribute("aria-label", light ? "Switch to the dark theme" : "Switch to the light theme"); };
  btn.addEventListener("click", () => { root.dataset.theme = root.dataset.theme === "porcelain" ? "vault" : "porcelain"; try { localStorage.setItem("assay-theme", root.dataset.theme); } catch (x) {} label(); });
  label();

  /* Footer */
  if (!document.body.hasAttribute("data-nofoot")) {
    const foot = document.createElement("footer");
    foot.className = "sitefoot";
    foot.innerHTML = `<div class="wrap"><div class="cols">
      <div class="brandcol"><a class="logo" href="${A.url("")}" aria-label="Assay home">${A.LOGO}</a>
        <p>Weekly health reports for the robots already in your factory. Read-only: we never send a robot a command. Used robots for sale in Ireland and the UK, tested and valued.</p></div>
      <div><h2>Buy</h2><ul><li><a href="${A.url("shop/#finder")}">Find a robot for a job</a></li><li><a href="${A.url("shop/#browse")}">Robots for sale</a></li><li><a href="${A.url("shop/#want")}">Can't find it?</a></li><li><a href="${A.url("account/")}">Your account</a></li></ul></div>
      <div><h2>Resources</h2><ul><li><a href="${A.url("resources/valuation/")}">Valuation desk</a></li><li><a href="${A.url("resources/capabilities.html")}">Robot capabilities</a></li><li><a href="${A.url("resources/health-checks.html")}">Health Checks</a></li><li><a href="${A.url("resources/compliance.html")}">EU compliance</a></li><li><a href="${A.url("resources/finance.html")}">Finance</a></li></ul></div>
      <div><h2>Company</h2><ul><li><a href="${A.url("resources/sell.html")}">Sell with us</a></li><li><a href="${A.url("resources/lenders.html")}">For lenders</a></li><li><a href="${A.url("press/")}">Brand assets</a></li><li><a href="${A.url("terms.html")}">Terms</a></li><li><a href="${A.url("privacy.html")}">Privacy</a></li></ul></div>
    </div>
    <p class="fine">© ${new Date().getFullYear()} Assay. No payment is taken on this site.
      <span>The task finder gives a shortlist based on payload, reach, safety and typical uses; confirm the final choice with the manufacturer's datasheet or an integrator, including cycle time and a risk assessment. Valuations are independent, indicative desk valuations, not formal appraisals. Health Checks are reviews of seller-supplied video and logs, sometimes with a short visit; they are not engineering inspections. Monthly payments are illustrative: finance is provided by partner lenders, subject to status. Compliance packs list the documents supplied with each robot and are not legal advice.</span></p></div>`;
    document.body.append(foot);
  }

  /* Account state in the header */
  A.onUser = [];
  const B = window.ASSAY_BACKEND;
  if (B && B.configured) B.user().then(u => {
    if (u) { const a = A.$("acctBtn"); a.href = A.url("account/"); a.innerHTML = `<span class="dot" aria-hidden="true"></span>Account`; a.setAttribute("aria-label", "Your account (signed in)"); }
    A.onUser.forEach(f => f(u));
  });
  else setTimeout(() => A.onUser.forEach(f => f(null)), 0);

  /* Bottom prompt dock: on pages with data-dock, describe a job from anywhere; it opens the shop's task finder */
  if (document.body.hasAttribute("data-dock")) {
    let hidden = false; try { hidden = sessionStorage.getItem("assay-dock") === "hidden"; } catch (x) {}
    const d = document.createElement("div");
    d.className = "dock"; d.id = "dock"; d.hidden = hidden;
    d.innerHTML = `<div class="wrap"><form role="search" aria-label="Find a robot for a job">
      <span class="dlabel">Describe the job</span>
      <label for="dockTask" class="sr">Describe the job the robot should do</label>
      <input id="dockTask" name="task" autocomplete="off" placeholder="e.g. Load 4 kg parts into a CNC lathe, next to operators" maxlength="600">
      <button type="submit">Find robots</button>
      <button type="button" class="hide" aria-label="Hide this bar" title="Hide">×</button></form></div>`;
    document.body.append(d);
    if (!hidden) document.body.classList.add("has-dock");
    // On the home page the hero already has the same prompt: bring the bar in once the hero has scrolled away
    const hero = document.querySelector(".lhero");
    if (hero && "IntersectionObserver" in window) {
      d.classList.add("away");
      new IntersectionObserver(([en]) => d.classList.toggle("away", en.isIntersecting), { threshold: 0.35 }).observe(hero);
    }
    d.querySelector("form").addEventListener("submit", ev => {
      ev.preventDefault();
      const t = A.$("dockTask").value.trim();
      if (!t) { A.$("dockTask").focus(); A.$("dockTask").placeholder = "Say what it picks up, how heavy, and whether people work nearby"; return; }
      location.href = A.url("shop/?task=" + encodeURIComponent(t) + "#finder");
    });
    d.querySelector(".hide").addEventListener("click", () => { d.hidden = true; document.body.classList.remove("has-dock"); try { sessionStorage.setItem("assay-dock", "hidden"); } catch (x) {} });
  }
})();
