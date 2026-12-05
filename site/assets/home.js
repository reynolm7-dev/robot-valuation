/* Landing page: featured robots, ready to buy first. The hero photo credit is in the page itself, so it never moves the hero. */
(async function () {
  const A = window.ASSAY, M = A.market, $ = A.$;
  const ALL = await M.load();
  $("featured").innerHTML = M.sorted(ALL).slice(0, 6).map(M.card).join("") ||
    M.emptyState({ label: "New robots soon", text: "We're assaying the first robots now. Describe the job and we'll find one for you." });
  $("exampleBanner").hidden = !ALL.some(l => l.example);
  if (A.param("deleted")) $("featured").insertAdjacentHTML("beforebegin", '<p class="notice" role="status" style="margin-bottom:24px">Your account has been deleted.</p>');
})();
