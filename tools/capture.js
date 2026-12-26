// Captures report figures from the running site: node tools/capture.js http://localhost:8766/
// For every figure: set the view state, screenshot one card, record target boxes for annotation.
const puppeteer = require(process.env.PUPPETEER || 'puppeteer');
const fs = require('fs');
const spec = JSON.parse(fs.readFileSync(__dirname + '/../docs/img/figures.json', 'utf8'));
(async () => {
  const base = process.argv[2] || 'http://localhost:8766/';
  const b = await puppeteer.launch({args: ['--no-sandbox']});
  const out = {};
  for (const f of spec) {
    const p = await b.newPage(); await p.setViewport({width: f.w || 1360, height: 1000, deviceScaleFactor: 2});
    await p.goto(base + (f.query || ''), {waitUntil: 'networkidle0', timeout: 180000});
    await p.waitForFunction('window.__ready', {timeout: 180000});
    await p.addStyleTag({content: 'header,.fbar{position:static!important}'});
    await p.evaluate(o => window.__set(o), f.state);
    await new Promise(r => setTimeout(r, 700));
    if (f.hover) { const el = await p.$(f.hover); if (el) { await el.hover(); await new Promise(r => setTimeout(r, 300)); } }
    const card = f.card === 'page' ? null : await p.$(f.card);
    const box = card ? await card.boundingBox() : {x: 0, y: 0, width: f.w || 1360, height: f.h || 1000};
    const targets = await p.evaluate((sels, bx) => sels.map(t => {
      const el = document.querySelector(t.sel); if (!el) return null; const r = el.getBoundingClientRect();
      return {...t, x: r.x + scrollX - bx.x, y: r.y + scrollY - bx.y, w: r.width, h: r.height}; }), f.targets || [], box);
    if (card) await card.screenshot({path: `docs/img/raw/${f.id}.png`}); else await p.screenshot({path: `docs/img/raw/${f.id}.png`, clip: box});
    out[f.id] = {targets, scale: 2, perf: await p.evaluate(() => document.querySelector('#perf').textContent)};
    await p.close(); console.log('captured', f.id);
  }
  fs.writeFileSync('docs/img/raw/targets.json', JSON.stringify(out, null, 1));
  await b.close();
})();
