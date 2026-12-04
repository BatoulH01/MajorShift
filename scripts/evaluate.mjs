// Reproducible checks, statistics and timings for MajorShift.
// Every number quoted in docs/ and report/ is printed here. Run from the project root: node scripts/evaluate.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import os from 'node:os';
import {
  parseCsv, prepareData, project, projectMds, compositeDistances, neighborhoodRecall, nearestMajors,
  aboveThreshold, fieldOutliers, groupSummary, standardize, spearman, median, DEFAULT_FEATURES, ALL_FEATURES
} from '../src/web/analysis.mjs';

const csv = name => parseCsv(readFileSync(new URL(`../src/web/data/${name}.csv`, import.meta.url), 'utf8'));
const rows = csv('ai_salary_majors');
const links = csv('major_occupations');
const majors = prepareData(rows, links);
const r3 = value => +value.toFixed(3);
const byName = prefix => majors.find(major => major.name.startsWith(prefix));

// ---------- data checks ----------
assert.equal(majors.length, 285);
assert.equal(links.length, 1505);
assert.equal(new Set(links.map(link => link.soc)).size, 463);
const source = new Map(rows.map(row => [row.cip4, row]));
for (const major of majors) {
  assert.equal(major.breadth, Number(source.get(major.id).n_occupations));
  const scores = major.occupations.map(o => o.exposure).filter(Number.isFinite);
  // The major-level index is the mean of its occupations' scores (up to rounding in the source file).
  assert.ok(Math.abs(scores.reduce((a, b) => a + b, 0) / scores.length - major.exposure) < 0.001);
}

// ---------- descriptive statistics used in the report ----------
const col = key => majors.map(major => major[key]);
const occScores = [...new Map(links.map(l => [l.soc, Number(l.ai_exposure)])).values()];
const widest = majors.reduce((a, b) => (b.spread > a.spread ? b : a));
const sets = majors.map(major => new Set(major.occupations.map(o => o.id)));
let pairs = 0, disjoint = 0;
for (let i = 0; i < sets.length; i++) for (let j = 0; j < i; j++) {
  pairs++;
  if (![...sets[i]].some(id => sets[j].has(id))) disjoint++;
}
const stats = {
  spearman: {
    pay1_exposure: r3(spearman(col('salary'), col('exposure'))),
    pay1_language: r3(spearman(col('salary'), col('language'))),
    pay1_image: r3(spearman(col('salary'), col('image'))),
    pay1_pay4: r3(spearman(col('salary'), col('salary4'))),
    breadth_range: r3(spearman(col('breadth'), col('spread')))
  },
  widestMajorRange: { major: widest.name, low: widest.low, high: widest.high, range: r3(widest.spread) },
  allOccupationsSpan: [Math.min(...occScores), Math.max(...occScores)],
  majorPairsWithNoSharedOccupation: `${(100 * disjoint / pairs).toFixed(1)}%`,
  medianInstitutionsAll: median(col('institutions')),
  majorsWithOneInstitution: majors.filter(m => m.institutions === 1).length,
  missing4yr: majors.filter(m => m.salary4 == null).length
};

// ---------- projections: feature-set comparison and neighbourhood preservation ----------
const featureSets = {
  'all 9': ALL_FEATURES,
  'balanced 6 (default)': DEFAULT_FEATURES,
  'compact 4': ['salary', 'exposure', 'breadth', 'spread']
};
const ablation = Object.fromEntries(Object.entries(featureSets).map(([name, features]) => {
  const p = project(majors, features);
  const top = index => p.loadings.map(l => ({ key: l.key, v: index ? l.y : l.x }))
    .sort((a, b) => Math.abs(b.v) - Math.abs(a.v)).slice(0, 3).map(l => `${l.key} ${l.v.toFixed(2)}`).join(', ');
  return [name, {
    explained: p.explained.map(r3),
    PC1: top(0), PC2: top(1),
    recallAt10_ownNumericDistance: r3(neighborhoodRecall(compositeDistances(majors, 0, features), p.points))
  }];
}));

const baselineColumns = standardize(majors.map(major => [major.salary, major.exposure]));
const baseline = majors.map((_, i) => baselineColumns.map(column => column[i]));
const pcaDefault = project(majors);
const recall = {};
for (const w of [0, 0.3, 0.6, 1]) {
  const d = compositeDistances(majors, w);
  recall[`w=${w}`] = {
    baseline: r3(neighborhoodRecall(d, baseline)),
    PCA: r3(neighborhoodRecall(d, pcaDefault.points)),
    MDS: r3(neighborhoodRecall(d, projectMds(d)))
  };
}

