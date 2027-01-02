// Render time per view at 1x and 10x data: node tools/bench.js http://localhost:8766/
const puppeteer = require(process.env.PUPPETEER || 'puppeteer');
(async () => {
  const base = process.argv[2] || 'http://localhost:8766/';
  const b = await puppeteer.launch({args: ['--no-sandbox']});
  for (const q of ['', '?scale=10']) {
    const p = await b.newPage(); await p.setViewport({width: 1360, height: 900});
    const t0 = Date.now(); await p.goto(base + q, {waitUntil: 'networkidle0', timeout: 180000}); await p.waitForFunction('window.__ready');
    const load = Date.now() - t0; const res = {};
    // whole year = every row is read (worst case); a two-week window reads only those days
    const cases = {airlines: {tab: 'airlines'}, snowball: {tab: 'snowball'}, when: {tab: 'when'}, trip: {tab: 'trip'},
      'airlines, 2-week window': {tab: 'airlines', d0: 228, d1: 241}, 'snowball, 2-week window': {tab: 'snowball', d0: 228, d1: 241}};
    for (const [name, st] of Object.entries(cases)) { const xs = [];
      for (let k = 0; k < 5; k++) { await p.evaluate(s => window.__set(s), st); xs.push(await p.evaluate(() => +document.querySelector('#perf').textContent.match(/(\d+) ms/)[1])); }
      xs.sort((a, c) => a - c); res[name] = xs[2]; }
    const mem = await p.evaluate(() => performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1e6) : null);
    console.log(JSON.stringify({scale: q || '1x', load_ms: load, median_render_ms: res, js_heap_MB: mem, rows: await p.evaluate(() => document.querySelector('#perf').textContent.split(' agg')[0])}));
    await p.close(); }
  await b.close();
})();
