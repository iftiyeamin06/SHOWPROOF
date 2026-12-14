(() => {
  const script = document.currentScript;
  const slug = script && script.dataset.business;
  if (!slug) return;
  const origin = new URL(script.src).origin;
  const host = document.createElement('div');
  script.parentNode.insertBefore(host, script);
  const shadow = host.attachShadow({ mode: 'open' });

  const css = `
    :host{font-family:"Inter",-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;color:#344054}
    .head{display:flex;justify-content:space-between;align-items:baseline;gap:10px;margin:0 2px 12px}
    .head .bn{font-family:"Manrope","Inter",sans-serif;font-weight:800;color:#0b1220;font-size:17px;letter-spacing:-.01em}
    .head .bc{font-size:13px;color:#667085;white-space:nowrap}
    .loading{color:#667085;font-size:14px;padding:8px 2px}
    .grid{display:grid;gap:16px} @media(min-width:640px){.grid{grid-template-columns:1fr 1fr}}
    .wcard{background:#fff;border:1px solid #e6e9ee;border-radius:16px;box-shadow:0 1px 2px rgba(11,18,32,.06),0 8px 24px rgba(11,18,32,.07);overflow:hidden;transition:transform .25s ease,box-shadow .25s ease}
    .wcard:hover{transform:translateY(-2px);box-shadow:0 2px 6px rgba(11,18,32,.08),0 18px 36px rgba(11,18,32,.12)}
    figure.ba{--pos:50%;position:relative;margin:0;aspect-ratio:4/3;background:#e6e9ee}
    figure.ba img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
    figure.ba img.before{clip-path:inset(0 calc(100% - var(--pos)) 0 0)}
    figure.ba .handle{position:absolute;top:0;bottom:0;left:var(--pos);width:3px;margin-left:-1.5px;background:#fff;box-shadow:0 0 12px rgba(0,0,0,.5);pointer-events:none}
    figure.ba .handle::after{content:"↔";position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);width:36px;height:36px;border-radius:50%;background:#fff;color:#111827;font-size:16px;line-height:36px;text-align:center;box-shadow:0 2px 10px rgba(0,0,0,.4)}
    figure.ba .tag{position:absolute;top:9px;font-size:10.5px;font-weight:800;letter-spacing:.08em;text-transform:uppercase;background:rgba(5,10,20,.62);color:#fff;padding:3px 10px;border-radius:999px;pointer-events:none}
    figure.ba .tag.b{left:9px} figure.ba .tag.a{right:9px}
    figure.ba input[type=range]{position:absolute;inset:0;width:100%;height:100%;opacity:0;margin:0;cursor:ew-resize}
    .meta{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:12px 14px}
    .meta .cap{font-weight:600;color:#0b1220;font-size:14px}
    .meta .svc{flex:none;font-size:11.5px;font-weight:700;color:var(--accent,#0f766e);background:color-mix(in srgb,var(--accent,#0f766e) 10%,#fff);border:1px solid color-mix(in srgb,var(--accent,#0f766e) 25%,#fff);padding:3px 9px;border-radius:999px}
    .cta{display:flex;gap:10px;margin-top:14px}
    .cta a{flex:1;display:flex;align-items:center;justify-content:center;gap:8px;text-align:center;padding:13px 10px;border-radius:12px;font-weight:800;font-size:15px;text-decoration:none}
    .cta svg{width:16px;height:16px;fill:currentColor;flex:none}
    .cta .call{border:2px solid var(--accent,#0f766e);color:var(--accent,#0f766e);background:#fff}
    .cta .quote{background:var(--accent,#0f766e);color:#fff}`;

  const phoneSvg = 'M6.6 10.8c1.4 2.8 3.8 5.1 6.6 6.6l2.2-2.2c.3-.3.7-.4 1-.2 1.1.4 2.3.6 3.6.6.6 0 1 .4 1 1V20c0 .6-.4 1-1 1C10.6 21 3 13.4 3 4c0-.6.4-1 1-1h3.5c.6 0 1 .4 1 1 0 1.2.2 2.4.6 3.6.1.3 0 .7-.2 1l-2.3 2.2z';

  function el(tag, cls, text, svgPath) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (svgPath) {
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('viewBox', '0 0 24 24');
      svg.setAttribute('aria-hidden', 'true');
      const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      p.setAttribute('d', svgPath);
      svg.appendChild(p);
      n.appendChild(svg);
    }
    if (text != null) n.appendChild(document.createTextNode(text));
    return n;
  }

  const style = el('style');
  style.textContent = css;
  const loading = el('div', 'loading', 'Loading before & after photos…');
  shadow.append(style, loading);

  fetch(`${origin}/api/public/${encodeURIComponent(slug)}`)
    .then((r) => r.json())
    .then((data) => {
      loading.remove();
      const biz = data.business || {};
      host.style.setProperty('--accent', biz.accentColor || '#0f766e');

      const head = el('div', 'head');
      head.appendChild(el('span', 'bn', biz.name || ''));
      if (biz.city) head.appendChild(el('span', 'bc', biz.city));
      shadow.appendChild(head);

      const grid = el('div', 'grid');
      for (const t of data.transformations || []) {
        const card = el('div', 'wcard');
        const fig = el('figure', 'ba');
        const after = el('img'); after.loading = 'lazy'; after.src = origin + t.afterThumb; after.alt = 'After';
        const before = el('img', 'before'); before.loading = 'lazy'; before.src = origin + t.beforeThumb; before.alt = 'Before';
        const range = el('input'); range.type = 'range'; range.min = 0; range.max = 100; range.value = 50;
        range.setAttribute('aria-label', 'Slide to compare before and after');
        range.addEventListener('input', () => fig.style.setProperty('--pos', range.value + '%'));
        fig.append(after, before, el('span', 'tag b', 'Before'), el('span', 'tag a', 'After'), el('span', 'handle'), range);
        const meta = el('div', 'meta');
        meta.appendChild(el('span', 'cap', t.caption || t.service || 'Transformation'));
        if (t.service && t.caption && t.service !== t.caption) meta.appendChild(el('span', 'svc', t.service));
        card.append(fig, meta);
        grid.appendChild(card);
      }
      shadow.appendChild(grid);

      const cta = el('div', 'cta');
      if (biz.phone) {
        const call = el('a', 'call', 'Call', phoneSvg);
        call.href = 'tel:' + biz.phone.replace(/[^+\d]/g, '');
        cta.appendChild(call);
      }
      const quote = el('a', 'quote', 'Get a quote');
      quote.href = `${origin}/g/${encodeURIComponent(slug)}`;
      quote.target = '_top';
      cta.appendChild(quote);
      shadow.appendChild(cta);
    })
    .catch(() => loading.remove());
})();
