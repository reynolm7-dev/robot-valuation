/* The public pages' one shared script: the theme switch in the footer, and closing the phone menu when the window grows
   past it. The menu itself opens and closes without a script (the popover attributes in _layout.html). */
(() => {
  const root = document.documentElement, btn = document.getElementById("themeBtn"), nav = document.getElementById("siteNav");
  if (btn) {
    const say = () => { btn.textContent = root.dataset.theme === "vault" ? "Use the light theme" : "Use the dark theme"; };
    btn.addEventListener("click", () => {
      root.dataset.theme = root.dataset.theme === "vault" ? "porcelain" : "vault";
      try { localStorage.setItem("assay-theme", root.dataset.theme); } catch (e) {}
      say();
    });
    say(); btn.hidden = false;
  }
  if (nav && nav.hidePopover) matchMedia("(min-width: 861px)").addEventListener("change", e => { if (e.matches && nav.matches(":popover-open")) nav.hidePopover(); });
})();
