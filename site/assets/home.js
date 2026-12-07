/* Landing page: monitoring trial buttons open an email to us; featured robots below. The hero photo credit is in the page itself, so it never moves the hero. */
(async function () {
  const A = window.ASSAY, M = A.market, $ = A.$;
  const CFG = window.EXCHANGE_CONFIG || {};
  if (CFG.contactEmail) {
    const mail = (subject, body) => `mailto:${CFG.contactEmail}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    const trial = mail("Free monitoring trial", "Robot (model and rough age):\nWhat it does:\nCompany and town:\nA good time for a 15-minute call:\n");
    for (const id of ["trialCta", "trialCta2"]) $(id).href = trial;
    $("termsLink").href = mail("Monitoring trial terms", "Please send me the one-page trial terms.\n");
  }
  const ALL = await M.load();
  $("featured").innerHTML = M.sorted(ALL).slice(0, 6).map(M.card).join("") ||
    M.emptyState({ label: "New robots soon", text: "We're assaying the first robots now. Describe the job and we'll find one for you." });
  $("exampleBanner").hidden = !ALL.some(l => l.example);
  if (A.param("deleted")) $("featured").insertAdjacentHTML("beforebegin", '<p class="notice" role="status" style="margin-bottom:24px">Your account has been deleted.</p>');
})();
