// Reproducible checks and timings for MajorShift. Run from the project root: node scripts/evaluate.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import os from 'node:os';
import {
  parseCsv, prepareData, project, projectMds, compositeDistances, neighborhoodRecall, nearestMajors,
  aboveThreshold, fieldOutliers, standardize, DEFAULT_FEATURES
} from '../src/web/analysis.mjs';

const csv = name => parseCsv(readFileSync(new URL(`../src/web/data/${name}.csv`, import.meta.url), 'utf8'));
const rows = csv('ai_salary_majors');
const links = csv('major_occupations');
const majors = prepareData(rows, links);

// Data checks.
assert.equal(majors.length, 285);
assert.equal(links.length, 1505);
assert.equal(new Set(links.map(link => link.soc)).size, 463);
const source = new Map(rows.map(row => [row.cip4, row]));
for (const major of majors) assert.equal(major.breadth, Number(source.get(major.id).n_occupations));

function timed(operation, repeats = 9) {
  const times = [];
  let result = operation();
  for (let i = 0; i < repeats; i++) {
    const start = performance.now();
    result = operation();
    times.push(performance.now() - start);
  }
  return { result, medianMs: +times.sort((a, b) => a - b)[Math.floor(times.length / 2)].toFixed(3) };
}

// Projections and their neighbourhood preservation against the composite distance.
const pca = timed(() => project(majors));
const distances = timed(() => compositeDistances(majors, 0.3));
const mds = timed(() => projectMds(distances.result));
const baselineColumns = standardize(majors.map(major => [major.salary, major.exposure]));
const baseline = majors.map((_, i) => baselineColumns.map(column => column[i]));
const numericOnly = compositeDistances(majors, 0);
assert.ok(pca.result.points.flat().every(Number.isFinite));
assert.ok(mds.result.flat().every(Number.isFinite));

// Nearest-neighbour search: ordering, direction and coverage constraints.
for (const major of majors) {
  const candidates = nearestMajors(majors, major);
  assert.equal(candidates.length, 6);
  assert.ok(candidates.every(({ distance }, i) => !i || distance >= candidates[i - 1].distance));
  for (const c of nearestMajors(majors, major, { direction: 'lower', minInstitutions: 3 })) {
    assert.ok(c.difference < 0 && c.major.institutions >= 3);
  }
  assert.equal(aboveThreshold(major, major.high).count, 0);
}

const cs = majors.find(major => major.name === 'Computer Science');
const fields = [...new Set(majors.map(major => major.field))];
const out = {
  machine: `${os.cpus()[0]?.model ?? 'unknown CPU'}, Node ${process.version}`,
  records: { majors: majors.length, links: links.length, occupations: 463, missing4yr: majors.filter(m => m.salary4 == null).length },
  pcaExplained: pca.result.explained.map(v => +v.toFixed(3)),
  pcaLoadings: Object.fromEntries(pca.result.loadings.map(l => [l.key, [+l.x.toFixed(2), +l.y.toFixed(2)]])),
  recallAt10: {
    composite: {
      baseline: +neighborhoodRecall(distances.result, baseline).toFixed(3),
      PCA: +neighborhoodRecall(distances.result, pca.result.points).toFixed(3),
      MDS: +neighborhoodRecall(distances.result, mds.result).toFixed(3)
    },
    numericOnly: {
      baseline: +neighborhoodRecall(numericOnly, baseline).toFixed(3),
      PCA: +neighborhoodRecall(numericOnly, pca.result.points).toFixed(3),
      MDS: +neighborhoodRecall(numericOnly, projectMds(numericOnly)).toFixed(3)
    }
  },
  medianMs: {
    PCA: pca.medianMs,
    PCA_fiveFeatures: timed(() => project(majors, ['salary', 'salary4', 'exposure', 'breadth', 'spread'])).medianMs,
    distanceMatrix: distances.medianMs,
    MDS_embedding: mds.medianMs,
    nearestNeighbours: timed(() => nearestMajors(majors, cs, { minInstitutions: 3 }), 101).medianMs,
    thresholdAllMajors: timed(() => majors.map(major => aboveThreshold(major, 1.2)), 101).medianMs,
    fieldOutliersAllFields: timed(() => fields.map(field => fieldOutliers(majors, field, DEFAULT_FEATURES)), 21).medianMs
  }
};
console.log(JSON.stringify(out, null, 2));
