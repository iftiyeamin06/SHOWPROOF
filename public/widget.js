(() => {
  const script = document.currentScript;
  const slug = script && script.dataset.business;
  if (!slug) return;
  const origin = new URL(script.src).origin;
  const host = document.createElement('div');
  script.parentNode.insertBefore(host, script);
  const shadow = host.attachShadow({ mode: 'open' });

  const css = `
    :host{font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#111827}
    .grid{display:grid;gap:14px} @media(min-width:640px){.grid{grid-template-columns:1fr 1fr}}
    figure.ba{--pos:50%;position:relative;margin:0;aspect-ratio:4/3;border-radius:10px;overflow:hidden;background:#e5e7eb}
    figure.ba img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
    figure.ba img.before{clip-path:inset(0 calc(100% - var(--pos)) 0 0)}
    figure.ba .handle{position:absolute;top:0;bottom:0;left:var(--pos);width:3px;background:#fff;transform:translateX(-50%);pointer-events:none;box-shadow:0 0 8px rgba(0,0,0,.5)}
    figure.ba .tag{position:absolute;top:8px;font-size:11px;font-weight:700;background:rgba(0,0,0,.55);color:#fff;padding:2px 8px;border-radius:6px;pointer-events:none}
    figure.ba .tag.b{left:8px} figure.ba .tag.a{right:8px}
    figure.ba input[type=range]{position:absolute;inset:0;width:100%;height:100%;opacity:0;margin:0;cursor:ew-resize}
    figcaption{font-size:13px;color:#374151;margin-top:4px}
    .cta{display:flex;gap:10px;margin-top:14px}
    .cta a{flex:1;text-align:center;padding:12px;border-radius:10px;font-weight:700;text-decoration:none}
    .cta .call{border:2px solid var(--accent,#0f766e);color:var(--accent,#0f766e)}
    .cta .quote{background:var(--accent,#0f766e);color:#fff}`;

  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  fetch(`${origin}/api/public/${encodeURIComponent(slug)}`)
    .then((r) => r.json())
    .then((data) => {
      const biz = data.business || {};
      const style = el('style'); style.textContent = css; shadow.appendChild(style);
      const grid = el('div', 'grid');
      for (const t of data.transformations || []) {
        const wrap = el('div');
        const fig = el('figure', 'ba');
        fig.style.setProperty('--accent', biz.accentColor || '');
        const after = el('img'); after.loading = 'lazy'; after.src = origin + t.afterThumb; after.alt = 'After';
        const before = el('img', 'before'); before.loading = 'lazy'; before.src = origin + t.beforeThumb; before.alt = 'Before';
        const range = el('input'); range.type = 'range'; range.min = 0; range.max = 100; range.value = 50;
        range.setAttribute('aria-label', 'Slide to compare before and after');
        range.addEventListener('input', () => fig.style.setProperty('--pos', range.value + '%'));
        fig.append(after, before, el('span', 'tag b', 'Before'), el('span', 'tag a', 'After'), el('span', 'handle'), range);
        wrap.appendChild(fig);
        if (t.caption) wrap.appendChild(el('figcaption', null, t.caption));
        grid.appendChild(wrap);
      }
      shadow.appendChild(grid);
      const cta = el('div', 'cta');
      cta.style.setProperty('--accent', biz.accentColor || '');
      if (biz.phone) {
        const call = el('a', 'call', 'Call'); call.href = 'tel:' + biz.phone.replace(/[^+\d]/g, ''); cta.appendChild(call);
      }
      const quote = el('a', 'quote', 'Get a quote'); quote.href = `${origin}/g/${encodeURIComponent(slug)}`; quote.target = '_top';
      cta.appendChild(quote);
      shadow.appendChild(cta);
    })
    .catch(() => {});
})();
