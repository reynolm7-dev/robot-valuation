// Makes candidate images for Halberd's library with Google's Gemini image model, from tools/imagegen/prompts.json.
//   GEMINI_API_KEY=... node tools/imagegen/gen.mjs                 every asset that has no candidates yet, 2 each
//   node tools/imagegen/gen.mjs hero-hall cell-night --n 4          these assets, 4 candidates each
//   node tools/imagegen/gen.mjs --group industry                    one group
//   node tools/imagegen/gen.mjs --list                              list the assets and how many candidates each has
// Candidates go to tools/imagegen/out/<id>-<k>.png (public assets) or tools/imagegen/private/<id>-<k>.png (private
// assets); both folders are git-ignored. A contact sheet, out/index.html, shows them side by side with their prompt.
// Then tools/imagegen/pick.py copies the chosen one into the site. The key is read from the environment only and
// never written anywhere. Model: GEMINI_IMAGE_MODEL, default gemini-2.5-flash-image.
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const LIB = JSON.parse(readFileSync(join(HERE, 'prompts.json'), 'utf8'));
// Private prompts live in the git-ignored private/prompts.json, never in this public repo.
const PRIV = join(HERE, 'private', 'prompts.json');
if (existsSync(PRIV)) LIB.assets.push(...JSON.parse(readFileSync(PRIV, 'utf8')).assets.map(a => ({ ...a, public: false })));
const MODEL = process.env.GEMINI_IMAGE_MODEL || 'gemini-2.5-flash-image';
const args = process.argv.slice(2), flag = k => { const i = args.indexOf(k); return i < 0 ? null : args.splice(i, 2)[1]; };
const n = +(flag('--n') || 2), group = flag('--group'), list = args.includes('--list');
const ids = args.filter(a => !a.startsWith('--'));
const dirOf = a => join(HERE, a.public ? 'out' : 'private');
const have = a => existsSync(dirOf(a)) ? readdirSync(dirOf(a)).filter(f => f.startsWith(`${a.id}-`) && f.endsWith('.png')).length : 0;

if (list) { for (const a of LIB.assets) console.log(`${a.id.padEnd(22)} ${a.group.padEnd(10)} ${a.aspect.padEnd(5)} ${String(have(a)).padStart(2)} candidates  ${a.public ? '' : '(private)'}`); process.exit(0); }
const key = process.env.GEMINI_API_KEY;
if (!key) { console.error('GEMINI_API_KEY is not set. Add it as an environment variable in the cloud environment settings and start a new session.'); process.exit(1); }
const pick = LIB.assets.filter(a => ids.length ? ids.includes(a.id) : group ? a.group === group : !have(a));
const unknown = ids.filter(id => !LIB.assets.some(a => a.id === id));
if (unknown.length) { console.error(`Unknown asset: ${unknown.join(', ')}`); process.exit(1); }

const promptOf = a => `${a.prompt}\n\n${LIB.style}\n\nAvoid: ${a.avoid || LIB.avoid}\n\nAspect ratio ${a.aspect}, landscape photograph unless the ratio is tall.`;
async function generate(a) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`;
  for (let attempt = 1; attempt <= 4; attempt++) {
    const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({ contents: [{ parts: [{ text: promptOf(a) }] }], generationConfig: { responseModalities: ['IMAGE'], imageConfig: { aspectRatio: a.aspect } } }) });
    const body = await res.json().catch(() => ({}));
    if (res.ok) {
      const part = body.candidates?.[0]?.content?.parts?.find(p => p.inlineData?.data);
      if (part) return Buffer.from(part.inlineData.data, 'base64');
      throw new Error(`no image in the reply (${body.candidates?.[0]?.finishReason || 'no reason given'})`);
    }
    if (res.status === 429 || res.status >= 500) { await new Promise(r => setTimeout(r, 8000 * attempt)); continue; }
    throw new Error(`${res.status}: ${body.error?.message || res.statusText}`);
  }
  throw new Error('gave up after 4 tries (rate limit or server error)');
}

for (const a of pick) {
  mkdirSync(dirOf(a), { recursive: true });
  for (let k = have(a) + 1, made = 0; made < n; k++, made++) {
    try { writeFileSync(join(dirOf(a), `${a.id}-${k}.png`), await generate(a)); console.log(`${a.id}-${k}.png`); }
    catch (e) { console.error(`${a.id}: ${e.message}`); break; }
  }
}

// The contact sheets: every candidate with its asset's use and prompt, so choosing is one look.
for (const [dir, pub] of [['out', true], ['private', false]]) {
  const assets = LIB.assets.filter(a => a.public === pub && have(a));
  if (!assets.length) continue;
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  writeFileSync(join(HERE, dir, 'index.html'), `<!doctype html><meta charset="utf-8"><title>Halberd image candidates</title>
<style>body{font:15px/1.4 system-ui;background:#1b1d20;color:#f2f2ef;margin:24px}h2{margin:32px 0 4px}p{color:#aab0b6;max-width:900px}div{display:flex;flex-wrap:wrap;gap:12px}figure{margin:0}img{width:420px;display:block}figcaption{color:#aab0b6}</style>
<h1>Halberd image candidates (${pub ? 'public' : 'private, never published'})</h1>
${assets.map(a => `<h2>${esc(a.id)}</h2><p>${esc(a.use)}. ${esc(a.prompt)}</p><div>${readdirSync(join(HERE, dir)).filter(f => f.startsWith(`${a.id}-`) && f.endsWith('.png')).sort()
    .map(f => `<figure><img src="${f}" alt=""><figcaption>${f}</figcaption></figure>`).join('')}</div>`).join('\n')}`);
}
