// SVG figure helpers for THE SCIENCE QUEST question bank.
// Figures are drawn for a dark navy panel and scale to any width.

const C = {
  ivory: '#F3F6F8', slate: '#B6C6D6', grid: 'rgba(182,198,214,0.16)', axis: '#B6C6D6',
  aqua: '#72DED6', brass: '#F3C873', coral: '#FF9C9E', mint: '#95E4AE', violet: '#C4B5FD', sky: '#7DD3FC',
};
export const COLORS = C;

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const n = (v) => Math.round(v * 10) / 10;

function wrap(w, h, body, title) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" class="sq-fig" role="img" aria-label="${esc(title || 'Scientific figure')}" font-family="Open Sans, Arial, sans-serif">${body}</svg>`;
}
function text(x, y, s, { size = 15, fill = C.slate, anchor = 'middle', weight = 400, rotate = 0, italic = false } = {}) {
  const tr = rotate ? ` transform="rotate(${rotate} ${n(x)} ${n(y)})"` : '';
  return `<text x="${n(x)}" y="${n(y)}" font-size="${size}" fill="${fill}" text-anchor="${anchor}" font-weight="${weight}"${italic ? ' font-style="italic"' : ''}${tr}>${esc(s)}</text>`;
}

// Catmull-Rom to cubic Bezier for smooth curves
function smoothPath(pts) {
  if (pts.length < 3) return 'M' + pts.map((p) => `${n(p[0])},${n(p[1])}`).join(' L');
  let d = `M${n(pts[0][0])},${n(pts[0][1])}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2;
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C${n(c1[0])},${n(c1[1])} ${n(c2[0])},${n(c2[1])} ${n(p2[0])},${n(p2[1])}`;
  }
  return d;
}

export function chart({ title, xLabel, yLabel, x, y, series = [], scatter = [], labels = [], vlines = [], hlines = [], legend = true, w = 640, h = 420, xFmt = (v) => v, yFmt = (v) => v, note }) {
  const [x0, x1, xs] = x, [y0, y1, ys] = y;
  const L = 78, R = w - 26, T = title ? 58 : 26, B = h - (note ? 76 : 58);
  const sx = (v) => L + ((v - x0) / (x1 - x0)) * (R - L);
  const sy = (v) => B - ((v - y0) / (y1 - y0)) * (B - T);
  let g = '';
  if (title) g += text(L - 50, 30, title, { size: 19, fill: C.ivory, anchor: 'start', weight: 700 });
  for (let v = y0; v <= y1 + 1e-9; v += ys) {
    g += `<line x1="${L}" y1="${n(sy(v))}" x2="${R}" y2="${n(sy(v))}" stroke="${C.grid}" stroke-width="1"/>`;
    g += text(L - 10, sy(v) + 5, yFmt(+v.toFixed(6)), { size: 14, anchor: 'end' });
  }
  for (let v = x0; v <= x1 + 1e-9; v += xs) {
    g += `<line x1="${n(sx(v))}" y1="${B}" x2="${n(sx(v))}" y2="${B + 6}" stroke="${C.axis}" stroke-width="1.5"/>`;
    g += text(sx(v), B + 24, xFmt(+v.toFixed(6)), { size: 14 });
  }
  g += `<line x1="${L}" y1="${T - 6}" x2="${L}" y2="${B}" stroke="${C.axis}" stroke-width="2"/>`;
  g += `<line x1="${L}" y1="${B}" x2="${R}" y2="${B}" stroke="${C.axis}" stroke-width="2"/>`;
  if (xLabel) g += text((L + R) / 2, B + 48, xLabel, { size: 15, fill: C.ivory });
  if (yLabel) g += text(20, (T + B) / 2, yLabel, { size: 15, fill: C.ivory, rotate: -90 });
  for (const v of vlines) g += `<line x1="${n(sx(v.x))}" y1="${T}" x2="${n(sx(v.x))}" y2="${B}" stroke="${v.color || C.slate}" stroke-dasharray="6 6" stroke-width="1.5" opacity=".8"/>` + (v.label ? text(sx(v.x) + 6, T + 16, v.label, { size: 13, anchor: 'start', fill: v.color || C.slate }) : '');
  for (const v of hlines) g += `<line x1="${L}" y1="${n(sy(v.y))}" x2="${R}" y2="${n(sy(v.y))}" stroke="${v.color || C.slate}" stroke-dasharray="6 6" stroke-width="1.5" opacity=".8"/>`;
  series.forEach((s) => {
    const pts = s.points.map(([a, b]) => [sx(a), sy(b)]);
    const d = s.smooth ? smoothPath(pts) : 'M' + pts.map((p) => `${n(p[0])},${n(p[1])}`).join(' L');
    g += `<path d="${d}" fill="none" stroke="${s.color || C.aqua}" stroke-width="${s.width || 3.5}" stroke-linejoin="round" stroke-linecap="round"${s.dashed ? ' stroke-dasharray="9 7"' : ''}/>`;
    if (s.markers) pts.forEach((p) => (g += `<circle cx="${n(p[0])}" cy="${n(p[1])}" r="5" fill="${s.color || C.aqua}"/>`));
  });
  scatter.forEach((p) => (g += `<circle cx="${n(sx(p[0]))}" cy="${n(sy(p[1]))}" r="6.5" fill="${C.aqua}" fill-opacity=".85" stroke="#091527" stroke-width="1.5"/>`));
  labels.forEach((l) => (g += text(sx(l.x), sy(l.y), l.text, { size: l.size || 17, fill: l.color || C.brass, weight: 700, anchor: l.anchor || 'middle' })));
  const named = series.filter((s) => s.name);
  if (legend && named.length) {
    let lx = R - 10;
    named.slice().reverse().forEach((s) => {
      const wTxt = s.name.length * 8 + 46;
      lx -= wTxt;
      g += `<line x1="${lx}" y1="${T - 26}" x2="${lx + 28}" y2="${T - 26}" stroke="${s.color || C.aqua}" stroke-width="3.5"${s.dashed ? ' stroke-dasharray="7 5"' : ''}/>` + text(lx + 34, T - 21, s.name, { size: 14, anchor: 'start', fill: C.ivory });
    });
  }
  if (note) g += text(w / 2, h - 14, note, { size: 13, italic: true });
  return wrap(w, h, g, title);
}

