import { parseCsv, prepareData, project, compositeDistances, projectMds, nearestMajors, aboveThreshold } from './analysis.mjs';

const byId = id => document.getElementById(id);
const ui = Object.fromEntries(['field','major','mode','coverage','reset','status','map','parallel','map-detail',
  'threshold','threshold-value','occupation-detail','occupations','recommendation-detail','recommendations']
  .map(id => [id, byId(id)]));
const dollars = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
const decimal = value => value.toFixed(2);
const blue = '#235b8c', teal = '#00796e', orange = '#a54810', muted = '#7890a3';
const state = { major: '', occupation: '', field: '', threshold: 0, mode: 'pca', coverage: 1 };
let majors, pca, mds, neighbors = [];

function svg(parent, type, attributes, content) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', type);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  if (content !== undefined) node.textContent = content;
  parent.append(node);
  return node;
}

function scale(values, start, end) {
  const finite = values.filter(Number.isFinite);
  const min = finite.length ? Math.min(...finite) : 0;
  const max = finite.length ? Math.max(...finite) : 0;
  return { min, max, at: value => min === max ? (start + end) / 2 : start + (end - start) * (value - min) / (max - min) };
}

function selectMajor(id) {
  state.major = id;
  state.occupation = '';
  const selected = majors.find(major => major.id === id);
  if (selected && state.field && selected.field !== state.field) state.field = '';
  neighbors = selected ? nearestMajors(majors.filter(major => major === selected || major.institutions >= state.coverage), selected) : [];
  render();
}

function mark(parent, major) {
  const label = `${major.name} · ${dollars.format(major.salary)} · AI exposure ${decimal(major.exposure)}`;
  const group = svg(parent, 'g', { role: 'button', tabindex: 0, 'aria-label': label,
    'aria-pressed': major.id === state.major, 'data-major': major.id, class: 'mark' });
  svg(group, 'title', {}, label);
  const select = () => {
    selectMajor(major.id);
    parent.querySelector(`[data-major="${CSS.escape(major.id)}"]`)?.focus();
  };
  group.addEventListener('click', select);
  group.addEventListener('keydown', event => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      select();
    }
  });
  return group;
}

function color(major) {
  if (major.id === state.major) return orange;
  if (state.occupation && major.occupations.some(item => item.id === state.occupation)) return teal;
  if (neighbors.some(item => item.major === major)) return blue;
  return muted;
}

function drawMap(visible) {
  const chart = ui.map;
  chart.replaceChildren();
  const isPca = state.mode === 'pca';
  const isMds = state.mode === 'mds';
  if (isMds) mds ??= projectMds(compositeDistances(majors));
  const points = isPca ? pca.points : isMds ? mds : majors.map(major => [major.salary, major.exposure]);
  const x = scale(points.map(point => point[0]), 79, 607);
  const y = scale(points.map(point => point[1]), 280, 29);
  const xLabel = isPca ? 'Principal component 1' : isMds ? 'MDS dimension 1' : 'Median earnings after 1 year';
  const yLabel = isPca ? 'Principal component 2' : isMds ? 'MDS dimension 2' : 'AI exposure score';
  ui['map-detail'].textContent = isPca
    ? `PCA explains ${Math.round(pca.explained.reduce((sum, value) => sum + value, 0) * 100)}% of feature variance across the two axes.`
    : isMds ? 'This projection uses numeric profiles and shared occupations to estimate similarity.'
      : 'Compare one-year earnings and AI exposure on their original scales.';
  for (let tick = 0; tick <= 4; tick++) {
    const xv = x.min + (x.max - x.min) * tick / 4;
    const yv = y.min + (y.max - y.min) * tick / 4;
    svg(chart, 'line', { x1: x.at(xv), x2: x.at(xv), y1: 29, y2: 280, class: 'axis' });
    svg(chart, 'line', { x1: 79, x2: 607, y1: y.at(yv), y2: y.at(yv), class: 'axis' });
    svg(chart, 'text', { x: x.at(xv), y: 302, 'text-anchor': 'middle' }, isPca || isMds ? decimal(xv) : dollars.format(xv));
    svg(chart, 'text', { x: 71, y: y.at(yv) + 5, 'text-anchor': 'end' }, decimal(yv));
  }
  svg(chart, 'text', { x: 343, y: 331, 'text-anchor': 'middle' }, xLabel);
  svg(chart, 'text', { transform: 'translate(17 155) rotate(-90)', 'text-anchor': 'middle' }, yLabel);
  visible.forEach(major => {
    const [a, b] = points[majors.indexOf(major)];
    if (!Number.isFinite(a) || !Number.isFinite(b)) return;
    const fill = color(major);
    svg(mark(chart, major), 'circle', { cx: x.at(a), cy: y.at(b), r: fill === muted ? 4 : 6.5,
      fill, stroke: 'white', class: 'shape', opacity: fill === muted ? 0.76 : 1 });
  });
}