// ---------- nearest-neighbour checks ----------
for (const major of majors) {
  const candidates = nearestMajors(majors, major);
  assert.equal(candidates.length, 6);
  assert.ok(candidates.every(({ distance }, i) => !i || distance >= candidates[i - 1].distance));
  for (const c of nearestMajors(majors, major, { direction: 'lower', minInstitutions: 3 })) {
    assert.ok(c.difference < 0 && c.major.institutions >= 3);
  }
  assert.equal(aboveThreshold(major, major.high).count, 0);
}

// ---------- usage scenario (docs/02-abstraction.md, report section 5) ----------
const accounting = byName('Accounting');
const allied = byName('Allied Health Diagnostic');
const alternatives = nearestMajors(majors, accounting, { minInstitutions: 10 });
const brushed = majors.filter(m => m.salary >= 50000 && m.exposure < 0);
const brushSummary = groupSummary(brushed, majors);
const cs = byName('Computer Science');
const scenario = {
  accounting: {
    pay1: accounting.salary, pay4: accounting.salary4, exposure: accounting.exposure, institutions: accounting.institutions,
    occupations: accounting.breadth, occupationRange: [accounting.low, accounting.high],
    aboveThreshold1: aboveThreshold(accounting, 1).count,
    rankInBusiness: `${fieldOutliers(majors, 'Business').ranked.find(r => r.major === accounting).rank} of ${fieldOutliers(majors, 'Business').members.length}`
  },
  businessAdministrationRange: (({ low, high, breadth }) => ({ low, high, breadth }))(byName('Business Administration')),
  alternatives10plus: alternatives.map((a, i) => `${i + 1}. ${a.major.name} | d ${a.distance.toFixed(3)} | Δexp ${a.difference.toFixed(2)} | inst ${a.major.institutions} | shared ${a.shared}`),
  alliedHealth: {
    rank: alternatives.findIndex(a => a.major === allied) + 1, pay1: allied.salary, pay4: allied.salary4,
    occupations: allied.breadth, aboveThreshold1: aboveThreshold(allied, 1).count, institutions: allied.institutions
  },
  sameListWithAnyCoverage: nearestMajors(majors, accounting, { minInstitutions: 1 }).map(a => a.major.id).join() === alternatives.map(a => a.major.id).join(),
  brush_pay50k_exposureBelow0: { count: brushed.length, ...brushSummary.group, fields: brushSummary.fields },
  computerScience: {
    firstMatchAnyCoverage: (({ major }) => `${major.name} (${major.institutions} institution, ${major.graduates} graduates)`)(nearestMajors(majors, cs, { minInstitutions: 1 })[0]),
    firstMatch3plus: nearestMajors(majors, cs, { minInstitutions: 3 })[0].major.name
  }
};

// ---------- timings ----------
function timed(operation, repeats = 9) {
  const times = [];
  operation();
  for (let i = 0; i < repeats; i++) { const start = performance.now(); operation(); times.push(performance.now() - start); }
  return +times.sort((a, b) => a - b)[Math.floor(times.length / 2)].toFixed(3);
}
const distances = compositeDistances(majors, 0.3);
const fields = [...new Set(majors.map(major => major.field))];
const timings = {
  machine: `${os.cpus()[0]?.model ?? 'unknown CPU'}, Node ${process.version}`,
  medianMs: {
    PCA_default: timed(() => project(majors)),
    PCA_all9: timed(() => project(majors, ALL_FEATURES)),
    distanceMatrix: timed(() => compositeDistances(majors, 0.3)),
    MDS_embedding: timed(() => projectMds(distances)),
    nearestNeighbours: timed(() => nearestMajors(majors, cs, { minInstitutions: 3 }), 101),
    thresholdAllMajors: timed(() => majors.map(major => aboveThreshold(major, 1.2)), 101),
    fieldOutliersAllFields: timed(() => fields.map(field => fieldOutliers(majors, field)), 21)
  }
};

console.log(JSON.stringify({ stats, pcaDefaultExplained: pcaDefault.explained.map(r3), ablation, recallAt10: recall, scenario, timings }, null, 2));
