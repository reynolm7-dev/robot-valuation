/* Loaded in <head> on every page, before CSS paints: applies the saved theme. Parchment (light) is the default; "vault" is the dark choice. */
try { const t = localStorage.getItem("assay-theme"); if (t === "vault" || t === "porcelain") document.documentElement.dataset.theme = t; } catch (e) {}
