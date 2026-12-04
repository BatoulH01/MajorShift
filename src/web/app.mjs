// MajorShift user interface: four coordinated SVG views driven by one shared state object.
// Every interaction updates `state` and calls render(); every view reads the same derived data.
import {
  parseCsv, prepareData, project, compositeDistances, projectMds, nearestMajors, aboveThreshold,
  fieldOutliers, groupSummary, median, FEATURES, DEFAULT_FEATURES, ALL_FEATURES, MATCH_FEATURES
} from './analysis.mjs';

const $ = id => document.getElementById(id);
const NS = 'http://www.w3.org/2000/svg';
const COLORS = { selected: '#f47230', alt: '#257de0', shared: '#00b894', other: '#b4bec2', brushed: '#4f5f66', dark: '#3c4a50', ink: '#18252b' };
const LOW_COVERAGE = 3;
const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
const kusd = value => `$${Math.round(value / 1000)}k`;
const fix = (value, digits = 2) => (Number.isFinite(value) ? value.toFixed(digits) : '–');
const signed = value => (Math.abs(value) < 0.005 ? '0.00' : `${value > 0 ? '+' : '−'}${Math.abs(value).toFixed(2)}`);
const pct = value => (Number.isFinite(value) ? `${Math.round(value * 100)}%` : '–');
const featureLabel = key => FEATURES.find(feature => feature.key === key)?.label ?? key;
const featureShort = key => FEATURES.find(feature => feature.key === key)?.short ?? key;

// Every setting the interface can change, with its default. "Reset all" restores exactly this.
const initialState = () => ({
  major: '', occupation: '', field: '', threshold: 1, mode: 'pca', features: [...DEFAULT_FEATURES], weight: 0.3,
  showLoadings: true, match: ['salary', 'salary4', 'breadth'], direction: 'any', coverage: 3,
  mapBrush: null, axisBrush: {}
});
const state = initialState();
let majors = [], byId = new Map(), occupationIndex = new Map(), allScores = [];
let neighbors = [], layout = null, layoutKey = '', mdsCache = new Map(), drag = null;

// ---------- small SVG helpers ----------
function el(parent, type, attributes = {}, text) {
  const node = document.createElementNS(NS, type);
  for (const [name, value] of Object.entries(attributes)) if (value != null) node.setAttribute(name, value);
  if (text != null) node.textContent = text;
  parent.append(node);
  return node;
}
function linear(domain, range) {
  const [d0, d1] = domain, [r0, r1] = range;
  const f = value => (d1 === d0 ? (r0 + r1) / 2 : r0 + (r1 - r0) * (value - d0) / (d1 - d0));
  f.invert = position => d0 + (d1 - d0) * (position - r0) / (r1 - r0);
  f.domain = domain; f.range = range;
  return f;
}
function logScale(domain, range) {
  const inner = linear(domain.map(Math.log10), range);
  const f = value => inner(Math.log10(Math.max(value, domain[0])));
  f.invert = position => 10 ** inner.invert(position);
  f.domain = domain; f.range = range;
  return f;
}
function niceTicks(min, max, count = 5) {
  const span = max - min || 1;
  const step0 = span / count, power = 10 ** Math.floor(Math.log10(step0));
  const step = [1, 2, 2.5, 5, 10].map(m => m * power).find(s => s >= step0);
  const ticks = [];
  for (let t = Math.ceil(min / step) * step; t <= max + 1e-9; t += step) ticks.push(+t.toFixed(10));
  return ticks;
}
function svgPoint(svg, event) {
  const point = svg.createSVGPoint();
  point.x = event.clientX; point.y = event.clientY;
  return point.matrixTransform(svg.getScreenCTM().inverse());
}
const truncate = (text, length) => (text.length > length ? `${text.slice(0, length - 1)}…` : text);

// ---------- tooltip and cross-view hover ----------
const tooltip = $('tooltip');
function showTip(event, html) {
  tooltip.innerHTML = html;
  tooltip.hidden = false;
  const { innerWidth: w, innerHeight: h } = window;
  const box = tooltip.getBoundingClientRect();
  tooltip.style.left = `${Math.min(event.clientX + 14, w - box.width - 8)}px`;
  tooltip.style.top = `${Math.min(event.clientY + 14, h - box.height - 8)}px`;
}
function hideTip() { tooltip.hidden = true; }
function majorTip(major) {
  const result = aboveThreshold(major, state.threshold);
  return `<b>${major.name}</b>${major.field}<br>1-yr ${major.salary ? usd.format(major.salary) : '–'} · 4-yr ${major.salary4 ? usd.format(major.salary4) : 'missing'}<br>` +
    `AI exposure ${fix(major.exposure)} (language ${fix(major.language)}, image ${fix(major.image)})<br>` +
    `${major.breadth} occupations, ${result.count} above ${fix(state.threshold)}<br>${major.institutions} institutions · ${major.graduates.toLocaleString('en-US')} graduates`;
}
function hoverMajor(id, on) {
  document.querySelectorAll(`[data-major="${CSS.escape(id)}"]`).forEach(node => node.classList.toggle('hovered', on));
}
function bindMajor(node, major) {
  node.dataset.major = major.id;
  node.classList.add('mark');
  node.addEventListener('pointerenter', event => { hoverMajor(major.id, true); showTip(event, majorTip(major)); });
  node.addEventListener('pointermove', event => showTip(event, majorTip(major)));
  node.addEventListener('pointerleave', () => { hoverMajor(major.id, false); hideTip(); });
  node.addEventListener('click', event => { event.stopPropagation(); selectMajor(major.id); });
}

// ---------- derived state ----------
function selected() { return byId.get(state.major); }
function role(major) {
  if (major.id === state.major) return 'selected';
  if (neighbors.some(item => item.major === major)) return 'alt';
  return 'other';
}
// Linked to the chosen occupation: a separate channel (aqua ring / halo), so it never hides the role colour.
function linked(major) {
  return Boolean(state.occupation) && major.occupations.some(item => item.id === state.occupation);
}
function focusSet() {
  const brushes = Object.entries(state.axisBrush);
  if (!brushes.length && !state.mapBrush) return null;
  return new Set(majors.filter(major =>
    (!state.mapBrush || state.mapBrush.ids.has(major.id)) &&
    brushes.every(([key, [lo, hi]]) => { const v = axisValue(major, key); return Number.isFinite(v) && v >= lo && v <= hi; })
  ).map(major => major.id));
}
function computeNeighbors() {
  const anchor = selected();
  neighbors = anchor ? nearestMajors(majors, anchor, {
    features: state.match, direction: state.direction, minInstitutions: state.coverage
  }) : [];
}
function computeLayout() {
  const key = `${state.mode}|${state.features.join(',')}|${state.weight}`;
  if (key === layoutKey) return;
  // A map brush keeps its majors when the layout changes, but its rectangle no longer applies.
  if (state.mapBrush && state.mapBrush.key !== key) state.mapBrush = { ...state.mapBrush, rect: null };
  layoutKey = key;
  if (state.mode === 'pca') {
    const result = project(majors, state.features);
    layout = { points: result.points, explained: result.explained, loadings: result.loadings };
  } else if (state.mode === 'mds') {
    const cacheKey = `${state.features.join(',')}|${state.weight}`;
    if (!mdsCache.has(cacheKey)) mdsCache.set(cacheKey, projectMds(compositeDistances(majors, state.weight, state.features)));
    layout = { points: mdsCache.get(cacheKey) };
  } else {
    layout = { points: majors.map(major => [major.salary, major.exposure]) };
  }
}

