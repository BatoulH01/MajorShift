// Automated UI test: checks that brushing, linked selection, threshold dragging, recommendations and reset work.
// Needs Playwright:  npm install playwright && npx playwright install chromium
// Run from the project root:  node scripts/ui-test.mjs      (CHROME_PATH=/path/to/chrome to use an installed browser)
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import assert from 'node:assert/strict';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const root = new URL('../src/web/', import.meta.url).pathname;
const types = { '.html': 'text/html', '.mjs': 'text/javascript', '.css': 'text/css', '.csv': 'text/csv' };
const server = http.createServer(async (req, res) => {
  const path = normalize(join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname.replace(/\/$/, '/index.html'))));
  if (!path.startsWith(root)) { res.writeHead(403).end(); return; }
  try { res.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream' }).end(await readFile(path)); }
  catch { res.writeHead(404).end(); }
}).listen(0, '127.0.0.1');
await new Promise(resolve => server.once('listening', resolve));
const url = `http://127.0.0.1:${server.address().port}/`;

const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH, args: ['--no-sandbox'] } : {});
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
const errors = [];
page.on('pageerror', error => errors.push(String(error)));
page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
const results = [];
async function test(name, body) {
  try { await body(); results.push(`ok   ${name}`); }
  catch (error) { results.push(`FAIL ${name}: ${error.message.split('\n')[0]}`); process.exitCode = 1; }
}
const ms = () => page.evaluate(() => window.majorShift);
const selectByName = async prefix => {
  const id = await page.evaluate(p => [...document.querySelectorAll('#major option')].find(o => o.textContent.startsWith(p)).value, prefix);
  await page.selectOption('#major', id);
};

await page.goto(url);
await page.waitForFunction(() => document.getElementById('major-count').textContent === '285');

await test('dataset loads (285 majors, 463 occupations, 1,505 links)', async () => {
  assert.equal(await page.textContent('#occupation-count'), '463');
  assert.equal(await page.textContent('#link-count'), '1,505');
});

await test('selecting a major updates all four views', async () => {
  await selectByName('Accounting');
  const s = await ms();
  assert.equal(s.neighbors.length, 6);
  assert.equal(await page.locator('#occupations g.mark').count(), 13);
  assert.ok(await page.locator(`#parallel path[stroke="#f47230"]`).count() >= 1, 'orange line in profiles');
  assert.ok(await page.locator(`#map circle[fill="#f47230"]`).count() >= 1, 'orange point on map');
  assert.ok((await page.textContent('#occupation-detail')).includes('13 of 13'));
});

await test('clicking a line in the profiles selects that major', async () => {
  const before = (await ms()).state.major;
  await page.evaluate(() => {
    const g = [...document.querySelectorAll('#parallel g.mark')].find(n => n.dataset.major !== window.majorShift.state.major);
    g.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
  assert.notEqual((await ms()).state.major, before);
  await selectByName('Accounting');
});

await test('chosen occupation highlights every linked major, including selected and alternatives', async () => {
  await selectByName('Allied Health Diagnostic');
  const sono = await page.evaluate(() => [...document.querySelectorAll('#occupations g.mark')].findIndex(g => g.getAttribute('aria-label').startsWith('Diagnostic Medical Sonographers')));
  assert.ok(sono >= 0);
  await page.locator('#occupations g.mark').nth(sono).click();
  const expected = await page.evaluate(() => window.majorShift.majors.filter(m => m.occupations.some(o => o.id === window.majorShift.state.occupation)).length);
  const rings = await page.locator('#map circle[stroke="#00b894"]').count();
  assert.equal(rings, expected, `aqua rings ${rings} vs linked majors ${expected}`);
  assert.ok(expected >= 1);
});

await test('threshold handle drag recomputes shares; dots next to the line stay clickable', async () => {
  await selectByName('Accounting');
  const handle = page.locator('#occupations [data-role=threshold]');
  const box = await handle.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 60, box.y + box.height / 2, { steps: 6 });
  await page.mouse.up();
  const t = (await ms()).state.threshold;
  assert.ok(t > 1.05, `threshold moved to ${t}`);
  assert.ok(!(await page.textContent('#occupation-detail')).includes('13 of 13'), 'share recomputed');
  // Put the threshold exactly on an occupation, then click that occupation's dot.
  await page.evaluate(() => { const s = window.majorShift.state; s.threshold = 1.35; window.majorShift.render(); });
  const dot = page.locator('#occupations g.mark circle').nth(4);
  await dot.click();
  assert.ok((await ms()).state.occupation, 'occupation selected through a dot near the threshold');
});

await test('axis brush filters both views and reports coverage', async () => {
  await page.click('#reset');
  await page.evaluate(() => { const s = window.majorShift.state; s.axisBrush = { salary: [50000, 110000], exposure: [-1.3, 0] }; window.majorShift.render(); });
  const text = await page.textContent('#brush-insight');
  assert.match(text, /^13 majors in the brushed group/);
  assert.match(text, /median coverage 7 institutions \(all: 22\)/);
});

await test('map rectangle brush selects a group; switching layout keeps it with a notice', async () => {
  await page.click('#clear-brush');
  const bg = await page.locator('#map [data-role=map-bg]').boundingBox();
  await page.mouse.move(bg.x + 10, bg.y + 10); await page.mouse.down();
  await page.mouse.move(bg.x + bg.width * 0.5, bg.y + bg.height * 0.6, { steps: 5 }); await page.mouse.up();
  assert.match(await page.textContent('#brush-insight'), /majors in the brushed group/);
  await page.selectOption('#mode', 'mds');
  assert.match(await page.textContent('#map-detail'), /brush drawn on another layout/);
});

await test('lower-exposure filter returns only lower-exposure alternatives', async () => {
  await page.click('#reset');
  await selectByName('Computer Science');
  await page.check('input[name=direction][value=lower]');
  const s = await ms();
  assert.ok(s.neighbors.length > 0 && s.neighbors.every(n => n.difference < 0));
});

await test('long occupation lists do not make view 3 grow (no scroll)', async () => {
  await selectByName('Business Administration');
  const h = await page.evaluate(() => document.getElementById('occupations').viewBox.baseVal.height);
  assert.ok(h < 420, `viewBox height ${h}`);
});

await test('Reset all restores every setting and control', async () => {
  await page.selectOption('#mode', 'salary');
  await page.selectOption('#coverage', '30');
  await page.evaluate(() => { const s = window.majorShift.state; s.threshold = 0.2; s.weight = 0.8; s.features = ['salary', 'exposure']; window.majorShift.render(); });
  await page.click('#reset');
  const { state, initial } = await page.evaluate(() => ({ state: window.majorShift.state, initial: window.majorShift.initialState() }));
  assert.deepEqual(state, initial);
  assert.equal(await page.inputValue('#mode'), 'pca');
  assert.equal(await page.inputValue('#coverage'), '3');
  assert.equal(await page.locator('#feature-list input:checked').count(), initial.features.length);
});

await test('no console errors', async () => { assert.deepEqual(errors, []); });

console.log(results.join('\n'));
await browser.close();
server.close();
