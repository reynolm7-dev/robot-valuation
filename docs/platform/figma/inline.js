// Serialize the current page into self-contained HTML with computed styles inlined.
window.__inline = function (rootSel) {
  const ifr = document.createElement('iframe');
  ifr.style.cssText = 'position:absolute;width:0;height:0;border:0;visibility:hidden';
  document.body.append(ifr);
  const bdoc = ifr.contentDocument; bdoc.open(); bdoc.write('<!doctype html><html><body></body></html>'); bdoc.close();
  const baseCache = {};
  const base = (tag) => {
    if (baseCache[tag]) return baseCache[tag];
    const e = bdoc.createElement(tag); bdoc.body.append(e);
    const cs = getComputedStyle(e); const o = {};
    for (let i = 0; i < cs.length; i++) o[cs[i]] = cs.getPropertyValue(cs[i]);
    e.remove(); return (baseCache[tag] = o);
  };
  const SKIP = /^(transition|animation|will-change|cursor|pointer-events|user-select|-webkit-user|caret|scroll|touch-action|perspective-origin|transform-origin|inline-size|block-size|min-inline|max-inline|min-block|max-block|inset-|margin-block|margin-inline|padding-block|padding-inline|border-block|border-inline|border-start|border-end|-webkit-locale|-webkit-text-fill|text-decoration-color|text-emphasis|column-rule-color|outline-color|-webkit-tap)/;
  const styleOf = (el, pseudo) => {
    const cs = getComputedStyle(el, pseudo || null); const b = base(pseudo ? 'span' : el.tagName.toLowerCase());
    let s = '';
    for (let i = 0; i < cs.length; i++) {
      const p = cs[i]; if (p.startsWith('--') || SKIP.test(p)) continue;
      let v = cs.getPropertyValue(p);
      if (p === 'position' && (v === 'sticky')) v = 'relative';
      if (p === 'position' && v === 'fixed') v = 'absolute';
      if (v !== b[p] || p === 'width' || p === 'height' || p === 'display') s += p + ':' + v.replace(/"/g, "'") + ';';
    }
    if (!pseudo && cs.position === 'fixed' && cs.bottom === '0px') s += 'top:auto;bottom:0px;';
    return s;
  };
  const esc = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const walk = (el) => {
    if (el.nodeType === 3) return esc(el.textContent);
    if (el.nodeType !== 1) return '';
    const tag = el.tagName.toLowerCase();
    if (['script', 'style', 'link', 'iframe', 'noscript', 'template'].includes(tag)) return '';
    const cs = getComputedStyle(el);
    if (cs.display === 'none') return '';
    if (el.hidden) return '';
    if (cs.display !== 'contents' && el.checkVisibility && !el.checkVisibility({ visibilityProperty: true, opacityProperty: true })) return '';
    if (tag === 'svg') {
      const c = el.cloneNode(true);
      const color = cs.color;
      c.setAttribute('style', styleOf(el));
      c.setAttribute('width', el.getBoundingClientRect().width); c.setAttribute('height', el.getBoundingClientRect().height);
      // resolve fills/strokes
      const orig = [el, ...el.querySelectorAll('*')], copy = [c, ...c.querySelectorAll('*')];
      orig.forEach((o, i) => { const k = getComputedStyle(o); if (i) { copy[i].setAttribute('fill', k.fill); copy[i].setAttribute('stroke', k.stroke); if (k.strokeWidth) copy[i].setAttribute('stroke-width', k.strokeWidth); copy[i].removeAttribute('class'); copy[i].removeAttribute('style'); } });
      return c.outerHTML.replace(/currentColor/g, color);
    }
    if (tag === 'img') {
      let src = el.src;
      try { const cv = document.createElement('canvas'); cv.width = el.naturalWidth; cv.height = el.naturalHeight; cv.getContext('2d').drawImage(el, 0, 0); src = cv.toDataURL(); } catch (e) {}
      return `<img src="${src}" alt="${esc(el.alt || '')}" style="${styleOf(el)}">`;
    }
    if (tag === 'canvas') {
      return `<img src="${el.toDataURL()}" style="${styleOf(el)}">`;
    }
    if (tag === 'input' || tag === 'textarea' || tag === 'select') {
      const val = tag === 'select' ? (el.selectedOptions[0]?.textContent || '') : (el.value || el.placeholder || '');
      const ph = !el.value && tag !== 'select';
      const caret = tag === 'select' ? `<svg width="10" height="6" viewBox="0 0 10 6" style="margin-left:auto;flex:none"><path d="M0 0L5 6L10 0Z" fill="${cs.color}"/></svg>` : '';
      return `<div data-field="${tag}" style="${styleOf(el).replace(/background-image:[^;]*;/, '')}display:${cs.display.startsWith('inline')?'inline-flex':'flex'};align-items:center;overflow:hidden;white-space:nowrap;${ph ? 'color:' + getComputedStyle(el, '::placeholder').color + ';' : ''}"><span>${esc(val)}</span>${caret}</div>`;
    }
    const outTag = ['button', 'a', 'h1', 'h2', 'h3', 'h4', 'ul', 'ol', 'li', 'strong', 'em', 'span', 'nav', 'aside', 'article', 'section', 'header', 'footer', 'main', 'small', 'b', 'i', 'kbd', 'label', 'time'].includes(tag) ? tag : 'div';
    let inner = '';
    for (const ps of ['::before']) {
      const p = getComputedStyle(el, ps);
      if (p.content && p.content !== 'none' && p.content !== 'normal') {
        const txt = p.content.replace(/^["']|["']$/g, '');
        inner += `<span data-pseudo="before" style="${styleOf(el, ps)}">${esc(txt.startsWith('url(') || txt.startsWith('counter') ? '' : txt)}</span>`;
      }
    }
    for (const ch of el.childNodes) inner += walk(ch);
    const p = getComputedStyle(el, '::after');
    if (p.content && p.content !== 'none' && p.content !== 'normal') {
      const txt = p.content.replace(/^["']|["']$/g, '');
      inner += `<span data-pseudo="after" style="${styleOf(el, '::after')}">${esc(txt.startsWith('url(') || txt.startsWith('counter') ? '' : txt)}</span>`;
    }
    const cls = el.className && typeof el.className === 'string' ? ` data-c="${el.className}"` : '';
    const href = '';
    return `<${outTag}${cls}${href} style="${styleOf(el)}">${inner}</${outTag}>`;
  };
  const root = document.querySelector(rootSel || 'body');
  const html = walk(root);
  ifr.remove();
  return html;
};