// ---------- actions ----------
function selectMajor(id) {
  state.major = state.major === id ? '' : id;
  state.occupation = '';
  computeNeighbors();
  render();
}
function selectOccupation(id) {
  state.occupation = state.occupation === id ? '' : id;
  render();
}

// ---------- view 1: major map ----------
const MAP = { w: 640, h: 380, left: 48, right: 14, top: 12, bottom: 40 };
let mapScales = null;
function describeComponent(index) {
  const sorted = layout.loadings.map(item => ({ key: item.key, v: index ? item.y : item.x }))
    .sort((a, b) => Math.abs(b.v) - Math.abs(a.v));
  const high = sorted.filter(item => item.v > 0.4).slice(0, 2).map(item => featureShort(item.key).toLowerCase());
  const low = sorted.filter(item => item.v < -0.4).slice(0, 1).map(item => featureShort(item.key).toLowerCase());
  return `PC${index + 1} (${pct(layout.explained[index])})` + (high.length ? ` → higher ${high.join(', ')}` : '') + (low.length ? `; lower ${low.join(', ')}` : '');
}
function drawMap() {
  const svg = $('map');
  svg.replaceChildren();
  const { w, h, left, right, top, bottom } = MAP;
  const points = layout.points;
  const xs = points.map(p => p[0]).filter(Number.isFinite), ys = points.map(p => p[1]).filter(Number.isFinite);
  let xDomain = [Math.min(...xs), Math.max(...xs)], yDomain = [Math.min(...ys), Math.max(...ys)];
  const pad = (domain, f) => { const s = (domain[1] - domain[0]) * f; return [domain[0] - s, domain[1] + s]; };
  xDomain = pad(xDomain, 0.04); yDomain = pad(yDomain, 0.06);
  const pw = w - left - right, ph = h - top - bottom;
  if (state.mode !== 'salary') {
    // Same units on both axes, so distances in the projection are not distorted.
    const unit = Math.max((xDomain[1] - xDomain[0]) / pw, (yDomain[1] - yDomain[0]) / ph);
    const cx = (xDomain[0] + xDomain[1]) / 2, cy = (yDomain[0] + yDomain[1]) / 2;
    xDomain = [cx - unit * pw / 2, cx + unit * pw / 2]; yDomain = [cy - unit * ph / 2, cy + unit * ph / 2];
  }
  const x = linear(xDomain, [left, w - right]), y = linear(yDomain, [h - bottom, top]);
  mapScales = { x, y };
  el(svg, 'rect', { x: left, y: top, width: pw, height: ph, fill: 'transparent', 'data-role': 'map-bg', style: 'cursor:crosshair' });
  for (const t of niceTicks(...xDomain, 6)) {
    el(svg, 'line', { x1: x(t), x2: x(t), y1: top, y2: h - bottom, class: 'gridline', 'pointer-events': 'none' });
    el(svg, 'text', { x: x(t), y: h - bottom + 14, 'text-anchor': 'middle' }, state.mode === 'salary' ? kusd(t) : fix(t, 1));
  }
  for (const t of niceTicks(...yDomain, 5)) {
    el(svg, 'line', { x1: left, x2: w - right, y1: y(t), y2: y(t), class: 'gridline', 'pointer-events': 'none' });
    el(svg, 'text', { x: left - 6, y: y(t) + 4, 'text-anchor': 'end' }, fix(t, 1));
  }
  const xLabel = state.mode === 'pca' ? describeComponent(0) : state.mode === 'mds' ? 'MDS dimension 1 (no fixed meaning; nearby = similar)' : 'Median earnings 1 year after graduation';
  const yLabel = state.mode === 'pca' ? describeComponent(1) : state.mode === 'mds' ? 'MDS dimension 2' : 'AI exposure (overall index)';
  el(svg, 'text', { x: left + pw / 2, y: h - 8, 'text-anchor': 'middle', class: 'title' }, xLabel);
  el(svg, 'text', { transform: `translate(13 ${top + ph / 2}) rotate(-90)`, 'text-anchor': 'middle', class: 'title' }, yLabel);

  const focus = focusSet();
  const anchor = selected();
  const outliers = state.field ? fieldOutliers(majors, state.field, state.features) : null;
  const pos = major => points[major.index];

  // Feature directions (PCA biplot): arrows show how each standardized feature correlates with the two axes.
  if (state.mode === 'pca' && state.showLoadings) {
    const radius = Math.min(pw, ph) * 0.36;
    const ox = x(0), oy = y(0);
    const g = el(svg, 'g', { 'pointer-events': 'none', opacity: 0.85 });
    el(g, 'circle', { cx: ox, cy: oy, r: radius, fill: 'none', stroke: '#e3e8ea', 'stroke-dasharray': '3 3' });
    const tips = [];
    for (const item of layout.loadings) {
      if (Math.hypot(item.x, item.y) < 0.25) continue;
      const ex = ox + item.x * radius, ey = oy - item.y * radius;
      el(g, 'line', { x1: ox, y1: oy, x2: ex, y2: ey, stroke: '#6b7b81', 'stroke-width': 1.2, 'marker-end': 'url(#arrow)' });
      // Arrows ending close together share one label, so names do not overprint.
      const near = tips.find(tip => Math.hypot(tip.ex - ex, tip.ey - ey) < 11);
      if (near) near.names.push(featureShort(item.key)); else tips.push({ ex, ey, item, names: [featureShort(item.key)] });
    }
    for (const { ex, ey, item, names } of tips) {
      el(g, 'text', { x: ex + (item.x >= 0 ? 5 : -5), y: ey + (item.y >= 0 ? -4 : 12), 'text-anchor': item.x >= 0 ? 'start' : 'end',
        style: 'fill:#3f4d53;font-size:10px;font-weight:600;paint-order:stroke;stroke:#fff;stroke-width:3px' }, names.join(' · '));
    }
    const defs = el(svg, 'defs');
    const marker = el(defs, 'marker', { id: 'arrow', viewBox: '0 0 6 6', refX: 5, refY: 3, markerWidth: 6, markerHeight: 6, orient: 'auto' });
    el(marker, 'path', { d: 'M0,0 L6,3 L0,6 z', fill: '#6b7b81' });
  }

  // Links from the selected major to its alternatives: the matching space is not the projection space.
  if (anchor && Number.isFinite(pos(anchor)[0])) {
    for (const { major } of neighbors) {
      const [a, b] = pos(major);
      if (!Number.isFinite(a) || !Number.isFinite(b)) continue;
      el(svg, 'line', { x1: x(pos(anchor)[0]), y1: y(pos(anchor)[1]), x2: x(a), y2: y(b), stroke: COLORS.alt, 'stroke-width': 1.2, 'stroke-dasharray': '4 3', opacity: 0.7, 'pointer-events': 'none' });
    }
  }

  const order = { other: 0, alt: 2, selected: 3 };
  const rank = major => order[role(major)] + (linked(major) ? 1 : 0);
  const sorted = [...majors].sort((a, b) => rank(a) - rank(b) ||
    Number(state.field && a.field === state.field) - Number(state.field && b.field === state.field));
  for (const major of sorted) {
    const [a, b] = pos(major);
    if (!Number.isFinite(a) || !Number.isFinite(b)) continue;
    const r = role(major);
    const isLinked = linked(major);
    const inField = state.field && major.field === state.field;
    const faded = (focus && !focus.has(major.id)) || (state.field && !inField && r === 'other' && !isLinked);
    const low = major.institutions < LOW_COVERAGE;
    const color = r === 'other' && focus?.has(major.id) ? COLORS.brushed : COLORS[r];
    const g = el(svg, 'g', { opacity: faded ? (r === 'other' && !isLinked ? 0.18 : 0.55) : 1 });
    bindMajor(g, major);
    const base = r === 'other' ? 4.2 : 6.5;
    // Two independent rings: aqua = linked to the chosen occupation, black = member of the focus field.
    if (isLinked) el(g, 'circle', { cx: x(a), cy: y(b), r: base + 3.2, fill: 'none', stroke: COLORS.shared, 'stroke-width': 2.6 });
    if (inField) el(g, 'circle', { cx: x(a), cy: y(b), r: base + (isLinked ? 6.4 : 3.3), fill: 'none', stroke: COLORS.ink, 'stroke-width': 1.4 });
    el(g, 'circle', { cx: x(a), cy: y(b), r: base, class: 'shape',
      fill: low ? '#fff' : color, stroke: low ? (color === COLORS.other ? '#8a979c' : color) : '#fff', 'stroke-width': low ? 2 : 1 });
  }

  // Direct labels: the selected major and, under field focus, the three most distinctive majors.
  const labels = [];
  if (anchor) labels.push({ major: anchor, text: anchor.name, bold: true });
  if (outliers && !outliers.tooSmall) outliers.ranked.slice(0, 3).forEach(item => {
    if (item.major !== anchor) labels.push({ major: item.major, text: `#${item.rank} ${item.major.name}` });
  });
  const placed = [];
  for (const label of labels) {
    const [a, b] = pos(label.major);
    if (!Number.isFinite(a)) continue;
    const px = x(a), anchorEnd = px > w * 0.62;
    const width = Math.min(label.text.length, 40) * 6.2;
    const x0 = anchorEnd ? px - 10 - width : px + 10;
    let py = y(b);
    // Nudge labels down until they no longer overlap a label already placed.
    for (let guard = 0; guard < 12 && placed.some(r => x0 < r.x1 && x0 + width > r.x0 && Math.abs(py - r.y) < 13); guard++) py += 13;
    placed.push({ x0, x1: x0 + width, y: py });
    const text = el(svg, 'text', { x: px + (anchorEnd ? -10 : 10), y: py - 8, 'text-anchor': anchorEnd ? 'end' : 'start',
      style: `fill:${COLORS.ink};font-size:11px;font-weight:${label.bold ? 700 : 500};paint-order:stroke;stroke:#fff;stroke-width:3px`, 'pointer-events': 'none' }, truncate(label.text, 40));
    text.setAttribute('stroke-linejoin', 'round');
  }

  // Brush rectangle.
  const rect = drag?.type === 'map' ? drag.rect : state.mapBrush?.rect;
  if (rect) {
    el(svg, 'rect', { x: Math.min(rect.x0, rect.x1), y: Math.min(rect.y0, rect.y1), width: Math.abs(rect.x1 - rect.x0),
      height: Math.abs(rect.y1 - rect.y0), fill: '#257de018', stroke: COLORS.alt, 'stroke-dasharray': '4 3', 'pointer-events': 'none' });
  }

  // Panel text.
  $('map-detail').textContent = state.mode === 'pca'
    ? `PCA on ${state.features.length} standardized features keeps ${pct(layout.explained[0] + layout.explained[1])} of their variance. Arrows show which features grow in each direction.`
    : state.mode === 'mds'
      ? `Classical MDS of a distance that mixes the ${state.features.length} features (${pct(1 - state.weight)}) and shared occupations (${pct(state.weight)}). Majors placed close together have similar profiles.`
      : 'Baseline: the two measures advisors ask about first, on their original scales.';
  if (state.mapBrush && !state.mapBrush.rect) {
    $('map-detail').textContent += ` Note: a brush drawn on another layout still selects ${state.mapBrush.ids.size} majors (no rectangle shown here); use “Clear brushes” to remove it.`;
  }
}

