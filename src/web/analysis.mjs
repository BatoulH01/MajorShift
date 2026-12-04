// MajorShift analytics: data preparation, projections and interaction-triggered computations.
// Pure functions without DOM access, so the same code runs in the browser and in scripts/evaluate.mjs.

export function parseCsv(text) {
  const rows = [[]];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const character = text[i];
    if (character === '"') {
      if (quoted && text[i + 1] === '"') { field += '"'; i++; } else quoted = !quoted;
    } else if (!quoted && (character === ',' || character === '\n')) {
      rows.at(-1).push(field);
      field = '';
      if (character === '\n') rows.push([]);
    } else if (character !== '\r' || quoted) {
      field += character;
    }
  }
  if (quoted) throw new Error('Unclosed CSV field');
  if (field || rows.at(-1).length) rows.at(-1).push(field);
  const headers = rows.shift().map(key => key.replace(/^﻿/, ''));
  return rows.filter(row => row.length > 1 || row[0]).map(row => {
    if (row.length !== headers.length) throw new Error('Unexpected CSV row length');
    return Object.fromEntries(headers.map((key, i) => [key, row[i]]));
  });
}

const number = value => value !== '' && value != null && Number.isFinite(Number(value)) ? Number(value) : null;
export const mean = values => values.reduce((sum, value) => sum + value, 0) / values.length;
export function median(values) {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!sorted.length) return null;
  const middle = sorted.length >> 1;
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

// Joins the two TidyTuesday tables on cip4 and derives per-major occupation summaries.
export function prepareData(majorRows, occupationRows) {
  const occupations = new Map();
  const links = new Set();
  for (const row of occupationRows) {
    const key = `${row.cip4}/${row.soc}`;
    if (!row.cip4 || !row.soc || links.has(key)) throw new Error(`Invalid occupation link: ${key}`);
    links.add(key);
    if (!occupations.has(row.cip4)) occupations.set(row.cip4, []);
    occupations.get(row.cip4).push({ id: row.soc, name: row.occupation, exposure: number(row.ai_exposure) });
  }
  const keys = new Set();
  const majors = majorRows.map((row, index) => {
    if (!row.cip4 || keys.has(row.cip4)) throw new Error(`Invalid major ID: ${row.cip4}`);
    keys.add(row.cip4);
    const linked = occupations.get(row.cip4) ?? [];
    const scores = linked.map(occupation => occupation.exposure).filter(Number.isFinite);
    const low = scores.length ? Math.min(...scores) : null;
    const high = scores.length ? Math.max(...scores) : null;
    return {
      index, id: row.cip4, name: row.field_of_study, field: row.broad_field_short,
      salary: number(row.median_starting_salary), salary4: number(row.median_salary_4yr),
      exposure: number(row.ai_exposure), language: number(row.ai_exposure_language),
      image: number(row.ai_exposure_image), institutions: number(row.n_institutions),
      graduates: number(row.n_graduates), occupations: linked, breadth: linked.length,
      low, high, spread: scores.length ? high - low : null
    };
  });
  if (!majors.length || [...occupations.keys()].some(id => !keys.has(id))) {
    throw new Error('Major IDs do not match the occupation crosswalk');
  }
  return majors;
}

export const FEATURES = [
  { key: 'salary', label: '1-year earnings', short: '1y pay' },
  { key: 'salary4', label: '4-year earnings', short: '4y pay' },
  { key: 'exposure', label: 'AI exposure (overall)', short: 'Exposure' },
  { key: 'language', label: 'Language exposure', short: 'Language' },
  { key: 'image', label: 'Image exposure', short: 'Image' },
  { key: 'breadth', label: 'Number of occupations', short: 'Breadth' },
  { key: 'low', label: 'Lowest occupation exposure', short: 'Min occ.' },
  { key: 'high', label: 'Highest occupation exposure', short: 'Max occ.' },
  { key: 'spread', label: 'Occupation exposure range', short: 'Range' }
];
// Default projection features: a balanced set. The 9-feature set over-weights exposure (6 of 9 features are
// exposure-related and strongly inter-correlated); this set keeps one earnings and one breadth/spread measure
// each and gives nearly the same map (see docs/04-algorithms.md, feature-set comparison).
export const DEFAULT_FEATURES = ['salary', 'exposure', 'language', 'image', 'breadth', 'spread'];
export const ALL_FEATURES = FEATURES.map(feature => feature.key);

