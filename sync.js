/* جرايد مينا — «اسمع واقرأ»: تزامن الكلمة مع الصوت + تظليل المستخدم + نوتس + شير */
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
  var LS = 'mina-reader-v1';
  function store() {
    try { return JSON.parse(localStorage.getItem(LS) || '{}'); } catch (e) { return {}; }
  }
  function saveStore(s) { try { localStorage.setItem(LS, JSON.stringify(s)); } catch (e) {} }
  function issueStore(id) {
    var s = store();
    if (!s[id]) s[id] = { marks: [], bookmarks: [] };
    return s;
  }
  function patchIssue(id, fn) {
    var s = store();
    if (!s[id]) s[id] = { marks: [], bookmarks: [] };
    fn(s[id]);
    saveStore(s);
  }

  var doc = null, issue = null, audio = null;
  var words = [], curIdx = -1, curPage = -1;
  var box, bodyEl, pageEl, titleEl, subEl, btn, progFill, timeEl, pageEl2, speedBtn, sheetEl, selBar;
  var raf = null, opened = false, sel = null, pendingStart = null;

  /* ---------- بناء الواجهة ---------- */
  function ensureUI() {
    if (box) return;
    box = document.createElement('div');
    box.className = 'reader';
    box.id = 'reader';
    box.hidden = true;
    box.innerHTML =
      '<div class="rbar">' +
      '<button class="vbtn" id="rClose" aria-label="إغلاق">✕</button>' +
      '<button class="vbtn" id="rPlay" aria-label="تشغيل">▶</button>' +
      '<div class="rtitle"><span id="rSection"></span><span id="rTitle"></span></div>' +
      '<button class="vbtn rspd" id="rSpeed" aria-label="السرعة">١×</button>' +
      '<button class="vbtn" id="rMark" aria-label="حفظ المكان">' +
      '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M7 4h10v16l-5-4-5 4z"/></svg></button>' +
      '<button class="vbtn" id="rShare" aria-label="شير">' +
      '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M12 16V4"/><path d="M8 8l4-4 4 4"/><path d="M5 14v5h14v-5"/></svg></button>' +
      '<button class="vbtn" id="rPdf" aria-label="النسخة المصممة">⤓</button>' +
      '</div>' +
      '<div class="rprog"><div class="rfill" id="rFill"></div></div>' +
      '<div class="rbody" id="rBody"><div class="rpage" id="rPage"></div></div>' +
      '<div class="rfoot">' +
      '<span id="rPageNo"></span>' +
      '<button class="rlink" id="rSaved">المحفوظات والنوتس</button>' +
      '<span id="rTime">٠:٠٠</span>' +
      '</div>' +
      '<div class="selbar" id="selBar" hidden>' +
      '<button class="sw c1" data-c="1" aria-label="تظليل ذهبي"></button>' +
      '<button class="sw c2" data-c="2" aria-label="تظليل أخضر"></button>' +
      '<button class="sw c3" data-c="3" aria-label="تظليل أزرق"></button>' +
      '<button class="sw c4" data-c="4" aria-label="تظليل أحمر"></button>' +
      '<button class="stx" data-act="note">نوتس</button>' +
      '<button class="stx" data-act="clip">شير المقطع</button>' +
      '<button class="stx" data-act="share">شير</button>' +
      '<button class="stx ghost" data-act="clear">مسح</button>' +
      '</div>' +
      '<div class="rsheet" id="rSheet" hidden></div>';
    document.body.appendChild(box);

    bodyEl = box.querySelector('#rBody');
    pageEl = box.querySelector('#rPage');
    titleEl = box.querySelector('#rTitle');
    subEl = box.querySelector('#rSection');
    btn = box.querySelector('#rPlay');
    progFill = box.querySelector('#rFill');
    timeEl = box.querySelector('#rTime');
    pageEl2 = box.querySelector('#rPageNo');
    speedBtn = box.querySelector('#rSpeed');
    sheetEl = box.querySelector('#rSheet');
    selBar = box.querySelector('#selBar');

    box.querySelector('#rClose').addEventListener('click', close);
    btn.addEventListener('click', toggle);
    box.querySelector('#rPdf').addEventListener('click', function () {
      if (issue && issue.pdf) window.open(issue.pdf, '_blank');
    });
    speedBtn.addEventListener('click', function () {
      var rates = [1, 1.25, 1.5];
      var i = rates.indexOf(audio ? audio.playbackRate : 1);
      var r = rates[(i + 1) % rates.length];
      if (audio) audio.playbackRate = r;
      speedBtn.textContent = (r === 1 ? '١' : r === 1.25 ? '١٫٢٥' : '١٫٥') + '×';
    });
    box.querySelector('#rMark').addEventListener('click', saveBookmark);
    box.querySelector('#rShare').addEventListener('click', function () { shareLink(); });
    box.querySelector('#rSaved').addEventListener('click', openSheet);

    // كلمة: ضغطة قصيرة = تشغيل من الكلمة، ضغطة طويلة = تحديد
    pageEl.addEventListener('click', function (e) {
      var t = e.target.closest('.w');
      if (!t || !audio || sel) return;
      var i = +t.getAttribute('data-i');
      if (words[i]) { audio.currentTime = words[i].t0; play(); }
    });

    selBar.addEventListener('click', function (e) {
      var b = e.target.closest('button');
      if (!b) return;
      var c = b.getAttribute('data-c'), act = b.getAttribute('data-act');
      if (c) { applyMark(+c); return; }
      if (act === 'note') { askNote(); return; }
      if (act === 'clip') { shareClip(); return; }
      if (act === 'share') { shareSelection(); return; }
      if (act === 'clear') { clearMarksInSelection(); return; }
    });

    document.addEventListener('selectionchange', onSelection);
  }

  /* ---------- الرسم ---------- */
  function marksFor(i) {
    var st = store()[issue.id] || { marks: [] };
    var out = [];
    st.marks.forEach(function (m) {
      if (i >= m.a && i <= m.b) out.push(m);
    });
    return out;
  }

  function renderPage(n) {
    if (!doc || !doc.pages[n - 1]) return;
    curPage = n;
    var page = doc.pages[n - 1];
    pageEl.innerHTML = page.blocks.map(function (b) {
      var inner = b.words.map(function (w) {
        var cls = 'w';
        var ms = marksFor(w._i);
        if (ms.length) cls += ' hl' + ms[ms.length - 1].color + (ms[ms.length - 1].note ? ' hasn' : '');
        var isRef = /^[\(]?[^()]*\d+\s*[:：]\s*\d+[\)]?$/.test(w.w) || /^(المصدر|مرجع)[:：]?$/.test(w.w);
        var span = '<span class="' + cls + '" data-i="' + w._i + '">' + esc(w.w) + '</span>';
        if (isRef) span = '<span class="ref">' + span + '</span>';
        return span;
      }).join(' ');
      return b.type === 'h2' ? '<h3 class="rh">' + inner + '</h3>' : '<p class="rp">' + inner + '</p>';
    }).join('');
    pageEl2.textContent = 'صفحة ' + ar(n) + ' من ' + ar(doc.pages.length);
    bodyEl.scrollTop = 0;
    curIdx = -1;
  }

  function build(d) {
    doc = d;
    words = [];
    doc.pages.forEach(function (p, pi) {
      p.blocks.forEach(function (b) {
        b.words.forEach(function (w) { w._i = words.length; w.page = pi + 1; words.push(w); });
      });
    });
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
      var t = audio.currentTime, i = findIdx(t);
      if (i !== curIdx) {
        var prev = words[curIdx] && pageEl.querySelector('[data-i="' + curIdx + '"]');
        if (prev) prev.classList.remove('cur');
        var w = words[i];
        if (w) {
          var el = pageEl.querySelector('[data-i="' + i + '"]');
          if (!el) { renderPage(w.page); el = pageEl.querySelector('[data-i="' + i + '"]'); }
          if (el) {
            el.classList.add('cur');
            var r = el.getBoundingClientRect(), br = bodyEl.getBoundingClientRect();
            if (r.top < br.top + 70 || r.bottom > br.bottom - 90) {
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

  /* ---------- تشغيل ---------- */
  function pageStartTime(n) {
    var p = doc && doc.pages[n - 1];
    if (!p || !p.blocks.length) return null;
    for (var i = 0; i < p.blocks.length; i++) {
      var w = p.blocks[i].words[0];
      if (w) return w.t0;
    }
    return null;
  }

  function play() {
    if (!audio) return;
    /* التشغيل من أول القسم اللي في أول الصفحة اللي واقف عليها */
    var t0 = pageStartTime(curPage), t1 = null;
    if (t0 != null) {
      var p = doc.pages[curPage - 1];
      t1 = p.blocks[p.blocks.length - 1].words.slice(-1)[0].t1;
      if (audio.currentTime < t0 - 0.4 || audio.currentTime > t1 + 0.4) audio.currentTime = t0;
    }
    audio.play().then(function () { btn.textContent = '⏸'; }).catch(function () { btn.textContent = '▶'; });
  }
  function toggle() {
    if (!audio) return;
    if (audio.paused) play(); else { audio.pause(); btn.textContent = '▶'; }
  }

  function setAudio(url) {
    audio.src = url;
    if (!('caches' in window)) return;
    caches.open('mina-audio').then(function (c) {
      c.match(url).then(function (hit) {
        if (hit) return;
        fetch(url).then(function (r) { if (r.ok) c.put(url, r.clone()); }).catch(function () {});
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

  /* ---------- تحديد + تظليل ---------- */
  function onSelection() {
    if (!opened || !doc) return;
    var s = window.getSelection();
    if (!s || s.isCollapsed || !s.rangeCount) { hideSel(); return; }
    var r = s.getRangeAt(0);
    if (!pageEl.contains(r.commonAncestorContainer)) { hideSel(); return; }
    var a = wordAt(r.startContainer, r.startOffset, true);
    var b = wordAt(r.endContainer, r.endOffset, false);
    if (a == null || b == null) { hideSel(); return; }
    if (b < a) { var t = a; a = b; b = t; }
    sel = { a: a, b: b };
    showSel(r);
  }

  function wordAt(node, offset, isStart) {
    var el = node.nodeType === 3 ? node.parentNode : node;
    while (el && el !== pageEl && !el.hasAttribute('data-i')) el = el.parentNode;
    if (!el || el === pageEl) return null;
    return +el.getAttribute('data-i');
  }

  function showSel(range) {
    var rect = range.getBoundingClientRect();
    selBar.hidden = false;
    var w = selBar.offsetWidth || 320;
    var left = Math.min(Math.max(8, rect.left + rect.width / 2 - w / 2), window.innerWidth - w - 8);
    var top = rect.top - (selBar.offsetHeight || 44) - 8;
    if (top < 60) top = rect.bottom + 8;
    selBar.style.left = left + 'px';
    selBar.style.top = Math.max(60, top) + 'px';
  }
  function hideSel() { sel = null; if (selBar) selBar.hidden = true; }

  function applyMark(color) {
    if (!sel) return;
    patchIssue(issue.id, function (st) {
      st.marks.push({ a: sel.a, b: sel.b, color: color, at: Date.now() });
    });
    hideSel();
    window.getSelection().removeAllRanges();
    renderPage(curPage);
    curIdx = -1;
  }

  function clearMarksInSelection() {
    if (!sel) return;
    patchIssue(issue.id, function (st) {
      st.marks = st.marks.filter(function (m) { return m.b < sel.a || m.a > sel.b; });
    });
    hideSel();
    renderPage(curPage);
  }

  function askNote() {
    if (!sel) return;
    var text = window.prompt('اكتب النوتس على الجزء المحدد:');
    if (text == null || !text.trim()) return;
    patchIssue(issue.id, function (st) {
      st.marks.push({ a: sel.a, b: sel.b, color: 1, note: text.trim(), at: Date.now() });
    });
    hideSel();
    window.getSelection().removeAllRanges();
    renderPage(curPage);
  }

  function selectedText() {
    if (!sel) return '';
    return words.slice(sel.a, sel.b + 1).map(function (w) { return w.w; }).join(' ');
  }

  /* ---------- شير ---------- */
  function linkFor(opts) {
    var u = location.origin + location.pathname + '#/listen/' + encodeURIComponent(issue.id);
    var q = [];
    if (opts && opts.page) q.push('p=' + opts.page);
    if (opts && opts.t != null) q.push('t=' + Math.round(opts.t));
    return q.length ? u + '?' + q.join('&') : u;
  }

  function shareLink() {
    var url = linkFor({ page: curPage, t: audio ? audio.currentTime : 0 });
    if (navigator.share) {
      navigator.share({ title: issue.title || 'جرايد مينا', url: url }).catch(function () {});
    } else {
      navigator.clipboard && navigator.clipboard.writeText(url);
      toast('اتنسخ اللينك');
    }
  }

  function shareSelection() {
    if (!sel) return;
    var txt = selectedText();
    var url = linkFor({ t: words[sel.a].t0 });
    if (navigator.share) {
      navigator.share({ title: issue.title || 'جرايد مينا', text: '«' + txt + '»', url: url }).catch(function () {});
    } else {
      navigator.clipboard && navigator.clipboard.writeText('«' + txt + '»\n' + url);
      toast('اتنسخ');
    }
    hideSel();
  }

  /* ---------- قص مقطع صوتي (MP3 إطارات) ---------- */
  var audioBuf = null;
  function getAudioBytes() {
    if (audioBuf) return Promise.resolve(audioBuf);
    return fetch(audio.currentSrc || audio.src).then(function (r) { return r.arrayBuffer(); })
      .then(function (b) { audioBuf = b; return b; });
  }

  var BR_V1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
  var BR_V2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
  var SR_V1 = [44100, 48000, 32000, 0];
  var SR_V2 = [22050, 24000, 16000, 0];
  var SR_V25 = [11025, 12000, 8000, 0];

  function frameInfo(b, i) {
    if (i + 4 > b.length) return null;
    if (b[i] !== 0xFF || (b[i + 1] & 0xE0) !== 0xE0) return null;
    var ver = (b[i + 1] >> 3) & 3, layer = (b[i + 1] >> 1) & 3;
    var brI = (b[i + 2] >> 4) & 15, srI = (b[i + 2] >> 2) & 3, pad = (b[i + 2] >> 1) & 1;
    if (layer !== 1 || brI === 0 || brI === 15 || srI === 3) return null;
    var v1 = ver === 3;
    var br = (v1 ? BR_V1 : BR_V2)[brI] * 1000;
    var sr = (ver === 3 ? SR_V1 : ver === 2 ? SR_V2 : SR_V25)[srI];
    var len = Math.floor((v1 ? 144 : 72) * br / sr) + pad;
    var samples = v1 ? 1152 : 576;
    return { len: len, dur: samples / sr };
  }

  function sliceMp3(buf, t0, t1) {
    var b = new Uint8Array(buf), i = 0;
    if (b[0] === 0x49 && b[1] === 0x44 && b[2] === 0x33) {     // ID3v2
      i = ((b[6] & 0x7F) << 21) | ((b[7] & 0x7F) << 14) | ((b[8] & 0x7F) << 7) | (b[9] & 0x7F);
      i += 10;
    }
    while (i < b.length && !frameInfo(b, i)) i++;
    var start = i, time = 0, from = -1, to = -1;
    while (i < b.length) {
      var f = frameInfo(b, i);
      if (!f) break;
      if (from < 0 && time + f.dur > t0) from = i;
      if (time >= t1) { to = i; break; }
      time += f.dur; i += f.len;
    }
    if (from < 0) from = start;
    if (to < 0) to = b.length;
    return b.slice(from, to);
  }

  function shareClip() {
    var t0 = sel ? words[sel.a].t0 : audio.currentTime;
    var t1 = sel ? words[sel.b].t1 : Math.min(audio.currentTime + 20, audio.duration || 0);
    toast('بجهّز المقطع…');
    getAudioBytes().then(function (buf) {
      var part = sliceMp3(buf, t0, t1);
      var file = new File([part], 'مقطع-' + issue.id + '-' + Math.round(t0) + '.mp3', { type: 'audio/mpeg' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        navigator.share({ files: [file], title: issue.title || 'جرايد مينا' }).catch(function () {});
      } else {
        var a = document.createElement('a');
        a.href = URL.createObjectURL(file);
        a.download = file.name;
        a.click();
        toast('المقطع اتحفظ في التحميلات');
      }
      hideSel();
    }).catch(function () { toast('مقدرتش أجهّز المقطع'); });
  }

  /* ---------- محفوظات ---------- */
  function saveBookmark() {
    if (!audio) return;
    var t = audio.currentTime;
    patchIssue(issue.id, function (st) {
      st.bookmarks.unshift({ t: t, page: curPage, at: Date.now() });
      st.bookmarks = st.bookmarks.slice(0, 40);
    });
    toast('اتحفظ المكان: ' + fmt(t));
  }

  function openSheet() {
    var st = store()[issue.id] || { marks: [], bookmarks: [] };
    var notes = st.marks.filter(function (m) { return m.note; });
    var html = '<div class="sheet-head"><span>المحفوظات والنوتس</span><button class="vbtn" id="sheetClose">✕</button></div><div class="sheet-body">';
    html += '<h4>أماكن محفوظة</h4>';
    html += st.bookmarks.length ? st.bookmarks.map(function (b, i) {
      return '<div class="srow"><button class="sgo" data-b="' + i + '">كمّل من ' + fmt(b.t) + ' · صفحة ' + ar(b.page) + '</button>' +
        '<button class="sdel" data-delb="' + i + '">حذف</button></div>';
    }).join('') : '<p class="sempty">مفيش أماكن محفوظة لسه. اضغط 🔖 في أي وقت.</p>';
    html += '<h4>النوتس</h4>';
    html += notes.length ? notes.map(function (m, i) {
      var t = words[m.a] ? words[m.a].t0 : 0;
      return '<div class="srow"><button class="sgo" data-t="' + t + '">' + esc(m.note) + '<span class="ssub">' + fmt(t) + '</span></button>' +
        '<button class="sdel" data-delm="' + st.marks.indexOf(m) + '">حذف</button></div>';
    }).join('') : '<p class="sempty">مفيش نوتس. حدّد أي كلمة واكتب نوتس.</p>';
    html += '</div>';
    sheetEl.innerHTML = html;
    sheetEl.hidden = false;
    sheetEl.querySelector('#sheetClose').addEventListener('click', function () { sheetEl.hidden = true; });
    sheetEl.querySelectorAll('.sgo').forEach(function (b) {
      b.addEventListener('click', function () {
        var t = b.hasAttribute('data-t') ? +b.getAttribute('data-t') : st.bookmarks[+b.getAttribute('data-b')].t;
        if (audio) { audio.currentTime = t; play(); }
        sheetEl.hidden = true;
      });
    });
    sheetEl.querySelectorAll('[data-delb]').forEach(function (b) {
      b.addEventListener('click', function () {
        patchIssue(issue.id, function (s2) { s2.bookmarks.splice(+b.getAttribute('data-delb'), 1); });
        openSheet();
      });
    });
    sheetEl.querySelectorAll('[data-delm]').forEach(function (b) {
      b.addEventListener('click', function () {
        patchIssue(issue.id, function (s2) { s2.marks.splice(+b.getAttribute('data-delm'), 1); });
        openSheet(); renderPage(curPage);
      });
    });
  }

  function toast(msg) {
    var t = document.createElement('div');
    t.className = 'rtoast';
    t.textContent = msg;
    box.appendChild(t);
    setTimeout(function () { t.remove(); }, 2200);
  }

  /* ---------- فتح/غلق ---------- */
  function open(opt) {
    ensureUI();
    issue = opt;
    opened = true;
    box.hidden = false;
    document.body.classList.add('locked');
    subEl.textContent = opt.sectionName || '';
    titleEl.textContent = opt.title || opt.label || '';
    box.querySelector('#rPdf').hidden = !opt.pdf;
    pageEl.innerHTML = '<p class="rp rloading">بيحمّل العدد…</p>';
    pageEl2.textContent = '';
    sheetEl.hidden = true;
    hideSel();
    if (!audio) {
      audio = document.createElement('audio');
      audio.preload = 'metadata';
      document.body.appendChild(audio);
      audio.addEventListener('play', function () { btn.textContent = '⏸'; });
      audio.addEventListener('pause', function () { btn.textContent = '▶'; });
      audio.addEventListener('ended', function () { btn.textContent = '▶'; });
    }
    if (window.MinaApp) window.MinaApp.pauseAudio();

    var startAt = opt.t || 0, startPage = opt.page || 0;
    fetch('sync/' + opt.sync + '.json?v=12')
      .then(function (r) { if (!r.ok) throw new Error('no sync'); return r.json(); })
      .then(function (d) {
        d.pdf = opt.pdf || '';
        build(d);
        if (opt.audio) setAudio(opt.audio); else audio.removeAttribute('src');
        renderPage(startPage || 1);
        curIdx = -1;
        if (raf) cancelAnimationFrame(raf);
        raf = requestAnimationFrame(tick);
        if (startAt) { audio.currentTime = startAt; }
        else if (startPage) { /* صفحة محددة */ }
      })
      .catch(function () {
        pageEl.innerHTML = '<p class="rp rloading">مفيش نسخة متزامنة للعدد ده لسه. تقدر تقرأه من زرار «اقرأ».</p>';
      });
  }

  function close() {
    opened = false;
    box.hidden = true;
    document.body.classList.remove('locked');
    if (audio) audio.pause();
    if (raf) { cancelAnimationFrame(raf); raf = null; }
    hideSel();
  }

  window.MinaSync = { open: open, close: close };
})();
