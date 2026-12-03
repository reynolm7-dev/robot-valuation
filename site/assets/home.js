/* Landing page: featured robots (ready to buy first) and the hero photo credit. */
(async function () {
  const A = window.ASSAY, M = A.market, $ = A.$;
  const ALL = await M.load();
  $("featured").innerHTML = M.sorted(ALL).slice(0, 6).map(M.card).join("") ||
    M.emptyState({ label: "New robots soon", text: "We're assaying the first robots now. Describe the job and we'll find one for you." });
  $("exampleBanner").hidden = !ALL.some(l => l.example);
  const H = window.ASSAY_HERO;
  if (H && H.credit) $("heroCredit").innerHTML = `Photo: ${A.esc(H.credit)}, ${A.esc(H.license)}${H.sourceUrl ? ` · <a href="${A.esc(H.sourceUrl)}" target="_blank" rel="noopener">source</a>` : ""}${H.changes ? ` · ${A.esc(H.changes)}` : ""}`;
  if (A.param("deleted")) $("featured").insertAdjacentHTML("beforebegin", '<p class="notice" role="status" style="margin-bottom:24px">Your account has been deleted.</p>');
})();