// ---------- view 2: parallel coordinates ----------
const AXES = [
  { key: 'salary', label: '1-yr pay', format: kusd },
  { key: 'salary4', label: '4-yr pay', format: kusd },
  { key: 'exposure', label: 'AI exposure', format: v => fix(v, 1) },
  { key: 'language', label: 'Language exp.', format: v => fix(v, 1) },
  { key: 'image', label: 'Image exp.', format: v => fix(v, 1) },
  { key: 'breadth', label: 'Occupations', format: v => Math.round(v), log: true },
  { key: 'institutions', label: 'Institutions', format: v => Math.round(v), log: true },
  { key: 'share', label: 'Above threshold', format: pct }
];
const PCP = { w: 640, h: 380, left: 34, right: 34, top: 52, bottom: 26 };
let pcpScales = {};
function axisValue(major, key) { return key === 'share' ? aboveThreshold(major, state.threshold).share : major[key]; }
function axisX(i) { return PCP.left + i * (PCP.w - PCP.left - PCP.right) / (AXES.length - 1); }
function drawParallel() {
  const svg = $('parallel');
  svg.replaceChildren();
  const { h, top, bottom } = PCP;
  pcpScales = {};
  AXES.forEach(axis => {
    const values = axis.key === 'share' ? [0, 1] : majors.map(m => m[axis.key]).filter(Number.isFinite);
    const domain = [Math.min(...values), Math.max(...values)];
    pcpScales[axis.key] = (axis.log ? logScale : linear)(domain, [h - bottom, top]);
  });
  const focus = focusSet();
  const order = { other: 0, alt: 2, selected: 3 };
  const rank = major => order[role(major)] + (linked(major) ? 1 : 0);
  const sorted = [...majors].sort((a, b) => rank(a) - rank(b));
  const linesLayer = el(svg, 'g');
  const quiet = Boolean(state.major || focus || state.occupation); // fade the background while something is highlighted
  for (const major of sorted) {
    let d = '', open = false;
    AXES.forEach((axis, i) => {
      const value = axisValue(major, axis.key);
      if (Number.isFinite(value)) { d += `${open ? 'L' : 'M'}${axisX(i).toFixed(1)} ${pcpScales[axis.key](value).toFixed(1)} `; open = true; } else open = false;
    });
    const r = role(major);
    const inFocus = !focus || focus.has(major.id);
    const fieldFade = state.field && major.field !== state.field && r === 'other';
    const g = el(linesLayer, 'g');
    bindMajor(g, major);
    const brushed = r === 'other' && focus && inFocus;
    const isLinked = linked(major);
    // Aqua halo under the line = linked to the chosen occupation (independent of the role colour).
    if (isLinked) el(g, 'path', { d, fill: 'none', stroke: COLORS.shared, 'stroke-width': r === 'other' ? 4 : 6.5, opacity: inFocus ? 0.85 : 0.3, 'stroke-linejoin': 'round' });
    el(g, 'path', { d, fill: 'none', class: 'shape', stroke: brushed ? COLORS.brushed : r === 'other' && isLinked ? '#0b6e5a' : COLORS[r],
      'stroke-width': r === 'other' ? (brushed || isLinked ? 1.4 : 1) : 2.6,
      opacity: r !== 'other' || isLinked ? (inFocus ? 1 : 0.35) : !inFocus ? 0.04 : fieldFade ? 0.08 : focus ? 0.8 : quiet ? 0.18 : 0.32 });
    el(g, 'path', { d, fill: 'none', stroke: 'transparent', 'stroke-width': 6 });
  }
  AXES.forEach((axis, i) => {
    const sx = axisX(i), scale = pcpScales[axis.key];
    el(svg, 'line', { x1: sx, x2: sx, y1: top, y2: h - bottom, class: 'axis', 'stroke-width': 1.2, 'pointer-events': 'none' });
    el(svg, 'text', { x: sx, y: 12, 'text-anchor': 'middle', class: 'title' }, axis.label);
    el(svg, 'text', { x: sx, y: 26, 'text-anchor': 'middle', style: 'font-size:10px' }, axis.log ? 'log scale' : axis.key === 'share' ? `> ${fix(state.threshold)}` : '');
    el(svg, 'text', { x: sx, y: top - 4, 'text-anchor': 'middle', style: 'font-size:10px' }, axis.format(scale.domain[1]));
    el(svg, 'text', { x: sx, y: h - bottom + 13, 'text-anchor': 'middle', style: 'font-size:10px' }, axis.format(scale.domain[0]));
    const brush = (drag?.type === 'axis' && drag.key === axis.key) ? drag.range : state.axisBrush[axis.key];
    if (brush) {
      // Draw the brush clamped to the axis, so its labels never collide with the axis end labels.
      const [d0, d1] = [Math.min(...scale.domain), Math.max(...scale.domain)];
      const lo = Math.max(brush[0], d0), hi = Math.min(brush[1], d1);
      const y0 = scale(hi), y1 = scale(lo);
      el(svg, 'rect', { x: sx - 7, y: y0, width: 14, height: Math.max(2, y1 - y0), fill: '#257de02a', stroke: COLORS.alt, rx: 2, 'pointer-events': 'none' });
      // Show the brushed range as numbers, so a filter can be set precisely.
      const halo = 'font-size:10px;font-weight:600;fill:#1b4f91;paint-order:stroke;stroke:#fff;stroke-width:3px';
      if (hi < d1) el(svg, 'text', { x: sx + 9, y: y0 + 9, style: halo, 'pointer-events': 'none' }, `≤ ${axis.format(hi)}`);
      if (lo > d0) el(svg, 'text', { x: sx + 9, y: y1 - 2, style: halo, 'pointer-events': 'none' }, `≥ ${axis.format(lo)}`);
    }
    // Hit area for brushing, drawn above the lines.
    el(svg, 'rect', { x: sx - 9, y: top - 2, width: 18, height: h - bottom - top + 4, fill: 'transparent', style: 'cursor:ns-resize', 'data-role': 'axis', 'data-key': axis.key });
  });
}

