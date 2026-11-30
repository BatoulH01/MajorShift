import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseCsv, prepareData, project, projectMds, compositeDistances, neighborhoodRecall, nearestMajors, aboveThreshold } from '../src/web/analysis.mjs';

const csv = name => parseCsv(readFileSync(new URL(`../src/web/data/${name}.csv`, import.meta.url), 'utf8'));
const rows = csv('ai_salary_majors');
const links = csv('major_occupations');
const majors = prepareData(rows, links);
assert.equal(majors.length, 285);
assert.equal(links.length, 1505);
assert.equal(new Set(links.map(link => link.soc)).size, 463);

const average = values => values.reduce((sum, value) => sum + value, 0) / values.length;
function timed(operation, repeats = 7) {
  const times = [];
  let result = operation();
  for (let i = 0; i < repeats; i++) {
    const start = performance.now();
    result = operation();
    times.push(performance.now() - start);
  }
  return { result, medianMs: times.sort((a, b) => a - b)[Math.floor(times.length / 2)] };
}

const pca = timed(() => project(majors));
const mds = timed(() => {
  const distances = compositeDistances(majors);
  return { distances, points: projectMds(distances) };
});
const { distances, points } = mds.result;
assert.ok(pca.result.points.flat().every(Number.isFinite));
assert.ok(points.flat().every(Number.isFinite));
const baselineColumns = ['salary', 'exposure'].map(key => {
  const values = majors.map(major => major[key]);
  const center = average(values);
  const deviation = Math.sqrt(average(values.map(value => (value - center) ** 2)));
  return values.map(value => (value - center) / deviation);
});
const baseline = majors.map((_, i) => baselineColumns.map(column => column[i]));

const source = new Map(rows.map(row => [row.cip4, row]));
for (const major of majors) {
  assert.equal(major.breadth, Number(source.get(major.id).n_occupations));
  const candidates = nearestMajors(majors, major);
  assert.equal(candidates.length, 6);
  assert.ok(candidates.every(({ major: candidate, distance }, i) =>
    candidate !== major && Number.isFinite(distance) && (!i || distance >= candidates[i - 1].distance)));
  assert.equal(aboveThreshold(major, major.high).count, 0);
}

const anchor = majors.find(major => major.name === 'Computer Science');
const neighbors = timed(() => nearestMajors(majors, anchor), 101);
const threshold = timed(() => majors.map(major => aboveThreshold(major, 1.2)), 101);
console.log(JSON.stringify({
  records: { majors: majors.length, links: links.length, occupations: 463 },
  recallAt10: {
    baseline: neighborhoodRecall(distances, baseline),
    PCA: neighborhoodRecall(distances, pca.result.points),
    MDS: neighborhoodRecall(distances, points)
  },
  medianMs: { PCA: pca.medianMs, MDS: mds.medianMs, neighbors: neighbors.medianMs, thresholdAcrossMajors: threshold.medianMs },
  scenario: { occupations: anchor.occupations, threshold: aboveThreshold(anchor, 1.2),
    topNeighbor: neighbors.result[0] }
}, null, 2));