const axes = [
  ['salary', '1-year pay', value => dollars.format(value)],
  ['salary4', '4-year pay', value => dollars.format(value)],
  ['exposure', 'AI exposure', decimal],
  ['breadth', 'Occupations', value => value],
  ['institutions', 'Institutions', value => value],
  ['thresholdShare', 'Above limit', value => `${Math.round(value * 100)}%`]
];

function drawComparison(visible) {
  const chart = ui.parallel;
  chart.replaceChildren();
  const shares = new Map(majors.map(major => [major.id, aboveThreshold(major, state.threshold).share]));
  const valueFor = (major, key) => key === 'thresholdShare' ? shares.get(major.id) : major[key];
  const scales = axes.map(([key]) => scale(key === 'thresholdShare' ? [0, 1] :
    majors.map(major => valueFor(major, key)), 284, 59));
  const x = index => 59 + index * 104;
  const axisText = (i, y, value) => svg(chart, 'text', { x: x(i), y, 'text-anchor': 'middle' }, value);
  axes.forEach(([, label, format], i) => {
    svg(chart, 'line', { x1: x(i), x2: x(i), y1: 59, y2: 284, class: 'axis' });
    axisText(i, 26, label);
    axisText(i, 49, format(scales[i].max));
    axisText(i, 309, format(scales[i].min));
  });
  visible.forEach(major => {
    let previous = false;
    const path = axes.map(([key], i) => {
      const value = valueFor(major, key);
      const valid = Number.isFinite(value);
      const command = valid ? `${previous ? 'L' : 'M'} ${x(i)} ${scales[i].at(value)}` : '';
      previous = valid;
      return command;
    }).join(' ');
    const stroke = color(major);
    const group = mark(chart, major);
    svg(group, 'path', { d: path, stroke, fill: 'none', class: 'shape',
      'stroke-width': stroke === muted ? 1 : 3, opacity: stroke === muted ? 0.21 : 0.93 });
    svg(group, 'path', { d: path, stroke: 'transparent', fill: 'none', 'stroke-width': 9 });
  });
}

function row(parent, name, value, onClick, pressed) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'item';
  if (pressed !== undefined) button.setAttribute('aria-pressed', pressed);
  [name, value].forEach(text => {
    const span = document.createElement('span');
    span.textContent = text;
    button.append(span);
  });
  button.addEventListener('click', onClick);
  parent.append(button);
}

