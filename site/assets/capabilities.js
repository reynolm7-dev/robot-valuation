/* Robot capabilities: the model catalogue as a filterable table, plus tooling and AI add-ons by job. */
(async function () {
  const A = window.ASSAY, M = A.market, e = A.esc, $ = A.$, num = A.num;
  const CAT = window.ROBOT_CATALOG || [], TASKS = window.ROBOT_TASKS || {}, ADD = window.AI_ADDONS || {};
  let ALL = M.ALL;   // draw at once with the built-in listings; the stock column refreshes when live listings load
  Object.entries(TASKS).forEach(([k, v]) => $("cTask").insertAdjacentHTML("beforeend", `<option value="${k}">${e(v.label)}</option>`));
  const spec = s => s === "datasheet" ? '<span class="badge b-good">Datasheet</span>' : s === "model-name" ? '<span class="badge b-muted">Model name</span>' : '<span class="badge b-warn">To confirm</span>';
  function render() {
    const q = $("cq").value.trim().toLowerCase(), t = $("cTask").value, ty = $("cType").value, kg = +$("cKg").value || 0;
    const rows = CAT.filter(m => (!q || (m.make + " " + m.model).toLowerCase().includes(q)) && (!t || m.tasks.includes(t)) &&
      (!ty || (ty === "cobot") === !!m.cobot) && m.payloadKg >= kg).sort((a, b) => a.payloadKg - b.payloadKg);
    $("cCount").innerHTML = `<span><b>${rows.length}</b>of ${CAT.length} models shown</span>`;
    $("cTable").tBodies[0].innerHTML = rows.map(m => {
      const stock = ALL.filter(l => l.catalogId === m.id && M.isReady(l)).length;
      return `<tr id="${e(m.id)}"><td><div class="capModel">${M.modelImage(m, "mimg--row") || M.typeDrawing(m, "tdraw--row")}<div><b>${e(m.make)} ${e(m.model)}</b>${m.note ? `<div class="small">${e(m.note)}</div>` : ""}</div></div></td><td>${{ cobot: "Cobot", palletiser: "Palletiser", industrial: "Industrial" }[M.kindOf(m)]}</td>
        <td class="mono">${m.payloadKg} kg</td><td class="mono">${num(m.reachMm)} mm</td><td>${m.tasks.map(k => e((TASKS[k] || {}).label || k)).join(", ")}</td>
        <td>${spec(m.specSource)}</td><td class="small">${m.usedPrice ? e(m.usedPrice.text) : "On request"}</td>
        <td>${stock ? `<a href="../shop/?q=${encodeURIComponent(m.model)}#browse">${stock} in stock</a>` : `<a href="../checkout/?model=${encodeURIComponent(m.id)}">Source one</a>`}</td></tr>`;
    }).join("") || `<tr><td colspan="8">No models match. <a href="../shop/#want">Ask us to find one</a>.</td></tr>`;
  }
  ["cq", "cTask", "cType", "cKg"].forEach(id => $(id).addEventListener("input", render));
  render();
  M.load().then(l => { ALL = l; render(); });
  $("tTable").tBodies[0].innerHTML = Object.entries(TASKS).map(([k, v]) => `<tr><td><b>${e(v.label)}</b></td><td class="mono">${num(v.minReach)} mm+</td><td>${e(v.tool)}</td><td class="mono">${v.toolKg} kg</td>
    <td>${ADD[k] ? `${e(ADD[k].name)} <span class="badge ${ADD[k].maturity.startsWith("Pilot") ? "b-warn" : "b-good"}">${e(ADD[k].maturity)}</span><div class="small">Examples: ${ADD[k].examples.map(e).join(", ")}</div>` : '<span class="small">Not usually needed</span>'}</td></tr>`).join("");
  if (location.hash) { const r = document.getElementById(location.hash.slice(1)); if (r) { r.scrollIntoView({ block: "center" }); r.style.outline = "2px solid var(--brass)"; } }
})();