export function bars({ title, yLabel, items, y, w = 640, h = 420, note, valueFmt = (v) => v }) {
  const [y0, y1, ys] = y;
  const L = 84, R = w - 20, T = title ? 58 : 26, B = h - (note ? 80 : 60);
  const sy = (v) => B - ((v - y0) / (y1 - y0)) * (B - T);
  let g = title ? text(L - 56, 30, title, { size: 19, fill: C.ivory, anchor: 'start', weight: 700 }) : '';
  for (let v = y0; v <= y1 + 1e-9; v += ys) {
    g += `<line x1="${L}" y1="${n(sy(v))}" x2="${R}" y2="${n(sy(v))}" stroke="${C.grid}"/>` + text(L - 10, sy(v) + 5, v, { size: 14, anchor: 'end' });
  }
  const bw = (R - L) / items.length;
  items.forEach((it, i) => {
    const x = L + i * bw + bw * 0.18, wd = bw * 0.64;
    g += `<rect x="${n(x)}" y="${n(sy(it.value))}" width="${n(wd)}" height="${n(B - sy(it.value))}" rx="6" fill="${it.color || C.aqua}" fill-opacity=".9"/>`;
    g += text(x + wd / 2, sy(it.value) - 9, valueFmt(it.value), { size: 15, fill: C.ivory, weight: 700 });
    g += text(x + wd / 2, B + 24, it.label, { size: 14, fill: C.ivory });
  });
  g += `<line x1="${L}" y1="${B}" x2="${R}" y2="${B}" stroke="${C.axis}" stroke-width="2"/><line x1="${L}" y1="${T - 6}" x2="${L}" y2="${B}" stroke="${C.axis}" stroke-width="2"/>`;
  if (yLabel) g += text(22, (T + B) / 2, yLabel, { size: 15, fill: C.ivory, rotate: -90 });
  if (note) g += text(w / 2, h - 16, note, { size: 13, italic: true });
  return wrap(w, h, g, title);
}

