// The small isometric line drawings of how Halberd connects: the robot's control box, the small PC beside it, Halberd,
// and the three places the result arrives (brand kit R9). Lapis line on parchment faces, like the plate. The drawings
// carry no text: labels are HTML so they use the page's fonts. Used by the app's Connect page and, through the build
// (tools/build-site.mjs), by the home page and Connections. Styles: site/assets/connect.css and site/app/tempera.css.
const C = Math.cos(Math.PI / 6), S = Math.sin(Math.PI / 6), f = n => Math.round(n * 10) / 10;
function iso(ox, oy) {
  const p = (x, y, z) => [f(ox + (x - y) * C), f(oy + (x + y) * S - z)];
  const poly = (pts, cls) => `<path class="${cls}" d="M${pts.map(q => q.join(' ')).join('L')}Z"/>`;
  const line = (a, b, cls = 'ln') => `<path class="${cls}" d="M${a.join(' ')}L${b.join(' ')}"/>`;
  // A box: top, the face toward the viewer's left (y = y+d) and the face toward the right (x = x+w).
  const box = (x, y, z, w, d, h) => [
    poly([p(x, y + d, z), p(x + w, y + d, z), p(x + w, y + d, z + h), p(x, y + d, z + h)], 'fl'),
    poly([p(x + w, y, z), p(x + w, y + d, z), p(x + w, y + d, z + h), p(x + w, y, z + h)], 'fr'),
    poly([p(x, y, z + h), p(x + w, y, z + h), p(x + w, y + d, z + h), p(x, y + d, z + h)], 'ft')].join('');
  // A rectangle on the right face (x fixed), in face units u along y, v up.
  const onR = (x, y, z, u0, v0, u1, v1, cls = 'in') => poly([p(x, y + u0, z + v0), p(x, y + u1, z + v0), p(x, y + u1, z + v1), p(x, y + u0, z + v1)], cls);
  const onL = (y, x, z, u0, v0, u1, v1, cls = 'in') => poly([p(x + u0, y, z + v0), p(x + u1, y, z + v0), p(x + u1, y, z + v1), p(x + u0, y, z + v1)], cls);
  const onT = (z, x, y, u0, v0, u1, v1, cls = 'in') => poly([p(x + u0, y + v0, z), p(x + u1, y + v0, z), p(x + u1, y + v1, z), p(x + u0, y + v1, z)], cls);
  return { p, poly, line, box, onR, onL, onT };
}
const wrap = (w, h, body, label) => `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="${label}">${body}</svg>`;

