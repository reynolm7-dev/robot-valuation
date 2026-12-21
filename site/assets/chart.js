/* The gripper chart on How it works: the reading at any hour. Point at the chart, slide a finger along it, or focus it and
   use the arrow keys. Without this script the numbered moments and the table still tell the whole story. */
(() => {
  const plot = document.getElementById("gripPlot"), out = document.getElementById("gripNow"), data = document.getElementById("gripHours");
  if (!plot || !out || !data) return;
  const hours = JSON.parse(data.textContent), END = hours.length - 1, WORDS = { ok: "Normal", watch: "Watch", act: "Act now" };   // [x %, y %, ms, when, level]
  const range = plot.querySelector("input"), cursor = plot.querySelector(".cursor"), [when, level, ms] = out.children;
  const show = (i, line = true) => {
    const [x, y, v, at, k] = hours[i];
    ms.textContent = `${v} ms`; when.textContent = at; level.textContent = WORDS[k]; level.className = `lvl ${k}`;
    range.value = i; range.setAttribute("aria-valuetext", `${at}: ${v} ms, ${WORDS[k]}`);
    cursor.style.left = `${x}%`; cursor.style.setProperty("--y", y); cursor.hidden = !line;
  };
  // The hour nearest to where the reader points. The hours are in order, so halve the list until one is left.
  const nearest = e => {
    const box = plot.getBoundingClientRect(), x = (e.clientX - box.left) / box.width * 100; let lo = 0, hi = END;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (hours[mid][0] < x) lo = mid + 1; else hi = mid; }
    return lo && x - hours[lo - 1][0] < hours[lo][0] - x ? lo - 1 : lo;
  };
  const point = e => { if (e.pointerType === "mouse" || e.buttons) show(nearest(e)); };
  plot.addEventListener("pointerdown", point);
  plot.addEventListener("pointermove", point);
  plot.addEventListener("pointerleave", e => { if (e.pointerType === "mouse") show(END, false); });
  range.addEventListener("input", () => show(+range.value));
  range.addEventListener("blur", () => show(END, false));
  range.hidden = false;
})();
