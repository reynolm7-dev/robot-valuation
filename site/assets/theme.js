/* Loaded in <head> on every page, before CSS paints: applies the saved light/dark theme. */
try { const t = localStorage.getItem("assay-theme"); if (t === "porcelain" || t === "vault") document.documentElement.dataset.theme = t; } catch (e) {}
