/* بيطلّع نص كل صفحة من PDF عن طريق pdf.js — الأساس اللي tools/pdfwordmap.py بيشتغل عليه.
   الاستخدام: node tools/dumpglyphs.js <file.pdf> <out.json>   (لازم سيرفر محلي على 8099 في فولدر الموقع) */
const puppeteer = require('/tmp/pw/node_modules/puppeteer-core');
const file = process.argv[2], out = process.argv[3];
(async () => {
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const p = await b.newPage();
  await p.goto('http://localhost:8099/robots.txt', { waitUntil: 'domcontentloaded' });
  await p.addScriptTag({ url: 'http://localhost:8099/pdf.min.js' });
  const res = await p.evaluate(async (file) => {
    pdfjsLib.GlobalWorkerOptions.workerSrc = 'http://localhost:8099/pdf.worker.min.js';
    const doc = await pdfjsLib.getDocument('http://localhost:8099/' + file).promise;
    const out = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const pg = await doc.getPage(n);
      const vp = pg.getViewport({ scale: 1 });
      const tc = await pg.getTextContent();
      out.push({ n, W: vp.width, H: vp.height, items: tc.items.filter(i => i.str && i.str.length)
        .map(i => ({ s: i.str, x: +i.transform[4].toFixed(1), y: +i.transform[5].toFixed(1), w: +i.width.toFixed(1), h: +i.height.toFixed(1), a: +Math.abs(i.transform[0]).toFixed(1) })) });
    }
    return out;
  }, file);
  require('fs').writeFileSync(out, JSON.stringify(res));
  console.log('pages', res.length, 'items', res.reduce((a, p) => a + p.items.length, 0));
  await b.close();
})();
