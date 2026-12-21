// The 3D drawings (the robot workspace, the line and the gauge figures, and the kit they are drawn with) load only
// when a page that shows them opens, to keep the overview's start small (docs/platform/24 §7). The router awaits
// loadArt() before those routes; until then `art` is empty.
export const art = {};
export async function loadArt() {
  if (!art.workspaceHtml) Object.assign(art, await import('./art-kit.js'));
  return art;
}
