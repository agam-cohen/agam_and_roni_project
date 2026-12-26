// Render time per view at 1x and 10x data: node tools/bench.js http://localhost:8766/
const puppeteer = require(process.env.PUPPETEER || 'puppeteer');
(async () => {
  const base = process.argv[2] || 'http://localhost:8766/';
  const b = await puppeteer.launch({args: ['--no-sandbox']});
  for (const q of ['', '?scale=10']) {
    const p = await b.newPage(); await p.setViewport({width: 1360, height: 900});
    const t0 = Date.now(); await p.goto(base + q, {waitUntil: 'networkidle0', timeout: 180000}); await p.waitForFunction('window.__ready');
    const load = Date.now() - t0; const res = {};
    for (const tab of ['airlines', 'snowball', 'when']) { const xs = [];
      for (let k = 0; k < 5; k++) { await p.evaluate(t => window.__set({tab: t}), tab); xs.push(await p.evaluate(() => +document.querySelector('#perf').textContent.match(/(\d+) ms/)[1])); }
      xs.sort((a, c) => a - c); res[tab] = xs[2]; }
    const mem = await p.evaluate(() => performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1e6) : null);
    console.log(JSON.stringify({scale: q || '1x', load_ms: load, median_render_ms: res, js_heap_MB: mem, rows: await p.evaluate(() => document.querySelector('#perf').textContent.split(' agg')[0])}));
    await p.close(); }
  await b.close();
})();
