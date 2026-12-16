// فحص القارئ فعليًا: أول/وسط/آخر الصوت + إن عدد تاني مابيسرّبش عناوين العدد اللي قبله.
// الاستخدام: node /downloads/preflight_browser.js <base-url> <id1,id2,...> [probeId]
const puppeteer = require('/tmp/pw/node_modules/puppeteer-core');
const BASE = process.argv[2] || 'https://mfamns.github.io/mina-papers/';
const IDS = (process.argv[3] || '').split(',').filter(Boolean);
const PROBE = process.argv[4] || '';
(async () => {
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new',
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage();
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const errs = []; p.on('pageerror', e => errs.push(String(e)));
  await p.goto(BASE + 'index.html?x=' + Date.now(), { waitUntil: 'domcontentloaded', timeout: 40000 });
  await new Promise(r => setTimeout(r, 5000));
  const data = await p.evaluate(() => fetch('data.json?v=' + Date.now(), { cache: 'no-store' }).then(r => r.json()));
  const secName = id => (data.sections.find(s => s.id === id) || {}).name;
  const out = [];
  let firstTitles = null;
  for (const id of IDS) {
    const it = data.issues.find(i => i.id === id);
    if (!it) { out.push({ id, ok: false, problems: ['مش في data.json'] }); continue; }
    const o = Object.assign({}, it, { sectionName: secName(it.section), preferSync: true, t: 0, page: 0 });
    await p.evaluate(o => window.MinaSync.open(o), o);
    await new Promise(r => setTimeout(r, 11000));
    const info = await p.evaluate(() => ({ dur: (window.MinaSync.getAudio() || {}).duration, pages: window.MinaSync.debug().pages }));
    const sd = await p.evaluate(s => fetch('sync/' + s + '.json?v=' + Date.now()).then(r => r.json()).catch(() => null), it.sync || '');
    const starts = sd ? sd.pages.filter(x => x.blocks && x.blocks.length).map(x => x.blocks[0].words[0].t0) : [];
    const expPage = t => starts.reduce((acc, s2, i) => (t >= s2 ? i + 1 : acc), 1);
    await p.evaluate(() => { const a = window.MinaSync.getAudio(); if (a) { a.muted = true; a.play().catch(() => {}); } });
    const probes = [5, Math.round((info.dur || 60) / 2), Math.max(10, Math.round((info.dur || 60) - 10))];
    const problems = [];
    for (const t of probes) {
      await p.evaluate(t => { const a = window.MinaSync.getAudio(); if (a) a.currentTime = t; }, t);
      await new Promise(r => setTimeout(r, 2600));
      const st = await p.evaluate(() => ({ page: window.MinaSync.debug().curPage, hl: !!document.querySelector('#rPage .w.cur'), time: (document.getElementById('rTime') || {}).textContent }));
      if (!st.hl) problems.push('مفيش تظليل عند ' + t + 'ث');
      if (starts.length && st.page !== expPage(t)) problems.push('صفحة النص ' + st.page + ' مش المتوقعة ' + expPage(t) + ' عند ' + t + 'ث');
    }
    // وضع PDF: نحدد الوقت الأول وبعدين نحوّل الوضع، عشان القراءة تبقى مستقرة
    await p.evaluate(t => { const a = window.MinaSync.getAudio(); if (a) a.currentTime = t; }, probes[1]);
    await new Promise(r => setTimeout(r, 2500));
    await p.evaluate(() => document.getElementById('rMode').click());
    await new Promise(r => setTimeout(r, 9000));
    await p.evaluate(t => { const a = window.MinaSync.getAudio(); if (a) a.currentTime = t; }, probes[1]);
    await new Promise(r => setTimeout(r, 7000));
    const pdf = await p.evaluate(() => { const h = document.querySelector('#rPdf .rhl'); return { page: window.MinaSync.debug().pdfPage, box: !!(h && !h.hidden), t: Math.round(window.MinaSync.getAudio().currentTime) }; });
    if (!pdf.box) problems.push('مفيش صندوق تظليل على صفحة الـPDF');
    if (starts.length && pdf.page !== expPage(pdf.t)) problems.push('صفحة الـPDF ' + pdf.page + ' مش المتوقعة ' + expPage(pdf.t));
    const chips = await p.evaluate(() => [...document.querySelectorAll('#rSecs .rchip')].map(c => c.textContent.slice(0, 40)));
    if (firstTitles === null) firstTitles = chips;
    else if (chips.length && firstTitles.length && chips.join('|') === firstTitles.join('|')) problems.push('نفس شرائح العدد اللي قبله — تسريب');
    out.push({ id, ok: problems.length === 0, pages: info.pages, pdfPage: pdf.page, problems });
  }
  if (PROBE) {
    const it = data.issues.find(i => i.id === PROBE);
    if (it) {
      const o = Object.assign({}, it, { sectionName: secName(it.section), preferSync: true, t: 0, page: 0 });
      await p.evaluate(o => window.MinaSync.open(o), o);
      await new Promise(r => setTimeout(r, 9000));
      const leak = await p.evaluate(() => ({
        chips: [...document.querySelectorAll('#rSecs .rchip')].map(c => c.textContent.slice(0, 30)),
        jump: (() => { const j = document.getElementById('rJumpBar'); return j ? !j.hidden : null; })(),
        opts: (() => { const j = document.getElementById('rJump'); return j ? [...j.options].map(o => o.text.slice(0, 30)) : []; })()
      }));
      out.push({ id: PROBE, probe: true, leak });
    }
  }
  console.log(JSON.stringify({ results: out, errors: errs.slice(0, 3) }, null, 1));
  await b.close();
})();
