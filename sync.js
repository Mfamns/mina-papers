/* جرايد مينا — وضع «اسمع واقرأ»: الكلمة بتتظلل مع الصوت والصفحة بتقلب لوحدها */
(function () {
  'use strict';
  var AR = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
  var ar = function (v) { return String(v).replace(/\d/g, function (d) { return AR[+d]; }); };
  var esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  var fmt = function (t) {
    if (!isFinite(t) || t < 0) t = 0;
    var m = Math.floor(t / 60), s = Math.floor(t % 60);
    return ar(m) + ':' + (s < 10 ? '٠' + ar(s) : ar(s));
  };

  var doc = null;          // ملف التزامن
  var audio = null;        // عنصر صوت خاص بالوضع ده
  var words = [];          // [{w,t0,t1,el,page}]
  var curIdx = -1, curPage = -1;
  var box, bodyEl, pageEl, titleEl, subEl, btn, progFill, timeEl, pageEl2;
  var raf = null, opened = false;

  function el(tag, cls, html) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    return e;
  }

  function ensureUI() {
    if (box) return;
    box = el('div', 'reader');
    box.id = 'reader';
    box.hidden = true;
    box.innerHTML =
      '<div class="rbar">' +
      '  <button class="vbtn" id="rClose" aria-label="إغلاق">✕</button>' +
      '  <button class="vbtn" id="rPlay" aria-label="تشغيل">▶</button>' +
      '  <div class="rtitle"><span id="rSection"></span><span id="rTitle"></span></div>' +
      '  <button class="vbtn" id="rPdf" aria-label="النسخة المصممة">⤓</button>' +
      '</div>' +
      '<div class="rprog"><div class="rfill" id="rFill"></div></div>' +
      '<div class="rbody" id="rBody"><div class="rpage" id="rPage"></div></div>' +
      '<div class="rfoot"><span id="rPageNo"></span><span id="rTime">٠:٠٠</span></div>';
    document.body.appendChild(box);

    bodyEl = box.querySelector('#rBody');
    pageEl = box.querySelector('#rPage');
    titleEl = box.querySelector('#rTitle');
    subEl = box.querySelector('#rSection');
    btn = box.querySelector('#rPlay');
    progFill = box.querySelector('#rFill');
    timeEl = box.querySelector('#rTime');
    pageEl2 = box.querySelector('#rPageNo');

    box.querySelector('#rClose').addEventListener('click', close);
    btn.addEventListener('click', function () { toggle(); });
    box.querySelector('#rPdf').addEventListener('click', function () {
      if (doc && doc.pdf) window.open(doc.pdf, '_blank');
    });
    bodyEl.addEventListener('click', function (e) {
      var t = e.target.closest('.w');
      if (!t || !audio) return;
      var i = +t.getAttribute('data-i');
      if (words[i]) { audio.currentTime = words[i].t0; if (audio.paused) play(); }
    });
  }

  function renderPage(n) {
    if (!doc) return;
    var page = doc.pages[n - 1];
    if (!page) return;
    curPage = n;
    var html = page.blocks.map(function (b) {
      var inner = b.words.map(function (w, i) {
        return '<span class="w" data-i="' + w._i + '">' + esc(w.w) + '</span>';
      }).join(' ');
      return b.type === 'h2' ? '<h3 class="rh">' + inner + '</h3>' : '<p class="rp">' + inner + '</p>';
    }).join('');
    pageEl.innerHTML = html;
    pageEl2.textContent = 'صفحة ' + ar(n) + ' من ' + ar(doc.pages.length);
    bodyEl.scrollTop = 0;
  }

  function build(d) {
    doc = d;
    words = [];
    doc.pages.forEach(function (p, pi) {
      p.blocks.forEach(function (b) {
        b.words.forEach(function (w) {
          w._i = words.length;
          w.page = pi + 1;
          words.push(w);
        });
      });
    });
    renderPage(1);
  }

  function findIdx(t) {
    var lo = 0, hi = words.length - 1, best = 0;
    while (lo <= hi) {
      var mid = (lo + hi) >> 1;
      if (words[mid].t0 <= t) { best = mid; lo = mid + 1; } else { hi = mid - 1; }
    }
    return best;
  }

  function tick() {
    if (!opened) return;
    if (audio && !audio.paused) {
      var t = audio.currentTime;
      var i = findIdx(t);
      if (i !== curIdx) {
        var prev = curIdx >= 0 ? words[curIdx].el : null;
        if (prev) prev.classList.remove('cur');
        var w = words[i];
        if (w) {
          if (!w.el) w.el = pageEl.querySelector('[data-i="' + w._i + '"]');
          if (!w.el) {            // الكلمة في صفحة تانية
            renderPage(w.page);
            w.el = pageEl.querySelector('[data-i="' + w._i + '"]');
          }
          if (w.el) {
            w.el.classList.add('cur');
            var r = w.el.getBoundingClientRect(), br = bodyEl.getBoundingClientRect();
            if (r.top < br.top + 60 || r.bottom > br.bottom - 80) {
              bodyEl.scrollTop += (r.top - br.top) - br.height * 0.38;
            }
          }
          curIdx = i;
        }
      }
      if (audio.duration) {
        progFill.style.width = (t / audio.duration * 100) + '%';
        timeEl.textContent = fmt(t);
      }
    }
    raf = requestAnimationFrame(tick);
  }

  function play() {
    if (!audio) return;
    audio.play().then(function () { btn.textContent = '⏸'; }).catch(function () { btn.textContent = '▶'; });
  }
  function toggle() {
    if (!audio) return;
    if (audio.paused) play(); else { audio.pause(); btn.textContent = '▶'; }
  }

  /* الصوت أوفلاين: بنحفظه في كاش خاص ونشغّله من blob لو مفيش نت */
  function setAudio(url) {
    audio.src = url;
    if (!('caches' in window)) return;
    caches.open('mina-audio').then(function (c) {
      c.match(url).then(function (hit) {
        if (hit) return;
        fetch(url).then(function (r) {
          if (r.ok) c.put(url, r.clone());
        }).catch(function () {});
      });
    }).catch(function () {});
    if (!navigator.onLine) {
      caches.open('mina-audio').then(function (c) {
        c.match(url).then(function (hit) {
          if (!hit) return;
          hit.blob().then(function (b) { audio.src = URL.createObjectURL(b); });
        });
      }).catch(function () {});
    }
  }

  function open(issue) {
    ensureUI();
    opened = true;
    box.hidden = false;
    document.body.classList.add('locked');
    subEl.textContent = issue.sectionName || '';
    titleEl.textContent = issue.title || issue.label || '';
    box.querySelector('#rPdf').hidden = !issue.pdf;
    pageEl.innerHTML = '<p class="rp rloading">بيحمّل العدد…</p>';
    pageEl2.textContent = '';
    if (!audio) {
      audio = document.createElement('audio');
      audio.preload = 'metadata';
      document.body.appendChild(audio);
      audio.addEventListener('play', function () { btn.textContent = '⏸'; });
      audio.addEventListener('pause', function () { btn.textContent = '▶'; });
      audio.addEventListener('ended', function () { btn.textContent = '▶'; });
    }
    if (window.MinaApp) window.MinaApp.pauseAudio();

    var url = 'sync/' + issue.sync + '.json?v=11';
    fetch(url, { cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error('no sync'); return r.json(); })
      .then(function (d) {
        d.pdf = issue.pdf || '';
        build(d);
        if (issue.audio) { setAudio(issue.audio); } else { audio.removeAttribute('src'); }
        curIdx = -1;
        if (raf) cancelAnimationFrame(raf);
        raf = requestAnimationFrame(tick);
      })
      .catch(function () {
        pageEl.innerHTML = '<p class="rp rloading">مفيش نسخة متزامنة للعدد ده لسه. تقدر تقرأه من زرار «اقرأ».</p>';
      });
  }

  function close() {
    opened = false;
    box.hidden = true;
    document.body.classList.remove('locked');
    if (audio) { audio.pause(); }
    if (raf) { cancelAnimationFrame(raf); raf = null; }
  }

  window.MinaSync = { open: open, close: close };
})();