// ---------- view 3: occupation exposure ----------
const OCC = { w: 640, left: 214, right: 62, top: 22, hist: 44, maxRows: 15, row: 17 };
let occScale = null;
function drawOccupations() {
  const svg = $('occupations');
  svg.replaceChildren();
  const anchor = selected();
  const rows = anchor ? [...anchor.occupations].sort((a, b) => (b.exposure ?? -9) - (a.exposure ?? -9)) : [];
  // Long lists get thinner rows instead of a scrollbar: the view never grows beyond ~15 standard rows.
  const rowH = rows.length > OCC.maxRows ? Math.max(8, (OCC.maxRows * OCC.row) / rows.length) : OCC.row;
  const fontPx = rowH >= 13 ? 11 : Math.max(7.5, rowH - 1);
  const labelChars = Math.floor(200 / (fontPx * 0.55));
  const rowsTop = OCC.top + OCC.hist + 26;
  const height = rowsTop + Math.max(rows.length * rowH, (anchor ? 1 : 3) * OCC.row) + 30;
  svg.setAttribute('viewBox', `0 0 ${OCC.w} ${height}`);
  const lo = Math.floor(Math.min(...allScores) * 2) / 2, hi = Math.ceil(Math.max(...allScores) * 2) / 2;
  const x = linear([lo, hi], [OCC.left, OCC.w - OCC.right]);
  occScale = x;
  const bottom = height - 24;

  // Distribution of all distinct occupations (context). Bars are neutral: the orange line alone marks the threshold.
  const binWidth = 0.25, bins = new Map();
  for (const score of allScores) { const b = Math.floor(score / binWidth); bins.set(b, (bins.get(b) ?? 0) + 1); }
  const maxCount = Math.max(...bins.values());
  el(svg, 'text', { x: OCC.left - 8, y: OCC.top + OCC.hist / 2, 'text-anchor': 'end' }, `All ${allScores.length} occupations`);
  el(svg, 'text', { x: OCC.left - 8, y: OCC.top + OCC.hist / 2 + 13, 'text-anchor': 'end', style: 'font-size:10px' }, `count per 0.25 bin (max ${maxCount})`);
  el(svg, 'rect', { x: OCC.left, y: OCC.top, width: OCC.w - OCC.left - OCC.right, height: OCC.hist, fill: 'transparent', 'data-role': 'threshold-area', style: 'cursor:ew-resize' });
  for (const [b, count] of bins) {
    const bh = count / maxCount * OCC.hist;
    const x0 = x(b * binWidth), x1 = x((b + 1) * binWidth);
    el(svg, 'rect', { x: x0 + 1, y: OCC.top + OCC.hist - bh, width: Math.max(1, x1 - x0 - 2), height: bh, rx: 2, fill: '#cfd8db', 'pointer-events': 'none' });
  }
  for (const t of niceTicks(lo, hi, 8)) {
    el(svg, 'line', { x1: x(t), x2: x(t), y1: rowsTop - 6, y2: bottom, class: 'gridline' });
    el(svg, 'text', { x: x(t), y: bottom + 14, 'text-anchor': 'middle' }, fix(t, 1));
  }
  el(svg, 'text', { x: OCC.left - 30, y: bottom + 14, 'text-anchor': 'end', class: 'title' }, 'AI exposure of occupation →');

  let contributors = [];
  if (!anchor) {
    el(svg, 'text', { x: OCC.left, y: rowsTop + 18, style: 'font-size:12px' }, 'Select a major to list its linked occupations here.');
  } else {
    el(svg, 'text', { x: OCC.left - 8, y: rowsTop - 8, 'text-anchor': 'end', class: 'title' }, truncate(anchor.name, 34));
    el(svg, 'text', { x: OCC.w - 2, y: rowsTop - 8, 'text-anchor': 'end', class: 'title' }, 'vs avg');
    // Major-level index = mean over linked occupations (dotted orange line).
    if (Number.isFinite(anchor.exposure)) {
      const ax = x(anchor.exposure), nearRight = ax > OCC.w - OCC.right - 110;
      el(svg, 'line', { x1: ax, x2: ax, y1: rowsTop - 4, y2: rowsTop + rows.length * rowH, stroke: COLORS.selected, 'stroke-width': 1.5, 'stroke-dasharray': '2 2' });
      el(svg, 'text', { x: nearRight ? ax - 4 : ax + 4, y: rowsTop - 8, 'text-anchor': nearRight ? 'end' : 'start',
        style: `font-size:10px;fill:${COLORS.ink};paint-order:stroke;stroke:#fff;stroke-width:3px` }, `major average ${fix(anchor.exposure)}`);
    }
    rows.forEach((occupation, i) => {
      const cy = rowsTop + i * rowH + rowH / 2;
      const chosen = occupation.id === state.occupation;
      const above = occupation.exposure > state.threshold;
      const delta = Number.isFinite(occupation.exposure) && Number.isFinite(anchor.exposure) ? occupation.exposure - anchor.exposure : null;
      const g = el(svg, 'g', { class: 'mark', tabindex: 0, role: 'button', 'aria-pressed': chosen, 'aria-label': `${occupation.name}, exposure ${fix(occupation.exposure)}` });
      el(g, 'rect', { x: 0, y: cy - rowH / 2, width: OCC.w, height: rowH, fill: chosen ? '#00b89414' : 'transparent' });
      el(g, 'text', { x: OCC.left - 8, y: cy + fontPx * 0.35, 'text-anchor': 'end', style: `font-size:${fontPx}px;${chosen ? `fill:${COLORS.ink};font-weight:700` : ''}` }, truncate(occupation.name, labelChars));
      if (Number.isFinite(occupation.exposure)) {
        el(g, 'line', { x1: x(lo), x2: x(occupation.exposure), y1: cy, y2: cy, stroke: '#e6ebed', 'stroke-width': 1 });
        const r = Math.min(chosen ? 6 : 4.5, rowH / 2 - 0.5);
        el(g, 'circle', { cx: x(occupation.exposure), cy, r, class: 'shape',
          fill: chosen ? COLORS.shared : above ? COLORS.dark : '#fff', stroke: chosen ? '#fff' : COLORS.dark, 'stroke-width': chosen ? 1 : 1.5 });
        el(g, 'text', { x: OCC.w - 2, y: cy + fontPx * 0.35, 'text-anchor': 'end', style: `font-size:${Math.min(fontPx, 10)}px` }, signed(delta));
      } else {
        el(g, 'text', { x: OCC.left + 4, y: cy + 4, style: 'font-style:italic' }, 'no score');
      }
      const count = occupationIndex.get(occupation.id)?.length ?? 0;
      const tip = `<b>${occupation.name}</b>SOC ${occupation.id}<br>AI exposure ${fix(occupation.exposure)} (${signed(delta ?? 0)} vs this major’s average) · ${above ? 'above' : 'at or below'} threshold<br>Linked to ${count} major${count === 1 ? '' : 's'} · click to highlight them`;
      g.addEventListener('pointerenter', event => showTip(event, tip));
      g.addEventListener('pointermove', event => showTip(event, tip));
      g.addEventListener('pointerleave', hideTip);
      g.addEventListener('click', () => selectOccupation(occupation.id));
      g.addEventListener('keydown', event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); selectOccupation(occupation.id); } });
    });
    contributors = rows.filter(o => Number.isFinite(o.exposure)).map(o => ({ o, d: o.exposure - anchor.exposure }));
  }
  // Threshold: drawn across the chart, but dragged only from the handle or the histogram, so it never blocks clicks.
  const tx = x(state.threshold);
  el(svg, 'line', { x1: tx, x2: tx, y1: OCC.top - 8, y2: bottom, stroke: COLORS.selected, 'stroke-width': 2, 'pointer-events': 'none' });
  el(svg, 'circle', { cx: tx, cy: OCC.top - 10, r: 6, fill: COLORS.selected, stroke: '#fff', 'pointer-events': 'none' });
  el(svg, 'rect', { x: tx - 10, y: 0, width: 20, height: OCC.top + 2, fill: 'transparent', style: 'cursor:ew-resize', 'data-role': 'threshold' });

  const detail = $('occupation-detail');
  if (!anchor) detail.textContent = 'Select a major in any view. Drag the orange handle (or click the histogram, or use the slider) to change the exposure threshold.';
  else {
    const r = aboveThreshold(anchor, state.threshold);
    const sharing = state.occupation ? (occupationIndex.get(state.occupation) ?? []) : [];
    const up = [...contributors].sort((a, b) => b.d - a.d).filter(c => c.d > 0).slice(0, 2);
    const down = [...contributors].sort((a, b) => a.d - b.d).filter(c => c.d < 0).slice(0, 1);
    const pull = up.length || down.length
      ? ` Furthest above the average: ${up.map(c => `${truncate(c.o.name, 34)} (${signed(c.d)})`).join(', ') || 'none'}; furthest below: ${down.map(c => `${truncate(c.o.name, 34)} (${signed(c.d)})`).join(', ') || 'none'}.`
      : '';
    detail.textContent = `${r.count} of ${r.total} linked occupations score above ${fix(state.threshold)} (${pct(r.share)}). ` +
      (state.occupation ? `${sharing.length} ${sharing.length === 1 ? 'major links' : 'majors link'} to “${truncate(anchor.occupations.find(o => o.id === state.occupation)?.name ?? '', 42)}” (aqua ring in view 1, aqua halo in view 2).`
        : `Exposure ranges from ${fix(anchor.low)} to ${fix(anchor.high)}.${pull}`);
  }
}

