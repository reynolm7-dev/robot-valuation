// Colour maths shared by the scripts: hex to OKLab, and the OKLab distance x100 (about 2 is just visible, 5 is clearly
// a different colour, 10 is another colour altogether).
export function hexToRgb(hex) {
  let h = String(hex).trim().replace('#', '');
  if (h.length === 3) h = h.split('').map(c => c + c).join('');
  if (!/^[0-9a-f]{6}/i.test(h)) return null;
  return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16));
}
export const rgbToHex = ([r, g, b]) => '#' + [r, g, b].map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
const lin = c => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
export function oklab([r, g, b]) {
  const R = lin(r), G = lin(g), B = lin(b);
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  return [0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s, 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s];
}
export const dE = (a, b) => { const A = oklab(a), B = oklab(b); return 100 * Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2]); };
// Relative luminance and contrast ratio (WCAG).
const lum = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
export const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
// The flat list of colours in a W3C colour tokens file: [{ name, hex, rgb, role }].
export function paletteOf(tokens, prefix = []) {
  const out = [];
  for (const [k, v] of Object.entries(tokens)) {
    if (k.startsWith('$') || !v || typeof v !== 'object') continue;
    if (v.$value && (v.$type === 'color' || tokens.$type === 'color')) { const rgb = hexToRgb(v.$value); if (rgb) out.push({ name: [...prefix, k].join('.'), hex: v.$value, rgb, role: v.$extensions?.brand?.role || '' }); }
    else out.push(...paletteOf(v, [...prefix, k]));
  }
  return out;
}