export function table({ title, headers, rows, note, w = 640, colW }) {
  const rowH = 52, T = title ? 70 : 24;
  const h = T + rowH * (rows.length + 1) + (note ? 48 : 20);
  const cw = colW || headers.map(() => (w - 48) / headers.length);
  let g = title ? text(24, 36, title, { size: 19, fill: C.ivory, anchor: 'start', weight: 700 }) : '';
  let y = T;
  const rowsAll = [headers, ...rows];
  rowsAll.forEach((r, ri) => {
    if (ri > 0 && ri % 2 === 1) g += `<rect x="24" y="${y}" width="${w - 48}" height="${rowH}" fill="rgba(114,222,214,0.06)"/>`;
    let x = 24;
    r.forEach((cell, ci) => {
      const head = ri === 0;
      g += text(ci === 0 ? x + 14 : x + cw[ci] / 2, y + rowH / 2 + 6, cell, { size: head ? 15 : 18, fill: head ? C.slate : ci === 0 ? C.ivory : C.brass, weight: head ? 700 : ci === 0 ? 600 : 700, anchor: ci === 0 ? 'start' : 'middle' });
      x += cw[ci];
    });
    g += `<line x1="24" y1="${y + rowH}" x2="${w - 24}" y2="${y + rowH}" stroke="${C.grid}"/>`;
    y += rowH;
  });
  if (note) g += text(w / 2, y + 32, note, { size: 13, italic: true });
  return wrap(w, h, g, title);
}

export function gel({ title, lanes, note, w = 640, h = 430 }) {
  // lanes: [{label, bands:[distance 0..100]}]
  const T = 78, B = h - 64, laneW = 96, gap = (w - 48 - lanes.length * laneW) / (lanes.length - 1);
  let g = text(24, 34, title, { size: 19, fill: C.ivory, anchor: 'start', weight: 700 });
  lanes.forEach((ln, i) => {
    const x = 24 + i * (laneW + gap);
    g += text(x + laneW / 2, T - 14, ln.label, { size: 15, fill: C.ivory, weight: 600 });
    g += `<rect x="${n(x)}" y="${T}" width="${laneW}" height="${B - T}" rx="8" fill="#0B1A2E" stroke="rgba(182,198,214,.25)"/>`;
    g += `<rect x="${n(x + 18)}" y="${T + 8}" width="${laneW - 36}" height="8" rx="2" fill="rgba(182,198,214,.35)"/>`;
    ln.bands.forEach((d) => {
      const yy = T + 30 + (d / 100) * (B - T - 50);
      g += `<rect x="${n(x + 14)}" y="${n(yy)}" width="${laneW - 28}" height="9" rx="3" fill="${C.aqua}" style="filter:drop-shadow(0 0 6px ${C.aqua})"/>`;
    });
  });
  g += `<path d="M${w - 30},${T + 20} L${w - 30},${B - 10}" stroke="${C.slate}" stroke-width="2" marker-end="url(#arr)"/>`;
  g += `<defs><marker id="arr" markerWidth="10" markerHeight="10" refX="5" refY="5" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="${C.slate}"/></marker></defs>`;
  g += text(w / 2, h - 22, note || 'Migration direction (smaller fragments travel further) ↓', { size: 13, italic: true });
  return wrap(w, h, g, title);
}

export function bohr({ title, nucleus, shells, w = 520, h = 420 }) {
  const cx = w / 2, cy = h / 2 + 14;
  let g = text(24, 34, title, { size: 19, fill: C.ivory, anchor: 'start', weight: 700 });
  shells.forEach((count, i) => {
    const r = 70 + i * 52;
    g += `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="rgba(114,222,214,.45)" stroke-width="2"/>`;
    for (let k = 0; k < count; k++) {
      const a = (k / count) * Math.PI * 2 - Math.PI / 2 + (i % 2 ? Math.PI / count : 0);
      g += `<circle cx="${n(cx + r * Math.cos(a))}" cy="${n(cy + r * Math.sin(a))}" r="8" fill="${C.brass}"/><text x="${n(cx + r * Math.cos(a))}" y="${n(cy + r * Math.sin(a) + 4.5)}" font-size="12" text-anchor="middle" fill="#091527" font-weight="800">−</text>`;
    }
  });
  g += `<circle cx="${cx}" cy="${cy}" r="44" fill="#1E3A5F" stroke="${C.coral}" stroke-width="3"/>`;
  nucleus.forEach((t, i) => (g += text(cx, cy - 4 + i * 22 - (nucleus.length - 1) * 6, t, { size: 17, fill: C.ivory, weight: 700 })));
  return wrap(w, h, g, title);
}