// ---------- view 4: comparable majors ----------
const ALT = { w: 640, top: 34, row: 40, nameW: 196 };
function drawAlternatives() {
  const svg = $('alternatives');
  svg.replaceChildren();
  const anchor = selected();
  const rows = anchor ? [{ major: anchor, difference: 0, anchor: true }, ...neighbors] : [];
  const height = ALT.top + Math.max(rows.length, 1) * ALT.row + 10;
  svg.setAttribute('viewBox', `0 0 ${ALT.w} ${height}`);
  const cols = { pay: [206, 334], diff: [356, 486], diffBars: [384, 458], share: [506, 576], inst: 636 };
  el(svg, 'text', { x: 0, y: 14, class: 'title' }, 'Major');
  el(svg, 'text', { x: (cols.pay[0] + cols.pay[1]) / 2, y: 14, 'text-anchor': 'middle', class: 'title' }, '1-yr pay');
  el(svg, 'text', { x: (cols.diff[0] + cols.diff[1]) / 2, y: 14, 'text-anchor': 'middle', class: 'title' }, 'Exposure vs selected');
  el(svg, 'text', { x: (cols.share[0] + cols.share[1]) / 2, y: 14, 'text-anchor': 'middle', class: 'title' }, `> ${fix(state.threshold)}`);
  el(svg, 'text', { x: cols.inst, y: 14, 'text-anchor': 'end', class: 'title' }, 'Institutions');
  if (!anchor) {
    el(svg, 'text', { x: 0, y: ALT.top + 16, style: 'font-size:12px' }, 'Select a major to rank alternatives.');
    $('recommendation-detail').textContent = 'Alternatives are the majors closest in the “match on” measures. Exposure is deliberately left out of the match, so it can be compared.';
    return;
  }
  const pays = rows.map(r => r.major.salary).filter(Number.isFinite);
  const payScale = linear([Math.min(...pays) * 0.97, Math.max(...pays) * 1.03], cols.pay);
  const maxDiff = Math.max(0.25, ...rows.map(r => Math.abs(r.difference)));
  const diffScale = linear([-maxDiff, maxDiff], cols.diffBars); // inner range leaves room for the value labels
  const shareScale = linear([0, 1], cols.share);
  el(svg, 'text', { x: cols.diff[0], y: 27, style: 'font-size:10px' }, '← lower');
  el(svg, 'text', { x: cols.diff[1], y: 27, 'text-anchor': 'end', style: 'font-size:10px' }, 'higher →');
  el(svg, 'line', { x1: diffScale(0), x2: diffScale(0), y1: ALT.top - 2, y2: ALT.top + rows.length * ALT.row, class: 'axis' });
  el(svg, 'line', { x1: payScale(anchor.salary), x2: payScale(anchor.salary), y1: ALT.top - 2, y2: ALT.top + rows.length * ALT.row, stroke: COLORS.selected, 'stroke-width': 1.5 });
  rows.forEach((row, i) => {
    const { major } = row;
    const cy = ALT.top + i * ALT.row + ALT.row / 2;
    const g = el(svg, 'g', { tabindex: row.anchor ? null : 0, role: row.anchor ? null : 'button', 'aria-label': `${major.name}: select as new anchor` });
    bindMajor(g, major);
    el(g, 'rect', { x: 0, y: cy - ALT.row / 2 + 1, width: ALT.w, height: ALT.row - 2, rx: 4, fill: row.anchor ? '#f4723012' : i % 2 ? '#f7f9fa' : 'transparent' });
    const isLinked = linked(major);
    if (isLinked) el(g, 'circle', { cx: 8, cy: cy - 9, r: 4, fill: COLORS.shared });
    el(g, 'text', { x: isLinked ? 16 : 4, y: cy - 5, style: `fill:${COLORS.ink};font-weight:${row.anchor ? 700 : 500}` }, truncate(major.name, isLinked ? 31 : 33));
    el(g, 'text', { x: 4, y: cy + 7, style: 'font-size:10px' }, row.anchor ? `selected · ${major.field}` : `${major.field} · match distance ${fix(row.distance)}`);
    const shared = row.anchor ? '' : ` · ${row.shared} shared`;
    el(g, 'text', { x: 4, y: cy + 18, style: 'font-size:10px' }, `4-yr ${Number.isFinite(major.salary4) ? kusd(major.salary4) : 'n/a'} · ${major.breadth} occupation${major.breadth === 1 ? '' : 's'}${shared}`);
    if (Number.isFinite(major.salary)) {
      const px = payScale(major.salary), right = px > (cols.pay[0] + cols.pay[1]) / 2;
      el(g, 'circle', { cx: px, cy, r: 5, fill: row.anchor ? COLORS.selected : COLORS.alt, stroke: '#fff', class: 'shape' });
      el(g, 'text', { x: px + (right ? -8 : 8), y: cy - 7, 'text-anchor': right ? 'end' : 'start',
        style: 'font-size:10px;paint-order:stroke;stroke:#fff;stroke-width:3px;stroke-linejoin:round' }, kusd(major.salary));
    }
    if (!row.anchor) {
      const x0 = diffScale(Math.min(0, row.difference)), x1 = diffScale(Math.max(0, row.difference));
      el(g, 'rect', { x: x0, y: cy - 5, width: Math.max(1.5, x1 - x0), height: 10, rx: 2, fill: COLORS.dark });
      el(g, 'text', { x: row.difference < 0 ? x0 - 4 : x1 + 4, y: cy + 4, 'text-anchor': row.difference < 0 ? 'end' : 'start', style: 'font-size:10px' }, signed(row.difference));
    } else {
      el(g, 'text', { x: diffScale(0), y: cy + 4, 'text-anchor': 'middle', style: 'font-size:10px' }, `index ${fix(major.exposure)}`);
    }
    const share = aboveThreshold(major, state.threshold);
    el(g, 'rect', { x: cols.share[0], y: cy - 5, width: cols.share[1] - cols.share[0], height: 10, rx: 2, fill: '#edf1f2' });
    el(g, 'rect', { x: cols.share[0], y: cy - 5, width: Math.max(0, shareScale(share.share ?? 0) - cols.share[0]), height: 10, rx: 2, fill: '#9aa8ad' });
    el(g, 'text', { x: cols.share[1] + 4, y: cy + 4, style: 'font-size:10px' }, `${share.count}/${share.total}`);
    const low = major.institutions < LOW_COVERAGE;
    el(g, 'text', { x: cols.inst, y: cy + 4, 'text-anchor': 'end', style: low ? 'fill:#b3261e;font-weight:700' : '' }, low ? `⚠ ${major.institutions}` : major.institutions);
  });
  const used = neighbors[0]?.features ?? state.match.filter(key => anchor[key] != null);
  const dirText = state.direction === 'lower' ? 'with lower exposure' : state.direction === 'higher' ? 'with higher exposure' : '';
  $('recommendation-detail').textContent = neighbors.length
    ? `${neighbors.length} majors closest in ${used.map(k => featureLabel(k).toLowerCase()).join(', ')}${dirText ? ` ${dirText}` : ''}, among majors with ${state.coverage}+ reporting institutions. Click a row to make it the new anchor.`
    : 'No major meets the current direction and coverage settings.';
}

