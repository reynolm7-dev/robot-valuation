// Runs every site check against the built site in dist/, served on a local port.
// Run from the repo root after `npm run build`: node tools/checks/run-all.mjs
// Needs Playwright with Chromium (CI installs it; see .github/workflows/pages.yml).
import { spawn } from "node:child_process";
import { serve } from "../serve.mjs";

const server = await serve(), BASE = server.url;

const CHECKS = [
  ["every page, both widths, both themes", ["tools/checks/sweep.cjs", BASE]],
  ["Factory Workspace create, edit and save", ["tools/checks/factory-workspace.cjs", BASE]],
  ["performance budgets on the demo overview", ["tools/checks/budgets.cjs", BASE]],
  ["brand kit on every page (fails a page under 85, On brand)", ["tools/checks/brand-sweep.cjs", BASE, "--fail-under", "85"]],
];
const failed = [];
for (const [name, args] of CHECKS) {
  console.log(`\n== ${name}`);
  const code = await new Promise(r => spawn(process.execPath, args, { stdio: "inherit" }).on("exit", r));
  if (code !== 0) failed.push(name);
}
server.close();
console.log(failed.length ? `\nFailed: ${failed.join(", ")}` : "\nAll site checks passed");
process.exit(failed.length ? 1 : 0);
