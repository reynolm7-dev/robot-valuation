/* Assay site shell, shared by every page: site root, small helpers, header with navigation, footer and theme switch.
   Load before the page's own script. */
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
  const NAV = [["plans", "#plans", "Plans"], ["features", "#features", "Features"], ["sample", "monitoring/sample-report.html", "Sample report"], ["demo", "app/?demo=1#/robots", "Demo"], ["trial", "#trial", "Free trial"], ["app", "app/", "Sign in"]];
  const e = A.esc;

  /* Header */
  const head = document.createElement("header");
  head.className = "bar";
  head.innerHTML = `<a class="skip" href="#main">Skip to content</a><div class="wrap">
    <a class="logo" href="${A.url("")}" aria-label="Assay home">${A.LOGO}</a>
    <nav class="nav" id="siteNav" aria-label="Main">${NAV.map(([k, p, t]) => `<a href="${A.url(p)}"${k === page ? ' aria-current="page"' : ""}>${e(t)}</a>`).join("")}</nav>
    <div class="barTools">
      <button class="themeBtn" id="themeBtn" type="button">Light</button>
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
        <p>Weekly health reports for the robots already in your factory. Read-only: we never send a robot a command.</p></div>
      <div><h2>Monitoring</h2><ul><li><a href="${A.url("#features")}">Features</a></li><li><a href="${A.url("monitoring/sample-report.html")}">Sample report</a></li><li><a href="${A.url("#trial")}">Free trial</a></li></ul></div>
      <div><h2>Company</h2><ul><li><a href="${A.url("press/")}">Brand assets</a></li><li><a href="${A.url("terms.html")}">Terms</a></li><li><a href="${A.url("privacy.html")}">Privacy</a></li></ul></div>
    </div>
    <p class="fine">© ${new Date().getFullYear()} Assay, Dublin, Ireland.
      <span>Health reports compare a robot with its own baseline and point to where to look. They are not a safety function or an engineering inspection, and they do not replace the maintenance the manufacturer recommends.</span></p></div>`;
    document.body.append(foot);
  }

})();
