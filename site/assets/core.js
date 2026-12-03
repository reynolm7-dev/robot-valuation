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
  A.MARK = '<svg viewBox="0 0 64 64" aria-hidden="true"><g fill="currentColor" fill-rule="evenodd"><path d="M0 0H64V64H0ZM3.5 3.5V60.5H60.5V3.5Z"/><circle cx="9" cy="9" r="2.4"/><circle cx="9" cy="55" r="2.4"/><circle cx="55" cy="9" r="2.4"/><circle cx="55" cy="55" r="2.4"/><path transform="translate(21.2 10) scale(1.8)" d="M0 20V4L4 0H8L12 4V20H7.5V13.5H4.5V20ZM4.5 9H7.5V5.5L6.5 4.5H5.5L4.5 5.5Z"/><path d="M18 50H46V53H18Z"/></g></svg>';   // the square plate: seals, small sizes
  A.LOGO = '<svg class="plate" viewBox="0 0 104 36" aria-hidden="true"><g fill="currentColor" fill-rule="evenodd"><path d="M0 0H104V36H0ZM2 2V34H102V2Z"/><circle cx="5.5" cy="5.5" r="1.6"/><circle cx="5.5" cy="30.5" r="1.6"/><circle cx="98.5" cy="5.5" r="1.6"/><circle cx="98.5" cy="30.5" r="1.6"/><path transform="translate(16 8) scale(1)" d="M0 20V4L4 0H8L12 4V20H7.5V13.5H4.5V20ZM4.5 9H7.5V5.5L6.5 4.5H5.5L4.5 5.5Z"/><path transform="translate(31 8) scale(1)" d="M12 0H2.5L0 2.5V10.25L2 12.25H7.5V15.5H0V20H9.5L12 17.5V9.75L10 7.75H4.5V4.5H12Z"/><path transform="translate(46 8) scale(1)" d="M12 0H2.5L0 2.5V10.25L2 12.25H7.5V15.5H0V20H9.5L12 17.5V9.75L10 7.75H4.5V4.5H12Z"/><path transform="translate(61 8) scale(1)" d="M0 20V4L4 0H8L12 4V20H7.5V13.5H4.5V20ZM4.5 9H7.5V5.5L6.5 4.5H5.5L4.5 5.5Z"/><path transform="translate(76 8) scale(1)" d="M0 0H4.5V6.5L6 8L7.5 6.5V0H12V8.5L8.25 12.25V20H3.75V12.25L0 8.5Z"/></g></svg>';   // the riveted name plate: header and footer

  const page = document.body.dataset.page || "";
  const NAV = [["shop", "shop/", "Shop"], ["resources", "resources/", "Resources"], ["valuation", "resources/valuation/", "Valuations"], ["sell", "resources/sell.html", "Sell with us"]];
  const e = A.esc;

  /* Header */
  const head = document.createElement("header");
  head.className = "bar";
  head.innerHTML = `<a class="skip" href="#main">Skip to content</a><div class="wrap">
    <a class="logo" href="${A.url("")}" aria-label="Assay home">${A.LOGO}</a>
    <nav class="nav" id="siteNav" aria-label="Main">${NAV.map(([k, p, t]) => `<a href="${A.url(p)}"${k === page ? ' aria-current="page"' : ""}>${e(t)}</a>`).join("")}</nav>
    <div class="barTools">
      <button class="themeBtn" id="themeBtn" type="button">Porcelain</button>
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
  const label = () => { const light = root.dataset.theme === "porcelain"; btn.textContent = light ? "Vault" : "Porcelain"; btn.setAttribute("aria-label", light ? "Switch to the dark Vault theme" : "Switch to the light Porcelain theme"); };
  btn.addEventListener("click", () => { root.dataset.theme = root.dataset.theme === "porcelain" ? "vault" : "porcelain"; try { localStorage.setItem("assay-theme", root.dataset.theme); } catch (x) {} label(); });
  label();

  /* Footer */
  if (!document.body.hasAttribute("data-nofoot")) {
    const foot = document.createElement("footer");
    foot.className = "sitefoot";
    foot.innerHTML = `<div class="wrap"><div class="cols">
      <div class="brandcol"><a class="logo" href="${A.url("")}" aria-label="Assay home">${A.LOGO}</a>
        <p>Used industrial robots, tested and valued. Ireland, the UK and the EU. No robot is sold before it's assayed.</p></div>
      <div><h3>Buy</h3><ul><li><a href="${A.url("shop/#finder")}">Find a robot for a job</a></li><li><a href="${A.url("shop/#browse")}">Robots for sale</a></li><li><a href="${A.url("shop/#want")}">Can't find it?</a></li><li><a href="${A.url("account/")}">Your account</a></li></ul></div>
      <div><h3>Resources</h3><ul><li><a href="${A.url("resources/valuation/")}">Valuation desk</a></li><li><a href="${A.url("resources/capabilities.html")}">Robot capabilities</a></li><li><a href="${A.url("resources/health-checks.html")}">Health Checks</a></li><li><a href="${A.url("resources/compliance.html")}">EU compliance</a></li><li><a href="${A.url("resources/finance.html")}">Finance</a></li></ul></div>
      <div><h3>Company</h3><ul><li><a href="${A.url("resources/sell.html")}">Sell with us</a></li><li><a href="${A.url("resources/lenders.html")}">For lenders</a></li><li><a href="${A.url("terms.html")}">Terms</a></li><li><a href="${A.url("privacy.html")}">Privacy</a></li></ul></div>
    </div>
    <p class="fine">© ${new Date().getFullYear()} Assay. No payment is taken on this site.
      <span>The task finder gives a shortlist based on payload, reach, safety and typical uses; confirm the final choice with the manufacturer's datasheet or an integrator, including cycle time and a risk assessment. Valuations are independent, indicative desk valuations, not formal appraisals. Health Checks are remote reviews of seller-supplied video and logs, not physical inspections. Monthly payments are illustrative: finance is provided by partner lenders, subject to status. Compliance packs list the documents supplied with each robot and are not legal advice.</span></p></div>`;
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
    d.querySelector("form").addEventListener("submit", ev => {
      ev.preventDefault();
      const t = A.$("dockTask").value.trim();
      if (!t) { A.$("dockTask").focus(); A.$("dockTask").placeholder = "Say what it picks up, how heavy, and whether people work nearby"; return; }
      location.href = A.url("shop/?task=" + encodeURIComponent(t) + "#finder");
    });
    d.querySelector(".hide").addEventListener("click", () => { d.hidden = true; document.body.classList.remove("has-dock"); try { sessionStorage.setItem("assay-dock", "hidden"); } catch (x) {} });
  }
})();
