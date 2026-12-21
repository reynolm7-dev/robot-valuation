/* Loaded in <head> on every page, before CSS paints: applies the saved theme. Parchment (light) is the default; "vault"
   is the dark choice. It also keeps the phone browser's own bar the colour of the page. */
try { const t = localStorage.getItem("assay-theme"); if (t === "vault" || t === "porcelain") document.documentElement.dataset.theme = t; } catch (e) {}
(() => {
  const root = document.documentElement, bar = document.querySelector('meta[name="theme-color"]');
  const paint = () => { bar.content = root.dataset.theme === "vault" ? "#231c16" : "#f4ecdb"; };
  if (bar) { paint(); new MutationObserver(paint).observe(root, { attributeFilter: ["data-theme"] }); }
})();