// 1. The robot's control box on its feet, door and louvres on the front, the cable leaving low on the side.
function controller() {
  const I = iso(50, 72), o = [];
  o.push(I.box(0, 0, 0, 4, 4, 3), I.box(26, 0, 0, 4, 4, 3), I.box(0, 16, 0, 4, 4, 3), I.box(26, 16, 0, 4, 4, 3));
  o.push(I.box(0, 0, 3, 30, 20, 52));
  o.push(I.onL(20, 0, 3, 3, 4, 27, 48, 'in'));                       // door
  o.push(I.onL(20, 0, 3, 23, 22, 24.4, 30, 'in2'));                  // handle
  for (let v = 34; v <= 44; v += 2.5) o.push(I.line(I.p(6, 20, 3 + v), I.p(18, 20, 3 + v), 'ln'));   // louvres
  o.push(I.onL(20, 0, 3, 6, 8, 12, 12, 'in'));                       // rating plate
  o.push(I.onR(30, 0, 3, 7, 7, 12, 11, 'in2'));                      // network port
  o.push(`<circle class="led" cx="${I.p(30, 9.5, 18)[0]}" cy="${I.p(30, 9.5, 18)[1]}" r="1.4"/>`);
  return wrap(104, 104, o.join(''), "The robot's control box");
}
// 2. The small PC: a flat box with its ports and one ochre light, on a short bracket.
function pc() {
  const I = iso(46, 26), o = [];
  o.push(I.box(0, 0, 0, 40, 30, 10));
  o.push(I.onL(30, 0, 0, 4, 3, 9, 7, 'in2'), I.onL(30, 0, 0, 11, 3, 16, 7, 'in2'), I.onL(30, 0, 0, 18, 3, 21, 6, 'in2'));
  o.push(`<circle class="led" cx="${I.p(34, 30, 5)[0]}" cy="${I.p(34, 30, 5)[1]}" r="1.4"/>`);
  for (let u = 6; u <= 24; u += 3) o.push(I.line(I.p(40, u, 3), I.p(40, u, 8), 'ln'));  // vents on the side
  o.push(I.onT(10, 0, 0, 6, 6, 34, 24, 'in'));
  return wrap(104, 80, o.join(''), 'The small PC beside it');
}
// 3. Halberd: the mark inside a ruled circle, as on the plate.
function halberd() {
  const cx = 52, cy = 46, R = 36, t = [];
  for (let a = 0; a < 360; a += 15) { const r = a % 45 === 0 ? R - 6 : R - 3, k = a * Math.PI / 180; t.push(`M${f(cx + R * Math.cos(k))} ${f(cy + R * Math.sin(k))}L${f(cx + r * Math.cos(k))} ${f(cy + r * Math.sin(k))}`); }
  const mark = `<g transform="translate(${cx - 19} ${cy - 23}) scale(.6)"><g class="mk"><path d="M32 3L35 13H29Z"/><rect x="30.8" y="12" width="2.4" height="57"/><path d="M33.2 15L40.5 12.8C47.5 15.5 51.5 20.5 51.5 26C51.5 31.5 47.5 36.5 40.5 39.2L33.2 37Z"/><path d="M30.8 19L19.5 15.2L23.5 22.5L30.8 26Z"/></g><g class="mg"><rect x="29.4" y="40" width="5.2" height="2.6"/><rect x="29.4" y="66" width="5.2" height="3"/></g></g>`;
  return wrap(104, 92, `<circle class="rg" cx="${cx}" cy="${cy}" r="${R}"/><circle class="rg2" cx="${cx}" cy="${cy}" r="${R - 9}"/><path class="ln" d="${t.join('')}"/>${mark}`, 'Halberd');
}
// 4. Where it arrives: a screen with the floor, a weekly report sheet, a message.
function screen() {
  const I = iso(26, 34), o = [];
  o.push(I.box(0, 0, 0, 36, 4, 26));
  o.push(I.onL(4, 0, 0, 3, 3, 33, 23, 'in'));
  o.push(I.line(I.p(6, 4, 7), I.p(14, 4, 12)), I.line(I.p(14, 4, 12), I.p(21, 4, 10)), I.line(I.p(21, 4, 10), I.p(30, 4, 17)));
  return wrap(80, 70, o.join(''), 'The app');
}
function report() {
  const o = [`<path class="ft" d="M22 8H52L60 16V62H22Z"/><path class="ln" d="M52 8V16H60"/>`];
  for (let y = 22; y <= 30; y += 4) o.push(`<path class="ln" d="M28 ${y}H54"/>`);
  o.push(`<path class="in" d="M28 38H54V56H28Z"/><path class="ln" d="M30 52L36 49L42 50L48 44L52 42"/>`);
  return wrap(80, 70, o.join(''), 'The weekly report');
}
function message() {
  return wrap(80, 70, `<path class="ft" d="M16 14H62V44H34L24 54V44H16Z"/><path class="ln" d="M23 23H55M23 30H55M23 37H44"/><circle class="led" cx="60" cy="16" r="2.4"/>`, 'Alerts');
}

export const ART = { controller: controller(), pc: pc(), halberd: halberd(), screen: screen(), report: report(), message: message() };

// The whole chain as one figure. Text is plain HTML; nothing here comes from user input.
export function chainHtml(caption = "Universal Robots e-Series first, through the controller's own data interfaces. Nothing is installed on the robot and its program isn't changed.") {
  const A = ART;
  return `<figure class="hm-chain" aria-label="How Halberd connects: the robot's control box, one network cable to a small PC, one summary an hour to Halberd, then the app, the weekly report and alerts">
        <ol>
          <li class="hc-node"><span class="hc-art">${A.controller}</span><div><b>The robot</b><span>Its controller already keeps joints, cycles, stops and alarms.</span></div></li>
          <li class="hc-link"><span>One network cable</span></li>
          <li class="hc-node"><span class="hc-art">${A.pc}</span><div><b>A small PC beside it</b><span>Reads the controller ten times a second and works out each hour: cycles, currents, temperatures, stops. Yours, or one we lend.</span></div></li>
          <li class="hc-link"><span>One summary an hour</span></li>
          <li class="hc-node"><span class="hc-art">${A.halberd}</span><div><b>Halberd</b><span>Learns each robot's own normal in its first three days, then checks every hour against it. Each site's data is kept to itself.</span></div></li>
          <li class="hc-link hc-fork"><span>Then the whole team sees it</span></li>
          <li class="hc-outs">
            <div><span class="hc-art sm">${A.screen}</span><b>The app</b><span>Output, money, jobs, notes</span></div>
            <div><span class="hc-art sm">${A.report}</span><b>Weekly report</b><span>Each robot against its own normal</span></div>
            <div><span class="hc-art sm">${A.message}</span><b>Alerts</b><span>Chat, email and work orders</span></div>
          </li>
        </ol>
        ${caption ? `<figcaption>${caption}</figcaption>` : ''}
      </figure>`;
}