// Z-scores each column; missing values are imputed with the column mean (z = 0).
export function standardize(rows) {
  return rows[0].map((_, column) => {
    const values = rows.map(row => row[column]).filter(Number.isFinite);
    const average = values.length ? mean(values) : 0;
    const deviation = Math.sqrt(mean(values.map(value => (value - average) ** 2))) || 1;
    return rows.map(row => (Number.isFinite(row[column]) ? row[column] - average : 0) / deviation);
  });
}

const dot = (a, b) => a.reduce((sum, value, i) => sum + value * b[i], 0);

// Cyclic Jacobi eigendecomposition of a small symmetric matrix (used for the 9×9 PCA covariance).
export function symmetricEigen(input) {
  const n = input.length;
  const a = input.map(row => [...row]);
  const v = a.map((_, i) => a.map((__, j) => (i === j ? 1 : 0)));
  for (let sweep = 0; sweep < 100; sweep++) {
    let off = 0;
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) off += a[i][j] ** 2;
    if (off < 1e-20) break;
    for (let p = 0; p < n; p++) {
      for (let q = p + 1; q < n; q++) {
        if (Math.abs(a[p][q]) < 1e-15) continue;
        const theta = (a[q][q] - a[p][p]) / (2 * a[p][q]);
        const t = Math.sign(theta || 1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
        const c = 1 / Math.sqrt(t * t + 1), s = t * c;
        for (let k = 0; k < n; k++) {
          const akp = a[k][p], akq = a[k][q];
          a[k][p] = c * akp - s * akq; a[k][q] = s * akp + c * akq;
        }
        for (let k = 0; k < n; k++) {
          const apk = a[p][k], aqk = a[q][k];
          a[p][k] = c * apk - s * aqk; a[q][k] = s * apk + c * aqk;
        }
        for (let k = 0; k < n; k++) {
          const vkp = v[k][p], vkq = v[k][q];
          v[k][p] = c * vkp - s * vkq; v[k][q] = s * vkp + c * vkq;
        }
      }
    }
  }
  return a.map((row, i) => ({ value: row[i], vector: v.map(r => r[i]) }))
    .sort((x, y) => y.value - x.value);
}

// PCA on the selected standardized features. Returns 2-D scores, explained variance and loadings.
export function project(majors, featureKeys = DEFAULT_FEATURES) {
  const columns = standardize(majors.map(major => featureKeys.map(key => major[key])));
  const n = majors.length;
  const covariance = columns.map(a => columns.map(b => dot(a, b) / n));
  const total = covariance.reduce((sum, row, i) => sum + row[i], 0);
  const pairs = symmetricEigen(covariance).slice(0, 2);
  while (pairs.length < 2) pairs.push({ value: 0, vector: featureKeys.map(() => 0) });
  // Deterministic sign: the largest-magnitude loading of each component is positive.
  for (const pair of pairs) {
    const largest = pair.vector.reduce((best, value) => (Math.abs(value) > Math.abs(best) ? value : best), 0);
    if (largest < 0) pair.vector = pair.vector.map(value => -value);
  }
  return {
    features: featureKeys,
    points: majors.map((_, i) => pairs.map(pair => dot(pair.vector, columns.map(column => column[i])))),
    explained: pairs.map(pair => (total ? Math.max(0, pair.value) / total : 0)),
    // Loadings as correlations between each standardized feature and each component.
    loadings: featureKeys.map((key, f) => ({ key, x: pairs[0].vector[f] * Math.sqrt(Math.max(0, pairs[0].value)),
      y: pairs[1].vector[f] * Math.sqrt(Math.max(0, pairs[1].value)) }))
  };
}

