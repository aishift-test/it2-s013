/* ==========================================================================
   PennyWise — charts
   Small hand-rolled SVG charts: bars, grouped bars, lines/areas, donut, ring.
   No libraries. Everything is drawn in real pixels so the text stays crisp.
   ========================================================================== */

const PWCharts = (function () {
  'use strict';

  const NS = 'http://www.w3.org/2000/svg';
  let uid = 0;

  /* ---------- tiny helpers ---------- */

  function svg(tag, attrs) {
    const node = document.createElementNS(NS, tag);
    if (attrs) Object.keys(attrs).forEach((k) => node.setAttribute(k, attrs[k]));
    return node;
  }

  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }

  // Round a maximum up to a friendly number (1000, 2500, 5000 …).
  function niceMax(value) {
    if (!isFinite(value) || value <= 0) return 100;
    const exp = Math.floor(Math.log10(value));
    const base = Math.pow(10, exp);
    const steps = [1, 1.25, 1.5, 2, 2.5, 3, 4, 5, 6, 7.5, 8, 10];
    for (let i = 0; i < steps.length; i += 1) {
      if (value <= steps[i] * base) return steps[i] * base;
    }
    return 10 * base;
  }

  // Short number for axis ticks: 1.2K, 35K, 1.5L (Indian lakh for big values).
  function shortNum(n, currency) {
    const c = currency || '₹';
    const abs = Math.abs(n);
    if (abs >= 10000000) return c + (n / 10000000).toFixed(abs % 10000000 ? 1 : 0) + 'Cr';
    if (abs >= 100000) return c + (n / 100000).toFixed(abs % 100000 ? 1 : 0) + 'L';
    if (abs >= 1000) return c + (n / 1000).toFixed(abs % 1000 ? 1 : 0) + 'K';
    return c + Math.round(n);
  }

  /* ---------- shared tooltip ---------- */

  let tipNode = null;
  let tipTimer = null;

  function tip() {
    if (!tipNode) {
      tipNode = el('div', 'chart-tip');
      document.body.appendChild(tipNode);
    }
    return tipNode;
  }

  function showTip(html, evt) {
    const node = tip();
    node.innerHTML = html;
    node.classList.add('show');
    clearTimeout(tipTimer);
    moveTip(evt);
  }

  function moveTip(evt) {
    const node = tip();
    const pad = 14;
    const rect = node.getBoundingClientRect();
    let x = evt.clientX + pad;
    let y = evt.clientY - rect.height - pad;
    if (x + rect.width > window.innerWidth - 8) x = evt.clientX - rect.width - pad;
    if (x < 8) x = 8;
    if (y < 8) y = evt.clientY + pad;
    node.style.left = x + 'px';
    node.style.top = y + 'px';
  }

  function hideTip() {
    if (!tipNode) return;
    tipNode.classList.remove('show');
  }

  window.addEventListener('scroll', hideTip, true);

  /* ---------- geometry helpers ---------- */

  // A bar with rounded top corners only — the data end — anchored to the baseline.
  function barPath(x, y, w, h, r) {
    if (h <= 0.5) return '';
    const rad = Math.max(0, Math.min(r, w / 2, h));
    return 'M' + x + ',' + (y + h) +
      ' L' + x + ',' + (y + rad) +
      ' Q' + x + ',' + y + ' ' + (x + rad) + ',' + y +
      ' L' + (x + w - rad) + ',' + y +
      ' Q' + (x + w) + ',' + y + ' ' + (x + w) + ',' + (y + rad) +
      ' L' + (x + w) + ',' + (y + h) + ' Z';
  }

  function donutArc(cx, cy, rOuter, rInner, a0, a1) {
    const p = (r, a) => [cx + r * Math.cos(a), cy + r * Math.sin(a)];
    const large = (a1 - a0) > Math.PI ? 1 : 0;
    const o0 = p(rOuter, a0), o1 = p(rOuter, a1);
    const i1 = p(rInner, a1), i0 = p(rInner, a0);
    return 'M' + o0[0] + ',' + o0[1] +
      ' A' + rOuter + ',' + rOuter + ' 0 ' + large + ' 1 ' + o1[0] + ',' + o1[1] +
      ' L' + i1[0] + ',' + i1[1] +
      ' A' + rInner + ',' + rInner + ' 0 ' + large + ' 0 ' + i0[0] + ',' + i0[1] + ' Z';
  }

  function clear(node) { node.innerHTML = ''; }

  function empty(node, message) {
    clear(node);
    node.appendChild(el('div', 'chart-empty', message || 'No data for this range yet.'));
  }

  function legend(node, items) {
    const wrap = el('div', 'legend');
    items.forEach((it) => {
      const row = el('div', 'legend-item');
      const sw = el('span', 'swatch');
      sw.style.background = it.color;
      row.appendChild(sw);
      const label = el('span', null, it.label + ' ');
      row.appendChild(label);
      if (it.value != null) {
        const strong = el('strong', null, it.value);
        row.appendChild(strong);
      }
      wrap.appendChild(row);
    });
    node.appendChild(wrap);
  }

  /* ==========================================================================
     Bars — one or more series, grouped. Values are ₹ amounts on one axis.
     ========================================================================== */

  function bars(host, opts) {
    const groups = opts.groups || [];
    const series = opts.series || [{ name: '', color: 'var(--emerald)' }];
    const fmt = opts.fmt || ((v) => String(v));
    const cur = opts.currency || '₹';
    const height = opts.height || 240;

    if (!groups.length || !groups.some((g) => (g.values || []).some((v) => v > 0))) {
      empty(host, opts.emptyText);
      return;
    }

    const width = Math.max(280, host.clientWidth || host.offsetWidth || 560);
    clear(host);

    const padL = 56, padR = 14, padT = 18, padB = 34;
    const plotW = width - padL - padR;
    const plotH = height - padT - padB;
    const root = svg('svg', { viewBox: '0 0 ' + width + ' ' + height, width: width, height: height, role: 'img' });
    root.setAttribute('aria-label', opts.ariaLabel || 'Bar chart');

    const max = niceMax(Math.max.apply(null, groups.map((g) => Math.max.apply(null, g.values || [0]))));
    const yOf = (v) => padT + plotH - (v / max) * plotH;

    // Recessive solid hairline gridlines + y ticks.
    const ticks = 4;
    for (let i = 0; i <= ticks; i += 1) {
      const v = (max / ticks) * i;
      const y = yOf(v);
      root.appendChild(svg('line', { class: 'grid-line', x1: padL, x2: padL + plotW, y1: y, y2: y }));
      const label = svg('text', { class: 'axis-text', x: padL - 10, y: y + 4, 'text-anchor': 'end' });
      label.textContent = shortNum(v, cur);
      root.appendChild(label);
    }

    const band = plotW / groups.length;
    const gap = 2;                                     // surface gap between adjacent bars
    const n = series.length;
    const barW = Math.max(6, Math.min(n === 1 ? 40 : 26, (band * 0.62 - gap * (n - 1)) / n));

    // Highest value, so we can direct-label just that one bar.
    let peak = -1, peakIdx = -1, peakS = -1;
    groups.forEach((g, gi) => (g.values || []).forEach((v, si) => {
      if (v > peak) { peak = v; peakIdx = gi; peakS = si; }
    }));

    groups.forEach((g, gi) => {
      const bandX = padL + band * gi;
      const groupW = barW * n + gap * (n - 1);
      const startX = bandX + (band - groupW) / 2;

      series.forEach((s, si) => {
        const value = (g.values || [])[si] || 0;
        const x = startX + si * (barW + gap);
        const y = yOf(value);
        const h = padT + plotH - y;

        if (h > 0.5) {
          const path = svg('path', { class: 'bar', d: barPath(x, y, barW, h, 4), fill: s.color });
          root.appendChild(path);
        }

        // Direct label the single highest bar only — the rest live in the tooltip.
        if (gi === peakIdx && si === peakS && h > 0.5) {
          const label = svg('text', {
            class: 'axis-text', x: x + barW / 2, y: Math.max(12, y - 7), 'text-anchor': 'middle'
          });
          label.setAttribute('style', 'fill:var(--text);font-weight:700');
          label.textContent = fmt(value);
          root.appendChild(label);
        }
      });

      // Wide invisible hit area — the target is the whole band, never the bar alone.
      const hit = svg('rect', {
        x: bandX, y: padT, width: band, height: plotH, fill: 'transparent', style: 'cursor:pointer'
      });
      const lines = series.map((s, si) =>
        '<span class="t-muted">' + s.name + '</span> <b>' + fmt((g.values || [])[si] || 0) + '</b>'
      ).join('<br>');
      hit.addEventListener('mouseenter', (e) => showTip('<b>' + g.label + '</b><br>' + lines, e));
      hit.addEventListener('mousemove', moveTip);
      hit.addEventListener('mouseleave', hideTip);
      root.appendChild(hit);

      // x tick
      const xl = svg('text', {
        class: 'axis-text', x: bandX + band / 2, y: height - 12, 'text-anchor': 'middle'
      });
      xl.textContent = g.label;
      root.appendChild(xl);
    });

    host.appendChild(root);

    if (series.length > 1) {
      legend(host, series.map((s) => ({ label: s.name, color: s.color })));
    }
  }

  /* ==========================================================================
     Line / area — one or more series on a shared axis, crosshair + tooltip.
     ========================================================================== */

  function line(host, opts) {
    const labels = opts.labels || [];
    const series = opts.series || [];
    const fmt = opts.fmt || ((v) => String(v));
    const cur = opts.currency || '₹';
    const height = opts.height || 240;
    const area = opts.area !== false;

    if (!labels.length || !series.length) { empty(host, opts.emptyText); return; }

    const width = Math.max(280, host.clientWidth || host.offsetWidth || 560);
    clear(host);

    const padL = 56, padR = 30, padT = 18, padB = 34;
    const plotW = width - padL - padR;
    const plotH = height - padT - padB;
    const root = svg('svg', { viewBox: '0 0 ' + width + ' ' + height, width: width, height: height, role: 'img' });
    root.setAttribute('aria-label', opts.ariaLabel || 'Line chart');

    const all = series.reduce((acc, s) => acc.concat(s.values || []), []);
    const max = niceMax(Math.max.apply(null, all.concat([0])));
    const yOf = (v) => padT + plotH - (v / max) * plotH;
    const xOf = (i) => labels.length === 1 ? padL + plotW / 2 : padL + (plotW / (labels.length - 1)) * i;

    const ticks = 4;
    for (let i = 0; i <= ticks; i += 1) {
      const v = (max / ticks) * i;
      const y = yOf(v);
      root.appendChild(svg('line', { class: 'grid-line', x1: padL, x2: padL + plotW, y1: y, y2: y }));
      const t = svg('text', { class: 'axis-text', x: padL - 10, y: y + 4, 'text-anchor': 'end' });
      t.textContent = shortNum(v, cur);
      root.appendChild(t);
    }

    // Baseline
    root.appendChild(svg('line', {
      x1: padL, x2: padL + plotW, y1: padT + plotH, y2: padT + plotH,
      stroke: 'var(--border-strong)', 'stroke-width': 1
    }));

    labels.forEach((lab, i) => {
      const t = svg('text', { class: 'axis-text', x: xOf(i), y: height - 12, 'text-anchor': 'middle' });
      t.textContent = lab;
      root.appendChild(t);
    });

    const surface = getComputedStyle(document.documentElement).getPropertyValue('--surface').trim() || '#fff';

    series.forEach((s) => {
      const pts = (s.values || []).map((v, i) => [xOf(i), yOf(v)]);
      if (!pts.length) return;

      if (area) {
        const d = 'M' + pts[0][0] + ',' + (padT + plotH) +
          pts.map((p) => ' L' + p[0] + ',' + p[1]).join('') +
          ' L' + pts[pts.length - 1][0] + ',' + (padT + plotH) + ' Z';
        uid += 1;
        const gradId = 'pw-grad-' + uid;
        const grad = svg('linearGradient', { id: gradId, x1: 0, y1: 0, x2: 0, y2: 1 });
        grad.appendChild(svg('stop', { offset: '0%', 'stop-color': s.color, 'stop-opacity': 0.22 }));
        grad.appendChild(svg('stop', { offset: '100%', 'stop-color': s.color, 'stop-opacity': 0 }));
        const defs = svg('defs');
        defs.appendChild(grad);
        root.appendChild(defs);
        root.appendChild(svg('path', { d: d, fill: 'url(#' + gradId + ')' }));
      }

      const d = pts.map((p, i) => (i ? 'L' : 'M') + p[0] + ',' + p[1]).join(' ');
      root.appendChild(svg('path', {
        d: d, fill: 'none', stroke: s.color, 'stroke-width': 2,
        'stroke-linecap': 'round', 'stroke-linejoin': 'round'
      }));

      // Direct-label the last point — the endpoint — not every point.
      const last = pts[pts.length - 1];
      root.appendChild(svg('circle', {
        cx: last[0], cy: last[1], r: 4, fill: s.color,
        stroke: surface, 'stroke-width': 2
      }));
      const lab = svg('text', {
        class: 'axis-text', x: last[0] + 8, y: last[1] + 4, 'text-anchor': 'start'
      });
      lab.setAttribute('style', 'fill:var(--text);font-weight:700');
      lab.textContent = fmt(s.values[s.values.length - 1]);
      root.appendChild(lab);
    });

    // Crosshair layer
    const cross = svg('line', {
      x1: 0, x2: 0, y1: padT, y2: padT + plotH,
      stroke: 'var(--border-strong)', 'stroke-width': 1, opacity: 0
    });
    root.appendChild(cross);

    const dots = series.map((s) => {
      const dot = svg('circle', { r: 5, fill: s.color, stroke: surface, 'stroke-width': 2, opacity: 0 });
      root.appendChild(dot);
      return dot;
    });

    const overlay = svg('rect', { x: padL, y: padT, width: plotW, height: plotH, fill: 'transparent' });

    overlay.addEventListener('mousemove', (e) => {
      const box = root.getBoundingClientRect();
      const scale = width / box.width;
      const localX = (e.clientX - box.left) * scale;
      let idx = 0;
      if (labels.length > 1) idx = Math.round(((localX - padL) / plotW) * (labels.length - 1));
      idx = Math.max(0, Math.min(labels.length - 1, idx));

      cross.setAttribute('x1', xOf(idx));
      cross.setAttribute('x2', xOf(idx));
      cross.setAttribute('opacity', 1);
      series.forEach((s, si) => {
        dots[si].setAttribute('cx', xOf(idx));
        dots[si].setAttribute('cy', yOf(s.values[idx] || 0));
        dots[si].setAttribute('opacity', 1);
      });

      const lines = series.map((s) =>
        '<span class="t-muted">' + s.name + '</span> <b>' + fmt(s.values[idx] || 0) + '</b>'
      ).join('<br>');
      showTip('<b>' + labels[idx] + '</b><br>' + lines, e);
    });

    overlay.addEventListener('mouseleave', () => {
      cross.setAttribute('opacity', 0);
      dots.forEach((d) => d.setAttribute('opacity', 0));
      hideTip();
    });

    root.appendChild(overlay);
    host.appendChild(root);

    if (series.length > 1) {
      legend(host, series.map((s) => ({ label: s.name, color: s.color })));
    }
  }

  /* ==========================================================================
     Donut — part-to-whole at a glance, at most six slices.
     ========================================================================== */

  function donut(host, opts) {
    const data = (opts.data || []).filter((d) => d.value > 0);
    const fmt = opts.fmt || ((v) => String(v));
    const height = opts.height || 240;

    if (!data.length) { empty(host, opts.emptyText); return; }

    const width = Math.max(240, host.clientWidth || host.offsetWidth || 320);
    clear(host);

    const size = Math.min(width, height);
    const cx = width / 2, cy = size / 2;
    const rOuter = size / 2 - 8;
    const rInner = rOuter * 0.62;
    const mid = (rOuter + rInner) / 2;

    const root = svg('svg', { viewBox: '0 0 ' + width + ' ' + size, width: width, height: size, role: 'img' });
    root.setAttribute('aria-label', opts.ariaLabel || 'Donut chart');

    const total = data.reduce((a, d) => a + d.value, 0);
    const gapAngle = 2 / mid;                          // a 2px surface gap between slices
    let angle = -Math.PI / 2;

    const surface = getComputedStyle(document.documentElement).getPropertyValue('--surface').trim() || '#fff';

    data.forEach((d) => {
      const sweep = (d.value / total) * Math.PI * 2;
      const a0 = angle + gapAngle / 2;
      const a1 = angle + sweep - gapAngle / 2;
      angle += sweep;
      if (a1 <= a0) return;

      const arc = svg('path', { class: 'arc', d: donutArc(cx, cy, rOuter, rInner, a0, a1), fill: d.color });
      arc.addEventListener('mouseenter', (e) => showTip(
        '<b>' + d.label + '</b><br><span class="t-muted">' + fmt(d.value) + '</span> · <b>' +
        ((d.value / total) * 100).toFixed(1) + '%</b>', e
      ));
      arc.addEventListener('mousemove', moveTip);
      arc.addEventListener('mouseleave', hideTip);
      root.appendChild(arc);
    });

    // Centre figure — the whole.
    if (opts.centerLabel) {
      const v = svg('text', { x: cx, y: cy - 2, 'text-anchor': 'middle' });
      v.setAttribute('style', 'fill:var(--text);font-size:21px;font-weight:800;letter-spacing:-.03em');
      v.textContent = opts.centerValue || fmt(total);
      root.appendChild(v);

      const l = svg('text', { x: cx, y: cy + 17, 'text-anchor': 'middle', class: 'axis-text' });
      l.textContent = opts.centerLabel;
      root.appendChild(l);
    }

    host.appendChild(root);

    legend(host, data.map((d) => ({
      label: d.label,
      color: d.color,
      value: fmt(d.value) + ' · ' + ((d.value / total) * 100).toFixed(0) + '%'
    })));
  }

  /* ==========================================================================
     Ring — a single meter (budget usage).
     ========================================================================== */

  function ring(host, opts) {
    const pct = Math.max(0, Math.min(1.5, opts.pct || 0));
    const color = opts.color || 'var(--emerald)';
    const track = opts.track || 'var(--surface-2)';

    clear(host);
    const size = 186, cx = size / 2, cy = size / 2, r = 78, sw = 14;
    const circ = 2 * Math.PI * r;

    const root = svg('svg', { viewBox: '0 0 ' + size + ' ' + size, width: size, height: size, role: 'img' });
    root.setAttribute('aria-label', opts.ariaLabel || 'Budget usage');

    root.appendChild(svg('circle', {
      class: 'ring-track', cx: cx, cy: cy, r: r, fill: 'none',
      stroke: track, 'stroke-width': sw
    }));
    root.appendChild(svg('circle', {
      class: 'ring-val', cx: cx, cy: cy, r: r, fill: 'none',
      stroke: color, 'stroke-width': sw, 'stroke-linecap': 'round',
      'stroke-dasharray': circ, 'stroke-dashoffset': circ * (1 - Math.min(1, pct)),
      transform: 'rotate(-90 ' + cx + ' ' + cy + ')'
    }));

    host.appendChild(root);

    const mid = el('div', 'budget-ring-mid');
    mid.appendChild(el('strong', null, Math.round(pct * 100) + '%'));
    mid.appendChild(el('small', null, opts.caption || 'of budget used'));
    host.appendChild(mid);
  }

  return {
    bars: bars,
    line: line,
    donut: donut,
    ring: ring,
    shortNum: shortNum,
    niceMax: niceMax,
    hideTip: hideTip
  };
})();