// Molecule renderer: atoms [{e,x,y}], bonds [[a,b,order]] in unit coords
export function molecules({ title, mols, w = 680, h = 470 }) {
  let g = text(24, 34, title, { size: 19, fill: C.ivory, anchor: 'start', weight: 700 });
  const cols = 2, cellW = (w - 48) / cols, cellH = (h - 70) / 2;
  mols.forEach((m, i) => {
    const ox = 24 + (i % cols) * cellW, oy = 54 + Math.floor(i / cols) * cellH;
    g += `<rect x="${ox + 6}" y="${oy + 6}" width="${cellW - 12}" height="${cellH - 12}" rx="14" fill="rgba(11,26,46,.7)" stroke="rgba(182,198,214,.22)"/>`;
    g += text(ox + 30, oy + 36, m.label, { size: 20, fill: C.brass, weight: 800 });
    const xs = m.atoms.map((a) => a.x), ys = m.atoms.map((a) => a.y);
    const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
    const s = Math.min((cellW - 90) / (maxX - minX || 1), (cellH - 70) / (maxY - minY || 1), 62);
    const cx = ox + cellW / 2 + 12 - ((maxX + minX) / 2) * s, cy = oy + cellH / 2 + 8 - ((maxY + minY) / 2) * s;
    const P = (a) => [cx + a.x * s, cy + a.y * s];
    m.bonds.forEach(([a, b, o]) => {
      const [x1, y1] = P(m.atoms[a]), [x2, y2] = P(m.atoms[b]);
      const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy), ux = dx / len, uy = dy / len;
      const sh = 13; // shorten near atom labels
      const ax = x1 + ux * sh, ay = y1 + uy * sh, bx = x2 - ux * sh, by = y2 - uy * sh;
      if (o === 2) {
        const px = -uy * 4, py = ux * 4;
        g += `<line x1="${n(ax + px)}" y1="${n(ay + py)}" x2="${n(bx + px)}" y2="${n(by + py)}" stroke="${C.slate}" stroke-width="2.5"/><line x1="${n(ax - px)}" y1="${n(ay - py)}" x2="${n(bx - px)}" y2="${n(by - py)}" stroke="${C.slate}" stroke-width="2.5"/>`;
      } else g += `<line x1="${n(ax)}" y1="${n(ay)}" x2="${n(bx)}" y2="${n(by)}" stroke="${C.slate}" stroke-width="2.5"/>`;
    });
    const col = { C: C.ivory, H: C.slate, O: C.coral, N: C.sky, Cl: C.mint };
    m.atoms.forEach((a) => {
      const [x, y] = P(a);
      g += text(x, y + 7, a.e, { size: a.e === 'H' ? 18 : 21, fill: col[a.e] || C.ivory, weight: 700 });
    });
  });
  return wrap(w, h, g, title);
}

export function seriesCircuit({ title, volts, r1, r2, w = 600, h = 400 }) {
  let g = text(24, 34, title, { size: 19, fill: C.ivory, anchor: 'start', weight: 700 });
  const L = 90, R = w - 90, T = 100, B = h - 70, wire = `stroke="${C.slate}" stroke-width="3" fill="none"`;
  // top wire with two resistors
  g += `<path d="M${L},${T} L${L + 70},${T} M${L + 170},${T} L${R - 170},${T} M${R - 70},${T} L${R},${T} L${R},${B} L${(L + R) / 2 + 22},${B} M${(L + R) / 2 - 22},${B} L${L},${B} L${L},${T}" ${wire}/>`;
  g += `<rect x="${L + 70}" y="${T - 20}" width="100" height="40" rx="6" fill="#0B1A2E" stroke="${C.brass}" stroke-width="3"/>` + text(L + 120, T + 7, `${r1} Ω`, { size: 18, fill: C.brass, weight: 700 });
  g += `<rect x="${R - 170}" y="${T - 20}" width="100" height="40" rx="6" fill="#0B1A2E" stroke="${C.aqua}" stroke-width="3"/>` + text(R - 120, T + 7, `${r2} Ω`, { size: 18, fill: C.aqua, weight: 700 });
  const mx = (L + R) / 2;
  g += `<line x1="${mx - 22}" y1="${B - 30}" x2="${mx - 22}" y2="${B + 30}" stroke="${C.ivory}" stroke-width="4"/><line x1="${mx + 8}" y1="${B - 16}" x2="${mx + 8}" y2="${B + 16}" stroke="${C.ivory}" stroke-width="7"/><line x1="${mx + 8}" y1="${B}" x2="${mx + 22}" y2="${B}" stroke="${C.slate}" stroke-width="3"/>`;
  g += text(mx, B + 56, `${volts} V battery`, { size: 16, fill: C.ivory, weight: 600 });
  g += `<circle cx="${L}" cy="${(T + B) / 2}" r="24" fill="#0B1A2E" stroke="${C.mint}" stroke-width="3"/>` + text(L, (T + B) / 2 + 7, 'A', { size: 20, fill: C.mint, weight: 800 });
  return wrap(w, h, g, title);
}