// Pairwise distance mixing numeric profile difference and occupation-set (Jaccard) difference.
export function compositeDistances(majors, overlapWeight = 0.3, featureKeys = DEFAULT_FEATURES) {
  const columns = standardize(majors.map(major => featureKeys.map(key => major[key])));
  const sets = majors.map(major => new Set(major.occupations.map(item => item.id)));
  const distances = majors.map(() => new Float64Array(majors.length));
  for (let i = 0; i < majors.length; i++) {
    for (let j = 0; j < i; j++) {
      let squared = 0;
      for (const column of columns) squared += (column[i] - column[j]) ** 2;
      const numeric = Math.sqrt(squared / columns.length);
      let intersection = 0;
      for (const id of sets[i]) if (sets[j].has(id)) intersection++;
      const union = sets[i].size + sets[j].size - intersection;
      const overlapDistance = union ? 1 - intersection / union : 0;
      distances[i][j] = distances[j][i] = (1 - overlapWeight) * numeric + overlapWeight * overlapDistance;
    }
  }
  return distances;
}

// Leading eigenvectors of a large symmetric matrix by power iteration with deflation.
function leadingEigen(matrix, count = 2) {
  const n = matrix.length;
  const result = [];
  for (let axis = 0; axis < count; axis++) {
    let vector = Array.from({ length: n }, (_, i) => Math.sin(i + 1 + axis));
    let value = 0;
    for (let step = 0; step < 300; step++) {
      const next = matrix.map(row => dot(row, vector));
      for (const previous of result) {
        const overlap = dot(next, previous.vector);
        for (let i = 0; i < n; i++) next[i] -= overlap * previous.vector[i];
      }
      const norm = Math.hypot(...next);
      if (norm < 1e-12) break;
      const normalized = next.map(x => x / norm);
      const change = Math.hypot(...normalized.map((x, i) => x - vector[i]));
      vector = normalized;
      value = dot(vector, matrix.map(row => dot(row, vector)));
      if (change < 1e-9) break;
    }
    result.push({ vector, value });
  }
  return result;
}

// Classical (Torgerson) MDS of a distance matrix into two dimensions.
export function projectMds(distances) {
  const squared = distances.map(row => Array.from(row, value => value ** 2));
  const rowMeans = squared.map(mean);
  const grandMean = mean(rowMeans);
  const gram = squared.map((row, i) => row.map((value, j) => -0.5 * (value - rowMeans[i] - rowMeans[j] + grandMean)));
  const axes = leadingEigen(gram, 2).map(({ vector, value }) => {
    const largest = vector.reduce((best, x) => (Math.abs(x) > Math.abs(best) ? x : best), 0);
    const sign = largest < 0 ? -1 : 1;
    return vector.map(x => sign * x * Math.sqrt(Math.max(0, value)));
  });
  return distances.map((_, i) => axes.map(axis => axis[i]));
}

// Share of each point's k nearest neighbours (under `distances`) that stay among its k nearest on the 2-D map.
export function neighborhoodRecall(distances, points, k = 10) {
  const nearest = (row, index) => Array.from(row, (value, id) => ({ id, value }))
    .filter(item => item.id !== index)
    .sort((a, b) => a.value - b.value || a.id - b.id)
    .slice(0, k).map(item => item.id);
  return mean(points.map((point, i) => {
    const expected = new Set(nearest(distances[i], i));
    const observed = nearest(points.map(other => Math.hypot(point[0] - other[0], point[1] - other[1])), i);
    return observed.filter(id => expected.has(id)).length / expected.size;
  }));
}

export const MATCH_FEATURES = [
  { key: 'salary', label: '1-year earnings' },
  { key: 'salary4', label: '4-year earnings' },
  { key: 'breadth', label: 'Number of occupations' }
];

