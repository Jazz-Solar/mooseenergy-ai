import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { resolve, extname } from 'node:path';
import { chromium } from 'playwright';
import { comparisonFixture } from './health-models.test.mjs';

const root = resolve(new URL('..', import.meta.url).pathname);
const artifacts = resolve(process.env.HEALTH_BROWSER_ARTIFACTS || '../browser'); await mkdir(artifacts, { recursive: true });
const index = await readFile(resolve(root, 'admin/index.html'), 'utf8');
const baseStyle = index.match(/<style>([\s\S]*?)<\/style>/)?.[1] || '';
const server = createServer(async (req, res) => {
  try {
    const path = new URL(req.url, 'http://local').pathname;
    if (path === '/fixture') {
      res.setHeader('content-type', 'text/html'); res.end(`<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>${baseStyle}</style><link rel="stylesheet" href="/admin/site-access.css"><link rel="stylesheet" href="/admin/admin.css"><link rel="stylesheet" href="/admin/health-models.css"></head><body class="admin-app"><main class="wrap"><section class="admin-page" id="health"></section></main><script type="module">import {mountDigitalTwin} from '/admin/digital-twin.js';window.health=mountDigitalTwin(document.querySelector('#health'),window.fixtureCall);window.health.show();</script></body></html>`); return;
    }
    const file = resolve(root, '.' + path); if (!file.startsWith(root + '/')) throw Error('Invalid path');
    res.setHeader('content-type', { '.js': 'text/javascript', '.css': 'text/css' }[extname(file)] || 'text/plain'); res.end(await readFile(file));
  } catch { res.writeHead(404); res.end(); }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const browser = await chromium.launch({ headless: true, executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE });
try {
  for (const width of [320, 390, 1440]) {
    const context = await browser.newContext({ viewport: { width, height: 1000 } }), page = await context.newPage(), errors = [], calls = [];
    page.on('pageerror', e => errors.push(e.message));
    let fail = false, hold = false, release, queued;
    await page.exposeFunction('fixtureCall', async (endpoint, body) => {
      if (endpoint === 'utility-connection') return {visible:false};
      assert.equal(endpoint, 'staff-site-access'); calls.push(body);
      if (body.action === 'digital_twins') return {data:{version:1,rows:[
        {system_id:'site-a',display_name:'MIIGWETCH I'}, {system_id:'site-b',display_name:'MIIGWETCH X'},
        {system_id:'site-c',display_name:'MIIGWETCH I'}, {system_id:'site-d',display_name:'Other configured site'}
      ],total:4,hasMore:false}};
      if (body.action === 'health_model_overview') {
        const sites = ['site-a','site-b'].map(id => {
          const {name,date,source,inverters} = comparisonFixture(id);
          return {systemId:id,name,date,state:source.state,configuredInverters:2,inverters:inverters.filter(i=>i.xgb)};
        });
        sites.push({systemId:'site-d',name:'Other configured site',state:'no_scores',configuredInverters:2,inverters:[]});
        return {data:{sites}};
      }
      assert.equal(body.action, 'health_model_comparison');
      if (hold && body.input.systemId === 'site-a') { queued = true; await new Promise(r => release = r); }
      if (fail) throw Error('Source temporarily unavailable');
      const data = comparisonFixture(body.input.systemId, body.input.date || '2026-10-27');
      if (body.input.date === '2026-10-28') { data.source.scoredInverters = 0; data.source.missingInverters = 2; data.inverters.forEach(i => { i.conformal = null; i.xgb = null; }); }
      return { data };
    });
    await page.goto(`http://127.0.0.1:${server.address().port}/fixture`);
    const review = id => page.locator('[data-model-for="'+id+'"] [data-model-review]');
    await review('site-a').waitFor();
    assert.equal(await review('site-c').count(),0);
    assert.equal(await review('site-d').count(),1);
    assert.match(await page.locator('[data-model-for="site-d"]').textContent(),/No scores/);
    assert.match(await page.locator('[data-model-for="site-a"]').textContent(),/Conformal Unavailable.*XGBoost 1 flagged.*Delayed/s);
    assert.equal(calls.filter(c=>c.action==='health_model_comparison').length,0);
    assert.ok(await page.locator('[data-model-for="site-a"] .gcp-summary b').evaluateAll(nodes=>nodes.every(n=>n.getBoundingClientRect().right<=innerWidth)), 'Both model results fit the viewport');
    await page.screenshot({ path: `${artifacts}/sites-${width}.png` });
    await review('site-a').click();
    await page.getByRole('heading', { name: 'Digital Twin', exact: true }).waitFor();
    await page.locator('.model-inverters > summary').click();
    assert.match(await page.locator('.models-freshness').textContent(), /Delayed update/);
    assert.equal(await page.locator('.models-table tbody tr').count(), 2);
    assert.equal(await page.locator('.models-table img').count(), 0);
    assert.equal(await page.locator('body').evaluate(el => el.scrollWidth <= innerWidth), true);
    assert.equal(await page.locator('.models-table th:last-child').evaluate(el => getComputedStyle(el).position), 'static');
    if (width < 700) {
      const scroll = page.getByRole('region', { name: 'Daily inverter model comparison' });
      await scroll.evaluate(el => { el.scrollLeft = el.scrollWidth; });
      assert.ok(await scroll.evaluate(el => el.scrollLeft > 0));
      await scroll.evaluate(el => { el.scrollLeft = 0; });
    }
    await page.screenshot({ path: `${artifacts}/models-${width}.png`, fullPage: true });
    await page.getByLabel('Analysis day', { exact: true }).fill('2026-10-28');
    await page.waitForFunction(() => document.querySelector('.models-caption')?.textContent.includes('2026-10-28'));
    assert.equal(await page.locator('.models-table .model-badge').filter({ hasText: 'Not scored' }).count(), 4);
    await page.locator('.model-inverters > summary').click();
    await page.getByRole('button', { name: 'Latest published day' }).click();
    await page.waitForFunction(() => document.querySelector('[data-model-date]').value === '2026-10-27');
    fail = true; await page.getByRole('button', { name: 'Refresh comparison', exact: true }).click();
    await page.getByText('Source temporarily unavailable Use Refresh comparison to retry.', { exact: true }).waitFor();
    assert.equal(await page.locator('.models-table').count(), 0);
    fail = false; await page.getByRole('button', { name: 'Refresh comparison', exact: true }).click();
    await page.locator('.models-table').waitFor({state:'attached'});
    hold = true; await page.getByRole('button', { name: 'Refresh comparison', exact: true }).click();
    await page.waitForTimeout(30); assert.ok(queued);
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('[data-twin-review]').isVisible(),false);
    await review('site-b').click();
    await page.waitForFunction(() => document.querySelector('.models-caption')?.textContent.includes('MIIGWETCH X'));
    release(); await page.waitForTimeout(50);
    assert.match(await page.locator('.models-caption').textContent(), /MIIGWETCH X/);
    hold = false;
    assert.equal(calls.filter(c=>c.action==='health_model_overview').length,1);
    assert.ok(calls.every(c=>c.input.systemId!=='site-c'));
    await page.getByRole('button',{name:'Close model review'}).click();
    assert.ok(await review('site-b').evaluate(el=>el===document.activeElement));
    await page.evaluate(() => { document.documentElement.style.fontSize = '160%'; });
    assert.equal(await page.locator('body').evaluate(el => el.scrollWidth <= innerWidth), true);
    await page.evaluate(() => window.health.destroy()); assert.equal(await page.locator('#health').textContent(), '');
    assert.ok(calls.every(c => !['review_health', 'save_mapping'].includes(c.action))); assert.deepEqual(errors, []);
    await context.close(); console.log(`Daily models browser ${width}px passed`);
  }
} finally { await browser.close(); await new Promise(r => server.close(r)); }