export function foodWeb({ title, nodes, edges, w = 680, h = 440 }) {
  let g = `<defs><marker id="fw" markerWidth="12" markerHeight="12" refX="10" refY="6" orient="auto"><path d="M0,0 L12,6 L0,12 z" fill="${C.brass}"/></marker></defs>`;
  g += text(24, 34, title, { size: 19, fill: C.ivory, anchor: 'start', weight: 700 });
  const pos = Object.fromEntries(nodes.map((nd) => [nd.id, nd]));
  edges.forEach(([a, b]) => {
    const A = pos[a], B2 = pos[b];
    const dx = B2.x - A.x, dy = B2.y - A.y, len = Math.hypot(dx, dy), ux = dx / len, uy = dy / len;
    g += `<line x1="${n(A.x + ux * 46)}" y1="${n(A.y + uy * 24)}" x2="${n(B2.x - ux * 52)}" y2="${n(B2.y - uy * 26)}" stroke="${C.brass}" stroke-width="2.5" marker-end="url(#fw)" opacity=".9"/>`;
  });
  nodes.forEach((nd) => {
    g += `<rect x="${nd.x - 62}" y="${nd.y - 21}" width="124" height="42" rx="21" fill="#0B1A2E" stroke="${nd.color || C.aqua}" stroke-width="2.5"/>` + text(nd.x, nd.y + 6, nd.id, { size: 17, fill: C.ivory, weight: 700 });
  });
  g += text(w / 2, h - 14, 'Arrows show the direction of energy flow (food → feeder)', { size: 13, italic: true });
  return wrap(w, h, g, title);
}

export function strata({ title, w = 640, h = 420 }) {
  let g = text(24, 34, title, { size: 19, fill: C.ivory, anchor: 'start', weight: 700 });
  const L = 60, R = w - 60, layers = [
    { y: 300, h: 70, fill: '#3B2F5C', label: 'Layer 1' },
    { y: 230, h: 70, fill: '#22465F', label: 'Layer 2' },
    { y: 160, h: 70, fill: '#4A3F25', label: 'Layer 3' },
    { y: 90, h: 70, fill: '#1F4B3F', label: 'Layer 4' },
  ];
  layers.forEach((l, i) => {
    g += `<rect x="${L}" y="${l.y}" width="${R - L}" height="${l.h}" fill="${l.fill}" stroke="rgba(243,246,248,.25)"/>`;
    for (let k = 0; k < 9; k++) g += `<circle cx="${L + 40 + k * 58 + (i % 2) * 20}" cy="${l.y + 22 + (k % 3) * 14}" r="${2 + (i % 3)}" fill="rgba(243,246,248,.18)"/>`;
    g += text(R - 16, l.y + l.h / 2 + 6, l.label, { size: 16, fill: C.ivory, anchor: 'end', weight: 700 });
  });
  // intrusion I: rises from bottom through layers 1-3, stops at base of layer 4
  g += `<path d="M${L + 170},370 C${L + 175},300 ${L + 205},250 ${L + 200},200 C${L + 196},178 ${L + 230},162 ${L + 290},162 C${L + 330},162 ${L + 320},190 ${L + 300},215 C${L + 280},250 ${L + 270},300 ${L + 260},370 Z" fill="#B4442E" stroke="${C.coral}" stroke-width="2.5"/>`;
  g += text(L + 238, 268, 'I', { size: 24, fill: C.ivory, weight: 800 });
  g += text(w / 2, h - 18, 'I = igneous intrusion (solidified magma)', { size: 13, italic: true });
  return wrap(w, h, g, title);
}
