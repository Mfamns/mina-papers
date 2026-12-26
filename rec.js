/* rec.js — تسجيل فيديو للعدد (PDF + الصوت) وحفظه جوه التطبيق */
(function () {
  'use strict';
  var DB = 'minavid', STORE = 'videos', VKEY = 'minavid-lib';

  /* ---------- IndexedDB ---------- */
  function idb() {
    return new Promise(function (res, rej) {
      var r = indexedDB.open(DB, 2);
      r.onupgradeneeded = function () {
        var d = r.result;
        if (!d.objectStoreNames.contains(STORE)) d.createObjectStore(STORE, { keyPath: 'id' });
        if (!d.objectStoreNames.contains('chunks')) d.createObjectStore('chunks', { keyPath: 'k' });
      };
      r.onsuccess = function () { res(r.result); };
      r.onerror = function () { rej(r.error); };
    });
  }
  function dbPut(rec) {
    return idb().then(function (d) {
      return new Promise(function (res, rej) {
        var t = d.transaction(STORE, 'readwrite');
        t.objectStore(STORE).put(rec);
        t.oncomplete = function () { res(rec); };
        t.onerror = function () { rej(t.error); };
      });
    });
  }
  function dbAll() {
    return idb().then(function (d) {
      return new Promise(function (res, rej) {
        var t = d.transaction(STORE, 'readonly'), out = [];
        var c = t.objectStore(STORE).openCursor();
        c.onsuccess = function (e) {
          var cur = e.target.result;
          if (cur) { out.push(cur.value); cur.continue(); } else res(out);
        };
        c.onerror = function () { rej(c.error); };
      });
    });
  }
  function dbDel(id) {
    return idb().then(function (d) {
      return new Promise(function (res) {
        var t = d.transaction(STORE, 'readwrite');
        t.objectStore(STORE).delete(id);
        t.oncomplete = function () { res(true); };
      });
    });
  }

  /* ---------- أجزاء التسجيل بتتكتب على القرص أول بأول (ذاكرة ثابتة) ---------- */
  var CH = 'chunks';
  function chunkPut(rid, seq, blob) {
    return idb().then(function (d) {
      return new Promise(function (res) {
        var t = d.transaction(CH, 'readwrite');
        t.objectStore(CH).put({ k: rid + '|' + String(seq).padStart(6, '0'), rid: rid, seq: seq, blob: blob });
        t.oncomplete = function () { res(true); };
        t.onerror = function () { res(false); };
      });
    }).catch(function () { return false; });
  }
  function chunkAll(rid) {
    return idb().then(function (d) {
      return new Promise(function (res) {
        var t = d.transaction(CH, 'readonly'), rows = [];
        var c = t.objectStore(CH).openCursor(IDBKeyRange.bound(rid + '|000000', rid + '|999999'));
        c.onsuccess = function (e) {
          var cur = e.target.result;
          if (cur) { rows.push(cur.value); cur.continue(); } else {
            rows.sort(function (a, b) { return a.seq - b.seq; });
            res(rows.map(function (x) { return x.blob; }));
          }
        };
        c.onerror = function () { res([]); };
      });
    }).catch(function () { return []; });
  }
  function chunkClear(rid) {
    return idb().then(function (d) {
      return new Promise(function (res) {
        var t = d.transaction(CH, 'readwrite'), st = t.objectStore(CH);
        var c = st.openCursor(IDBKeyRange.bound(rid + '|000000', rid + '|999999'));
        c.onsuccess = function (e) {
          var cur = e.target.result;
          if (cur) { cur.delete(); cur.continue(); } else res(true);
        };
        c.onerror = function () { res(false); };
      });
    }).catch(function () { return false; });
  }

  /* ---------- أدوات ---------- */
  function ar(n) { return String(n).replace(/[0-9]/g, function (d) { return '٠١٢٣٤٥٦٧٨٩'[+d]; }); }
  function tstr(s) {
    s = Math.max(0, Math.floor(s || 0));
    var m = Math.floor(s / 60), ss = s % 60;
    return ar(m) + ':' + (ss < 10 ? '٠' : '') + ar(ss);
  }
  function wstr(s) {
    s = Math.max(0, Math.floor(s || 0));
    var m = Math.floor(s / 60), ss = s % 60;
    return m + ':' + (ss < 10 ? '0' : '') + ss;
  }
  function parseT(v) {
    v = String(v == null ? '' : v).trim().replace(/[\u0660-\u0669]/g, function (c) { return '\u0660\u0661\u0662\u0663\u0664\u0665\u0666\u0667\u0668\u0669'.indexOf(c); });
    if (!v) return null;
    var p = v.split(':'); if (p.length > 3) return null;
    var n = [], i;
    for (i = 0; i < p.length; i++) { p[i] = p[i].trim(); if (!/^\d+$/.test(p[i])) return null; n.push(parseInt(p[i], 10)); }
    if (n.length === 1) return n[0];
    if (n.length === 2) return n[0] * 60 + n[1];
    return n[0] * 3600 + n[1] * 60 + n[2];
  }
  function ensureCSS() {
    if (document.getElementById('vidCss2')) return;
    var st = document.createElement('style'); st.id = 'vidCss2';
    st.textContent = '.vidstopbig{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(16px + env(safe-area-inset-bottom));z-index:99999;background:#8a0f16;color:#fff;border:0;border-radius:18px;padding:18px 20px;font:700 20px/1.2 system-ui,"Segoe UI",Tahoma,sans-serif;box-shadow:0 10px 28px rgba(0,0,0,.5);width:calc(100% - 32px);max-width:440px}' +
      '.tinput{font:700 20px/1 system-ui,"Segoe UI",Tahoma,sans-serif;padding:14px 12px;border-radius:12px;border:2px solid #8a0f16;width:120px;text-align:center;background:#fff;color:#111;box-sizing:border-box}';
    document.head.appendChild(st);
  }
  function showStop() {
    ensureCSS();
    var b = document.getElementById('vidStopBig');
    if (!b) {
      b = el('button', 'vidstopbig'); b.id = 'vidStopBig'; b.type = 'button';
      b.addEventListener('click', function () { stop(); toast('بيوقف التسجيل — الفيديو بيتجهز في الخلفية'); });
      document.body.appendChild(b);
    }
    b.hidden = false;
    var totalSec = ((t1 - t0) * 1000 + INTRO_MS) / 1000;
    var upd = function () {
      if (!started) { b.hidden = true; return; }
      var doneSec = (Date.now() - startedAt) / 1000;
      var pct = Math.max(0, Math.min(100, Math.round(doneSec / totalSec * 100)));
      var left = Math.max(0, Math.round(totalSec - doneSec));
      b.textContent = '\u25A0 إيقاف التسجيل — ' + pct + '% · فاضل ' + tstr(left);
    };
    upd();
    var iv = setInterval(function () { if (!started) { clearInterval(iv); b.hidden = true; } else upd(); }, 500);
  }
  function el(tag, cls, html) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    return e;
  }
  function supported() {
    return !!(window.MediaRecorder && window.HTMLCanvasElement &&
      HTMLCanvasElement.prototype.captureStream && window.MediaStream);
  }
  function pickMime() {
    /* mp4 الأول عشان واتساب يقبله — وبعده webm */
    var list = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4;codecs=avc1', 'video/mp4',
                'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
    for (var i = 0; i < list.length; i++) {
      try { if (MediaRecorder.isTypeSupported(list[i])) return list[i]; } catch (e) {}
    }
    return '';
  }
  function extOf(mime) { return /mp4/i.test(mime || '') ? '.mp4' : '.webm'; }

  /* ---------- الحالة ---------- */
  var rec = null, chunks = [], stream = null, raf = 0, ctxA = null, startedAt = 0;
  var recId = '', chunkSeq = 0, chunkBytes = 0, capWarned = false;
  var canvas = null, cx = null, pdf = null, pdfUrl = '', pagesN = 0, curP = 0, pageImg = null;
  var issueInfo = null, audioEl = null, srcNode = null, destNode = null, t0 = 0, t1 = 0, started = false;

  /* ---------- الرسم ---------- */
  var W = 720, H = 1280;
  var INTRO_MS = 7000;                 /* مقدمة ٧ ثواني (قرار مينا ٢٥ ديسمبر) — الأصل كامل زي العيّنة */
  try {                                /* طول المقدمة قابل للتغيير: 0 = بدون مقدمة، 2، 7 */
    var _im = localStorage.getItem('mina-video-intro');
    if (_im !== null && _im !== '') INTRO_MS = Math.max(0, Math.min(7000, parseInt(_im, 10) || 0));  /* 0/2/7 */
  } catch (e) {}
  var MAX_SEC = 3600;                  /* سقف أمان: ساعة كاملة — بعدها بنوقف لوحدنا */
  try { var _mx = localStorage.getItem('mina-video-max'); if (_mx) MAX_SEC = Math.max(600, parseInt(_mx, 10) || 3600); } catch (e) {}
  var introVid = null, introUntil = 0;
  var contentBegin = null, recStartAt = 0, audioStartAt = 0, skewMs = 0;   /* ساعة واحدة للصورة والصوت */
  var stoppedAt = 0;
  var logoVid = null;                      /* المكعب المتحرك — شعار القناة في الركن */
  var logoImg = null;
  var lastStats = null;
  var logoFrames = [], logoFps = 8, logoCapTimer = null, contentStart = 0, logoWatch = null;
  try { logoImg = new Image(); logoImg.src = 'cube-poster.jpg'; } catch (e) { logoImg = null; }
  function rr(x, y, w, h, r) {
    cx.beginPath();
    cx.moveTo(x + r, y);
    cx.arcTo(x + w, y, x + w, y + h, r);
    cx.arcTo(x + w, y + h, x, y + h, r);
    cx.arcTo(x, y + h, x, y, r);
    cx.arcTo(x, y, x + w, y, r);
    cx.closePath();
  }
  /* تقفيل فريمات الشعار من الأصل بالـseek — مش معتمد على التشغيل التلقائي،
     فالشعار بيلف مضمون حتى لو المتصفح رفض autoplay أو وقّف الفيديو. */
  function startLogoCapture() {
    logoFrames = [];
    if (logoCapTimer) { clearInterval(logoCapTimer); logoCapTimer = null; }
    var v = introVid;
    if (!v) return;
    var dur = 0, N = 0, i = 0;
    function step() {
      if (i >= N) return;
      var t = Math.min(Math.max(0, dur - 0.04), i / N * dur);
      v.currentTime = t;
      var done = function () {
        try {
          var cc = document.createElement('canvas'); cc.width = 104; cc.height = 104;
          cc.getContext('2d').drawImage(v, 0, 0, 104, 104);
          logoFrames.push(cc);
        } catch (e) {}
        i++;
        step();
      };
      v.addEventListener('seeked', done, { once: true });
      setTimeout(function () { /* لو مفيش seeked لأي سبب نكمّل */ }, 400);
    }
    function begin() {
      dur = v.duration || 7;
      N = Math.max(16, Math.min(80, Math.round(dur * 8)));
      step();
    }
    if (v.readyState >= 1 && v.duration) begin();
    else v.addEventListener('loadedmetadata', begin, { once: true });
  }
  function stopLogoCapture() {
    if (logoCapTimer) { clearInterval(logoCapTimer); logoCapTimer = null; }
  }
  function drawIntro() {
    cx.fillStyle = '#140309'; cx.fillRect(0, 0, W, H);
    var src = null;
    if (introVid && introVid.readyState >= 2 && !introVid.paused) src = introVid;
    else if (logoFrames.length) {
      var el2 = (Date.now() - startedAt) / 1000;
      src = logoFrames[Math.min(logoFrames.length - 1, Math.floor(el2 / 7 * logoFrames.length))];
    } else if (introVid && introVid.readyState >= 2) src = introVid;
    if (!src) return;
    var vw = src.videoWidth || src.width || 600, vh = src.videoHeight || src.height || 600;
    var k = Math.min((W - 60) / vw, (H - 260) / vh);
    var w = vw * k, h = vh * k;
    cx.drawImage(src, (W - w) / 2, (H - h) / 2 - 40, w, h);
    cx.textAlign = 'center'; cx.direction = 'rtl';
    cx.fillStyle = '#E6C57E'; cx.font = 'bold 46px Cairo, sans-serif';
    cx.fillText('جرايد مينا', W / 2, H - 150);
    cx.fillStyle = '#D9BE9F'; cx.font = '26px Cairo, sans-serif';
    cx.fillText(issueInfo ? (issueInfo.sectionName || '') : '', W / 2, H - 104);
  }
  function drawLogo() {
    var lw = 104, lh = 104, lx = W - lw - 22, ly = 18;
    var src = null;
    /* الأولوية للفريمات اللي اتقفلت من الأصل وهو شغال — مضمونة الحركة على الموبايل */
    if (logoFrames.length) {
      var t = Math.max(0, (Date.now() - contentStart) / 1000);
      src = logoFrames[Math.floor(t * logoFps) % logoFrames.length];
    } else if (logoVid && logoVid.readyState >= 2) src = logoVid;
    else if (logoImg && logoImg.complete && logoImg.naturalWidth) src = logoImg;
    if (!src) return;
    cx.save(); rr(lx, ly, lw, lh, 20); cx.clip();
    cx.drawImage(src, lx, ly, lw, lh); cx.restore();
    cx.strokeStyle = 'rgba(230,197,126,.75)'; cx.lineWidth = 3;
    rr(lx, ly, lw, lh, 20); cx.stroke();
  }
  function drawFrame() {
    if (!cx) return;
    /* لحظة واحدة: الصفحة الأولى والصوت يبدأوا مع بعض */
    if (contentBegin && introUntil && Date.now() >= introUntil) { var cb = contentBegin; contentBegin = null; cb(); }
    if (introUntil && Date.now() < introUntil && introVid && introVid.readyState >= 2) { drawIntro(); return; }
    var ct = audioEl ? audioEl.currentTime : 0;
    var p = 1;
    if (t1 > t0) p = Math.min(1, Math.max(0, (ct - t0) / (t1 - t0)));
    /* خلفية */
    var g = cx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#2A0711'); g.addColorStop(1, '#1B040B');
    cx.fillStyle = g; cx.fillRect(0, 0, W, H);
    /* هيدر */
    cx.fillStyle = '#E6C57E';
    cx.fillRect(W / 2 - 8, 34, 16, 46); cx.fillRect(W / 2 - 26, 52, 52, 12); /* صليب */
    cx.textAlign = 'center'; cx.direction = 'rtl';
    cx.fillStyle = '#FBF1DF'; cx.font = 'bold 34px Cairo, sans-serif';
    cx.fillText(issueInfo ? issueInfo.title || '' : '', W / 2, 132);
    cx.fillStyle = '#D9BE9F'; cx.font = '24px Cairo, sans-serif';
    cx.fillText(issueInfo ? issueInfo.sectionName || '' : '', W / 2, 170);
    /* الصفحة */
    var top = 200, bottom = H - 130;
    if (pageImg) {
      var maxW = W - 48, maxH = bottom - top;
      var k = Math.min(maxW / pageImg.width, maxH / pageImg.height);
      var w = pageImg.width * k, h = pageImg.height * k;
      cx.fillStyle = 'rgba(0,0,0,.25)';
      cx.fillRect((W - w) / 2 + 6, top + 6, w, h);
      cx.drawImage(pageImg, (W - w) / 2, top, w, h);
    }
    /* فوتر */
    cx.fillStyle = 'rgba(230,197,126,.18)'; cx.fillRect(48, H - 96, W - 96, 8);
    cx.fillStyle = '#E6C57E'; cx.fillRect(48, H - 96, (W - 96) * p, 8);
    cx.fillStyle = '#F3E6D0'; cx.font = '26px Cairo, sans-serif'; cx.textAlign = 'center';
    cx.fillText('صفحة ' + ar(curP || 1) + ' من ' + ar(pagesN || 1) + '   ·   ' + tstr(ct), W / 2, H - 44);
    drawLogo();
  }
  function loop() {
    drawFrame();
    if (started) raf = requestAnimationFrame(loop);
  }
  function renderPage(n) {
    if (!pdf || !n) return Promise.resolve();
    if (n === curP && pageImg) return Promise.resolve();
    return pdf.getPage(n).then(function (pg) {
      var scale = 2.2;
      var vp = pg.getViewport({ scale: scale });
      var c = document.createElement('canvas');
      c.width = Math.round(vp.width); c.height = Math.round(vp.height);
      return pg.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise.then(function () {
        pageImg = c; curP = n;
      });
    }).catch(function () {});
  }

  /* ---------- التسجيل ---------- */
  function start(opts) {
    if (started) return Promise.resolve(false);
    if (!supported()) return Promise.resolve('nosupport');
    var info = (window.MinaSync && MinaSync.getIssue) ? MinaSync.getIssue() : null;
    if (!info) return Promise.resolve('noissue');
    issueInfo = { id: info.id || '', title: info.title || info.label || '', sectionName: info.sectionName || '', pdf: info.pdf || '' };
    audioEl = (window.MinaSync && MinaSync.getAudio) ? MinaSync.getAudio() : null;
    if (!audioEl) return Promise.resolve('noaudio');
    var mime = pickMime();
    if (!mime) return Promise.resolve('nomime');
    t0 = opts && opts.from != null ? opts.from : audioEl.currentTime;
    t1 = opts && opts.to != null ? opts.to : (audioEl.duration || t0 + 60);
    if (t1 <= t0) t1 = t0 + 60;

    canvas = el('canvas'); canvas.width = W; canvas.height = H;
    cx = canvas.getContext('2d');
    pagesN = (window.MinaSync.debug().pages || window.MinaSync.debug().issuePages || 1);
    pageImg = null; curP = 0;

    pdfUrl = issueInfo.pdf;
    var ready = pdfUrl && window.pdfjsLib
      ? window.pdfjsLib.getDocument(pdfUrl).promise.then(function (d) { pdf = d; pagesN = d.numPages; })
      : Promise.resolve();

    return ready.then(function () {
      return renderPage(1);
    }).then(function () {
      try {
        ctxA = ctxA || new (window.AudioContext || window.webkitAudioContext)();
        if (ctxA.state === 'suspended') ctxA.resume();
        if (!srcNode) {
          srcNode = ctxA.createMediaElementSource(audioEl);
          srcNode.connect(ctxA.destination);          /* يسمع الصوت */
        }
        destNode = ctxA.createMediaStreamDestination();
        /* الصوت مايدخلش مسار التسجيل غير في لحظة ظهور الصفحة الأولى */
      } catch (e) { /* لو الصوت متوصل قبل كده */ }
      var vs = canvas.captureStream(25);
      stream = new MediaStream();
      vs.getVideoTracks().forEach(function (t) { stream.addTrack(t); });
      if (destNode) destNode.stream.getAudioTracks().forEach(function (t) { stream.addTrack(t); });
      try {
        rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 2500000, audioBitsPerSecond: 128000 });
      } catch (e) { rec = new MediaRecorder(stream); }
      chunks = [];
      recId = 'rec-' + Date.now();
      chunkSeq = 0; chunkBytes = 0;
      rec.ondataavailable = function (e) {
        if (!e.data || !e.data.size) return;
        chunkBytes += e.data.size;
        chunkPut(recId, chunkSeq++, e.data);
      };
      rec.onstop = function () { finish(mime); };
      /* مقدمة المكعب المتحرك: التسجيل يبدأ بيها، والصوت يبدأ بعدها */
      if (!introVid) {
        introVid = document.createElement('video');
        introVid.src = 'cube-splash.mp4';   /* الأصل المعتمد كامل — مفيش قص */
        introVid.muted = true; introVid.loop = true; introVid.preload = 'auto';
        introVid.setAttribute('playsinline', ''); introVid.setAttribute('muted', '');
        /* لازم يكون في الصفحة، وإلا كروم بيوقف decoding الفيديو المخفي */
        introVid.style.cssText = 'position:fixed;left:0;bottom:0;width:2px;height:2px;opacity:.01;pointer-events:none;z-index:-1';
        document.body.appendChild(introVid);
      }
      if (!logoVid) {
        logoVid = document.createElement('video');
        logoVid.src = 'cube-splash.mp4';    /* نفس الأصل المعتمد في الركن، بحجم عرض أصغر */
        logoVid.muted = true; logoVid.loop = true; logoVid.preload = 'auto';
        logoVid.setAttribute('playsinline', ''); logoVid.setAttribute('muted', '');
        logoVid.style.cssText = 'position:fixed;right:0;bottom:0;width:2px;height:2px;opacity:.01;pointer-events:none;z-index:-1';
        document.body.appendChild(logoVid);
      }
      contentStart = Date.now() + INTRO_MS;
      try { audioEl.pause(); audioEl.currentTime = t0; } catch (e) {}   /* الصوت واقف على أول الكلام قبل التسجيل */
      startLogoCapture();
      try { var lp = logoVid.play(); if (lp && lp.catch) lp.catch(function () {}); } catch (e) {}
      /* حارس: لو المتصفح وقّف الفيديو، نرجّعه يشتغل */
      if (logoWatch) clearInterval(logoWatch);
      logoWatch = setInterval(function () {
        if (!started) { clearInterval(logoWatch); logoWatch = null; return; }
        try {
          if (logoVid && logoVid.paused) { var p2 = logoVid.play(); if (p2 && p2.catch) p2.catch(function () {}); }
          if (introUntil && Date.now() < introUntil && introVid && introVid.paused) { var p3 = introVid.play(); if (p3 && p3.catch) p3.catch(function () {}); }
        } catch (e) {}
      }, 700);
      try { introVid.currentTime = 0; var ip = introVid.play(); if (ip && ip.catch) ip.catch(function () {}); } catch (e) {}
      introUntil = INTRO_MS > 0 ? Date.now() + INTRO_MS : 0;
      contentBegin = function () {
        if (!started) return;
        contentStart = Date.now();
        audioStartAt = contentStart;
        try { audioEl.currentTime = t0; } catch (e) {}
        try { if (destNode && srcNode) srcNode.connect(destNode); } catch (e) {}
        try { var pp = audioEl.play(); if (pp && pp.catch) pp.catch(function () {}); } catch (e) {}
        skewMs = audioStartAt - (recStartAt + INTRO_MS);
      };
      started = true; startedAt = Date.now();
      rec.start(5000);   /* كل ٥ ثواني جزء بيتكتب على القرص — الرام ما بتكبرش */
      recStartAt = Date.now();
      if (INTRO_MS <= 0) { var cb0 = contentBegin; contentBegin = null; cb0(); }
      showStop();
      loop();
      /* قلب الصفحات مع الصوت */
      var tick = setInterval(function () {
        if (!started) { clearInterval(tick); return; }
        /* سقف المدة: تحذير قبل الآخر بـ٥ دقايق، وإيقاف تلقائي عند السقف */
        var ranSec = (Date.now() - startedAt) / 1000;
        if (ranSec > MAX_SEC - 300 && !capWarned) {
          capWarned = true;
          toast('فاضل ٥ دقايق على سقف التسجيل (' + tstr(MAX_SEC) + ') — هيتوقف لوحده');
        }
        if (ranSec >= MAX_SEC) {
          toast('وصلنا سقف التسجيل — بيتجمّع دلوقتي');
          stop();
          return;
        }
        var ct = audioEl.currentTime;
        var pg = null;
        try { pg = (window.MinaSync.probe(ct) || {}).pdfPage; } catch (e) {}
        if (pg && pg !== curP) renderPage(pg);
        if (ct >= t1 - 0.15) stop();
      }, 100);
      return true;
    });
  }

  function stop() {
    if (!started || !rec) return false;
    started = false;
    contentBegin = null;
    stoppedAt = Date.now();
    stopLogoCapture();
    if (logoWatch) { clearInterval(logoWatch); logoWatch = null; }
    try { if (logoVid) logoVid.pause(); } catch (e) {}
    try { if (introVid) introVid.pause(); } catch (e) {}
    try { audioEl.pause(); } catch (e) {}
    try { rec.stop(); } catch (e) {}
    if (raf) cancelAnimationFrame(raf);
    return true;
  }


  /* ---------- كتابة المدة جوه ملف webm (MediaRecorder بيسيبه من غير Duration) ---------- */
  function vintSize(b, i) {
    for (var n = 1; n <= 8; n++) { if (b[i] & (0x80 >> (n - 1))) return n; }
    return 8;
  }
  function readVint(b, i) {
    var n = vintSize(b, i), v = b[i] & (0xff >> n);
    for (var k = 1; k < n; k++) v = v * 256 + b[i + k];
    return { val: v, len: n, unknown: v === Math.pow(2, 7 * n) - 1 };
  }
  function writeVint(b, i, val, len) {
    var v = val;
    for (var k = len - 1; k >= 0; k--) { b[i + k] = v & 0xff; v = Math.floor(v / 256); }
    b[i] |= 0x80 >> (len - 1);
  }
  function fixWebmDuration(blob, durationMs) {
    return blob.arrayBuffer().then(function (ab) {
      var b = new Uint8Array(ab), i, segAt = -1, segSizeLen = 0, segSizePos = 0, segSize = -1;
      /* Segment */
      for (i = 0; i + 4 < b.length; i++) {
        if (b[i] === 0x18 && b[i + 1] === 0x53 && b[i + 2] === 0x80 && b[i + 3] === 0x67) { segAt = i; break; }
      }
      if (segAt < 0) return blob;
      segSizePos = segAt + 4;
      var sv = readVint(b, segSizePos);
      segSizeLen = sv.len; if (!sv.unknown) segSize = sv.val;
      /* Info */
      var infoAt = -1;
      for (i = segSizePos + segSizeLen; i + 4 < b.length; i++) {
        if (b[i] === 0x15 && b[i + 1] === 0x49 && b[i + 2] === 0xA9 && b[i + 3] === 0x66) { infoAt = i; break; }
        if (b[i] === 0x1F && b[i + 1] === 0x43 && b[i + 2] === 0xB6 && b[i + 3] === 0x75) break; /* Cluster: مفيش Info */
      }
      if (infoAt < 0) return blob;
      var infoSizePos = infoAt + 4, iv = readVint(b, infoSizePos), infoStart = infoSizePos + iv.len;
      var durAt = -1;
      for (i = infoStart; i + 2 < infoStart + iv.val; i++) {
        if (b[i] === 0x44 && b[i + 1] === 0x89) { durAt = i; break; }
      }
      var out;
      if (durAt >= 0) {
        out = new Uint8Array(b); /* Duration موجود: نكتب القيمة بس */
        var dv = new DataView(out.buffer);
        dv.setFloat64(durAt + 3, durationMs, false);
      } else {
        var ins = new Uint8Array(11);
        ins[0] = 0x44; ins[1] = 0x89; ins[2] = 0x88;
        new DataView(ins.buffer).setFloat64(3, durationMs, false);
        out = new Uint8Array(b.length + 11);
        out.set(b.subarray(0, infoStart), 0);
        out.set(ins, infoStart);
        out.set(b.subarray(infoStart), infoStart + 11);
        var newInfoSize = iv.val + 11;
        if (newInfoSize >= Math.pow(2, 7 * iv.len) - 1) return blob;
        writeVint(out, infoSizePos, newInfoSize, iv.len);
        if (segSize >= 0) writeVint(out, segSizePos, segSize + 11, segSizeLen);
      }
      return new Blob([out], { type: 'video/webm' });
    }).catch(function () { return blob; });
  }

  /* ---------- تصحيح مدة الـmp4 (MediaRecorder بيسيب mvhd/mehd بـ0) ---------- */
  function mp4Boxes(v, start, end, cb) {
    var off = start;
    while (off + 8 <= end) {
      var size = v.getUint32(off), hdr = 8;
      var type = String.fromCharCode(v.getUint8(off + 4), v.getUint8(off + 5), v.getUint8(off + 6), v.getUint8(off + 7));
      if (size === 1) {
        var hi = v.getUint32(off + 8), lo = v.getUint32(off + 12);
        size = hi * 4294967296 + lo; hdr = 16;
      } else if (size === 0) { size = end - off; }
      if (size < hdr || off + size > end) break;
      cb(type, off + hdr, off + size);
      off += size;
    }
  }
  function fixMp4Duration(blob, elapsedMs) {
    if (!blob || !blob.arrayBuffer) return Promise.resolve(blob);
    return blob.arrayBuffer().then(function (buf) {
      var v = new DataView(buf), mvhd = null, mehd = null, tkhd = [];
      mp4Boxes(v, 0, buf.byteLength, function (t, p, e) {
        if (t !== 'moov') return;
        mp4Boxes(v, p, e, function (t2, p2, e2) {
          if (t2 === 'mvhd') mvhd = [p2, e2];
          else if (t2 === 'trak') mp4Boxes(v, p2, e2, function (t3, p3, e3) { if (t3 === 'tkhd') tkhd.push([p3, e3]); });
          else if (t2 === 'mvex') mp4Boxes(v, p2, e2, function (t3, p3, e3) { if (t3 === 'mehd') mehd = [p3, e3]; });
        });
      });
      if (!mvhd) return blob;
      var ver = v.getUint8(mvhd[0]);
      var ts = ver === 1 ? v.getUint32(mvhd[0] + 20) : v.getUint32(mvhd[0] + 12);
      if (!ts) return blob;
      var dur = Math.max(1, Math.round((elapsedMs / 1000) * ts));
      function put32(p, val) { v.setUint32(p, Math.min(val, 0xFFFFFFFF)); }
      function put64(p, val) { v.setUint32(p, Math.floor(val / 4294967296)); v.setUint32(p + 4, val >>> 0); }
      if (ver === 1) put64(mvhd[0] + 24, dur); else put32(mvhd[0] + 16, dur);
      if (mehd) {
        var mver = v.getUint8(mehd[0]);
        if (mver === 1) put64(mehd[0] + 12, dur); else put32(mehd[0] + 12, dur);
      }
      tkhd.forEach(function (tk) {
        var tver = v.getUint8(tk[0]);
        var tts = tver === 1 ? v.getUint32(tk[0] + 20) : v.getUint32(tk[0] + 12);
        if (!tts) return;
        var td = Math.round((elapsedMs / 1000) * tts);
        if (tver === 1) put64(tk[0] + 24, td); else put32(tk[0] + 16, td);
      });
      return new Blob([buf], { type: blob.type || 'video/mp4' });
    }).catch(function () { return blob; });
  }

  function finish(mime) {
    var base = (mime || 'video/webm').split(';')[0];
    var rid = recId;
    var blob = new Blob(chunks, { type: base });
    var elapsed = Math.max(0, Date.now() - startedAt);
    lastStats = {
      lenSec: Math.round((t1 - t0) + INTRO_MS / 1000),
      recMs: elapsed,
      stopToNowMs: stoppedAt ? Date.now() - stoppedAt : 0,
      chunks: chunks.length,
      bytes: blob.size
    };
    /* تجميع الأجزاء من القرص (بدل الرام) — لو فشل نرجع لأي أجزاء في الذاكرة */
    chunkAll(rid).then(function (parts) {
      var whole = parts && parts.length ? new Blob(parts, { type: base }) : blob;
      chunkClear(rid);
      lastStats.bytes = whole.size; lastStats.parts = parts ? parts.length : 0;
      /* الحاوية الحقيقية من البايتات — المتصفح ممكن يسجل webm رغم إننا طلبنا mp4 */
      return whole.slice(0, 16).arrayBuffer().then(function (h) {
        var b = new Uint8Array(h);
        var isWebm = b[0] === 0x1A && b[1] === 0x45 && b[2] === 0xDF && b[3] === 0xA3;
        var isMp4 = b[4] === 0x66 && b[5] === 0x74 && b[6] === 0x79 && b[7] === 0x70; /* 'ftyp' */
        var real = isWebm ? 'video/webm' : isMp4 ? 'video/mp4' : base;
        var body = real === whole.type ? whole : new Blob([whole], { type: real });
        lastStats.container = real;
        var ms = elapsed;
        try { if (lastStats && lastStats.lenSec) ms = Math.round(lastStats.lenSec * 1000); } catch (e) {}
        if (Math.abs(ms - elapsed) > elapsed * 0.15) ms = elapsed;
        var done = /webm/i.test(real) ? fixWebmDuration(body, elapsed) : fixMp4Duration(body, ms);
        return done.then(function (fixed) { saveItem(fixed, real); });
      });
    });
  }

  function saveItem(blob, base) {
    var id = 'vid-' + Date.now();
    var st = lastStats || {};
    var item = {
      id: id, issueId: issueInfo.id || '', title: (issueInfo.title || 'فيديو'), section: issueInfo.sectionName || '',
      created: Date.now(), size: blob.size, mime: blob.type, blob: blob,
      stats: { lenSec: st.lenSec || 0, recMs: st.recMs || 0, prepMs: st.stopToNowMs || 0, bytes: blob.size }
    };
    try {
      var log = JSON.parse(localStorage.getItem('minavid-metrics') || '[]');
      log.push({ at: Date.now(), lenSec: item.stats.lenSec, recMs: item.stats.recMs, prepMs: item.stats.prepMs, bytes: blob.size, introMs: INTRO_MS, audioDelayMs: (audioStartAt && recStartAt) ? (audioStartAt - recStartAt) : null, skewMs: skewMs });
      if (log.length > 50) log = log.slice(-50);
      localStorage.setItem('minavid-metrics', JSON.stringify(log));
    } catch (e) {}
    dbPut(item).then(function () {
      toast('الفيديو جاهز في «فيديوهات» (' + (blob.size / 1048576).toFixed(1) + ' ميجا)');
      var lib = document.getElementById('vidLib');
      if (lib && !lib.hidden) openLib();          /* لو القسم مفتوح نحدّثه، من غير ما نقفل اللي بيعمله */
    }).catch(function () { toast('مقدرتش أحفظ الفيديو'); });
    try { if (destNode && srcNode) srcNode.disconnect(destNode); } catch (e) {}
    stream = null; rec = null;
  }

  /* ---------- واجهة ---------- */
  function toast(msg) {
    var t = document.getElementById('vidToast');
    if (!t) {
      t = el('div', 'vidtoast'); t.id = 'vidToast';
      document.body.appendChild(t);
    }
    t.textContent = msg; t.classList.add('on');
    clearTimeout(t._h); t._h = setTimeout(function () { t.classList.remove('on'); }, 3200);
  }

  function recSheet() {
    var s = document.getElementById('vidSheet');
    if (!s) {
      s = el('div', 'rsheet vidsheet'); s.id = 'vidSheet'; s.hidden = true;
      s.innerHTML = '<div class="sheet-head"><span>تسجيل فيديو للعدد</span><button class="vbtn" id="vidClose">✕</button></div>' +
        '<div class="sheet-body" id="vidBody"></div>';
      document.body.appendChild(s);
      s.querySelector('#vidClose').addEventListener('click', function () { s.hidden = true; });
    }
    var body = s.querySelector('#vidBody');
    var d = window.MinaSync.debug();
    var ct = Math.round(d.ct || 0);
    var dur = Math.round((window.MinaSync.getAudio() || {}).duration || 0);
    body.innerHTML = '<p class="vidhint">بيسجّل الصفحات مع الصوت. حدّد الوقت بنفسك — د:ث أو س:د:ث. طول العدد ' + tstr(dur) + '.</p>' +
      '<div class="asrow"><span>من</span><input id="vidFrom" class="tinput" type="text" inputmode="numeric" autocomplete="off" value="' + wstr(ct) + '"></div>' +
      '<div class="asrow"><span>لـ</span><input id="vidTo" class="tinput" type="text" inputmode="numeric" autocomplete="off" value="' + wstr(dur || ct + 60) + '"></div>' +
      '<div class="asrow"><span>المدة</span><span id="vidChips" style="display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end">' +
      '<button type="button" class="tinput" data-min="1" style="width:auto;padding:10px 14px;font-size:16px">1 د</button>' +
      '<button type="button" class="tinput" data-min="3" style="width:auto;padding:10px 14px;font-size:16px">3 د</button>' +
      '<button type="button" class="tinput" data-min="5" style="width:auto;padding:10px 14px;font-size:16px">5 د</button>' +
      '<button type="button" class="tinput" data-min="10" style="width:auto;padding:10px 14px;font-size:16px">10 د</button>' +
      '</span></div>' +
      '<button class="vidgo" id="vidStart">ابدأ التسجيل</button>' +
      '<p class="vidhint">تقدر توقف التسجيل في أي وقت بالزرار الأحمر الكبير اللي بيظهر تحت. الفيديو بيتحفظ في التطبيق وممكن تشاركه.</p>';
    body.querySelector('#vidStart').addEventListener('click', function () {
      var a = parseT(body.querySelector('#vidFrom').value);
      var b2 = parseT(body.querySelector('#vidTo').value);
      if (a == null || b2 == null) { toast('اكتب الوقت زي 3:20 أو 200'); return; }
      if (b2 <= a) { toast('النهاية لازم تكون بعد البداية'); return; }
      if (dur && a >= dur) { toast('البداية بعد آخر العدد (' + tstr(dur) + ')'); return; }
      if (dur && b2 > dur + 0.5) { toast('النهاية أطول من العدد — أقصى مدة ' + tstr(dur)); return; }
      s.hidden = true;
      toast('جاري التسجيل…');
      start({ from: a, to: b2 }).then(function (r) {
        if (r !== true) toast(r === 'nosupport' ? 'المتصفح ده مش بيدعم التسجيل' : 'مقدرتش أبدأ: ' + r);
      });
    });
    Array.prototype.forEach.call(body.querySelectorAll('[data-min]'), function (b3) {
      b3.addEventListener('click', function () {
        var mins = parseInt(b3.getAttribute('data-min'), 10) || 1;
        var a = parseT(body.querySelector('#vidFrom').value);
        if (a == null) { toast('اكتب وقت البداية الأول'); return; }
        var to = a + mins * 60;
        if (dur && to > dur + 0.5) { to = Math.floor(dur); toast('العدد أقصر من كده — أقصى مدة ' + tstr(dur)); }
        body.querySelector('#vidTo').value = wstr(to);
      });
    });
    s.hidden = false;
  }

  function readyVids() {
    return fetch('data.json?v=' + Date.now(), { cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(function (d) { return (d.issues || []).filter(function (i) { return i.video; }); })
      .catch(function () { return []; });
  }

  function shareReady(it, src) {
    var name = 'mina-' + (it.title || 'video').replace(/[^\u0600-\u06FF\w-]+/g, '-') + '.mp4';
    function dl() {
      var a = document.createElement('a');
      a.href = src; a.download = name;
      document.body.appendChild(a); a.click(); a.remove();
      toast('الملف اتنزّل — ابعته من المعرض');
    }
    fetch(src).then(function (r) { return r.blob(); }).then(function (b) {
      var f = null;
      try { f = new File([b], name, { type: 'video/mp4' }); } catch (e) {}
      if (f && navigator.canShare && navigator.canShare({ files: [f] })) {
        navigator.share({ files: [f], title: it.title }).catch(function () {});
        return;
      }
      dl();
    }).catch(function () { window.open(src, '_blank'); });
  }

  function readyCard(it, list) {
    var src = it.video;
    var card = el('div', 'vidcard');
    card.innerHTML = '<video controls playsinline preload="metadata" src="' + src + '"></video>' +
      '<div class="vidmeta"><b>' + (it.title || 'فيديو') + '</b>' +
      '<span>' + (it.label || '') + ' · فيديو جاهز</span></div>' +
      '<div class="vidacts"><button class="vidbtn" data-rshare="1">شارك</button>' +
      '<button class="vidbtn" data-rsave="1">حمّل</button></div>';
    list.appendChild(card);
    card.querySelector('[data-rshare]').addEventListener('click', function () { shareReady(it, src); });
    card.querySelector('[data-rsave]').addEventListener('click', function () {
      var a = document.createElement('a');
      a.href = src; a.download = src.split('/').pop();
      document.body.appendChild(a); a.click(); a.remove();
    });
  }

  function openLib() {
    var o = document.getElementById('vidLib');
    if (!o) {
      o = el('div', 'aipage vidlib'); o.id = 'vidLib'; o.hidden = true;
      o.innerHTML = '<div class="tlbar"><button class="vbtn" id="vidLibClose">→</button><b>فيديوهات</b><span id="vidCount"></span></div>' +
        '<div class="vidlist" id="vidList"></div>';
      document.body.appendChild(o);
      o.querySelector('#vidLibClose').addEventListener('click', function () { o.hidden = true; });
    }
    o.hidden = false;
    var list = o.querySelector('#vidList');
    list.innerHTML = '<p class="vidhint">بيحمّل…</p>';
    Promise.all([readyVids(), dbAll()]).then(function (res) {
      var ready = res[0] || [];
      var items = res[1] || [];
      items.sort(function (a, b) { return b.created - a.created; });
      o.querySelector('#vidCount').textContent = (ready.length + items.length) ? ar(ready.length + items.length) + ' فيديو' : '';
      list.innerHTML = '';
      if (ready.length) {
        var h1 = el('div', 'vidsec'); h1.textContent = 'فيديوهات الأعداد الجاهزة'; list.appendChild(h1);
        ready.forEach(function (it) { readyCard(it, list); });
      }
      if (items.length) {
        var h2 = el('div', 'vidsec'); h2.textContent = 'اللي سجلته بنفسك'; list.appendChild(h2);
        items.forEach(function (it) {
          var url = URL.createObjectURL(it.blob);
          var card = el('div', 'vidcard');
          card.innerHTML = '<video controls playsinline preload="metadata" src="' + url + '"></video>' +
            '<div class="vidmeta"><b>' + (it.title || 'فيديو') + '</b>' +
            '<span>' + (it.section || '') + ' · ' + (it.size / 1048576).toFixed(1) + ' ميجا</span></div>' +
            '<div class="vidacts"><button class="vidbtn" data-share="' + it.id + '">شارك</button>' +
            '<button class="vidbtn" data-save="' + it.id + '">حمّل</button>' +
            '<button class="vidbtn ghost" data-del="' + it.id + '">امسح</button></div>';
          list.appendChild(card);
          card.querySelector('[data-share]').addEventListener('click', function () { share(it, url); });
          card.querySelector('[data-save]').addEventListener('click', function () { download(it, url); });
          card.querySelector('[data-del]').addEventListener('click', function () {
            if (!confirm('تمسح الفيديو ده؟')) return;
            dbDel(it.id).then(function () { URL.revokeObjectURL(url); openLib(); });
          });
        });
      }
      if (!ready.length && !items.length) {
        list.innerHTML = '<p class="vidempty">مفيش فيديوهات لسه. افتح عدد من القارئ ودوس «فيديو».</p>';
      }
    });
  }
  function fileName(it) {
    return 'mina-' + (it.title || 'video').replace(/[^\u0600-\u06FF\w-]+/g, '-') + extOf(it.mime);
  }
  var _prebuilt = null;
  function prebuiltFor(it) {
    var issueId = (it && it.issueId) || '';
    var key = issueId || ((it && it.title) || '') + '|' + ((it && it.section) || '');
    if (_prebuilt) return Promise.resolve(_prebuilt[key] || (issueId ? _prebuilt[issueId] : null) || null);
    return fetch('data.json?v=' + Date.now(), { cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(function (d) {
        _prebuilt = {};
        (d.issues || []).forEach(function (i) {
          if (!i.video) return;
          _prebuilt[i.id] = i;
          var secName = (i.section === 'church' ? 'أخبار الكنيسة اليومية' : i.section === 'daily' ? 'أخبار مينا اليومية' : i.section === 'economy' ? 'ملخص الاقتصاد' : i.section === 'spiritual' ? 'النشرة الروحية من القراءات' : i.section === 'hymn' ? 'نشرة لحن اليوم' : i.section === 'science' ? 'نشرة مينا العلمية' : i.section === 'jobs' ? 'أخبار وظائف مينا اليومية' : i.section === 'culture' ? 'الثقافية' : '');
          if (i.title && secName) _prebuilt[(i.title) + '|' + secName] = i;
        });
        return _prebuilt[key] || (issueId ? _prebuilt[issueId] : null) || null;
      })
      .catch(function () { return null; });
  }

  function share(it, url) {
    /* فيديو العدد الجاهز (mp4 H.264+AAC) هو اللي بيتشارك — مش التسجيل المحلي */
    prebuiltFor(it).then(function (ready) {
      if (ready) { shareReady(ready, ready.video); return; }
      shareLocal(it, url);
    });
  }

  function shareLocal(it, url) {
    var f = null;
    try { f = new File([it.blob], fileName(it), { type: it.blob.type || 'video/webm' }); } catch (e) {}
    var isWebm = !/mp4/i.test(it.mime || '');
    if (f && navigator.canShare && navigator.canShare({ files: [f] })) {
      navigator.share({ files: [f], title: it.title }).catch(function () { download(it, url); });
      return;
    }
    if (isWebm) {
      toast('واتساب مش بيقبل webm — الملف اتنزّل، ابعته من المعرض أو حوّله لـmp4');
      download(it, url);
      return;
    }
    if (navigator.share) {
      navigator.share({ files: f ? [f] : undefined, title: it.title, text: it.title + ' — جرايد مينا' }).catch(function () { download(it, url); });
      return;
    }
    download(it, url);
  }
  function download(it, url) {
    var a = document.createElement('a');
    a.href = url; a.download = fileName(it);
    document.body.appendChild(a); a.click(); a.remove();
  }

  /* زرار «فيديو» جوه القارئ + زرار «فيديوهات» في الهيدر */
  function addReaderBtn() {
    var bar = document.querySelector('#reader .rbar');
    if (!bar || bar.querySelector('#vidRecBtn')) return;
    var b = el('button', 'vbtn vrec', '<span>فيديو</span>');
    b.id = 'vidRecBtn'; b.type = 'button'; b.setAttribute('aria-label', 'تسجيل فيديو للعدد');
    b.addEventListener('click', function () {
      if (started) { stop(); toast('بيخلص التسجيل…'); return; }
      recSheet();
    });
    var closeBtn = bar.querySelector('#rClose');
    if (closeBtn) bar.insertBefore(b, closeBtn); else bar.appendChild(b);
  }
  function watchReader() {
    var mo = new MutationObserver(function () { addReaderBtn(); });
    mo.observe(document.body, { childList: true, subtree: true });
    addReaderBtn();
  }

  function addHeaderBtn() {
    var acts = document.querySelector('.top-actions');
    if (!acts || acts.querySelector('#vidLibBtn')) return;
    var b = el('button', 'install', 'فيديوهات');
    b.id = 'vidLibBtn'; b.type = 'button';
    b.addEventListener('click', openLib);
    acts.insertBefore(b, acts.firstChild);
  }

  document.addEventListener('DOMContentLoaded', function () {
    addHeaderBtn(); watchReader();
  });
  if (document.readyState !== 'loading') { addHeaderBtn(); watchReader(); }

  window.MinaVid = {
    start: start, stop: stop, openLib: openLib, supported: supported,
    metrics: function () { try { return JSON.parse(localStorage.getItem('minavid-metrics') || '[]'); } catch (e) { return []; } },
    list: dbAll, del: dbDel, _state: function () { return { started: started, curP: curP, pagesN: pagesN, t0: t0, t1: t1 }; }
  };
})();