// ---------- text summaries ----------
function renderInsights() {
  const box = $('map-insight');
  box.replaceChildren();
  const add = (text, id) => {
    if (id) {
      const button = document.createElement('button');
      button.className = 'link'; button.type = 'button'; button.textContent = text;
      button.addEventListener('click', () => selectMajor(id));
      box.append(button);
    } else box.append(text);
  };
  const anchor = selected();
  const field = state.field || anchor?.field;
  const result = field ? fieldOutliers(majors, field, state.features) : null;
  if (state.field && result) {
    if (result.tooSmall) add(`${state.field} has only ${result.members.length} major(s); too few to rank.`);
    else {
      add(`Stand out in ${state.field} (${result.members.length} majors): `);
      result.ranked.slice(0, 3).forEach((item, i) => {
        if (i) add(' · ');
        add(item.major.name, item.major.id);
        add(` (${featureShort(item.feature).toLowerCase()} ${signed(item.deviation)} SD from the field average)`);
      });
      add('. SD units are measured across all majors.');
    }
  } else if (anchor && result && !result.tooSmall) {
    const item = result.ranked.find(entry => entry.major === anchor);
    add(`${anchor.name} is #${item.rank} of ${result.members.length} most distinctive in ${anchor.field}; largest difference from the field average: ${featureLabel(item.feature).toLowerCase()} (${signed(item.deviation)} SD). SD units are measured across all 285 majors, because many fields have only 3–5 majors. `);
  } else {
    add('Click a point to select a major. Drag on empty space to brush a group. Choose a focus field to find its most distinctive majors.');
  }

  const brush = $('brush-insight');
  const focus = focusSet();
  if (!focus) {
    brush.textContent = 'Brush an axis here or a region of the map to summarize a group of majors.';
  } else {
    const group = majors.filter(major => focus.has(major.id));
    const s = groupSummary(group, majors);
    brush.textContent = group.length
      ? `${s.group.count} majors in the brushed group: median 1-yr pay ${usd.format(s.group.salary)} (all: ${usd.format(s.all.salary)}), median exposure ${fix(s.group.exposure)} (all: ${fix(s.all.exposure)}), median ${s.group.breadth} occupations, median coverage ${s.group.institutions} institutions (all: ${s.all.institutions}). Main fields: ${s.fields.map(([f, n]) => `${f} (${n})`).join(', ')}.`
      : 'No major satisfies all brushes.';
  }
  $('clear-brush').disabled = !focus;
  const anchorText = anchor ? `Selected: ${anchor.name}` : 'No major selected';
  $('status').textContent = `${anchorText}${focus ? ` · ${focus.size} majors brushed` : ''}${state.field ? ` · focus on ${state.field}` : ''}`;
}

