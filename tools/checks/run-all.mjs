// Runs every site check against the built site in dist/, served on a local port.
// Run from the repo root after `npm run build`: node tools/checks/run-all.mjs
// Only the checks you name, while you work:  node tools/checks/run-all.mjs readers inbox
// One share of all of them, for several machines at once (test.yml):  node tools/checks/run-all.mjs --share 2/6
// Needs Playwright with Chromium (CI installs it; see .github/workflows/pages.yml).
// The checks run three at a time, each one's output printed when it ends. The timed ones and the 3D view, which needs the whole
// processor where there is no graphics card, run last, one after the other.
import { spawn } from "node:child_process";
import { readdirSync } from "node:fs";
import { serve } from "../serve.mjs";

const server = await serve(), BASE = server.url;

const view = (part, name) => ({ name: `every page: ${name}`, args: ["tools/checks/sweep.cjs", BASE], env: { SWEEP_ONLY: part } });
// The two longest checks run in slices, so nothing waits on one of them.
const slices = (n, name, args) => Array.from({ length: n }, (_, i) => ({ name: `${name}, part ${i + 1} of ${n}`, args: args(`${i + 1}/${n}`) }));
const CHECKS = [
  ...slices(6, "the same next step on every page, six presses to a recorded repair", s => ["tools/checks/nextstep.cjs", BASE, s]),
  ...slices(3, "brand kit on every page (fails a page under 85, On brand)", s => ["tools/checks/brand-sweep.cjs", BASE, "--fail-under", "85", "--slice", s]),
  view("desktop-vault", "desktop, dark"), view("desktop-porcelain", "desktop, light"), view("phone-vault", "phone, dark"), view("phone-porcelain", "phone, light"),
  { name: "a trial customer's site at four stages, with George", args: ["tools/checks/trial-site.cjs", BASE] },
  { name: "a finding from its first reading to the checked repair", args: ["tools/checks/findings.cjs", BASE] },
  { name: "one inbox: the same counts, names and way in on every page", args: ["tools/checks/inbox.cjs", BASE] },
  { name: "a page that loads late does not draw over the next one", args: ["tools/checks/late.cjs", BASE] },
  { name: "Factory Workspace create, edit and save", args: ["tools/checks/factory-workspace.cjs", BASE] },
  // One file for each of the newer pages.
  ...readdirSync("tools/checks/pages").filter(f => f.endsWith(".cjs") && !["areas.cjs", "outside.cjs"].includes(f)).map(f => ({ name: `the ${f.slice(0, -4)} page`, args: [`tools/checks/pages/${f}`, BASE] })),
];
const ALONE = [
  { name: "the areas page", args: ["tools/checks/pages/areas.cjs", BASE] },   // it times how fast the areas are worked out
  { name: "the outside page", args: ["tools/checks/pages/outside.cjs", BASE] },   // it opens the 3D floor
  { name: "performance budgets on the demo overview", args: ["tools/checks/budgets.cjs", BASE] },
  { name: "the demo line in 3D, with and without a graphics card", args: ["tools/checks/live3d.cjs", BASE] },
];

// Which to run. A name that matches nothing stops the run, or it would pass having checked nothing.
const argv = process.argv.slice(2), at = argv.indexOf("--share"), [K, N] = at < 0 ? [1, 1] : argv.splice(at, 2)[1].split("/").map(Number);
if (!(K >= 1 && K <= N)) { console.error("--share wants a part and how many, such as 2/6"); process.exit(1); }
const hits = (c, w) => `${c.name} ${c.args[0]}`.toLowerCase().includes(w.toLowerCase()), lost = argv.filter(w => ![...CHECKS, ...ALONE].some(c => hits(c, w)));
if (lost.length) { console.error(`No check is called ${lost.join(", ")}`); process.exit(1); }
const mine = list => list.filter(c => !argv.length || argv.some(w => hits(c, w))).filter((_, i) => i % N === K - 1);

const failed = [], LIMIT = +process.env.HALBERD_CHECK_LIMIT || 6 * 60000;
async function run({ name, args, env }) {
  const out = [], from = Date.now(), child = spawn(process.execPath, args, { env: { ...process.env, ...env } });
  child.stdout.on("data", d => out.push(d)); child.stderr.on("data", d => out.push(d));
  // A check that never ends would hold the whole run, and hide which one it was.
  const code = await new Promise(r => { const late = setTimeout(() => { out.push(Buffer.from(`\nFAIL  stopped: not finished after ${LIMIT / 1000} seconds`)); child.kill("SIGKILL"); r(1); }, LIMIT); child.on("close", c => { clearTimeout(late); r(c); }); });
  console.log(`\n== ${name} (${Math.round((Date.now() - from) / 1000)} s)\n${Buffer.concat(out).toString().trimEnd()}`);
  if (code !== 0) failed.push(name);
}
const queue = mine(CHECKS);
await Promise.all([0, 1, 2].map(async () => { while (queue.length) await run(queue.shift()); }));
for (const c of mine(ALONE)) await run(c);
server.close();
console.log(failed.length ? `\nFailed: ${failed.join(", ")}` : `\n${argv.length || N > 1 ? "These" : "All"} site checks passed`);
process.exit(failed.length ? 1 : 0);