// Nearest-neighbour search for alternative majors, triggered by selecting a major in any view.
// Distance uses only the chosen matching features (never exposure), so exposure can be compared freely.
export function nearestMajors(majors, selected, options = {}) {
  const { features = ['salary', 'salary4', 'breadth'], direction = 'any', minInstitutions = 1, limit = 6 } = options;
  const used = features.filter(key => selected[key] != null);
  if (!used.length) return [];
  const comparable = majors.filter(major => used.every(key => major[key] != null));
  const columns = standardize(comparable.map(major => used.map(key => major[key])));
  const anchor = comparable.indexOf(selected);
  if (anchor < 0) return [];
  const anchorSet = new Set(selected.occupations.map(item => item.id));
  return comparable.flatMap((major, index) => {
    if (major === selected || major.exposure == null || major.institutions < minInstitutions) return [];
    const difference = major.exposure - selected.exposure;
    if (direction === 'lower' && difference >= 0) return [];
    if (direction === 'higher' && difference <= 0) return [];
    const distance = Math.hypot(...columns.map(column => column[index] - column[anchor])) / Math.sqrt(used.length);
    const shared = major.occupations.filter(item => anchorSet.has(item.id)).length;
    return [{ major, distance, difference, features: used, shared }];
  }).sort((a, b) => a.distance - b.distance || a.major.name.localeCompare(b.major.name)).slice(0, limit);
}

// Count and share of a major's scored occupations strictly above the threshold.
export function aboveThreshold(major, threshold) {
  const scores = major.occupations.map(occupation => occupation.exposure).filter(Number.isFinite);
  const count = scores.filter(score => score > threshold).length;
  return { count, total: scores.length, share: scores.length ? count / scores.length : null };
}

// Within-field distinctiveness: distance of each major from its field's mean profile (global z-scores),
// with the feature that contributes most. Used to answer "which majors stand out within their field".
export function fieldOutliers(majors, field, featureKeys = DEFAULT_FEATURES) {
  const columns = standardize(majors.map(major => featureKeys.map(key => major[key])));
  const members = majors.filter(major => major.field === field);
  if (members.length < 3) return { field, members, ranked: [], tooSmall: true };
  const centroid = columns.map(column => mean(members.map(major => column[major.index])));
  const ranked = members.map(major => {
    const deviations = columns.map((column, f) => column[major.index] - centroid[f]);
    const distance = Math.sqrt(mean(deviations.map(value => value ** 2)));
    const top = deviations.reduce((best, value, f) => (Math.abs(value) > Math.abs(best.value) ? { value, f } : best), { value: 0, f: 0 });
    return { major, distance, feature: featureKeys[top.f], deviation: top.value };
  }).sort((a, b) => b.distance - a.distance);
  const typical = median(ranked.map(item => item.distance));
  ranked.forEach((item, rank) => { item.rank = rank + 1; item.ratio = typical ? item.distance / typical : 0; });
  return { field, members, ranked, tooSmall: false };
}

// Summary of a brushed group compared with all majors.
export function groupSummary(group, majors) {
  const describe = rows => ({
    count: rows.length,
    salary: median(rows.map(major => major.salary)),
    exposure: median(rows.map(major => major.exposure)),
    breadth: median(rows.map(major => major.breadth)),
    institutions: median(rows.map(major => major.institutions))
  });
  const fields = new Map();
  for (const major of group) fields.set(major.field, (fields.get(major.field) ?? 0) + 1);
  return { group: describe(group), all: describe(majors),
    fields: [...fields].sort((a, b) => b[1] - a[1]).slice(0, 3) };
}

// Average ranks (ties share the mean of their positions), as required by Spearman's coefficient.
export function ranks(values) {
  const order = values.map((value, index) => ({ value, index })).sort((a, b) => a.value - b.value);
  const result = new Array(values.length);
  for (let start = 0; start < order.length;) {
    let end = start;
    while (end + 1 < order.length && order[end + 1].value === order[start].value) end++;
    const rank = (start + end) / 2 + 1;
    for (let k = start; k <= end; k++) result[order[k].index] = rank;
    start = end + 1;
  }
  return result;
}

// Tie-aware Spearman rank correlation on pairs where both values are present.
export function spearman(a, b) {
  const pairs = a.map((value, i) => [value, b[i]]).filter(([x, y]) => Number.isFinite(x) && Number.isFinite(y));
  const rx = ranks(pairs.map(pair => pair[0])), ry = ranks(pairs.map(pair => pair[1]));
  const mx = mean(rx), my = mean(ry);
  let num = 0, dx = 0, dy = 0;
  for (let i = 0; i < rx.length; i++) { num += (rx[i] - mx) * (ry[i] - my); dx += (rx[i] - mx) ** 2; dy += (ry[i] - my) ** 2; }
  return num / Math.sqrt(dx * dy);
}