function render() {
  computeLayout();
  $('major').value = state.major;
  $('field').value = state.field;
  $('threshold').value = state.threshold;
  $('threshold-value').textContent = fix(state.threshold);
  $('weight-label').hidden = state.mode !== 'mds';
  $('loadings').parentElement.hidden = state.mode !== 'pca';
  drawMap();
  drawParallel();
  drawOccupations();
  drawAlternatives();
  renderInsights();
}

// ---------- drag interactions (registered once on the persistent <svg> elements) ----------
function setupDrags() {
  const map = $('map'), pcp = $('parallel'), occ = $('occupations');

  map.addEventListener('pointerdown', event => {
    if (event.target.dataset.role !== 'map-bg') return;
    const p = svgPoint(map, event);
    drag = { type: 'map', rect: { x0: p.x, y0: p.y, x1: p.x, y1: p.y } };
    map.setPointerCapture(event.pointerId);
  });
  map.addEventListener('pointermove', event => {
    if (drag?.type !== 'map') return;
    const p = svgPoint(map, event);
    drag.rect.x1 = p.x; drag.rect.y1 = p.y;
    drawMap();
  });
  map.addEventListener('pointerup', () => {
    if (drag?.type !== 'map') return;
    const { rect } = drag;
    drag = null;
    if (Math.abs(rect.x1 - rect.x0) < 4 && Math.abs(rect.y1 - rect.y0) < 4) {
      state.mapBrush = null; // a plain click on empty space clears the map brush
    } else {
      const [x0, x1] = [rect.x0, rect.x1].sort((a, b) => a - b), [y0, y1] = [rect.y0, rect.y1].sort((a, b) => a - b);
      const ids = new Set(majors.filter(major => {
        const [a, b] = layout.points[major.index];
        if (!Number.isFinite(a) || !Number.isFinite(b)) return false;
        const px = mapScales.x(a), py = mapScales.y(b);
        return px >= x0 && px <= x1 && py >= y0 && py <= y1;
      }).map(major => major.id));
      state.mapBrush = { ids, rect, key: layoutKey };
    }
    render();
  });

  pcp.addEventListener('pointerdown', event => {
    if (event.target.dataset.role !== 'axis') return;
    const key = event.target.dataset.key, p = svgPoint(pcp, event);
    drag = { type: 'axis', key, start: p.y, range: null };
    pcp.setPointerCapture(event.pointerId);
  });
  pcp.addEventListener('pointermove', event => {
    if (drag?.type !== 'axis') return;
    const p = svgPoint(pcp, event), scale = pcpScales[drag.key];
    const [ya, yb] = [drag.start, p.y].map(v => Math.max(PCP.top, Math.min(PCP.h - PCP.bottom, v)));
    const values = [scale.invert(ya), scale.invert(yb)].sort((a, b) => a - b);
    drag.range = Math.abs(yb - ya) < 3 ? null : values;
    drawParallel();
  });
  pcp.addEventListener('pointerup', () => {
    if (drag?.type !== 'axis') return;
    if (drag.range) state.axisBrush[drag.key] = drag.range; else delete state.axisBrush[drag.key];
    drag = null;
    render();
  });

  const setThreshold = event => {
    const p = svgPoint(occ, event);
    const [lo, hi] = occScale.domain;
    state.threshold = Math.round(Math.max(lo, Math.min(hi, occScale.invert(p.x))) * 20) / 20;
  };
  occ.addEventListener('pointerdown', event => {
    const roleName = event.target.dataset.role;
    if (roleName !== 'threshold' && roleName !== 'threshold-area') return;
    drag = { type: 'threshold', last: state.threshold };
    occ.setPointerCapture(event.pointerId);
    setThreshold(event); render();
  });
  occ.addEventListener('pointermove', event => {
    if (drag?.type !== 'threshold') return;
    setThreshold(event);
    if (state.threshold !== drag.last) { drag.last = state.threshold; render(); }
  });
  occ.addEventListener('pointerup', () => { if (drag?.type === 'threshold') drag = null; });
  // An interrupted gesture (e.g. a touch cancelled by the system) must not leave a half-finished drag behind.
  for (const node of [map, pcp, occ]) node.addEventListener('pointercancel', () => { if (drag) { drag = null; render(); } });
}

