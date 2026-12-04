// Unit tests of src/web/analysis.mjs on small synthetic inputs (no browser needed).
// Run from the project root: node scripts/test-analysis.mjs
import assert from 'node:assert/strict';
import {
  parseCsv, prepareData, standardize, project, ranks, spearman, nearestMajors, aboveThreshold, fieldOutliers,
  compositeDistances, projectMds, neighborhoodRecall, groupSummary
} from '../src/web/analysis.mjs';

const results = [];
function test(name, body) {
  try { body(); results.push(`ok   ${name}`); } catch (error) { results.push(`FAIL ${name}: ${error.message}`); process.exitCode = 1; }
}
const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} ≠ ${b}`);

test('parseCsv handles quotes, commas and escaped quotes', () => {
  const rows = parseCsv('a,b\n"x, y","say ""hi"""\n1,2\n');
  assert.deepEqual(rows, [{ a: 'x, y', b: 'say "hi"' }, { a: '1', b: '2' }]);
});

test('standardize gives mean 0 and SD 1, missing values become 0', () => {
  const [column] = standardize([[1], [2], [3], [null]]);
  close(column[3], 0);
  close(column[0] + column[1] + column[2], 0);
});

test('ranks average tied values', () => {
  assert.deepEqual(ranks([10, 20, 20, 30]), [1, 2.5, 2.5, 4]);
});

test('spearman: perfect, inverse and tie-aware cases', () => {
  close(spearman([1, 2, 3, 4], [10, 20, 30, 40]), 1);
  close(spearman([1, 2, 3, 4], [4, 3, 2, 1]), -1);
  // Reference value from scipy.stats.spearmanr([1,2,2,3],[1,3,2,4]) = 0.9486832980505138
  close(spearman([1, 2, 2, 3], [1, 3, 2, 4]), 0.9486832980505138, 1e-12);
});

// A tiny synthetic catalogue of majors and occupations.
const majorRows = [
  ['A', 'Field1', 50000, 70000, 1.0], ['B', 'Field1', 52000, 72000, 0.2], ['C', 'Field1', 90000, 120000, 0.9],
  ['D', 'Field2', 51000, 71000, -0.5], ['E', 'Field2', 30000, 40000, 1.2]
].map(([name, field, salary, salary4, exposure], i) => ({
  cip4: String(i + 1), field_of_study: name, broad_field_short: field, median_starting_salary: String(salary),
  median_salary_4yr: String(salary4), ai_exposure: String(exposure), ai_exposure_language: String(exposure),
  ai_exposure_image: '0', n_institutions: String([20, 2, 15, 30, 5][i]), n_graduates: '100'
}));
const occRows = [
  ['1', 's1', 1.0], ['2', 's1', 1.0], ['2', 's2', -0.6], ['3', 's3', 0.9], ['4', 's4', -0.5], ['5', 's5', 1.2]
].map(([cip4, soc, e]) => ({ cip4, soc, occupation: soc, ai_exposure: String(e) }));
const majors = prepareData(majorRows, occRows);

test('prepareData derives breadth, min, max and range', () => {
  const b = majors[1];
  assert.equal(b.breadth, 2);
  close(b.low, -0.6); close(b.high, 1.0); close(b.spread, 1.6);
});

test('aboveThreshold uses a strict comparison', () => {
  assert.deepEqual(aboveThreshold(majors[0], 1.0), { count: 0, total: 1, share: 0 });
  assert.equal(aboveThreshold(majors[0], 0.99).count, 1);
});

test('nearestMajors: excludes the anchor, sorts by distance, applies direction and coverage', () => {
  const a = majors[0];
  const all = nearestMajors(majors, a, { limit: 10 });
  assert.ok(!all.some(item => item.major === a));
  assert.ok(all.every((item, i) => !i || item.distance >= all[i - 1].distance));
  assert.ok(nearestMajors(majors, a, { direction: 'lower', limit: 10 }).every(item => item.difference < 0));
  assert.ok(nearestMajors(majors, a, { minInstitutions: 10, limit: 10 }).every(item => item.major.institutions >= 10));
  assert.equal(all.find(item => item.major.name === 'B').shared, 1, 'A and B share occupation s1');
});

test('project returns finite 2-D points and explained variance ≤ 1', () => {
  const p = project(majors, ['salary', 'salary4', 'exposure']);
  assert.ok(p.points.flat().every(Number.isFinite));
  assert.ok(p.explained[0] >= p.explained[1] && p.explained[0] + p.explained[1] <= 1 + 1e-9);
});

test('MDS of an exact 2-D configuration preserves all neighbourhoods', () => {
  const pts = [[0, 0], [1, 0.2], [0.3, 2.1], [3.2, 1], [2.1, 3.3], [4.4, 4]]; // no tied distances
  const d = pts.map(a => Float64Array.from(pts, b => Math.hypot(a[0] - b[0], a[1] - b[1])));
  close(neighborhoodRecall(d, projectMds(d), 2), 1);
});

test('compositeDistances with weight 1 is the Jaccard distance', () => {
  const d = compositeDistances(majors, 1);
  close(d[0][1], 0.5); // {s1} vs {s1, s2}
  close(d[0][3], 1);
});

test('fieldOutliers ranks members and refuses fields with fewer than 3 majors', () => {
  const f1 = fieldOutliers(majors, 'Field1', ['salary', 'exposure']);
  assert.equal(f1.ranked.length, 3);
  assert.equal(f1.ranked[0].major.name, 'C', 'C has much higher pay than A and B');
  assert.equal(fieldOutliers(majors, 'Field2').tooSmall, true);
});

test('groupSummary reports medians including institutions', () => {
  const s = groupSummary(majors.slice(0, 3), majors);
  assert.equal(s.group.count, 3);
  assert.equal(s.group.institutions, 15);
});

console.log(results.join('\n'));