function render() {
  const selected = majors.find(major => major.id === state.major);
  const visible = majors.filter(major => major === selected ||
    (major.institutions >= state.coverage && (!state.field || major.field === state.field)))
    .sort((a, b) => Number(color(a) !== muted) - Number(color(b) !== muted) ||
      Number(a.id === state.major) - Number(b.id === state.major));
  ui.major.value = state.major;
  ui.field.value = state.field;
  ui.status.textContent = selected
    ? `${selected.name} · ${visible.length} majors shown`
    : `${visible.length} majors shown. Select a point or line to compare majors and explore occupations.`;
  drawMap(visible);
  drawComparison(visible);
  ui.occupations.replaceChildren();
  ui.recommendations.replaceChildren();
  ui['threshold-value'].textContent = decimal(state.threshold);
  ui.threshold.disabled = !selected;
  ui['occupation-detail'].textContent = 'Select a major to see its linked occupations.';
  ui['recommendation-detail'].textContent = 'Select a major to find alternatives with similar earnings and occupation breadth.';
  if (!selected) return;
  const result = aboveThreshold(selected, state.threshold);
  ui['occupation-detail'].textContent = result.total
    ? `${result.count} of ${result.total} scored occupations above the threshold (${Math.round(result.share * 100)}%). Select an occupation to highlight linked majors.`
    : 'This major has no scored occupations.';
  [...selected.occupations].sort((a, b) => (b.exposure ?? -Infinity) - (a.exposure ?? -Infinity)).forEach((occupation, i) => {
    row(ui.occupations, occupation.name, occupation.exposure == null ? 'No score' : decimal(occupation.exposure), () => {
      state.occupation = state.occupation === occupation.id ? '' : occupation.id;
      if (state.occupation) state.field = '';
      render();
      ui.occupations.children[i]?.focus();
    }, state.occupation === occupation.id);
  });
  ui['recommendation-detail'].textContent = neighbors.length
    ? `Ranked by earnings and occupation count. The selected major has ${selected.institutions} reporting institutions and ${selected.graduates.toLocaleString('en-US')} graduates.`
    : 'No comparable majors meet the current coverage requirement.';
  neighbors.forEach(({ major, difference }) => {
    const { count, total } = aboveThreshold(major, state.threshold);
    row(ui.recommendations, major.name, `${dollars.format(major.salary)} · Δ ${difference >= 0 ? '+' : ''}${decimal(difference)} · ${count}/${total} above · ${major.institutions} inst.`, () => {
      selectMajor(major.id);
      ui.major.focus();
    });
  });
}

async function load(name) {
  const response = await fetch(`data/${name}.csv`);
  if (!response.ok) throw new Error(`Could not load ${name} (HTTP ${response.status}).`);
  return parseCsv(await response.text());
}

try {
  majors = prepareData(...await Promise.all([load('ai_salary_majors'), load('major_occupations')]));
  byId('major-count').textContent = majors.length.toLocaleString('en-US');
  byId('occupation-count').textContent = new Set(majors.flatMap(major => major.occupations.map(occupation => occupation.id))).size.toLocaleString('en-US');
  pca = project(majors);
  [...new Set(majors.map(major => major.field))].filter(Boolean).sort().forEach(field => {
    ui.field.add(new Option(field, field));
  });
  [...majors].sort((a, b) => a.name.localeCompare(b.name)).forEach(major => {
    ui.major.add(new Option(major.name, major.id));
  });
  const scores = majors.flatMap(major => major.occupations.map(occupation => occupation.exposure)).filter(Number.isFinite);
  ui.threshold.min = Math.min(0, Math.floor(Math.min(...scores) * 20) / 20);
  ui.threshold.max = Math.max(0, Math.ceil(Math.max(...scores) * 20) / 20);
  ui.threshold.value = 0;
  ui.field.addEventListener('change', () => { state.field = ui.field.value; render(); });
  ui.major.addEventListener('change', () => selectMajor(ui.major.value));
  ui.mode.addEventListener('change', () => { state.mode = ui.mode.value; render(); });
  ui.coverage.addEventListener('change', () => { state.coverage = Number(ui.coverage.value); selectMajor(state.major); });
  ui.reset.addEventListener('click', () => selectMajor(''));
  ui.threshold.addEventListener('input', () => { state.threshold = Number(ui.threshold.value); render(); });
  render();
} catch (error) {
  ui.status.textContent = `MajorShift could not load the dataset. ${error.message} Run the local HTTP server from the README.`;
}