// ---------- controls ----------
function setupControls() {
  const fields = [...new Set(majors.map(major => major.field))].sort();
  const counts = new Map(fields.map(f => [f, majors.filter(m => m.field === f).length]));
  fields.forEach(field => $('field').add(new Option(`${field} (${counts.get(field)})`, field)));
  [...majors].sort((a, b) => a.name.localeCompare(b.name)).forEach(major => $('major').add(new Option(major.name, major.id)));
  $('major').addEventListener('change', () => { state.major = ''; selectMajor($('major').value); });
  $('field').addEventListener('change', () => { state.field = $('field').value; render(); });
  $('mode').addEventListener('change', () => { state.mode = $('mode').value; render(); });
  $('loadings').addEventListener('change', () => { state.showLoadings = $('loadings').checked; render(); });
  $('weight').addEventListener('input', () => { $('weight-value').textContent = fix(Number($('weight').value)); });
  $('weight').addEventListener('change', () => { state.weight = Number($('weight').value); render(); });
  $('coverage').addEventListener('change', () => { state.coverage = Number($('coverage').value); computeNeighbors(); render(); });
  document.querySelectorAll('input[name=direction]').forEach(input => input.addEventListener('change', () => {
    state.direction = input.value; computeNeighbors(); render();
  }));
  $('threshold').min = Math.floor(Math.min(...allScores) * 2) / 2;
  $('threshold').max = Math.ceil(Math.max(...allScores) * 2) / 2;
  $('threshold').addEventListener('input', () => { state.threshold = Number($('threshold').value); render(); });
  $('clear-brush').addEventListener('click', () => { state.mapBrush = null; state.axisBrush = {}; render(); });
  $('reset').addEventListener('click', () => {
    Object.assign(state, initialState());
    syncControls();
    computeNeighbors(); render();
  });

  const list = $('feature-list');
  FEATURES.forEach(feature => {
    const label = document.createElement('label');
    const box = Object.assign(document.createElement('input'), { type: 'checkbox', checked: state.features.includes(feature.key), value: feature.key });
    box.addEventListener('change', () => {
      const chosen = [...list.querySelectorAll('input:checked')].map(input => input.value);
      if (chosen.length < 2) { box.checked = true; return; } // PCA needs at least two features
      state.features = ALL_FEATURES.filter(key => chosen.includes(key));
      render();
    });
    label.append(box, feature.label);
    list.append(label);
  });

  const match = $('match-list');
  MATCH_FEATURES.forEach(feature => {
    const label = document.createElement('label');
    const box = Object.assign(document.createElement('input'), { type: 'checkbox', checked: true, value: feature.key });
    box.addEventListener('change', () => {
      const chosen = [...match.querySelectorAll('input:checked')].map(input => input.value);
      if (!chosen.length) { box.checked = true; return; }
      state.match = chosen; computeNeighbors(); render();
    });
    label.append(box, feature.label);
    match.append(label);
  });
}

// Puts every form control back in line with `state` (used by Reset all).
function syncControls() {
  $('mode').value = state.mode;
  $('loadings').checked = state.showLoadings;
  $('weight').value = state.weight;
  $('weight-value').textContent = fix(state.weight);
  $('coverage').value = String(state.coverage);
  document.querySelector(`input[name=direction][value=${state.direction}]`).checked = true;
  $('feature-list').querySelectorAll('input').forEach(box => { box.checked = state.features.includes(box.value); });
  $('match-list').querySelectorAll('input').forEach(box => { box.checked = state.match.includes(box.value); });
}

async function load(name) {
  const response = await fetch(`data/${name}.csv`);
  if (!response.ok) throw new Error(`Could not load ${name} (HTTP ${response.status}).`);
  return parseCsv(await response.text());
}

try {
  const [majorRows, occupationRows] = await Promise.all([load('ai_salary_majors'), load('major_occupations')]);
  majors = prepareData(majorRows, occupationRows);
  byId = new Map(majors.map(major => [major.id, major]));
  for (const major of majors) for (const occupation of major.occupations) {
    if (!occupationIndex.has(occupation.id)) occupationIndex.set(occupation.id, []);
    occupationIndex.get(occupation.id).push(major);
  }
  const unique = new Map();
  for (const major of majors) for (const o of major.occupations) if (Number.isFinite(o.exposure)) unique.set(o.id, o.exposure);
  allScores = [...unique.values()];
  $('major-count').textContent = majors.length;
  $('occupation-count').textContent = occupationIndex.size;
  $('link-count').textContent = occupationRows.length.toLocaleString('en-US');
  setupControls();
  setupDrags();
  render();
} catch (error) {
  $('status').textContent = `MajorShift could not load the dataset. ${error.message} Start the local HTTP server described in the README.`;
  console.error(error);
}

// Exposed for the automated browser test.
window.majorShift = { state, initialState, selectMajor, selectOccupation, render, get neighbors() { return neighbors; }, get majors() { return majors; } };
