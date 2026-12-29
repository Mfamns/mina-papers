/* جرايد مينا — «اسمع واقرأ»: تزامن الكلمة مع الصوت + تظليل المستخدم + نوتس + شير */
  /* مسار ملف الالتزامن: نسبي جوه التطبيق، أو رابط كامل لريبو تاني (لُوجُوس) */
  function syncUrl(id, v) {
    if (!id) return '';
    if (/^https?:/i.test(id)) return id + (id.indexOf('?') >= 0 ? '&' : '?') + 'v=' + v;
    return 'sync/' + id + '.json?v=' + v;
  }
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
  var lastSecTick = -1;
  var words = [], curIdx = -1, curPage = -1;
  var box, bodyEl, pageEl, titleEl, subEl, btn, progFill, timeEl, pageEl2, speedBtn, sheetEl, selBar;
  var modeBtn, pdfEl, canvasEl, pdfMsgEl, mode = 'text', pdfDoc = null, pdfLoading = null, pdfPage = 0;
  var raf = null, opened = false, sel = null, pendingStart = null;
  var sections = [];            // أقسام العدد للتنقل
  var timed = false;            // النص ده متزامن مع الصوت كلمة بكلمة؟
  /* وضع «صوت لكل عنوان»: كل قسم له ملفه وتوقيتاته الخاصة */
  var issuePages = 0;
  var secMode = false, secMan = null, secDir = '', curSec = -1, secWords = [], secCache = {}, playAll = true;
  var PREFS = 'mina-prefs-v1';
  function prefs() { try { return JSON.parse(localStorage.getItem(PREFS) || '{}'); } catch (e) { return {}; } }
  function setPref(k, v) { var p = prefs(); p[k] = v; try { localStorage.setItem(PREFS, JSON.stringify(p)); } catch (e) {} }

  /* ---------- تابات الأعداد المفتوحة (v178) ---------- */
  var TABS_KEY = 'mina-tabs-v1', TABS_MAX = 12, tabs = [];
  function tabsLoad() {
    try { var a = JSON.parse(localStorage.getItem(TABS_KEY) || '[]'); tabs = Array.isArray(a) ? a : []; }
    catch (e) { tabs = []; }
    return tabs;
  }
  function tabsSave() {
    try { localStorage.setItem(TABS_KEY, JSON.stringify(tabs.slice(0, TABS_MAX))); } catch (e) {}
  }
  function homeStrip() {
    var el = document.getElementById('homeTabs');
    if (!el) {
      el = document.createElement('div');
      el.id = 'homeTabs';
      el.className = 'rtabs hometabs';
      el.hidden = true;
      document.body.appendChild(el);
    }
    return el;
  }
  function tabLabel(opt) {
    var t = String((opt && (opt.title || opt.label)) || '').trim();
    if (!t) t = String((opt && opt.id) || 'عدد');
    return t;
  }
  function tabsPaint() {
    var activeId = (issue && issue.id) || '';
    var html = tabs.map(function (t) {
      return '<span class="rtab' + (t.id === activeId ? ' on' : '') + '">' +
        '<button type="button" class="rtabgo" data-tab="' + esc(t.id) + '">' + esc(t.short || t.title || t.id) + '</button>' +
        '<button type="button" class="rtabx" data-tabx="' + esc(t.id) + '" aria-label="اقفل العدد">✕</button></span>';
    }).join('');
    var inReader = box && !box.hidden;
    var bar = box && box.querySelector('#rTabs');
    if (bar) { bar.innerHTML = html; bar.hidden = !tabs.length; }
    var home = homeStrip();
    home.innerHTML = html;
    home.hidden = !tabs.length || inReader;
    document.body.classList.toggle('has-tabs', tabs.length > 0 && !inReader);
  }
  function tabsUpsert(opt) {
    if (!opt || !opt.id) return;
    var i = -1;
    for (var k = 0; k < tabs.length; k++) if (tabs[k].id === opt.id) { i = k; break; }
    var rec = i >= 0 ? tabs[i] : { id: opt.id, page: 1, t: 0 };
    rec.title = tabLabel(opt);
    rec.short = tabLabel(opt);
    rec.sync = opt.sync || ''; rec.text = opt.text || ''; rec.sections = opt.sections || '';
    rec.audio = opt.audio || ''; rec.pdf = opt.pdf || '';
    rec.at = Date.now();
    if (opt.page) rec.page = opt.page;
    if (opt.t) rec.t = opt.t;
    if (i >= 0) tabs.splice(i, 1);
    tabs.unshift(rec);
    tabsSave();
    tabsPaint();
  }
  function tabsCapture() {
    if (!issue || !issue.id) return;
    var rec = null;
    for (var k = 0; k < tabs.length; k++) if (tabs[k].id === issue.id) rec = tabs[k];
    if (!rec) return;
    try { rec.page = curPageNo() || rec.page || 1; } catch (e) {}
    try { if (audio && isFinite(audio.currentTime)) rec.t = Math.max(0, audio.currentTime); } catch (e) {}
    rec.mode = mode;
    tabsSave();
  }
  function tabsSwitch(id) {
    if (!id) return;
    var rec = null;
    for (var k = 0; k < tabs.length; k++) if (tabs[k].id === id) rec = tabs[k];
    if (!rec) return;
    if (issue && issue.id === id && box && !box.hidden) { tabsPaint(); return; }
    tabsCapture();
    if (window.__readerOpenIssueAt) window.__readerOpenIssueAt(id, { page: rec.page || 0, t: rec.t || 0 });
    else if (window.__readerOpenIssue) window.__readerOpenIssue(id);
  }
  function tabsClose(id) {
    var wasActive = !!(issue && issue.id === id);
    tabs = tabs.filter(function (t) { return t.id !== id; });
    tabsSave();
    if (wasActive) {
      if (tabs.length) tabsSwitch(tabs[0].id);
      else { tabsPaint(); close(); return; }
    }
    tabsPaint();
  }
  document.addEventListener('click', function (e) {
    if (!e.target.closest) return;
    var g = e.target.closest('[data-tab]');
    if (g) { e.preventDefault(); tabsSwitch(g.getAttribute('data-tab')); return; }
    var x = e.target.closest('[data-tabx]');
    if (x) { e.preventDefault(); tabsClose(x.getAttribute('data-tabx')); return; }
  });
  tabsLoad();
  homeStrip();
  tabsPaint();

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
      '<button class="vbtn riss" id="rIssues" aria-label="الأعداد"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M5 4h11l3 3v13H5z"/><path d="M8.5 9h7M8.5 13h7M8.5 17h4"/></svg><span>الأعداد</span></button>' +
      '<button class="vbtn rtoc" id="rToc" aria-label="العناوين"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M4 6h16M4 12h16M4 18h10"/></svg><span>العناوين</span></button>' +
      '<button class="vbtn rfindb" id="rFind" aria-label="دوّر في العدد"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><circle cx="11" cy="11" r="6.4"/><path d="M16 16l4 4"/></svg><span>دوّر</span></button>' +
      '<button class="vbtn rmode" id="rMode" aria-label="تبديل العرض">PDF</button>' +
      '<button class="vbtn" id="rFull" aria-label="ملء الشاشة"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M4 9V4h5M20 15v5h-5M20 9V4h-5M4 15v5h5"/></svg></button>' +
      '<button class="vbtn" id="rSet" aria-label="إعدادات">' +
      '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="12" cy="12" r="3.2"/><path d="M12 3v2.2M12 18.8V21M3 12h2.2M18.8 12H21M5.6 5.6l1.6 1.6M16.8 16.8l1.6 1.6M18.4 5.6l-1.6 1.6M7.2 16.8l-1.6 1.6"/></svg></button>' +
      '</div>' +
      '<div class="rprog" id="rProg" role="slider" aria-label="موضع الصوت"><div class="rfill" id="rFill"></div></div>' +
      '<div class="rjumpbar" id="rJumpBar" hidden><select id="rJump" aria-label="اختار العنوان"></select></div>' +
      '<div class="rfind" id="rFindBar" hidden><input id="rFindQ" type="search" placeholder="دوّر في العدد" aria-label="بحث في العدد"><span class="rfN" id="rFindN"></span><button type="button" class="rfB" id="rFindPrev" aria-label="اللي فات">&#8250;</button><button type="button" class="rfB" id="rFindNext" aria-label="اللي بعده">&#8249;</button><button type="button" class="rfB" id="rFindX" aria-label="قفل">&#10005;</button></div>' +
      '<div class="rsecs" id="rSecs"></div>' +
      '<div class="rbody" id="rBody">' +
      '<div class="rpdf" id="rPdf" hidden><canvas id="rCanvas"></canvas><div class="rpdl" id="rPdfMsg"></div></div>' +
      '<div class="rpage" id="rPage"></div>' +
      '<button class="rnav prev" id="rPrev" aria-label="الصفحة اللي فاتت"><em>&#8250;</em></button>' +
      '<button class="rnav next" id="rNext" aria-label="الصفحة اللي بعدها"><em>&#8249;</em></button></div>' +
      '<div class="rfoot">' +
      '<button class="rlink pgopen" id="rPageNo" type="button" aria-label="روح لصفحة"></button>' +
      '<button class="rlink" id="rMark">احفظ المكان</button>' +
      '<button class="rlink" id="rSaved">المحفوظات</button>' +
      '<span id="rTime">٠:٠٠</span>' +
      '</div>' +
      '<div class="rtabs" id="rTabs" hidden></div>' +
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
      '<div class="rsheet" id="rSheet" hidden></div>' +
      '<div class="rsheet rissheet" id="rIssuesSheet" hidden><div class="sheet-head"><span>الأعداد</span>' +
      '<button class="vbtn" id="issClose">✕</button></div><div class="issfilters" id="issSecs"></div>' +
      '<div class="issfilters" id="issDates"></div><div class="tocbody" id="issBody"></div></div>' +
      '<div class="rpdfmini" id="rPdfMini" hidden><button type="button" class="rpminix" id="rPdfExit" aria-label="اقفل وضع الصفحة">✕</button>' +
      '<span class="rpminin" id="rPdfNo"></span></div>' +
      '<button class="rfab" id="rFab" type="button" aria-label="إعدادات العرض">⚙</button>' +
      '<div class="rsheet rdipssheet" id="rDispSheet" hidden><div class="sheet-head"><span>إعدادات العرض</span>' +
      '<button class="vbtn" id="dispClose">✕</button></div><div class="dispbody">' +
      '<label class="displab">حجم الصفحة <span id="dispZoomVal">١٠٠٪</span></label>' +
      '<input id="dispZoom" class="disprange" type="range" min="100" max="260" step="10" value="100">' +
      '<div class="disprow"><span>القلب التلقائي مع الصوت</span><button id="dispAuto" class="astog" type="button">مفتوح</button></div>' +
      '<div class="disprow"><span>ملء الشاشة</span><button id="dispFull" class="astog" type="button">شغّل</button></div>' +
      '<label class="displab">سطوع الصفحة <span id="dispBrightVal">١٠٠٪</span></label>' +
      '<input id="dispBright" class="disprange" type="range" min="40" max="100" step="5" value="100">' +
      '</div></div>' +
      '<div class="rsheet rpagessheet" id="rPagesSheet" hidden><div class="sheet-head"><span>روح لصفحة</span>' +
      '<button class="vbtn" id="pagesClose">✕</button></div><div class="pagegrid" id="pagesGrid"></div></div>' +
      '<div class="rsheet rtocsheet" id="rTocSheet" hidden><div class="sheet-head"><span>العناوين</span>' +
      '<button class="vbtn" id="tocClose">✕</button></div><div class="tocbody" id="tocBody"></div></div>';
    document.body.appendChild(box);

    bodyEl = box.querySelector('#rBody');
    swipeInit(bodyEl);   /* السحب لازم يتفعّل من أول لحظة — مش من حلقة النص بس */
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
    modeBtn = box.querySelector('#rMode');
    pdfEl = box.querySelector('#rPdf');
    canvasEl = box.querySelector('#rCanvas');
    pdfMsgEl = box.querySelector('#rPdfMsg');
    progEl = box.querySelector('#rProg');

    /* ---------- روح لصفحة: اختيار صفحة يودّي الصوت لأول كلمة فيها ---------- */
    var pagesSheet = box.querySelector('#rPagesSheet');
    function pagesTotal() { return mode === 'pdf' ? ((pdfDoc && pdfDoc.numPages) || issuePages || 1) : pageCount(); }
    function pagesPaint() {
      var grid = box.querySelector('#pagesGrid'); if (!grid) return;
      var n = pagesTotal(), cur = mode === 'pdf' ? (pdfPage || 1) : (curPage || 1), h = '';
      for (var k = 1; k <= n; k++) h += '<button class="pgbtn' + (k === cur ? ' on' : '') + '" type="button" data-pg="' + k + '">' + ar(k) + '</button>';
      grid.innerHTML = h;
      var on = grid.querySelector('.pgbtn.on');
      if (on && on.scrollIntoView) { try { on.scrollIntoView({ block: 'center' }); } catch (e) {} }
    }
    function pagesOpen() {
      if (!pagesSheet) return;
      pagesPaint(); pagesSheet.hidden = false;
    }
    function pagesGo(n) {
      if (pagesSheet) pagesSheet.hidden = true;
      if (mode === 'pdf') {
        var tp = pdfTimeForPage(n);
        pdfHold = Date.now() + 3500;
        showPdfPage(n);
        if (audio && tp > 0) { try { audio.currentTime = tp + 0.05; } catch (e) {} }
        hlWord = -1; paintPdfHl(true);
        return;
      }
      var tt = pageStartTime(n);
      if (audio && tt != null) seekTo(tt + 0.05, false, n);
      else renderPage(n);
    }
    if (pageEl2) pageEl2.addEventListener('click', function (e) { e.stopPropagation(); pagesOpen(); });
    if (box.querySelector('#pagesClose')) box.querySelector('#pagesClose').addEventListener('click', function () { pagesSheet.hidden = true; });
    if (box.querySelector('#pagesGrid')) box.querySelector('#pagesGrid').addEventListener('click', function (e) {
      var pb = e.target.closest('[data-pg]'); if (!pb) return;
      pagesGo(+pb.getAttribute('data-pg'));
    });

    /* ---------- شريط التقدم: دوس أو اسحب للتنقل في الصوت ---------- */
    function progSeek(cx) {
      if (!audio || !audio.duration) return;
      var r = progEl.getBoundingClientRect();
      var p = (r.right - cx) / r.width;                  /* الشريط من اليمين للشمال */
      p = Math.min(Math.max(p, 0), 1);
      try { audio.currentTime = p * audio.duration; } catch (e) {}
      paintProg(p * audio.duration, audio.duration);
      if (mode === 'pdf') { pdfHold = Date.now() + 1500; hlWord = -1; paintPdfHl(true); }
    }
    if (progEl) {
      var seeking = false;
      progEl.addEventListener('pointerdown', function (e) {
        seeking = true;
        if (progEl.setPointerCapture) { try { progEl.setPointerCapture(e.pointerId); } catch (er) {} }
        progSeek(e.clientX); e.preventDefault();
      });
      progEl.addEventListener('pointermove', function (e) { if (seeking) progSeek(e.clientX); });
      progEl.addEventListener('pointerup', function () { seeking = false; });
      progEl.addEventListener('pointercancel', function () { seeking = false; });
    }

    /* ---------- الزرار العائم: إعدادات العرض ---------- */
    var fab = box.querySelector('#rFab'), dispSheet = box.querySelector('#rDispSheet');
    var dispZoom = box.querySelector('#dispZoom'), dispZoomVal = box.querySelector('#dispZoomVal');
    var dispAuto = box.querySelector('#dispAuto'), dispBright = box.querySelector('#dispBright'), dispBrightVal = box.querySelector('#dispBrightVal');
    function arPct(v) { return String(Math.round(v)).replace(/[0-9]/g, function (d) { return '٠١٢٣٤٥٦٧٨٩'[+d]; }) + '٪'; }
    function dispSync() {
      var p = prefs();
      var z = Math.round((p.pdfZoom || 1) * 100);
      if (dispZoom) dispZoom.value = z;
      if (dispZoomVal) dispZoomVal.textContent = arPct(z);
      var b = Math.round((p.bright || 1) * 100);
      if (dispBright) dispBright.value = b;
      if (dispBrightVal) dispBrightVal.textContent = arPct(b);
      if (dispAuto) { var on = p.pdfAuto === true; dispAuto.textContent = on ? 'مفتوح' : 'مقفول'; dispAuto.classList.toggle('on', on); }
    }
    function applyBright() {
      var b = prefs().bright || 1;
      if (canvasEl) canvasEl.style.filter = b < 1 ? 'brightness(' + b + ')' : '';
      if (pageEl) pageEl.style.filter = b < 1 ? 'brightness(' + b + ')' : '';
    }
    if (fab) fab.addEventListener('click', function (e) {
      e.stopPropagation();
      if (!dispSheet) return;
      dispSync();
      dispSheet.hidden = false;
    });
    if (box.querySelector('#dispClose')) box.querySelector('#dispClose').addEventListener('click', function () { dispSheet.hidden = true; });
    if (dispZoom) dispZoom.addEventListener('input', function () {
      var z = (+dispZoom.value) / 100;
      setPref('pdfZoom', z);
      if (dispZoomVal) dispZoomVal.textContent = arPct(+dispZoom.value);
      if (mode === 'pdf' && pdfDoc) showPdfPage(pdfPage || 1);
    });
    if (dispAuto) dispAuto.addEventListener('click', function () {
      var on = prefs().pdfAuto !== true;
      setPref('pdfAuto', on);
      dispAuto.textContent = on ? 'مفتوح' : 'مقفول';
      dispAuto.classList.toggle('on', on);
      toast(on ? 'القلب التلقائي اتفعّل' : 'القلب التلقائي اتقفل');
    });
    if (box.querySelector('#dispFull')) box.querySelector('#dispFull').addEventListener('click', function () { dispSheet.hidden = true; toggleFull(); });
    if (dispBright) dispBright.addEventListener('input', function () {
      var b = (+dispBright.value) / 100;
      setPref('bright', b);
      if (dispBrightVal) dispBrightVal.textContent = arPct(+dispBright.value);
      applyBright();
    });
    applyBright();
    var pdfMini = box.querySelector('#rPdfMini'), pdfNo = box.querySelector('#rPdfNo');
    if (box.querySelector('#rPdfExit')) box.querySelector('#rPdfExit').addEventListener('click', function () { if (document.fullscreenElement || document.webkitFullscreenElement) { (document.exitFullscreen || document.webkitExitFullscreen || function () {}).call(document); } box.classList.remove('pdfonly'); if (window.__pdfMiniSync) window.__pdfMiniSync(); });
    function pdfMiniSync() {
      if (!pdfMini) return;
      pdfMini.hidden = !(mode === 'pdf' && box && box.classList.contains('pdfonly'));
      if (pdfNo) pdfNo.textContent = 'صفحة ' + ar((pdfPage || 1)) + ' من ' + ar((pdfDoc && pdfDoc.numPages) || 1);
    }
    window.__pdfMiniSync = pdfMiniSync;
    pdfMiniSync();


    box.querySelector('#rClose').addEventListener('click', close);
    if (box.querySelector('#rIssues')) box.querySelector('#rIssues').addEventListener('click', function () { issOpen(); });
    if (box.querySelector('#issClose')) box.querySelector('#issClose').addEventListener('click', function () { box.querySelector('#rIssuesSheet').hidden = true; });
    if (box.querySelector('#issSecs')) box.querySelector('#issSecs').addEventListener('click', function (ev) {
      var b3 = ev.target.closest('[data-is]'); if (!b3) return; issSec = b3.getAttribute('data-is'); issPaint();
    });
    if (box.querySelector('#issDates')) box.querySelector('#issDates').addEventListener('click', function (ev) {
      var b3 = ev.target.closest('[data-id]'); if (!b3) return; issDate = b3.getAttribute('data-id'); issPaint();
    });
    if (box.querySelector('#issBody')) box.querySelector('#issBody').addEventListener('click', function (ev) {
      var b3 = ev.target.closest('[data-iss]'); if (!b3) return;
      var id = b3.getAttribute('data-iss');
      box.querySelector('#rIssuesSheet').hidden = true;
      if (window.__readerOpenIssue) window.__readerOpenIssue(id);
    });
    if (box.querySelector('#rToc')) box.querySelector('#rToc').addEventListener('click', function () { tocOpen(); });
    if (box.querySelector('#tocClose')) box.querySelector('#tocClose').addEventListener('click', function () { box.querySelector('#rTocSheet').hidden = true; });
    if (box.querySelector('#tocBody')) box.querySelector('#tocBody').addEventListener('click', function (ev) {
      var b2 = ev.target.closest ? ev.target.closest('[data-tocpage]') : null;
      if (!b2) return;
      tocGo(+b2.getAttribute('data-tocpage'), +b2.getAttribute('data-toct') || 0);
    });
    btn.addEventListener('click', toggle);
    box.querySelector('#rSet').addEventListener('click', openSettings);
    var jsel0 = box.querySelector('#rJump');
    if (jsel0) jsel0.addEventListener('change', function () {
      var s2 = sections[+this.value];
      if (!s2) return;
      if (secMode) { playSection(+this.value); return; }
      if (audio && s2.t > 0) seekTo(s2.t + 0.05, true, s2.page);
      else renderPage(s2.page);
    });
    box.querySelector('#rSecs').addEventListener('click', function (e) {
      var b = e.target.closest('[data-sec]');
      if (!b) return;
      var i = +b.getAttribute('data-sec');
      if (secMode) { playSection(i); return; }
      var pg = sections[i].page, tt = sections[i].t;
      if (audio && tt > 0) seekTo(tt + 0.05, true, pg);
      else renderPage(pg);
    });
    speedBtn.addEventListener('click', function () {
      var rates = [1, 1.25, 1.5];
      var i = rates.indexOf(audio ? audio.playbackRate : 1);
      var r = rates[(i + 1) % rates.length];
      if (audio) audio.playbackRate = r;
      speedBtn.textContent = (r === 1 ? '١' : r === 1.25 ? '١٫٢٥' : '١٫٥') + '×';
    });
    modeBtn.addEventListener('click', function () { setMode(mode === 'text' ? 'pdf' : 'text'); });
    var fullBtn = box.querySelector('#rFull');
    if (fullBtn) fullBtn.addEventListener('click', function (e) { e.stopPropagation(); toggleFull(); });
    box.querySelector('#rPrev').addEventListener('click', function (e) { e.stopPropagation(); turn(-1); });
    box.querySelector('#rNext').addEventListener('click', function (e) { e.stopPropagation(); turn(1); });
    box.querySelector('#rMark').addEventListener('click', saveBookmark);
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
      if (act === 'clip') { clipSheet(); return; }
      if (act === 'share') { shareSelection(); return; }
      if (act === 'clear') { clearMarksInSelection(); return; }
    });

    /* ---------- دوّر في العدد (v470): بحث على كل صفحات العدد ---------- */
    var findBar = box.querySelector('#rFindBar'), findQ = box.querySelector('#rFindQ'),
        findN = box.querySelector('#rFindN'), findBtn = box.querySelector('#rFind');
    var allHits = [], hitAt = -1, findLast = '';
    function normFind(s) {
      return String(s || '').replace(/[\u064B-\u0652\u0670\u0640]/g, '')
        .replace(/[\u0623\u0625\u0622\u0671]/g, '\u0627').replace(/\u0649/g, '\u064A')
        .replace(/\u0629/g, '\u0647').replace(/\s+/g, ' ').trim();
    }
    function clearFind() {
      allHits = []; hitAt = -1;
      if (pageEl) pageEl.querySelectorAll('.w.fhit,.w.fcur').forEach(function (w) { w.classList.remove('fhit'); w.classList.remove('fcur'); });
      if (findN) findN.textContent = '';
    }
    function runFind(q) {
      clearFind(); findLast = q || '';
      var nq = normFind(q);
      if (nq.length < 2) return;
      if (!words.length) { if (findN) findN.textContent = 'افتح وضع النص'; return; }
      var ws = words.map(function (w) { return normFind(w.w); });
      var full = '', map = [];
      ws.forEach(function (t, i) {
        if (!t) return;
        if (full) { full += ' '; map.push(i); }
        for (var k = 0; k < t.length; k++) { full += t.charAt(k); map.push(i); }
      });
      var at = full.indexOf(nq), guard = 0;
      while (at >= 0 && guard < 400) {
        var a = map[at], b = map[Math.min(at + nq.length - 1, map.length - 1)];
        if (a != null && b != null) allHits.push([a, b]);
        at = full.indexOf(nq, at + Math.max(1, nq.length)); guard++;
      }
      if (allHits.length) gotoHit(0);
      else if (findN) findN.textContent = 'مفيش';
    }
    function paintHits() {
      if (!pageEl) return;
      pageEl.querySelectorAll('.w.fhit').forEach(function (w) { w.classList.remove('fhit'); });
      pageEl.querySelectorAll('.w.fcur').forEach(function (w) { w.classList.remove('fcur'); });
      allHits.forEach(function (h) {
        for (var i = h[0]; i <= h[1]; i++) { var el = pageEl.querySelector('.w[data-i="' + i + '"]'); if (el) el.classList.add('fhit'); }
      });
      var c = allHits[hitAt];
      if (c) { for (var j = c[0]; j <= c[1]; j++) { var e2 = pageEl.querySelector('.w[data-i="' + j + '"]'); if (e2) e2.classList.add('fcur'); } }
      var cur = pageEl.querySelector('.w.fcur');
      if (cur && cur.scrollIntoView) cur.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
    function gotoHit(i) {
      if (!allHits.length) return;
      hitAt = ((i % allHits.length) + allHits.length) % allHits.length;
      if (findN) findN.textContent = ar(hitAt + 1) + ' من ' + ar(allHits.length);
      var w = words[allHits[hitAt][0]];
      var pg = w ? w.page : 0;
      if (pg && pg !== curPage) {
        renderPage(pg);
        setTimeout(paintHits, 240);
      } else {
        paintHits();
      }
    }
    if (findBtn) findBtn.addEventListener('click', function () {
      if (mode === 'pdf') setMode('text');
      findBar.hidden = !findBar.hidden;
      if (!findBar.hidden) setTimeout(function () { try { findQ.focus(); } catch (e) {} }, 60);
    });
    var findT = null;
    if (findQ) {
      findQ.addEventListener('input', function () {
        clearTimeout(findT);
        findT = setTimeout(function () { runFind(findQ.value); }, 220);
      });
      findQ.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') {
          e.preventDefault();
          if (!allHits.length) runFind(findQ.value);
          else gotoHit(hitAt + (e.shiftKey ? -1 : 1));
        }
      });
    }
    var fNext = box.querySelector('#rFindNext'), fPrev = box.querySelector('#rFindPrev'), fX = box.querySelector('#rFindX');
    if (fNext) fNext.addEventListener('click', function () { if (!allHits.length) runFind(findQ.value); else gotoHit(hitAt + 1); });
    if (fPrev) fPrev.addEventListener('click', function () { if (!allHits.length) runFind(findQ.value); else gotoHit(hitAt - 1); });
    if (fX) fX.addEventListener('click', function () { findBar.hidden = true; clearFind(); });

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

  /* ---------- قلب الصفحة زي الكتاب ---------- */
  var flipCur = null;
  var REDUCE = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  function endFlip() { if (flipCur) { try { flipCur.wrap.remove(); } catch (e) {} flipCur = null; } }
  /* ===== تقليب زي الكتاب: الورقة بتلف حوالين كعب الصفحة، وشكلها بيبان طول الحركة ===== */
  var FLIPMS = 620;
  function flipRect() {
    if (!bodyEl) return null;
    var rb = bodyEl.getBoundingClientRect();
    if (!rb.width || !rb.height) return null;
    if (mode === 'pdf' && (!canvasEl || !canvasEl.width)) return null;
    return rb;
  }
  function flipBegin(dir) {
    if (mode === 'pdf') return null;
    endFlip();
    var fr = flipRect();
    if (!fr) return null;
    var r = fr;
    if (REDUCE || (doc && doc.frame)) {
      var w2 = document.createElement('div'); w2.className = 'rflip3';
      w2.style.cssText = 'left:' + r.left + 'px;top:' + r.top + 'px;width:' + r.width + 'px;height:' + r.height + 'px';
      var sh2 = document.createElement('div'); sh2.className = 'rflipshade'; sh2.style.opacity = '.55';
      w2.appendChild(sh2); document.body.appendChild(w2);
      flipCur = { wrap: w2, leaf: sh2, shade: sh2, dir: dir, reduce: true };
      return flipCur;
    }
    var wrap = document.createElement('div'); wrap.className = 'rflip3';
    wrap.style.cssText = 'left:' + r.left + 'px;top:' + r.top + 'px;width:' + r.width + 'px;height:' + r.height + 'px';
    var leaf = document.createElement('div'); leaf.className = 'rleaf3';
    var front = document.createElement('div'); front.className = 'rface front';
    if (mode === 'pdf') {
      var im = new Image();
      try { im.src = canvasEl.toDataURL('image/jpeg', 0.55); } catch (e) { return null; }
      var cr = canvasEl.getBoundingClientRect();
      im.style.cssText = 'display:block;position:absolute;border-radius:10px;' +
        'left:' + Math.max(0, cr.left - r.left) + 'px;top:' + Math.max(0, cr.top - r.top) + 'px;' +
        'width:' + cr.width + 'px;height:' + cr.height + 'px';
      front.style.background = '#080807';
      front.appendChild(im);
    } else {
      var cs = getComputedStyle(bodyEl);
      var inner = pageEl.cloneNode(true); inner.removeAttribute('id');
      var holder = document.createElement('div');
      holder.style.transform = 'translateY(' + (-bodyEl.scrollTop) + 'px)';
      holder.appendChild(inner); front.appendChild(holder);
      front.style.padding = cs.padding;
      front.style.background = '#080807';
    }
    var back = document.createElement('div'); back.className = 'rface back';
    leaf.appendChild(front); leaf.appendChild(back);
    var shade = document.createElement('div'); shade.className = 'rflipshade';
    wrap.appendChild(shade); wrap.appendChild(leaf);
    document.body.appendChild(wrap);
    flipCur = { wrap: wrap, leaf: leaf, shade: shade, dir: dir };
    return flipCur;
  }
  function flipGo(f) {
    if (!f || f !== flipCur) return;
    var done = function () { if (flipCur === f) endFlip(); };
    if (f.reduce) {
      var fa = f.shade.animate([{ opacity: .55 }, { opacity: 0 }], { duration: 240, fill: 'forwards' });
      fa.onfinish = done; setTimeout(done, 600);
      return;
    }
    var next = f.dir > 0;
    /* RTL: كعب الورقة على اليمين للصفحة الجاية، وعلى الشمال للّي فاتت */
    f.leaf.style.transformOrigin = next ? 'right center' : 'left center';
    var to = next ? 168 : -168;
    var an = f.leaf.animate([
      { transform: 'rotateY(0deg)', opacity: 1, offset: 0 },
      { transform: 'rotateY(' + (to * 0.45) + 'deg)', opacity: 1, offset: 0.45 },
      { transform: 'rotateY(' + (to * 0.85) + 'deg)', opacity: 1, offset: 0.85 },
      { transform: 'rotateY(' + to + 'deg)', opacity: 0, offset: 1 }
    ], { duration: FLIPMS, easing: 'cubic-bezier(.34,.06,.36,1)', fill: 'forwards' });
    if (f.shade.animate) f.shade.animate([{ opacity: .42 }, { opacity: 0 }], { duration: FLIPMS, easing: 'ease-out', fill: 'forwards' });
    an.onfinish = done; setTimeout(done, FLIPMS + 500);
  }

  function swipeInit(el) {
    if (!el || el.__swInit) return;
    el.__swInit = 1;
    var x0 = 0, y0 = 0, t0 = 0, ok = false, hadSel = false, horiz = false;
    el.addEventListener('touchstart', function (e) {
      ok = e.touches.length === 1 && !(window.visualViewport && window.visualViewport.scale > 1.05);
      if (ok) {
        x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; t0 = Date.now();
        horiz = false;
        var s0 = window.getSelection && window.getSelection();
        hadSel = !!(s0 && !s0.isCollapsed);
      }
    }, { passive: true });
    /* سحب أفقي واضح: نمنع المتصفح إنه يسكرول بيه بدل ما يقلب الصفحة */
    el.addEventListener('touchmove', function (e) {
      if (!ok || e.touches.length !== 1) return;
      var t = e.touches[0], dx = Math.abs(t.clientX - x0), dy = Math.abs(t.clientY - y0);
      if (dx > 12 && dx > dy * 1.4) {
        horiz = true;
        if (e.cancelable) e.preventDefault();
      }
    }, { passive: false });
    el.addEventListener('touchend', function (e) {
      if (!ok) return; ok = false;
      var t = e.changedTouches[0], dx = t.clientX - x0, dy = t.clientY - y0;
      var sel = window.getSelection && window.getSelection();
      if (hadSel || (sel && !sel.isCollapsed && !horiz)) return;
      if (Math.abs(dx) < 50 || Math.abs(dx) < Math.abs(dy) * 1.6 || Date.now() - t0 > 900) return;
      turn(dx < 0 ? 1 : -1);
    }, { passive: true });
  }
  function turn(dir) {
    if (mode === 'pdf') { pdfStep(dir); return; }
    if (!doc) return;
    var n = curPage + dir;
    if (n < 1 || n > pageCount()) return;
    var t = pageStartTime(n);
    /* قسم له ملفه الصوتي؟ لو الصفحة في قسم تاني نروح لمقطعه من أوله، ولو نفس القسم نكمّل */
    if (secMode && secMan && sections.length) {
      var want = -1;
      for (var k = 0; k < sections.length; k++) if (sections[k].page <= n) want = k;
      renderPage(n);
      if (want >= 0 && want !== curSec) secForPage();
      return;
    }
    /* ملف صوت واحد: نروح لبداية الصفحة (مش لأول العدد) */
    if (audio && t != null) audio.currentTime = t + 0.05;
    renderPage(n);
  }

  var WMK = '<div class="wmkname" aria-hidden="true">مينا فرج</div>';
  function renderPage(n) {
    if (!doc) return;
    if (doc.frame) {
      if (frameEl) frameShow(n);
      return;
    }
    if (doc.htmlPages) {
      if (n < 1 || n > doc.htmlPages.length) return;
      var hdir = (curPage > 0 && Math.abs(n - curPage) === 1) ? n - curPage : 0;
      var hf = hdir ? flipBegin(hdir) : null;
      curPage = n;
      pageEl.innerHTML = doc.htmlPages[n - 1];
      pageEl2.textContent = pageLabel(n, doc.htmlPages.length);
      bodyEl.scrollTop = 0;
      curIdx = -1;
      if (hf) flipGo(hf);
      return;
    }
    var pgX = doc.pages[n - 1];
    /* صفحة مش موجودة في السينك، أو موجودة فاضية (صفحة المصادر): بتترسم من ملف الـPDF */
    if (!pgX || !pgX.blocks || !pgX.blocks.length) {
      if (doc.pdf && issuePages && n <= issuePages) { renderUntimed(n); return; }
      if (!pgX) return;
    }
    var fdir = (curPage > 0 && Math.abs(n - curPage) === 1 && mode !== 'pdf') ? n - curPage : 0;
    var ff = fdir ? flipBegin(fdir) : null;
    curPage = n;
    var page = doc.pages[n - 1];
    var LATW = /^[A-Za-z0-9'\u2019.,:;()\/&%+\-]+$/;
    function wordHtml(w) {
      var cls = 'w';
      var ms = marksFor(w._i);
      if (ms.length) cls += ' hl' + ms[ms.length - 1].color + (ms[ms.length - 1].note ? ' hasn' : '');
      var isRef = /^[\(]?[^()]*\d+\s*[:\uFF1A]\s*\d+[\)]?$/.test(w.w) || /^(\u0627\u0644\u0645\u0635\u062f\u0631|\u0645\u0631\u062c\u0639)[:\uFF1A]?$/.test(w.w);
      var wtxt = esc(w.w).replace(/[\u064B-\u0655\u0670\u06D6-\u06ED]/g, function (ch) { return '<i class="tk">' + ch + '</i>'; });
      var span = '<span class="' + cls + '" data-i="' + w._i + '">' + wtxt + '</span>';
      if (isRef) span = '<span class="ref">' + span + '</span>';
      return span;
    }
    pageEl.innerHTML = WMK + page.blocks.map(function (b) {
      var parts = [], i = 0, ws = b.words;
      while (i < ws.length) {
        var w = ws[i], lat = /^[A-Za-z]/.test(w.w) && LATW.test(w.w);
        if (lat) {
          var run = [w], j = i + 1;
          while (j < ws.length && run.length < 5) {
            var nx = ws[j];
            if (!(/^[A-Za-z]/.test(nx.w) && LATW.test(nx.w))) break;
            run.push(nx); j++;
          }
          if (run.length > 1) { parts.push('<span class="lat">' + run.map(wordHtml).join(' ') + '</span>'); i = j; continue; }
        }
        parts.push(wordHtml(w));
        i++;
      }
      var inner = parts.join(' ');
      if (b.type === 'h2') return '<h3 class="rh">' + inner + '</h3>';
      if (b.type === 'h3') return '<h4 class="rh rh3">' + inner + '</h4>';
      return '<p class="rp">' + inner + '</p>';
    }).join('');
    pageEl2.textContent = pageLabel(n, doc.pages.length);
    bodyEl.scrollTop = 0;
    curIdx = -1;
    paintSecs();
    tocMark();
    if (ff) flipGo(ff);
  }

  /* ===== قائمة الأعداد جوه القارئ (v171) ===== */
  var issSec = 'all', issDate = 'all';
  function issPaint() {
    var body = box && box.querySelector('#issBody');
    if (!body || !window.__readerIssues) return;
    var all = window.__readerIssues();
    all.sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : (a.section > b.section ? 1 : -1); });
    var dates = [], secs = [];
    all.forEach(function (i) { if (dates.indexOf(i.date) < 0) dates.push(i.date); if (secs.indexOf(i.section) < 0) secs.push(i.section); });
    var sc = ['<button class="chip' + (issSec === 'all' ? ' on' : '') + '" data-is="all">كل الأقسام</button>'];
    secs.forEach(function (id) {
      var one = null;
      for (var i = 0; i < all.length; i++) if (all[i].section === id) { one = all[i]; break; }
      sc.push('<button class="chip' + (issSec === id ? ' on' : '') + '" data-is="' + esc(id) + '">' + esc(one.short) + '</button>');
    });
    var dc = ['<button class="chip' + (issDate === 'all' ? ' on' : '') + '" data-id="all">كل التواريخ</button>'];
    dates.forEach(function (d) {
      var one = null;
      for (var i = 0; i < all.length; i++) if (all[i].date === d) { one = all[i]; break; }
      dc.push('<button class="chip' + (issDate === d ? ' on' : '') + '" data-id="' + esc(d) + '">' + esc(one.label) + '</button>');
    });
    var e1 = box.querySelector('#issSecs'), e2 = box.querySelector('#issDates');
    if (e1) e1.innerHTML = sc.join('');
    if (e2) e2.innerHTML = dc.join('');
    var list = all.filter(function (i) {
      return (issSec === 'all' || i.section === issSec) && (issDate === 'all' || i.date === issDate);
    });
    var curId = (issue && issue.id) || '';
    body.innerHTML = list.length ? list.map(function (i) {
      return '<button class="tocrow' + (i.id === curId ? ' on' : '') + '" type="button" data-iss="' + esc(i.id) + '">' +
        '<span class="toctitle">' + esc(i.sectionName) + ' — ' + esc(i.label) + '</span>' +
        '<span class="isspages">' + (i.pages ? ar(i.pages) + ' صفحة' : '') + (i.audio ? ' 🎧' : '') + '</span></button>';
    }).join('') : '<p class="sempty">مفيش أعداد بالفلاتر دي</p>';
  }
  function issOpen() {
    var sh = box && box.querySelector('#rIssuesSheet');
    if (!sh) return;
    issPaint();
    sh.hidden = false;
    var on = sh.querySelector('.tocrow.on');
    if (on && on.scrollIntoView) { try { on.scrollIntoView({ block: 'center' }); } catch (e) {} }
  }

  /* ===== قائمة العناوين المنسدلة في القارئ (v169) ===== */
  function tocEls() {
    return { sheet: box && box.querySelector('#rTocSheet'), body: box && box.querySelector('#tocBody') };
  }
  function tocItems() {
    var out = [];
    if (sections && sections.length) {
      sections.forEach(function (s2) { out.push({ title: s2.title || '', page: s2.page || 1, t: s2.t || 0 }); });
    } else if (doc && doc.pages) {
      doc.pages.forEach(function (p) {
        (p.blocks || []).forEach(function (b) {
          if ((b.type === 'h2' || b.type === 'h3') && b.words && b.words.length) {
            out.push({ title: b.words.map(function (w) { return w.w; }).join(' '), page: p.n || 1, t: (b.words[0] && b.words[0].t0) || 0 });
          }
        });
      });
    }
    return out;
  }
  function curPageNo() { return mode === 'pdf' ? (pdfPage || 1) : (curPage || 1); }
  function tocMark() {
    var e = tocEls(); if (!e.sheet || e.sheet.hidden) return;
    var items = e.body.querySelectorAll('[data-tocpage]');
    if (!items.length) return;
    var cp = curPageNo(), best = 0;
    items.forEach(function (it, i) { if ((+it.getAttribute('data-tocpage')) <= cp) best = i; });
    items.forEach(function (it, i) { it.classList.toggle('on', i === best); });
    var on = items[best];
    if (on && on.scrollIntoView) { try { on.scrollIntoView({ block: 'nearest' }); } catch (err) {} }
  }
  function tocPaint() {
    var e = tocEls(); if (!e.body) return;
    var items = tocItems();
    if (!items.length) {
      e.body.innerHTML = '<p class="sempty">العدد ده مفيش له عناوين — العناوين بتظهر لما يكون فيه ملف نص أو مزامنة.</p>';
      return;
    }
    e.body.innerHTML = items.map(function (it, i) {
      return '<button class="tocrow" type="button" data-tocpage="' + it.page + '" data-toct="' + it.t + '" data-toci="' + i + '">' +
        '<span class="tocnum">' + ar(it.page) + '</span><span class="toctitle">' + esc(it.title) + '</span></button>';
    }).join('');
  }
  function tocOpen() {
    var e = tocEls(); if (!e.sheet) return;
    tocPaint();
    e.sheet.hidden = false;
    tocMark();
  }
  function tocGo(page, t) {
    pdfHold = Date.now() + 9000;
    var e = tocEls(); if (e.sheet) e.sheet.hidden = true;
    /* العنوان بيودّي لمكانه بالظبط: وقت العنوان نفسه لو موجود، وإلا أول الكلمة في الصفحة */
    if (mode === 'pdf') {
      showPdfPage(pdfPageOf(page));
      if (audio) {
        var pt = t > 0 ? t : pdfTimeForPage(page);
        if (audio.paused) play();                 /* play() بيظبط الوقت على صفحة النص القديمة — فبنحدد الوقت بعده */
        if (pt > 0) { try { audio.currentTime = pt + 0.05; } catch (er) {} }
      }
      return;
    }
    if (audio) {
      renderPage(page);                           /* الأول الصفحة، عشان play() مايرجعش لأول العدد */
      if (audio.paused) play();
      if (t > 0) { try { audio.currentTime = t + 0.05; } catch (er) {} }
      return;
    }
    renderPage(page);
  }

  function buildSections() {
    computePdfPages();
    sections = [];
    if (doc.sections && doc.sections.length) {
      doc.sections.forEach(function (s2) {
        sections.push({ title: s2.title, page: s2.page || 1, t: s2.t || 0, est: !!s2.est });
      });
      paintSecsBar();
      return;
    }
    var want = 'h2', anyH2 = false;
    doc.pages.forEach(function (p) { p.blocks.forEach(function (b) { if (b.type === 'h2' && b.words.length) anyH2 = true; }); });
    if (!anyH2) want = 'h3';
    doc.pages.forEach(function (p) {
      p.blocks.forEach(function (b) {
        if (b.type !== want || !b.words.length) return;
        var t = b.words.map(function (w) { return w.w; }).join(' ');
        sections.push({ title: t, page: p.n, t: b.words[0].t0 });
      });
    });
    paintSecsBar();
  }

  /* v335: شريط العناوين لازم يتصفّر مع كل عدد جديد — من غير كده عناوين العدد
     اللي فتحته قبل كده (مثلا موضوع النشرة الروحية) تفضل ظاهرة في عدد تاني */
  function clearSecsUI() {
    if (!box) return;
    var bar = box.querySelector('#rSecs'), jb = box.querySelector('#rJumpBar'), js = box.querySelector('#rJump');
    if (bar) { bar.innerHTML = ''; bar.hidden = true; }
    if (js) js.innerHTML = '';
    if (jb) jb.hidden = true;
  }

  function paintSecsBar() {
    var bar = box.querySelector('#rSecs');
    if (!bar) return;
    var jb = box.querySelector('#rJumpBar'), jsel = box.querySelector('#rJump');
    if (sections.length < 2) {
      bar.innerHTML = ''; bar.hidden = true;
      if (jsel) jsel.innerHTML = '';
      if (jb) jb.hidden = true;
      return;
    }
    bar.hidden = false;
    bar.innerHTML = sections.map(function (s2, i) {
      return '<button class="rchip' + (s2.est ? ' est' : '') + '" data-sec="' + i + '">' + esc(s2.title) + '</button>';
    }).join('');
    if (jsel) {
      jsel.innerHTML = sections.map(function (s2, i) {
        return '<option value="' + i + '">' + esc(s2.title) + (s2.est ? ' — تقديري' : '') + '</option>';
      }).join('');
      if (jb) jb.hidden = false;
    }
  }

  function paintSecs() {
    if (!sections.length) return;
    var cur = -1;
    if (secMode && curSec >= 0 && sections[curSec]) {
      box.querySelectorAll('#rSecs .rchip').forEach(function (c, i) { c.classList.toggle('on', i === curSec); });
      var onc = box.querySelector('#rSecs .rchip.on');
      if (onc) onc.scrollIntoView({ block: 'nearest', inline: 'center' });
      var js = box.querySelector('#rJump');
      if (js) js.value = String(curSec);
      return;
    }
    var hasT = false;
    for (var k = 0; k < sections.length; k++) if (sections[k].t > 0) { hasT = true; break; }
    if (hasT && audio && audio.currentTime > 0.2) {
      var at = audio.currentTime - (prefs().offset || 0);
      for (var j = 0; j < sections.length; j++) if (sections[j].t <= at + 0.15) cur = j;
    } else {
      for (var i = 0; i < sections.length; i++) if (sections[i].page <= curPage) cur = i;
    }
    box.querySelectorAll('#rSecs .rchip').forEach(function (c, i) {
      c.classList.toggle('on', i === cur);
    });
    var on = box.querySelector('#rSecs .rchip.on');
    if (on) on.scrollIntoView({ block: 'nearest', inline: 'center' });
    var jsel = box.querySelector('#rJump');
    if (jsel && cur >= 0) jsel.value = String(cur);
  }

  function applyPrefs() {
    var p = prefs();
    var fs = p.font || 19;
    var page = box.querySelector('#rPage');
    page.style.fontSize = fs + 'px';
    page.style.setProperty('--ink', p.ink || '');
    if (issue && issue.logo) {
      page.style.backgroundImage = 'url("' + issue.logo + '")';
      page.classList.add('haslogo');
    } else {
      page.classList.remove('haslogo');
    }
    if (audio) audio.volume = p.vol == null ? 1 : p.vol;
    box.className = 'reader theme-' + (p.theme || 'dark');
  }

  function nudgeOffset(delta) {
    var p = prefs(), off = Math.max(-3, Math.min(3, (p.offset || 0) + delta));
    setPref('offset', off);
    var v = sheetEl.querySelector('#offVal');
    if (v) v.textContent = (off > 0 ? '+' : off < 0 ? '−' : '') + ar(Math.abs(off).toFixed(1));
  }

  /* ---------- نص العدد: HTML أو نص عادي (من غير استخراج من الـPDF) ---------- */
  var DROP = ['SCRIPT', 'STYLE', 'LINK', 'IFRAME', 'OBJECT', 'EMBED', 'VIDEO', 'AUDIO', 'FORM', 'INPUT', 'BUTTON', 'NAV', 'FOOTER'];
  /* تنظيف علامات التصميم اللي ملهاش معنى في النص */
  var PIPES = /[|\u00A6\u2016\uFF5C\u2502\u2503\u2758]/g;
  var LEADGLYPH = /^[\s\u2022\u00B7\u25C6\u25C7\u25AA\u25AB\u25CF\u25CB\u25A0\u25A1\u25BA\u25B6\u25C4\u2605\u2606\u2713\u2714\u2715\u2716\u2013\u2014\u2015\u2043\u2219\u00BB\u00AB\-*~]+/;
  function cleanTxt(t) {
    t = String(t || '').replace(PIPES, ' ').replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069]/g, '');
    t = t.replace(/\s+/g, ' ').trim();
    t = t.replace(LEADGLYPH, '').trim();
    return t;
  }
  var BLOCKTAGS = /^(H1|H2|H3|H4|H5|H6|P|LI|UL|OL|TABLE|FIGURE|IMG|BLOCKQUOTE|HR|PRE|DIV)$/;
  function flattenBlocks(node, out) {
    var kids = Array.prototype.slice.call(node.children);
    if (!kids.length) {
      if ((node.textContent || '').trim()) out.push(node);
      return;
    }
    kids.forEach(function (k) {
      if (/^(H1|H2|H3|H4|H5|H6|P|LI|UL|OL|TABLE|FIGURE|IMG|BLOCKQUOTE|HR|PRE)$/.test(k.tagName)) out.push(k);
      else flattenBlocks(k, out);
    });
  }
  function htmlToDoc(html, opt) {
    var d = document.implementation.createHTMLDocument('');
    d.body.innerHTML = html;
    DROP.forEach(function (tag) {
      var els = d.body.querySelectorAll(tag.toLowerCase());
      for (var i = 0; i < els.length; i++) { if (els[i].parentNode) els[i].parentNode.removeChild(els[i]); }
    });
    var blocks = [];
    flattenBlocks(d.body, blocks);
    var pages = [], cur = '', curLen = 0;
    blocks.forEach(function (n) {
      var txt = (n.textContent || '').replace(/\s+/g, ' ').trim();
      if (!txt && n.tagName !== 'IMG' && n.tagName !== 'HR') return;
      var len = txt.length;
      if (cur && curLen + len > 700) { pages.push(cur); cur = ''; curLen = 0; }
      cur += n.outerHTML;
      curLen += len;
    });
    if (cur) pages.push(cur);
    if (!pages.length) return null;
    return { htmlPages: pages, pages: [], textOnly: true, pdf: opt.pdf || '', id: opt.id || '' };
  }
  var INL = /^(SPAN|B|I|A|EM|STRONG|U|S|SMALL|SUP|SUB|BR|FONT|MARK|CODE|ABBR|CITE|Q|TIME|WBR|NOBR|BIG|TT|LABEL|INS|DEL)$/;
  /* سطور عنصر فيه <br> — كل سطر فقرة لوحده */
  function brLines(el) {
    var h = String(el.innerHTML || '').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ' ');
    var dv = document.createElement('div');
    dv.innerHTML = h;
    return String(dv.textContent || '').split('\n')
      .map(function (x) { return cleanTxt(x); })
      .filter(function (x) { return x.length > 0; });
  }
  function hasBr(el) { try { return !!el.querySelector('br'); } catch (e) { return false; } }
  function htmlToTextBlocks(html) {
    var d = document.implementation.createHTMLDocument('');
    var bm = /<body[^>]*>([\s\S]*?)<\/body>/i.exec(String(html || ''));
    d.body.innerHTML = bm ? bm[1] : html;
    DROP.forEach(function (tag) {
      var els = d.body.querySelectorAll(tag.toLowerCase());
      for (var i = 0; i < els.length; i++) { if (els[i].parentNode) els[i].parentNode.removeChild(els[i]); }
    });
    var out = [];
    var pushP = function (el) {
      if (hasBr(el)) { brLines(el).forEach(function (ln) { out.push({ type: 'p', text: ln }); }); return; }
      var t = cleanTxt(el.textContent);
      if (t) out.push({ type: 'p', text: t });
    };
    (function walk(node) {
      var kids = Array.prototype.slice.call(node.children);
      if (!kids.length) return;
      kids.forEach(function (k) {
        if (/^(H1|H2|H3|H4|H5|H6)$/.test(k.tagName)) {
          var t = cleanTxt(k.textContent);
          if (t) out.push({ type: /^H[12]$/.test(k.tagName) ? 'h2' : 'h3', text: t });
          return;
        }
        if (/^(P|LI|BLOCKQUOTE|TD|TH|FIGCAPTION|PRE|DT|DD|ADDRESS)$/.test(k.tagName)) { pushP(k); return; }
        if (/^(UL|OL|TABLE|FIGURE|IMG|HR)$/.test(k.tagName)) { pushP(k); return; }
        var ks = Array.prototype.slice.call(k.children);
        var inlineOnly = ks.length === 0 || ks.every(function (c) { return INL.test(c.tagName); });
        if (inlineOnly) { pushP(k); return; }
        walk(k);
      });
    })(d.body);
    return out;
  }
  function blocksToDoc(blocks, opt) {
    if (!blocks.length) return null;
    var pages = [], cur = [], size = 0;
    blocks.forEach(function (b) {
      if (cur.length && ((b.type === 'h2' && size > 300) || size + b.text.length > 1100)) { pages.push(cur); cur = []; size = 0; }
      cur.push({ type: b.type, words: b.text.split(' ').map(function (w) { return { w: w, t0: 0, t1: 0 }; }) });
      size += b.text.length;
    });
    if (cur.length) pages.push(cur);
    return { pages: pages.map(function (b, i) { return { n: i + 1, blocks: b }; }), textOnly: true, pdf: opt.pdf || '', id: opt.id || '' };
  }

  function textToDoc(txt, opt) {
    var blocks = [], buf = '';
    var push = function (t, type) {
      t = cleanTxt(t);
      if (!t) return;
      blocks.push({ type: type || 'p', words: t.split(' ').map(function (w) { return { w: w, t0: 0, t1: 0 }; }) });
    };
    txt.split(/\r?\n/).forEach(function (line) {
      var l = line.trim();
      if (!l) { if (buf) { push(buf); buf = ''; } return; }
      if (l.indexOf('===') === 0 || (l.indexOf('---') === 0 && l.lastIndexOf('---') > 2)) {
        if (buf) { push(buf); buf = ''; }
        push(l.replace(/^[=\-]+|[=\-]+$/g, ' '), 'h2');
        return;
      }
      buf += (buf ? ' ' : '') + l;
    });
    if (buf) push(buf);
    if (!blocks.length) return null;
    var pages = [], cur = [], size = 0;
    blocks.forEach(function (b) {
      var len = b.words.map(function (w) { return w.w; }).join(' ').length;
      if (cur.length && (b.type === 'h2' || size + len > 1100)) { pages.push(cur); cur = []; size = 0; }
      cur.push(b); size += len;
    });
    if (cur.length) pages.push(cur);
    return { pages: pages.map(function (b, i) { return { n: i + 1, blocks: b }; }), textOnly: true, pdf: opt.pdf || '', id: opt.id || '' };
  }
  /* تقسيم النص لنفس عدد صفحات العدد (الـPDF) — عشان رقم الصفحة يبقى واحد وميتكررش */
  function repageDoc(d, N) {
    if (!d || !d.pages || !d.pages.length || !N || d.pages.length === N) return d;
    var blen = function (b) { return b.words.map(function (w) { return w.w; }).join(' ').length; };
    var all = [];
    d.pages.forEach(function (p) { p.blocks.forEach(function (b) { if (b.words && b.words.length) all.push(b); }); });
    if (!all.length || all.length < N) return d;
    var total = 0;
    all.forEach(function (b) { total += blen(b); });
    if (!total) return d;
    var per = total / N, pages = [], cur = [], size = 0;
    function closePage() { pages.push(cur); cur = []; size = 0; }
    function pushPart(type, words) { cur.push({ type: type, words: words }); size += blen({ words: words }); }
    all.forEach(function (b) {
      var words = b.words.slice();
      while (words.length) {
        var room = per - size;
        if (room < per * 0.35 && cur.length) { closePage(); room = per - size; }
        var used = blen({ words: words });
        if (used > room) {
          var cut = 0, acc = 0;
          for (var i = 0; i < words.length; i++) { acc += (i ? 1 : 0) + words[i].w.length; if (acc > room) break; cut = i + 1; }
          if (cut > 0 && cut < words.length) {
            pushPart(b.type, words.slice(0, cut));
            words = words.slice(cut);
            closePage();
            continue;
          }
        }
        pushPart(b.type, words);
        words = [];
      }
    });
    if (cur.length) pages.push(cur);
    /* لو طلعت أقل من العدد: نقسّم أطول صفحة لنصين لحد ما نوصل للعدد */
    var guard = 0;
    while (pages.length < N && guard++ < 200) {
      var big = 0, bigLen = -1;
      for (var k = 0; k < pages.length; k++) {
        var L = 0;
        pages[k].forEach(function (b) { L += blen(b); });
        if (L > bigLen) { bigLen = L; big = k; }
      }
      var pg = pages[big], acc2 = 0, cutAt = -1, half = bigLen / 2;
      for (var j = 0; j < pg.length; j++) { acc2 += blen(pg[j]); if (acc2 >= half) { cutAt = j; break; } }
      if (cutAt < 1 || cutAt >= pg.length) break;
      pages.splice(big, 1, pg.slice(0, cutAt), pg.slice(cutAt));
    }
    /* ولو طلعت أكتر: نلمّ الزيادة في الأخيرة */
    while (pages.length > N) {
      var last = pages.pop();
      pages[pages.length - 1] = pages[pages.length - 1].concat(last);
    }
    if (!pages.length) return d;
    if (window.__repageLog) console.log('repage', d.pages.length, N, '->', pages.length);
    /* نمرّر hold من ملف المزامنة للصفحات المبنية، عشان قاعدة القلب تشتغل */
    var holdOf = {};
    (sd.pages || []).forEach(function (p, i2) { if (p && typeof p.hold === 'number' && p.hold > 0) holdOf[i2 + 1] = p.hold; });
    return { pages: pages.map(function (b, i) {
      var pg2 = { n: i + 1, blocks: b };
      if (holdOf[i + 1]) pg2.hold = holdOf[i + 1];
      return pg2;
    }), textOnly: true, pdf: d.pdf || '', id: d.id || '' };
  }

  /* توزيع النص على صفحات الـPDF بنِسَب كلمات كل صفحة من ملف المزامنة،
     والقطع عند أقرب نهاية جملة أو نهاية فقرة */
  function repageBySync(d, counts) {
    var N = counts ? counts.length : 0;
    if (!d || !d.pages || !d.pages.length || N < 2) return repageDoc(d, N);
    var blocks = [];
    d.pages.forEach(function (p) { p.blocks.forEach(function (b) { if (b.words && b.words.length) blocks.push(b); }); });
    if (!blocks.length) return repageDoc(d, N);
    var flat = [];
    blocks.forEach(function (b) {
      b.words.forEach(function (w, i) { flat.push({ w: w, type: b.type, be: i === b.words.length - 1 }); });
    });
    var W = flat.length, tot = 0;
    counts.forEach(function (c) { tot += c; });
    if (!tot || W < N) return repageDoc(d, N);
    var bounds = [0], cum = 0;
    for (var i = 0; i < N - 1; i++) { cum += counts[i]; bounds.push(Math.round(cum / tot * W)); }
    bounds.push(W);
    var isEnd = function (k) {
      var f = flat[k];
      if (!f) return false;
      var w = (f.w && f.w.w) || '';
      return /[.!؟…»"”]$/.test(w) || !!f.be;
    };
    var avg = W / N, rad = Math.max(4, Math.round(avg * 0.2));
    var snapped = 0, fallback = 0;
    for (var bi = 1; bi < N; bi++) {
      var b0 = bounds[bi], prev = bounds[bi - 1];
      var lo = Math.max(prev + 2, b0 - rad);
      var hi = Math.min(W - (N - bi) - 1, b0 + rad);
      var pick = -1, bestD = 1e9;
      for (var k = lo; k <= hi; k++) {
        if (!isEnd(k)) continue;
        var dist = Math.abs(k - b0);
        if (dist < bestD) { bestD = dist; pick = k; }
      }
      if (pick > 0 && (pick - prev) >= avg * 0.5 && (W - pick) >= (N - bi) * avg * 0.5) {
        if (pick !== b0) snapped++;
        bounds[bi] = pick;
      } else { fallback++; bounds[bi] = b0; }
      if (bounds[bi] <= prev) bounds[bi] = prev + 1;
    }
    var pages = [], minRatio = 9;
    for (var pi = 0; pi < N; pi++) {
      var a = bounds[pi], z = bounds[pi + 1], out = [], cur = null, ended = true, cnt = 0;
      for (var k2 = a; k2 < z; k2++) {
        var f2 = flat[k2];
        if (!cur || ended) { cur = { type: f2.type, words: [] }; out.push(cur); }
        cur.words.push(f2.w);
        ended = f2.be;
        cnt++;
      }
      if (cnt < avg * minRatio) minRatio = cnt / avg;
      pages.push(out);
    }
    window.__repageStats = { pages: N, snapped: snapped, fallback: fallback, minRatio: Math.round(minRatio * 100) / 100, sizes: pages.map(function (b) { var n = 0; b.forEach(function (x) { n += x.words.length; }); return n; }) };
    if (window.__repageLog) console.log('repageBySync', JSON.stringify(window.__repageStats));
    return { pages: pages.map(function (b, i) { return { n: i + 1, blocks: b }; }), textOnly: true, pdf: d.pdf || '', id: d.id || '' };
  }

  /* مطابقة النص بصفحات الـPDF: عناوين الأقسام هي المراسي.
     كل عنوان في المزامنة معاه رقم صفحته في الـPDF، وبنلاقي نفس العنوان في النص،
     وبعدها بنوزّع الكلام اللي بين كل عنوانين بالنسبة، والقطع عند أقرب نهاية جملة. */
  function alignBySync(d, sd) {
    if (!d || !d.pages || !sd || !sd.pages || sd.pages.length < 2 || !sd.sections || !sd.sections.length) {
      return repageDoc(d, sd && sd.pages ? sd.pages.length : 0);
    }
    var N = sd.pages.length;
    var blocks = [], flat = [], W = 0;
    d.pages.forEach(function (p) { p.blocks.forEach(function (b) { if (b.words && b.words.length) blocks.push(b); }); });
    if (!blocks.length) return repageDoc(d, N);
    blocks.forEach(function (b) {
      var startIdx = W;
      b.words.forEach(function (w, i) { flat.push({ w: w, type: b.type, be: i === b.words.length - 1, page: 0 }); W++; });
      b._start = startIdx;
      b._text = nwords(b.words.map(function (x) { return x.w; }).join(' '));
    });
    var from = 0, anchors = [];
    sd.sections.forEach(function (s2) {
      var sw = nwords(s2.title), best = -1, bestScore = 0;
      for (var i = from; i < blocks.length; i++) {
        var hit = 0;
        sw.forEach(function (w) { if (hasW(blocks[i]._text, w)) hit++; });
        var sc = sw.length ? hit / sw.length : 0;
        if (sc > bestScore) { bestScore = sc; best = i; }
        if (sc >= 0.99) break;
      }
      if (best < 0 || bestScore < 0.5) return;
      var pg = Math.min(N, Math.max(1, s2.page || 1));
      anchors.push({ i: blocks[best]._start, page: pg });
      from = best;
    });
    if (anchors.length < 2) return repageDoc(d, N);
    /* ترتيب وضمان التزايد */
    anchors.sort(function (a, b) { return a.i - b.i; });
    var clean = [anchors[0]];
    for (var k = 1; k < anchors.length; k++) {
      if (anchors[k].i <= clean[clean.length - 1].i) continue;
      if (anchors[k].page < clean[clean.length - 1].page) continue;
      clean.push(anchors[k]);
    }
    anchors = clean;
    /* توزيع الصفحات بين المراسي */
    for (var f = 0; f < flat.length; f++) flat[f].page = 0;
    for (var ai = 0; ai < anchors.length; ai++) {
      var cur = anchors[ai], nxt = anchors[ai + 1];
      var i0 = cur.i, i1 = nxt ? nxt.i : W, p0 = cur.page, p1 = nxt ? nxt.page : N;
      for (var k2 = i0; k2 < i1; k2++) {
        var rel = i1 > i0 ? (k2 - i0) / (i1 - i0) : 0;
        flat[k2].page = Math.min(N, Math.max(1, Math.round(p0 + rel * (p1 - p0))));
      }
    }
    for (var f2 = 0; f2 < anchors[0].i; f2++) flat[f2].page = anchors[0].page;
    var mx = 1;
    for (var k3 = 0; k3 < flat.length; k3++) { if (flat[k3].page < mx) flat[k3].page = mx; else mx = flat[k3].page; }
    /* حدود الصفحات من العناوين: كل صفحة تبدأ من أول عنوان تابع ليها في المزامنة */
    var bounds = new Array(N + 1);
    bounds[0] = 0; bounds[N] = W;
    for (var pp = 2; pp <= N; pp++) {
      var found = -1;
      for (var ai2 = 0; ai2 < anchors.length; ai2++) { if (anchors[ai2].page === pp) { found = anchors[ai2].i; break; } }
      bounds[pp - 1] = found;
    }
    for (var pq = 1; pq < N; pq++) {
      if (bounds[pq] >= 0) continue;
      var lo4 = pq - 1; while (lo4 > 0 && bounds[lo4] < 0) lo4--;
      var hi5 = pq + 1; while (hi5 < N && bounds[hi5] < 0) hi5++;
      var pa = lo4, pb = (hi5 >= N ? N : hi5);
      var rel2 = (pq - pa) / Math.max(1, pb - pa);
      bounds[pq] = Math.round(bounds[pa] + rel2 * (bounds[pb] - bounds[pa]));
    }
    var avg = W / N;
    /* مفيش صفحة فاضية ولا صفحة أقصر من ٣٠٪ من المتوسط */
    var minSize = Math.max(1, Math.round(avg * 0.3)), fixed = 0, snapped = 0, fallback = 0;
    if (W >= N * minSize) {
      var before = bounds.slice();
      for (var fw = 1; fw < N; fw++) if (bounds[fw] < bounds[fw - 1] + minSize) bounds[fw] = bounds[fw - 1] + minSize;
      for (var bw = N - 1; bw >= 1; bw--) {
        var hi4 = bounds[bw + 1] - minSize;
        if (bounds[bw] > hi4) bounds[bw] = hi4;
        if (bounds[bw] < bounds[bw - 1] + 1) bounds[bw] = bounds[bw - 1] + 1;
      }
      for (var bc = 0; bc <= N; bc++) if (bounds[bc] !== before[bc]) fixed++;
    }
    var pages = [], minRatio = 9, short = 0;
    for (var pj = 0; pj < N; pj++) {
      var a2 = bounds[pj], z2 = bounds[pj + 1], out = [], cur2 = null, ended = true, cnt = 0;
      for (var k5 = a2; k5 < z2; k5++) {
        var f5 = flat[k5];
        if (!cur2 || ended) { cur2 = { type: f5.type, words: [] }; out.push(cur2); }
        cur2.words.push(f5.w);
        ended = f5.be;
        cnt++;
      }
      if (cnt < avg * 0.5) short++;
      if (cnt < avg * minRatio) minRatio = cnt / avg;
      pages.push(out);
    }
    window.__repageStats = { pages: N, anchors: anchors.length, textWords: W,
      snapped: snapped, fallback: fallback, short: short, fixed: fixed, minRatio: Math.round(minRatio * 100) / 100,
      sizes: pages.map(function (b) { var n = 0; b.forEach(function (x) { n += x.words.length; }); return n; }) };
    if (window.__repageLog) console.log('alignBySync', JSON.stringify(window.__repageStats));
    return { pages: pages.map(function (b, i) { return { n: i + 1, blocks: b }; }), textOnly: true, pdf: d.pdf || '', id: d.id || '' };
  }

  /* تجهيز نص العدد: تقسيمه على عدد صفحات العدد الحقيقي */
  function prepTextDoc(d0, opt) {
    if (!d0) return Promise.resolve(d0);
    if (!issuePages || (d0.pages && d0.pages.length === issuePages)) return Promise.resolve(d0);
    if (!opt.sync) return Promise.resolve(repageDoc(d0, issuePages));
    return fetch(syncUrl(opt.sync, 460), { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (sd) {
        if (sd && sd.pages && sd.pages.length === issuePages) return alignBySync(d0, sd);
        return repageDoc(d0, issuePages);
      })
      .catch(function () { return repageDoc(d0, issuePages); });
  }

  function pageCount() {
    if (!doc) return 1;
    if (doc.frame) return frameTotal;
    if (doc.htmlPages) return doc.htmlPages.length;
    var n = doc.pages ? doc.pages.length : 1;
    /* صفحات العدد اللي ملهاش صوت (المصادر) بتتحسب وتتعرض من ملف الـPDF */
    if (issuePages && issuePages > n) n = issuePages;
    return n;
  }

  /* صفحة في العدد ملهاش كلمات في السينك (زي صفحة المصادر): بتترسم من ملف الـPDF نفسه */
  var untimedCache = {};
  function untimedRender(n) {
    if (untimedCache[n]) return Promise.resolve(untimedCache[n]);
    var pr = loadPdf() || Promise.resolve(pdfDoc);
    return Promise.resolve(pr).then(function (d) {
      if (!d) throw new Error('nopdf');
      return d.getPage(n).then(function (pg) {
        var base = pg.getViewport({ scale: 1 });
        var w = Math.max(240, Math.floor((bodyEl.clientWidth || 360) - 24));
        var dpr = Math.min(window.devicePixelRatio || 1, 2);
        var vp = pg.getViewport({ scale: (w / base.width) * dpr });
        var cv = document.createElement('canvas');
        cv.width = Math.round(vp.width); cv.height = Math.round(vp.height);
        cv.style.width = Math.round(vp.width / dpr) + 'px';
        cv.style.height = Math.round(vp.height / dpr) + 'px';
        cv.style.maxWidth = '100%'; cv.style.borderRadius = '8px';
        return pg.render({ canvasContext: cv.getContext('2d'), viewport: vp }).promise.then(function () {
          untimedCache[n] = cv;
          return cv;
        });
      });
    });
  }
  function renderUntimed(n) {
    if (!doc || !doc.pdf || !issuePages || n > issuePages) return;
    curPage = n; curIdx = -1; bodyEl.scrollTop = 0;
    pageEl.innerHTML = '<div style="text-align:center;padding:6px 0 2px">' +
      '<p style="margin:0 0 10px;font-size:13px;opacity:.7">صفحة من ملف العدد — ملهاش صوت</p>' +
      '<div id="untimedCv"><p style="opacity:.7">بيحضّر الصفحة…</p></div></div>';
    if (pageEl2) pageEl2.textContent = 'صفحة ' + ar(n) + ' من ' + ar(issuePages);
    var holder = pageEl.querySelector('#untimedCv');
    function attempt(tries) {
      if (!holder || curPage !== n) return;
      if (untimedCache[n]) { holder.innerHTML = ''; holder.appendChild(untimedCache[n]); return; }
      holder.innerHTML = '<p style="opacity:.7">بيحضّر الصفحة…</p>';
      untimedRender(n).then(function (cv) {
        if (curPage !== n || !holder) return;
        holder.innerHTML = ''; holder.appendChild(cv);
      }).catch(function () {
        if (curPage !== n || !holder) return;
        if (tries < 1) { setTimeout(function () { attempt(tries + 1); }, 1000); return; }
        holder.innerHTML = '<p style="opacity:.8;margin:0 0 10px">الصفحة بتترسم… استنى ثانية أو دوس تاني</p>' +
          '<button type="button" id="untimedRetry" style="border:0;border-radius:12px;padding:12px 20px;font:700 16px system-ui;background:#8a0f16;color:#fff">حاول تاني</button>';
        var rb = holder.querySelector('#untimedRetry');
        if (rb) rb.addEventListener('click', function () { attempt(0); });
      });
    }
    attempt(0);
  }

  /* رقم الصفحة المعروض: من عدد صفحات العدد الحقيقي (الـPDF)، مش من تقسيم النص */
  function pageLabel(n, total) {
    var t = issuePages || total;
    if (t && total && t !== total) {
      var m = Math.round(n / total * t);
      if (m < 1) m = 1;
      if (m > t) m = t;
      return 'صفحة ' + ar(m) + ' من ' + ar(t);
    }
    return 'صفحة ' + ar(n) + ' من ' + ar(total);
  }

  /* لُوجُوس: ملف السينك بيجي بشكل تاني (segments + words{s,e}) — بنحوّله لشكل التطبيق */
  function logosDoc(d) {
    if (!d || !d.segments || !d.segments.length || (d.pages && d.pages.length)) return d;
    var pages = [], byPage = {};
    d.segments.forEach(function (s2) {
      var pg = +s2.page || 1;
      if (!byPage[pg]) { byPage[pg] = { n: pg, blocks: [] }; pages.push(byPage[pg]); }
      var t0 = +s2.start || 0;
      var head = String(s2.heading || '').split(/\s+/).filter(Boolean);
      if (head.length) {
        byPage[pg].blocks.push({ type: 'h2', words: head.map(function (w) { return { w: w, t0: t0, t1: t0 }; }) });
      }
      var ws = (s2.words || []).map(function (x) { return { w: x.w, t0: +x.s || 0, t1: +x.e || 0 }; });
      if (ws.length) byPage[pg].blocks.push({ type: 'p', words: ws });
    });
    pages.sort(function (a, b) { return a.n - b.n; });
    return {
      id: d.issue || d.id || '', section: 'logos', audio: '', duration: d.duration || 0,
      pages: pages, aligned: true,
      sections: d.segments.map(function (s2) { return { title: s2.heading || '', page: +s2.page || 1, t: +s2.start || 0 }; })
    };
  }

  function build(d) {
    doc = logosDoc(d);
    timed = !!(d && !d.textOnly);
    words = [];
    if (doc.htmlPages) { buildSections(); paintSecs(); return; }
    doc.pages.forEach(function (p, pi) {
      p.blocks.forEach(function (b) {
        b.words.forEach(function (w) { w._i = words.length; w.page = pi + 1; words.push(w); });
      });
    });
    timed = !!(d && !d.textOnly);
    wmap = null; pdfPageFirst = null;
    if (doc.wmap && doc.wmap.length === words.length) {
      wmap = doc.wmap;
      pdfPageFirst = {};
      for (var q0 = 0; q0 < wmap.length; q0++) { var wq = wmap[q0]; if (wq && !(wq[0] in pdfPageFirst)) pdfPageFirst[wq[0]] = q0; }
    }
    computeFlipTimes();
    buildSections();
    paintSecs();
  }

  /* ---------- وقت قلب كل صفحة ----------
     الصفحة تقلب عند توقيت أول كلمة في الصفحة الجديدة، إلا لو الصفحة الحالية
     عليها hold → تفضل ظاهرة hold ثانية بعد آخر كلمة فيها. ولو مفيش hold،
     ما تقلبش قبل آخر كلمة في الصفحة الحالية (الأمتأخر بين الشرطين). */
  var flipAt = [], syncHolds = {};
  function loadHolds(syncId) {
    syncHolds = {};
    if (!syncId) return;
    fetch(syncUrl(syncId, Date.now()), { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (sd) {
        if (!sd || !sd.pages) return;
        var h = {}, any = false;
        sd.pages.forEach(function (p, i) { if (p && typeof p.hold === 'number' && p.hold > 0) { h[i + 1] = p.hold; any = true; } });
        if (!any) return;
        syncHolds = h;
        computeFlipTimes();
        if (pdfTimes()) computePdfPages();
      })
      .catch(function () {});
  }
  function holdOf(pi) {                     /* pi = فهرس الصفحة من ٠ */
    if (syncHolds[pi + 1]) return syncHolds[pi + 1];
    var p = doc && doc.pages && doc.pages[pi];
    return (p && typeof p.hold === 'number' && p.hold > 0) ? p.hold : 0;
  }
  function computeFlipTimes() {
    flipAt = [];
    if (!doc || !doc.pages || !doc.pages.length) return;
    var first = [], last = [], hold = [];
    doc.pages.forEach(function (p, pi) {
      var f = null, l = null;
      (p.blocks || []).forEach(function (b) {
        (b.words || []).forEach(function (w) {
          if (typeof w.t0 === 'number') { if (f === null) f = w.t0; }
          if (typeof w.t1 === 'number') l = w.t1;
        });
      });
      first[pi] = f; last[pi] = l; hold[pi] = holdOf(pi);
    });
    flipAt.push(0);
    for (var i = 1; i < doc.pages.length; i++) {
      var prevLast = (last[i - 1] !== null) ? last[i - 1] : flipAt[i - 1];
      var nextFirst = (first[i] !== null) ? first[i] : prevLast;
      var t = Math.max(nextFirst, prevLast + hold[i - 1]);
      if (t < flipAt[i - 1]) t = flipAt[i - 1];
      flipAt.push(t);
    }
  }
  function pageForTime(t) {
    if (!flipAt.length) return curPage > 0 ? curPage : 1;
    for (var i = flipAt.length - 1; i > 0; i--) { if (t >= flipAt[i]) return i + 1; }
    return 1;
  }

  /* ---------- وضع الـPDF ---------- */
  function pdfTimes() { return (doc && doc.pdfPages) || null; }
  var pdfHold = 0, pdfFlipAt = 0, pdfRenderTask = null, pdfBusy = false;
  var wmap = null, pdfPageFirst = null, pdfScale = 1, pdfBaseW = 0, pdfBaseH = 0, hlEl = null, hlWord = -1, progEl = null;
  /* خريطة صفحة المزامنة → صفحة الـPDF (بعض الأعداد صفحاتها ضعف عدد صفحات النص) */
  function pdfPageOf(n) {
    var total = (pdfDoc && pdfDoc.numPages) || 0;
    var cnt = (doc && doc.pages && doc.pages.length) || 0;
    if (!total || !cnt || total === cnt) return n;
    var v = Math.round(((n - 1) * (total - 1)) / Math.max(1, cnt - 1)) + 1;
    return Math.min(total, Math.max(1, v));
  }
  /* خريطة الصفحة → وقت بدايتها من أول كلمة في الصفحة (عشان الصفحة تقلب لوحدها مع الصوت) */
  function computePdfPages() {
    if (!doc || !doc.pages || !doc.pages.length) { return; }
    if (!timed) { doc.pdfPages = null; return; }   /* نص مش متزامن: مفيش خريطة وقت/صفحة */
    var arr = [];
    doc.pages.forEach(function (p) {
      var t = null;
      (p.blocks || []).forEach(function (b) {
        if (t !== null) return;
        var ws = b.words || [];
        for (var i = 0; i < ws.length; i++) { if (typeof ws[i].t0 === 'number') { t = ws[i].t0; break; } }
      });
      arr.push(t === null ? (arr.length ? arr[arr.length - 1] : 0) : t);
    });
    /* نفس قاعدة القلب: آخر كلمة + hold، وأول كلمة في الصفحة الجديدة — الأمتأخر */
    var lastT = [];
    doc.pages.forEach(function (p) {
      var l = null;
      (p.blocks || []).forEach(function (b) { (b.words || []).forEach(function (w) { if (typeof w.t1 === 'number') l = w.t1; }); });
      lastT.push(l);
    });
    for (var h = 1; h < arr.length; h++) {
      var pl = (lastT[h - 1] !== null) ? lastT[h - 1] : arr[h - 1];
      var hd = holdOf(h - 1);
      if (arr[h] < pl + hd) arr[h] = pl + hd;
    }
    for (var k = 1; k < arr.length; k++) { if (arr[k] < arr[k - 1]) arr[k] = arr[k - 1]; }
    if (!arr.length || !(arr[arr.length - 1] > 0)) { doc.pdfPages = null; return; }
    doc.pdfPages = arr;
  }
  function pdfPageForTime(t) {
    if (wmap && words.length) {                       /* خريطة الكلمة → صفحة الـPDF (مظبوطة بالكلمة نفسها) */
      var wi0 = findIdx(Math.max(t, 0));
      for (var k0 = wi0; k0 >= 0 && k0 > wi0 - 30; k0--) {
        var b0 = wmap[k0];
        if (b0) return b0[0];
      }
    }
    var a = pdfTimes(); if (!a) return 1;
    var dur = (audio && audio.duration) || 0;
    if (dur && t >= dur - 2) return 1;          /* الملف واقف على آخره: نعتبرها البداية */
    if (!(t > 0.6)) return 1;
    var n = 1;
    for (var i = 0; i < a.length; i++) if (t >= a[i] - 0.15) n = i + 1;
    return n;
  }
  function pdfTimeForPage(n) {
    if (wmap && pdfPageFirst && words.length) {
      var q1 = pdfPageFirst[n];
      if (q1 === undefined) {                          /* الصفحة دي مفيهاش كلمات متزامنة: ناخد اللي بعدها */
        for (var q2 = n + 1; q2 <= n + 6 && q1 === undefined; q2++) q1 = pdfPageFirst[q2];
        if (q1 === undefined) { for (var q3 = n - 1; q3 >= 1 && q1 === undefined; q3--) q1 = pdfPageFirst[q3]; }
      }
      if (q1 !== undefined && words[q1] && typeof words[q1].t0 === 'number') return words[q1].t0;
    }
    var a = pdfTimes(); if (!a) return 0;
    return a[Math.min(Math.max(n, 1), a.length) - 1] || 0;
  }
  var PDF_CACHE = 'mina-pdfs', PDF_INDEX = 'mina-pdf-index';
  function pdfIndex() { try { return JSON.parse(localStorage.getItem(PDF_INDEX) || '{}'); } catch (e) { return {}; } }
  /* مفتاح ثابت للكاش: من غير ?v= ولا دومين — عشان النسخة الجديدة متعملش تحميل تاني */
  function pdfKey(url) { try { var u = new URL(url, location.href); return u.origin + u.pathname; } catch (e) { return String(url || ''); } }
  function pdfRemember(url, size, id) {
    var ix = pdfIndex(), prev = ix[url] || {};
    ix[url] = { size: size || prev.size || 0, at: Date.now(), id: id || prev.id || '' };
    try { localStorage.setItem(PDF_INDEX, JSON.stringify(ix)); } catch (e) {}
  }
  function pdfBytes(url) {
    /* بيجيب الـPDF من الكاش لو موجود، وإلا بينزّله مرة واحدة ويحفظه */
    if (!('caches' in window)) return fetch(url).then(function (r) { return r.arrayBuffer(); });
    var key = pdfKey(url);
    return caches.open(PDF_CACHE).then(function (c) {
      return c.match(key).then(function (hit) {
        if (hit) { pdfRemember(url, +(hit.headers.get('content-length') || 0)); return hit.arrayBuffer(); }
        return fetch(url).then(function (r) {
          if (!r.ok) throw new Error('pdf');
          var size = +r.headers.get('content-length') || 0;
          var copy = r.clone();
          c.put(key, copy).then(function () { pdfRemember(url, size, (issue && issue.id) || ''); }).catch(function () {});
          return r.arrayBuffer();
        });
      });
    });
  }
  function loadPdf() {
    if (pdfDoc || pdfLoading || !doc || !doc.pdf) return pdfLoading;
    if (!window.pdfjsLib) { if (pdfMsgEl) pdfMsgEl.textContent = 'مشغل الـPDF مش محمّل'; return null; }
    /* ملفات مستضافة بره الموقع (زي أصول GitHub Releases) مش بتبعت CORS، وpdf.js
       بيعتمد على fetch فبيرفضها المتصفح. في الحالة دي منقفش على رسالة خطأ:
       بنفتح الـPDF نفسه في المتصفح/ننزّله، والصوت والمزامنة بيفضلوا شغالين. */
    function pdfIsForeign(u) {
      try { var x = new URL(u, location.href); return x.origin !== location.origin; } catch (e) { return false; }
    }
    function pdfFallback(reason) {
      pdfDoc = null; pdfLoading = null;
      if (pdfMsgEl) pdfMsgEl.textContent = reason || 'الـPDF مستضاف بره الموقع — افتحه من هنا';
      var box = pdfEl || bodyEl;
      if (!box) return null;
      box.innerHTML = '';
      var wrap = document.createElement('div');
      wrap.className = 'rp pdfout';
      wrap.style.cssText = 'padding:18px;text-align:center;line-height:2';
      var p1 = document.createElement('p');
      p1.textContent = reason || 'نسخة الـPDF محفوظة على استضافة تانية، والمتصفح مش بيسمح بقراءتها جوه الصفحة.';
      var open = document.createElement('button');
      open.className = 'btn'; open.textContent = 'افتح الـPDF';
      open.onclick = function () { window.open(doc.pdf, '_blank', 'noopener'); };
      var dl = document.createElement('a');
      dl.className = 'btn'; dl.textContent = 'نزّل الـPDF';
      dl.href = doc.pdf; dl.target = '_blank'; dl.rel = 'noopener'; dl.setAttribute('download', '');
      wrap.appendChild(p1); wrap.appendChild(open); wrap.appendChild(document.createTextNode(' ')); wrap.appendChild(dl);
      box.appendChild(wrap);
      return null;
    }
    if (pdfIsForeign(doc.pdf)) return pdfFallback();
    var key = pdfKey(doc.pdf), ix0 = pdfIndex(), known = !!ix0[doc.pdf];
    var newer = '';
    if (issue && issue.id) {
      Object.keys(ix0).forEach(function (u) { if (ix0[u] && ix0[u].id === issue.id && pdfKey(u) !== key) newer = u; });
    }
    if (pdfMsgEl) pdfMsgEl.textContent = known ? 'بيفتح من النسخة المحفوظة…'
      : newer ? 'فيه نسخة محدّثة من العدد ده — بتنزّل دلوقتي…' : 'بيحمّل العدد…';
    if ('caches' in window && known) {
      caches.open(PDF_CACHE).then(function (c) { return c.match(key); }).then(function (hit) {
        if (!hit && pdfMsgEl && /النسخة المحفوظة/.test(pdfMsgEl.textContent)) {
          pdfMsgEl.textContent = 'النسخة المحفوظة مش موجودة على الموبايل — بينزّل العدد من جديد…';
        }
      }).catch(function () {});
    }
    /* الملفات الكبيرة بتتقرا بالـrange: pdf.js بيجيب أجزاء الصفحات اللي بتتقرا بس */
    var BIG = 8 * 1048576;
    var headLen = function () {
      return fetch(doc.pdf, { method: 'HEAD', cache: 'no-store' })
        .then(function (r) { return +(r.headers.get('content-length') || 0); })
        .catch(function () { return 0; });
    };
    pdfLoading = headLen().then(function (len) {
      if (len > BIG && !known) {
        if (pdfMsgEl) pdfMsgEl.textContent = 'بيفتح الكتاب صفحة صفحة…';
        return pdfjsLib.getDocument({ url: doc.pdf, disableFontFace: true, disableRange: false, disableStream: false, rangeChunkSize: 262144 }).promise;
      }
      return pdfBytes(doc.pdf)
        .then(function (buf) { return pdfjsLib.getDocument({ data: buf, disableFontFace: true }).promise; });
    })
      .then(function (d) { pdfDoc = d; return d; })
      .catch(function () {
        /* لو الكاش فشل، جرّب الرابط مباشرة */
        return pdfjsLib.getDocument({ url: doc.pdf, disableFontFace: true }).promise
          .then(function (d) { pdfDoc = d; return d; })
          .catch(function () { return pdfFallback('مش قادر أقرا الـPDF جوه الصفحة — افتحه من هنا'); });
      });
    return pdfLoading;
  }
  function showPdfPage(n) {
    if (!pdfDoc) return;
    if (pdfRenderTask) { try { pdfRenderTask.cancel(); } catch (e) {} pdfRenderTask = null; }
    pdfBusy = true;
    n = Math.min(Math.max(n, 1), pdfDoc.numPages);
    /* وضع الـPDF: من غير أي أنيميشن تقليب — الصفحة تتحط ثابتة عشان القراية تبقى مريحة */
    var pf = null;
    pdfPage = n;
    pdfMsgEl.textContent = 'بيحضّر الصفحة…';
    /* العرض المتاح جوه #rPdf نفسه (من غير البادينج) — عشان الصفحة تتعرض كاملة في نص الشاشة */
    var pbox = pdfEl || bodyEl;
    var pcs = window.getComputedStyle(pbox);
    var avail = (pbox.clientWidth || 360) - (parseFloat(pcs.paddingLeft) || 0) - (parseFloat(pcs.paddingRight) || 0);
    var w = Math.max(240, Math.floor(avail));
    pdfDoc.getPage(n).then(function (pg) {
      var base = pg.getViewport({ scale: 1 });
      var dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      var zoom = prefs().pdfZoom || 1;
      var scale = (w * zoom) / base.width;
      var vp = pg.getViewport({ scale: scale * dpr });
      pdfBaseW = base.width; pdfBaseH = base.height;
      canvasEl.width = Math.round(vp.width); canvasEl.height = Math.round(vp.height);
      canvasEl.style.width = Math.round(vp.width / dpr) + 'px';
      canvasEl.style.height = Math.round(vp.height / dpr) + 'px';
      var rt = pg.render({ canvasContext: canvasEl.getContext('2d'), viewport: vp });
      pdfRenderTask = rt;
      return rt.promise;
    }).then(function () {
      pdfBusy = false; pdfRenderTask = null;
      pdfMsgEl.textContent = '';
      bodyEl.scrollTop = 0;
      if (pf) flipGo(pf);
      if (canvasEl) { var bb = prefs().bright || 1; canvasEl.style.filter = bb < 1 ? 'brightness(' + bb + ')' : ''; canvasEl.style.transform = 'none'; canvasEl.style.transition = 'none'; }
      if (pageEl2) pageEl2.textContent = 'صفحة ' + ar(n) + ' من ' + ar(pdfDoc.numPages);
      if (window.__pdfMiniSync) window.__pdfMiniSync();
      pdfScale = (canvasEl.clientWidth || 0) / (pdfBaseW || 1);
      hlWord = -1; paintPdfHl(true);
      tocMark();
    }).catch(function () { pdfBusy = false; pdfRenderTask = null; endFlip(); pdfMsgEl.textContent = 'الصفحة مش راضية تترسم'; });
  }
  /* تظليل الكلمة اللي بتتقرأ فوق صفحة الـPDF */
  function paintPdfHl(force) {
    if (mode !== 'pdf' || !wmap || !canvasEl || !pdfEl) { if (hlEl) hlEl.hidden = true; return; }
    var t = audio ? Math.max(audio.currentTime - (prefs().offset || 0), 0) : 0;
    var i = (words.length && timed) ? findIdx(t) : -1;
    if (i < 0) { if (hlEl) hlEl.hidden = true; return; }
    if (!force && i === hlWord) return;
    hlWord = i;
    var b = null, k = i;
    while (k >= 0 && k > i - 40) { if (wmap[k] && wmap[k][0] === pdfPage) { b = wmap[k]; break; } k--; }
    if (!hlEl) {
      hlEl = document.createElement('div');
      hlEl.className = 'rhl';
      hlEl.hidden = true;
      pdfEl.appendChild(hlEl);
    }
    if (!b) { hlEl.hidden = true; return; }
    var cr = canvasEl.getBoundingClientRect(), pr = pdfEl.getBoundingClientRect();
    var left = (cr.left - pr.left) + b[1] * pdfScale;
    var top = (cr.top - pr.top) + (pdfBaseH - (b[2] + b[4])) * pdfScale;
    hlEl.style.left = left + 'px'; hlEl.style.top = top + 'px';
    hlEl.style.width = Math.max(2, b[3] * pdfScale) + 'px';
    hlEl.style.height = Math.max(2, b[4] * pdfScale) + 'px';
    hlEl.hidden = false;
  }

  /* شريط التقدم + الوقت — ظاهر على طول طول ما فيه صوت */
  function paintProg(t, dur) {
    if (!progFill) return;
    var d = dur || (audio && audio.duration) || 0;
    var pct = d ? Math.min(100, Math.max(0, (t / d) * 100)) : 0;
    progFill.style.width = pct + '%';
    if (timeEl) timeEl.textContent = fmt(t) + (d ? ' / ' + fmt(d) : '');
  }

  function pdfStep(dir) {
    pdfHold = Date.now() + 9000;
    var n = Math.min(Math.max((pdfPage || 1) + dir, 1), (pdfDoc && pdfDoc.numPages) || 1);
    if (audio) { var a = pdfTimes(); if (a) { var pt = pdfTimeForPage(n); if (pt > 0) audio.currentTime = pt + 0.05; } }
    showPdfPage(n);
  }
  /* ---------- ملء الشاشة: يخفى الهيدر والتاب بار (وعلى أندرويد كروم شريط الحالة كمان) ---------- */
  function toggleFull() {
    var el = document.documentElement;
    if (document.fullscreenElement || document.webkitFullscreenElement) {
      (document.exitFullscreen || document.webkitExitFullscreen || function () {}).call(document);
      return;
    }
    var req = el.requestFullscreen || el.webkitRequestFullscreen;
    if (!req) { toast('ملء الشاشة مش مدعوم في المتصفح ده'); return; }
    try {
      var r = req.call(el, { navigationUI: 'hide' });
      if (r && r.catch) r.catch(function () { toast('المتصفح رفض ملء الشاشة'); });
    } catch (e) { toast('المتصفح رفض ملء الشاشة'); }
  }
  function applyFullLayout() {
    var on = !!(document.fullscreenElement || document.webkitFullscreenElement);
    document.body.classList.toggle('fs-on', on);
    if (box) box.classList.toggle('pdfonly', on && mode === 'pdf');
    if (window.__pdfMiniSync) window.__pdfMiniSync();
  }
  document.addEventListener('fullscreenchange', function () {
    applyFullLayout();
    if (mode === 'pdf' && pdfDoc) setTimeout(function () { showPdfPage(pdfPage || 1); }, 150);
  });

  function setMode(m) {
    if (m === mode) return;
    mode = m;
    if (box) { box.classList.toggle('pdfmode', m === 'pdf'); if (m !== 'pdf') box.classList.remove('pdfonly'); }
    if (window.__pdfMiniSync) setTimeout(window.__pdfMiniSync, 30);
    setPref('mode', m);
    modeBtn.textContent = m === 'pdf' ? 'نص' : 'PDF';
    modeBtn.classList.toggle('on', m === 'pdf');
    var textOnly = !!(doc && doc.textOnly);
    if (m === 'pdf') {
      pageEl.hidden = true; pdfEl.hidden = false;
      /* الملف اللي واقف على آخره (أو مش شغال) ميجيبش آخر صفحة — نبدأ من صفحة ١ */
      var dur0 = (audio && audio.duration) || 0;
      if (audio && dur0 && audio.currentTime >= dur0 - 2) { try { audio.currentTime = 0; } catch (e) {} }
      var playing = !!(audio && !audio.paused && !audio.ended && audio.readyState > 0);
      var t = (playing ? Math.max(audio.currentTime - (prefs().offset || 0), 0) : 0);
      loadPdf();
      var go = function () {
        if (textOnly) { showPdfPage(pdfPageOf(pdfPage || curPage || 1)); return; }
        if (playing && t > 0.6 && pdfTimes()) { showPdfPage(pdfPageOf(pdfPageForTime(t))); return; }
        showPdfPage(pdfPage || pdfPageOf(curPage || 1) || 1);
      };
      if (pdfDoc) go(); else if (pdfLoading) pdfLoading.then(go);
    } else {
      pdfEl.hidden = true; pageEl.hidden = false;
      var t2 = audio ? audio.currentTime - (prefs().offset || 0) : 0;
      if (textOnly) { renderPage(pdfPage || curPage || 1); return; }
      var i = findIdx(Math.max(t2, 0));
      renderPage((words[i] && words[i].page) || curPage || 1);
    }
  }

  function findIdx(t) {
    /* قبل أول كلمة مفيش حاجة متظللة: -1 مش 0 */
    if (!words.length || t < words[0].t0) return -1;
    var lo = 0, hi = words.length - 1, best = 0;
    while (lo <= hi) {
      var mid = (lo + hi) >> 1;
      if (words[mid].t0 <= t) { best = mid; lo = mid + 1; } else { hi = mid - 1; }
    }
    return best;
  }

  var lastTabSave = 0;

  /* ---------- التزامن: كل حاجة بتتحسب من موضع الصوت نفسه ---------- */
  var lastSyncT = -1, frozen = false, syncRaf = 0;
  function syncNow(force) {
    if (!audio) return;
    if (mode === 'pdf' || secMode || !timed) return;
    var t = Math.max(audio.currentTime - (prefs().offset || 0), 0);
    if (!force && frozen && Math.abs(t - lastSyncT) < 0.005) return;   /* واقف؟ مفيش تقدّم */
    if (!force && Math.abs(t - lastSyncT) < 0.005 && curIdx >= 0) return;
    lastSyncT = t;
    var i = findIdx(t);
    if (i === curIdx) return;
    var prevEl = pageEl.querySelector('.w.cur'); if (prevEl) prevEl.classList.remove('cur');
    var w = words[i];
    if (!w) { curIdx = -1; paintProg(t, audio.duration); return; }
    var want = pageForTime(t) || w.page;
    if (want && want !== curPage) renderPage(want);
    var el = pageEl.querySelector('[data-i="' + i + '"]');
    if (!el && !flipAt.length) { renderPage(w.page); el = pageEl.querySelector('[data-i="' + i + '"]'); }
    if (el) {
      el.classList.add('cur');
      var r = el.getBoundingClientRect(), br = bodyEl.getBoundingClientRect();
      if (r.top < br.top + 70 || r.bottom > br.bottom - 90) bodyEl.scrollTop += (r.top - br.top) - br.height * 0.38;
    }
    curIdx = i;
    paintProg(t, audio.duration);
  }
  function syncSoon(force) {
    if (syncRaf) return;
    syncRaf = requestAnimationFrame(function () { syncRaf = 0; syncNow(force); });
  }

  function tick() {
    if (!opened) return;
    if (Date.now() - lastTabSave > 2500) { lastTabSave = Date.now(); tabsCapture(); }
    if (mode === 'pdf') {
      if (audio) {
        var tp = Math.max(audio.currentTime - (prefs().offset || 0), 0);
        paintProg(tp, audio.duration);
        if (pdfDoc && timed && !audio.paused && audio.currentTime > 0.6 && Date.now() > pdfHold && prefs().pdfAuto !== false) {
          var want = pdfPageForTime(tp);
          if (want && want !== pdfPage && !pdfBusy && Date.now() - pdfFlipAt > 1200) { pdfFlipAt = Date.now(); showPdfPage(want); }
        }
        if (!audio.paused) paintPdfHl(false);
      }
      raf = requestAnimationFrame(tick);
      return;
    }
    if (audio && !audio.paused) {
      var secTick = Math.floor(audio.currentTime);
      if (secTick !== lastSecTick) { lastSecTick = secTick; paintSecs(); }
      if (secMode && curSec >= 0 && secWords.length) {
        var st = audio.currentTime, lo2 = 0, hi2 = secWords.length - 1, best2 = 0;
        while (lo2 <= hi2) { var mid2 = (lo2 + hi2) >> 1; if (secWords[mid2].t0 <= st) { best2 = mid2; lo2 = mid2 + 1; } else { hi2 = mid2 - 1; } }
        var gi = secWords[best2] ? secWords[best2].gi : -1;
        if (gi >= 0 && gi !== curIdx) {
          var oldEl = pageEl.querySelector('.w.cur'); if (oldEl) oldEl.classList.remove('cur');
          var gpage = pageForTime(st) || (words[gi] && words[gi].page) || curPage;
          if (gpage !== curPage) renderPage(gpage);
          var gel = pageEl.querySelector('[data-i="' + gi + '"]');
          if (gel) {
            gel.classList.add('cur');
            var gr = gel.getBoundingClientRect(), gb = bodyEl.getBoundingClientRect();
            if (gr.top < gb.top + 70 || gr.bottom > gb.bottom - 90) bodyEl.scrollTop += (gr.top - gb.top) - gb.height * 0.38;
          }
          curIdx = gi;
        }
      }
      syncNow();

    } else if (audio) {
      paintProg(Math.max(audio.currentTime - (prefs().offset || 0), 0), audio.duration);
    }
    swipeInit(bodyEl);
    raf = requestAnimationFrame(tick);
  }

  /* ---------- تشغيل ---------- */
  function pageStartTime(n) {
    var p = doc && doc.pages && doc.pages[n - 1];
    if (!p || !p.blocks.length) return null;
    for (var i = 0; i < p.blocks.length; i++) {
      var w = p.blocks[i].words[0];
      if (w) return w.t0;
    }
    return null;
  }

  function play() {
    if (!audio) return;
    if (secMode && curSec < 0) { secForPage(); return; }
    /* لو الملف واقف على آخره من مرة سابقة: نبدأ من الأول — عشان الصفحة متقلبش لآخر العدد */
    try {
      var dur0 = audio.duration || 0;
      if (dur0 && audio.currentTime >= dur0 - 2) {
        audio.currentTime = 0;
        if (mode === 'pdf') { pdfHold = 0; showPdfPage(1); }
      }
    } catch (e) {}
    /* في وضع الـPDF: التشغيل يبدأ من أول الصفحة المعروضة، مش من مكان محفوظ في آخر العدد */
    if (mode === 'pdf' && pdfTimes() && pdfDoc) {
      var pn0 = pdfPage || 1;
      var tA = pdfTimeForPage(pn0);
      var tB = pdfTimeForPage(pn0 + 1);
      if (!tB) tB = (audio.duration || 0) + 1;
      if (!(audio.currentTime >= tA - 0.6 && audio.currentTime <= tB + 0.6)) { try { audio.currentTime = tA + 0.05; } catch (e) {} }
    }
    /* التشغيل من أول القسم اللي في أول الصفحة اللي واقف عليها */
    if (timed && doc && doc.pages && doc.pages.length) {
      var t0 = pageStartTime(curPage), t1 = null;
      if (t0 != null) {
        var p = doc.pages[curPage - 1];
        t1 = p.blocks[p.blocks.length - 1].words.slice(-1)[0].t1;
        if (audio.currentTime < t0 - 0.4 || audio.currentTime > t1 + 0.4) audio.currentTime = t0;
      }
    }
    var go = function () {
      audio.play().then(function () { btn.textContent = '⏸'; })
        .catch(function () { btn.textContent = '▶'; });
    };
    if (audio.readyState < 2) {
      btn.textContent = '…';
      var done = false;
      var onReady = function () { if (done) return; done = true; clearTimeout(tmr); audio.removeEventListener('canplay', onReady); audio.removeEventListener('error', onErr); go(); };
      var onErr = function () { if (done) return; done = true; clearTimeout(tmr); audio.removeEventListener('canplay', onReady); audio.removeEventListener('error', onErr); btn.textContent = '▶'; toast('الصوت مش راضي يحمل — دوس ▶ تاني'); };
      var tmr = setTimeout(function () { if (done) return; done = true; audio.removeEventListener('canplay', onReady); audio.removeEventListener('error', onErr); btn.textContent = '▶'; toast('الصوت بطيء في التحميل — دوس ▶ تاني'); }, 25000);
      audio.addEventListener('canplay', onReady);
      audio.addEventListener('error', onErr);
    } else {
      go();
    }
  }

  function toggle() {
    if (!audio) return;
    if (audio.paused) play(); else { audio.pause(); btn.textContent = '▶'; }
  }

  function netCheap() {
    var c = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
    if (!c) return true;                       /* مش عارفين الشبكة → نكاش عادي */
    if (c.saveData) return false;
    var t = String(c.effectiveType || '');
    return !(t === 'slow-2g' || t === '2g' || t === '3g');
  }
  function cacheAudioLater(url) {
    if (!('caches' in window)) return;
    var done = false;
    var once = function () {
      if (done) return; done = true;
      audio.removeEventListener('pause', once); audio.removeEventListener('ended', once);
      if (!netCheap()) return;                 /* على بيانات الموبايل منكاشش خالص */
      caches.open('mina-audio').then(function (c) {
        c.match(url).then(function (hit) {
          if (hit) return;
          fetch(url).then(function (r) { if (r.ok) c.put(url, r.clone()); }).catch(function () {});
        });
      }).catch(function () {});
    };
    audio.addEventListener('pause', once); audio.addEventListener('ended', once);
  }
  function seekTo(want, thenPlay, pageNo) {
    if (!audio) { if (pageNo) renderPage(pageNo); return; }
    if (pageNo) renderPage(pageNo);        /* الصفحة تتنقل على طول — الصوت بيلحق */
    var tries = 0;
    var finish = function () {
      if (thenPlay) play();
    };
    var apply = function () {
      try { audio.currentTime = want; } catch (e) {}
      tries++;
      if (Math.abs((audio.currentTime || 0) - want) > 3 && tries < 10) { setTimeout(apply, 350); return; }
      finish();
    };
    if (audio.readyState >= 1) apply();
    else {
      var once = function () { audio.removeEventListener('loadedmetadata', once); apply(); };
      audio.addEventListener('loadedmetadata', once);
      setTimeout(function () { if (audio.readyState >= 1) apply(); }, 1200);
    }
  }
  function setAudio(url) {
    audio.src = url;
    try { audio.load(); } catch (e) {}
    cacheAudioLater(url);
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
  function mmss(v) {
    v = Math.max(0, Math.round(v || 0));
    var m = Math.floor(v / 60), x = v % 60;
    return m + ':' + (x < 10 ? '0' : '') + x;
  }
  function clipSheet() {
    var dur = (audio && audio.duration) || 0;
    var a0 = sel ? words[sel.a].t0 : (audio ? audio.currentTime : 0);
    var a1 = sel ? words[sel.b].t1 : Math.min(a0 + 20, dur || a0 + 20);
    var old = document.getElementById('clipSheet'); if (old) old.remove();
    var w = document.createElement('div'); w.id = 'clipSheet';
    w.setAttribute('style', 'position:fixed;inset:0;z-index:99998;background:rgba(0,0,0,.55);display:flex;align-items:flex-end');
    var box = document.createElement('div');
    box.setAttribute('style', 'background:#fff;color:#111;width:100%;border-radius:18px 18px 0 0;padding:18px 16px calc(18px + env(safe-area-inset-bottom));font:16px/1.45 system-ui,"Segoe UI",Tahoma,sans-serif');
    box.innerHTML = '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px"><b style="font-size:19px">قص مقطع من الصوت</b><button id="clipX" type="button" style="border:0;background:none;font-size:22px;line-height:1">\u2715</button></div>' +
      '<p style="margin:0 0 12px;color:#555;font-size:14px">اكتب الوقت يدوي — د:ث أو س:د:ث. طول العدد ' + mmss(dur) + '.</p>' +
      '<div style="display:flex;gap:12px;margin-bottom:14px">' +
      '<label style="flex:1"><span style="display:block;font-size:14px;color:#555;margin-bottom:6px">من</span>' +
      '<input id="clipFrom" type="text" inputmode="numeric" autocomplete="off" value="' + mmss(a0) + '" style="width:100%;box-sizing:border-box;font:700 22px system-ui;padding:14px;border-radius:12px;border:2px solid #8a0f16;text-align:center;background:#fff;color:#111"></label>' +
      '<label style="flex:1"><span style="display:block;font-size:14px;color:#555;margin-bottom:6px">لـ</span>' +
      '<input id="clipTo" type="text" inputmode="numeric" autocomplete="off" value="' + mmss(a1) + '" style="width:100%;box-sizing:border-box;font:700 22px system-ui;padding:14px;border-radius:12px;border:2px solid #8a0f16;text-align:center;background:#fff;color:#111"></label>' +
      '</div>' +
      '<button id="clipGo" type="button" style="width:100%;border:0;border-radius:14px;padding:18px;font:700 20px system-ui;background:#8a0f16;color:#fff">شير المقطع</button>';
    w.appendChild(box); document.body.appendChild(w);
    box.querySelector('#clipX').onclick = function () { w.remove(); };
    box.querySelector('#clipGo').onclick = function () {
      var t0 = parseT(box.querySelector('#clipFrom').value), t1 = parseT(box.querySelector('#clipTo').value);
      if (t0 == null || t1 == null) { toast('اكتب الوقت زي 3:20 أو 200'); return; }
      if (t1 <= t0) { toast('النهاية لازم تكون بعد البداية'); return; }
      if (dur && t0 >= dur) { toast('البداية بعد آخر العدد (' + mmss(dur) + ')'); return; }
      if (dur && t1 > dur + 0.5) { toast('النهاية أطول من العدد — أقصى مدة ' + mmss(dur)); return; }
      w.remove();
      shareClip(t0, t1);
    };
  }
  function shareClip(mt0, mt1) {
    var t0 = (mt0 != null) ? mt0 : (sel ? words[sel.a].t0 : audio.currentTime);
    var t1 = (mt1 != null) ? mt1 : (sel ? words[sel.b].t1 : Math.min(audio.currentTime + 20, audio.duration || 0));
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

  function openSettings() {
    var p = prefs();
    var fs = p.font || 19, vol = p.vol == null ? 1 : p.vol, th = p.theme || 'dark';
    var list = (issue.list || []);
    var html = '<div class="sheet-head"><span>إعدادات القراءة</span><button class="vbtn" id="sheetClose">✕</button></div><div class="sheet-body">';
    html += '<h4>حجم الخط</h4><div class="srow"><button class="sbtn" id="fsDown">أ−</button>' +
      '<span class="sval" id="fsVal">' + ar(fs) + '</span><button class="sbtn" id="fsUp">أ+</button></div>';
    html += '<h4>مستوى الصوت</h4><input type="range" id="volRange" class="srange" min="0" max="100" value="' + Math.round(vol * 100) + '">';
    html += '<h4>لون الخط</h4><div class="srow inks">' +
      [['', 'افتراضي'], ['#F4E7CC', 'كريمي'], ['#DCE7F2', 'أزرق فاتح'], ['#1F1B14', 'أسود']].map(function (c) {
        return '<button class="sth ink' + (p.ink === c[0] ? ' on' : '') + '" data-ink="' + c[0] + '" style="color:' + (c[0] || 'inherit') + '">' + c[1] + '</button>';
      }).join('') + '</div>';
    html += '<h4>ضبط التزامن لو فيه إزاحة</h4><div class="srow"><button class="sbtn" id="offDown">−</button>' +
      '<span class="sval" id="offVal">' + ((p.offset || 0) > 0 ? '+' : (p.offset || 0) < 0 ? '−' : '') + ar(Math.abs(p.offset || 0).toFixed(1)) + '</span>' +
      '<button class="sbtn" id="offUp">+</button><span class="shint">ثانية</span></div>';
    html += '<h4>الشكل</h4><div class="srow themes">' +
      ['dark', 'sepia', 'night', 'day'].map(function (t) {
        var names = { dark: 'أسود وذهبي', sepia: 'بيج', night: 'ليلي أزرق', day: 'نهاري' };
        return '<button class="sth' + (th === t ? ' on' : '') + ' th-' + t + '" data-th="' + t + '">' + names[t] + '</button>';
      }).join('') + '</div>';
    if (list.length) {
      html += '<h4>بدّل العدد</h4>' + list.map(function (it) {
        return '<div class="srow"><button class="sgo" data-sw="' + esc(it.id) + '">' + esc(it.label || it.id) +
          (it.title ? ' — ' + esc(it.title) : '') + (it.id === issue.id ? ' <b>(الحالي)</b>' : '') + '</button></div>';
      }).join('');
    }
    html += '<h4>مشاركة</h4><div class="srow"><button class="sgo" id="shIssue">شير العدد / الصفحة</button></div>';
    if (issue.pdf) html += '<div class="srow"><button class="sgo" id="dlPdf">تحميل النسخة المصممة (PDF)</button></div>';
    html += '</div>';
    sheetEl.innerHTML = html;
    sheetEl.hidden = false;

    sheetEl.querySelector('#sheetClose').addEventListener('click', function () { sheetEl.hidden = true; });
    sheetEl.querySelector('#fsUp').addEventListener('click', function () { changeFont(1); });
    sheetEl.querySelector('#offUp').addEventListener('click', function () { nudgeOffset(0.2); });
    sheetEl.querySelector('#offDown').addEventListener('click', function () { nudgeOffset(-0.2); });
    sheetEl.querySelectorAll('[data-ink]').forEach(function (b) {
      b.addEventListener('click', function () {
        setPref('ink', b.getAttribute('data-ink'));
        applyPrefs();
        sheetEl.querySelectorAll('[data-ink]').forEach(function (x) { x.classList.remove('on'); });
        b.classList.add('on');
      });
    });
    sheetEl.querySelector('#fsDown').addEventListener('click', function () { changeFont(-1); });
    sheetEl.querySelector('#volRange').addEventListener('input', function (e) {
      var v = +e.target.value / 100;
      setPref('vol', v);
      if (audio) audio.volume = v;
    });
    sheetEl.querySelectorAll('[data-th]').forEach(function (b) {
      b.addEventListener('click', function () {
        setPref('theme', b.getAttribute('data-th'));
        applyPrefs();
        sheetEl.querySelectorAll('[data-th]').forEach(function (x) { x.classList.remove('on'); });
        b.classList.add('on');
      });
    });
    sheetEl.querySelectorAll('[data-sw]').forEach(function (b) {
      b.addEventListener('click', function () {
        var it = list.filter(function (x) { return x.id === b.getAttribute('data-sw'); })[0];
        if (it) { sheetEl.hidden = true; open(it); }
      });
    });
    var sh = sheetEl.querySelector('#shIssue');
    if (sh) sh.addEventListener('click', function () { sheetEl.hidden = true; shareLink(); });
    var dl = sheetEl.querySelector('#dlPdf');
    if (dl) dl.addEventListener('click', function () { window.open(issue.pdf, '_blank'); });
  }

  function changeFont(delta) {
    var p = prefs(), fs = Math.min(30, Math.max(15, (p.font || 19) + delta));
    setPref('font', fs);
    applyPrefs();
    var v = sheetEl.querySelector('#fsVal');
    if (v) v.textContent = ar(fs);
  }

  function toast(msg) {
    var t = document.createElement('div');
    t.className = 'rtoast';
    t.textContent = msg;
    box.appendChild(t);
    setTimeout(function () { t.remove(); }, 2200);
  }

  /* ---------- فتح/غلق ---------- */
  function openPdfOnly(opt, startAt) {
    if (!opt.pdf) {
      pageEl.hidden = false;
      pageEl.innerHTML = '<p class="rp rloading">مفيش نسخة متزامنة للعدد ده لسه.</p>';
      return;
    }
    doc = { pages: [], pdf: opt.pdf, pdfPages: null };
    words = []; sections = []; curIdx = -1;
    mode = 'text'; pdfDoc = null; pdfLoading = null; pdfPage = 0;
    pdfEl.hidden = true; pageEl.hidden = false;
    clearSecsUI();
    if (modeBtn) modeBtn.hidden = true;
    if (opt.audio) setAudio(opt.audio); else if (audio) audio.removeAttribute('src');
    if (btn) btn.hidden = !opt.audio;
    applyPrefs();
    setMode('pdf');
    swipeInit(bodyEl);
    if (startAt && audio) audio.currentTime = startAt;
  }

  /* ---------- عرض HTML العدد جوّه إطار معزول (شكله زي ما اطبع) ---------- */
  var frameEl = null, frameTotal = 1;
  function framePageH() {
    return (bodyEl && bodyEl.clientHeight) || (window.innerHeight - 120);
  }
  function frameMount(html) {
    pageEl.innerHTML = '';
    pageEl.classList.add('rframepage');
    var f = document.createElement('iframe');
    f.setAttribute('sandbox', 'allow-same-origin');
    f.setAttribute('scrolling', 'no');
    var fh = framePageH();
    pageEl.style.height = fh + 'px';
    pageEl.style.overflow = 'hidden';
    f.style.cssText = 'width:100%;height:' + fh + 'px;border:0;display:block;background:#fff';
    f.srcdoc = html;
    pageEl.appendChild(f);
    frameEl = f;
    return new Promise(function (res) {
      var done = false;
      var fin = function () { if (done) return; done = true; res(true); };
      f.addEventListener('load', function () { setTimeout(fin, 60); });
      setTimeout(fin, 2500);
    });
  }
  var frameScale = 1, frameW = 1;
  /* يظبط عرض الصفحة على عرض الشاشة — العدد اللي عرضه ثابت (mm) بيتصغّر عشان ما يتقصّش */
  function hasOwnText(el) {
    for (var n = el.firstChild; n; n = n.nextSibling) {
      if (n.nodeType === 3 && n.nodeValue && n.nodeValue.trim()) return true;
    }
    return false;
  }
  /* اتحاد العناصر اللي فيها كلام فعلي (أو صور) — العناصر الزخرفية مابتوسّعش القياس */
  function frameUnion() {
    var d = frameEl.contentDocument;
    var minL = 0, maxR = 0, els = d.body.querySelectorAll('*'), i;
    for (i = 0; i < els.length; i++) {
      var el = els[i];
      if (!hasOwnText(el) && el.tagName !== 'IMG') continue;
      var r = el.getBoundingClientRect();
      if (!r.width && !r.height) continue;
      if (r.left < minL) minL = r.left;
      if (r.right > maxR) maxR = r.right;
    }
    if (!maxR) { /* مفيش نص؟ ارجع لكل حاجة */
      for (i = 0; i < els.length; i++) {
        var r2 = els[i].getBoundingClientRect();
        if (!r2.width && !r2.height) continue;
        if (r2.left < minL) minL = r2.left;
        if (r2.right > maxR) maxR = r2.right;
      }
    }
    return { minL: minL, maxR: maxR, w: Math.max(maxR - minL, 1) };
  }
  /* إخفاء شرائط/شارات الموقع الملتقطة — عناصر ثابتة صغيرة بس، ومفيش أي حاجة من نص العدد */
  function hideSiteChrome() {
    try {
      var d = frameEl.contentDocument, hidden = [];
      var els = d.body.querySelectorAll('*');
      for (var i = 0; i < els.length; i++) {
        var el = els[i];
        var cs = el.ownerDocument.defaultView.getComputedStyle(el);
        if (cs.position !== 'fixed' && cs.position !== 'sticky') continue;
        if (hasOwnText(el) && (el.textContent || '').trim().length > 12) continue; /* كلام حقيقي؟ سيبها */
        var r = el.getBoundingClientRect();
        if (r.width > 240 || r.height > 120) continue; /* كبيرة = مش شارة */
        el.setAttribute('data-hid-chrome', '1');
        el.style.display = 'none';
        hidden.push((el.tagName || '') + ':' + (el.className || '') + ':' + Math.round(r.width) + 'x' + Math.round(r.height));
      }
      if (hidden.length) {
        try {
          var k = 'mina-hidden-chrome', m = JSON.parse(localStorage.getItem(k) || '{}');
          m[issue && issue.id || 'issue'] = hidden;
          localStorage.setItem(k, JSON.stringify(m));
        } catch (e2) {}
        if (window.console) console.info('hidden chrome:', hidden.join(' | '));
      }
    } catch (e) {}
  }
  function frameApply(f, minL) {
    var b = frameEl.contentDocument.body;
    frameScale = f;
    b.style.transformOrigin = '0 0';
    b.style.transform = 'translate(' + (-f * minL) + 'px,0) scale(' + f + ')';
  }
  function frameFit() {
    try {
      var d = frameEl.contentDocument;
      if (!d || !d.body) return;
      var de = d.documentElement, b = d.body;
      de.style.zoom = '';
      b.style.transform = '';
      var fw = frameEl.clientWidth || pageEl.clientWidth || 360;
      de.style.overflow = 'hidden';
      b.style.overflow = 'hidden';
      b.style.margin = '0';
      /* بنقيس الاتحاد المرسوم فعلاً (مش صندوق الـbody ومش scrollWidth) */
      hideSiteChrome();
      var u = frameUnion();
      var f = Math.min(1, fw / u.w);
      frameApply(f, u.minL);
      /* تصحيح على المقاس المرسوم بعد التصغير — لحد ٣ مرات */
      for (var k = 0; k < 3; k++) {
        var u2 = frameUnion();
        if (u2.maxR <= fw + 1 && u2.minL >= -1) break;
        f = frameScale * (fw / u2.w);
        frameApply(f, u2.minL);
      }
      frameW = u.w;
    } catch (e) { frameScale = 1; }
  }
  function frameCount() {
    try {
      var d = frameEl.contentDocument;
      if (!d) return 1;
      var h = Math.max(d.documentElement.scrollHeight || 0, d.body ? d.body.scrollHeight : 0);
      return Math.max(1, Math.ceil((h * frameScale) / framePageH()));
    } catch (e) { return 1; }
  }
  function frameShow(n) {
    frameFit();
    frameTotal = frameCount();
    n = Math.min(Math.max(1, n), frameTotal);
    try { frameEl.contentWindow.scrollTo(0, ((n - 1) * framePageH()) / frameScale); } catch (e) {}
    curPage = n;
    pageEl2.textContent = 'صفحة ' + ar(n) + ' من ' + ar(frameTotal);
    return n;
  }

  /* ---------- عناوين العدد في وضع النص الكامل ----------
     العناوين (والنوقيتات المقيسة) بتيجي من ملف التزامن، والصفحة بتيجي من النص الكامل،
     عشان الدوسة على العنوان تنقل لصفحته في النص الكامل وتشغّل الصوت من وقته. */
  function nwords(t) {
    return String(t || '')
      .replace(/[\u064B-\u0655\u0670\u06D6-\u06ED\u0640]/g, '')
      .replace(/[\u0622\u0623\u0625]/g, '\u0627').replace(/\u0649/g, '\u064A').replace(/\u0629/g, '\u0647')
      .replace(/[^\u0621-\u064A0-9A-Za-z\u0660-\u0669]+/g, ' ')
      .replace(/\s+/g, ' ').trim().split(' ').filter(function (w) { return w.length > 1; });
  }
  function hasW(list, w) {
    for (var i = 0; i < list.length; i++) {
      var a = list[i];
      if (a === w) return true;
      if (w.length > 2 && a.length > 2 && (a.indexOf(w) === 0 || w.indexOf(a) === 0)) return true;
    }
    return false;
  }
  function applySyncSecs(opt) {
    var id = opt.id;
    fetch(syncUrl(opt.sync, 460), { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (sd) {
        if (!sd || !sd.sections || !sd.sections.length) return;
        if (!opened || !issue || issue.id !== id || !doc || !doc.pages || !doc.pages.length) return;
        var blocks = [];
        doc.pages.forEach(function (p) {
          p.blocks.forEach(function (b) {
            blocks.push({ page: p.n, h: b.type === 'h2' || b.type === 'h3', w: nwords(b.words.map(function (x) { return x.w; }).join(' ')) });
          });
        });
        if (!blocks.length) return;
        var from = 0, out = [];
        sd.sections.forEach(function (s2) {
          var sw = nwords(s2.title), best = -1, bestScore = 0;
          for (var i = from; i < blocks.length; i++) {
            var hit = 0;
            sw.forEach(function (w) { if (hasW(blocks[i].w, w)) hit++; });
            var sc = sw.length ? hit / sw.length : 0;
            if (sc >= 0.5 && (sc > bestScore || (sc === bestScore && blocks[i].h && best >= 0 && !blocks[best].h))) {
              bestScore = sc; best = i;
              if (sc >= 1 && blocks[i].h) break;
            }
          }
          var pg = best >= 0 ? blocks[best].page : (out.length ? out[out.length - 1].page : 1);
          if (best >= 0) from = best;
          out.push({ title: s2.title, page: pg, t: s2.t || 0, est: !!s2.est });
        });
        if (!out.length) return;
        sections = out;
        paintSecsBar();
        paintSecs();
        box.querySelector('#rSecs').hidden = sections.length < 2;
      })
      .catch(function () {});
  }

  /* ---------- وضع «صوت لكل عنوان» ----------
     كل قسم له ملف صوت لوحده وتوقيتات كلماته من أول ملفه.
     الدوسة على العنوان بتشغّل مقطع القسم من الصفر، والتظليل بيمشي مع الكلمة. */
  function secFind(man) {
    var heads = [];
    doc.pages.forEach(function (p) {
      p.blocks.forEach(function (b) {
        if ((b.type !== 'h2' && b.type !== 'h3') || !b.words.length) return;
        heads.push({ gi: b.words[0]._i, page: p.n, lvl: b.type, w: nwords(b.words.map(function (x) { return x.w; }).join(' ')) });
      });
    });
    var use = heads.filter(function (h) { return h.lvl === 'h2'; });
    if (!use.length) use = heads;
    var from = 0;
    sections = man.sections.map(function (s2, i) {
      var sw = nwords(s2.title), best = -1, bestScore = 0;
      for (var k = from; k < use.length; k++) {
        var hit = 0;
        sw.forEach(function (w) { if (hasW(use[k].w, w)) hit++; });
        var sc = sw.length ? hit / sw.length : 0;
        if (sc > bestScore) { bestScore = sc; best = k; }
        if (sc >= 0.99) break;
      }
      if (best < 0 || bestScore < 0.5) {
        var pg = sections.length ? sections[sections.length - 1].page : 1;
        return { title: s2.title, page: pg, t: 0, sec: i, gi: pageStartIdx(pg), est: !s2.audio };
      }
      from = best;
      return { title: s2.title, page: use[best].page, t: 0, sec: i, gi: use[best].gi, est: !s2.audio };
    });
    paintSecsBar();
    box.querySelector('#rSecs').hidden = sections.length < 2;
  }
  function pageStartIdx(n) {
    for (var i = 0; i < words.length; i++) if (words[i].page >= n) return i;
    return 0;
  }
  function secRange(i) {
    var a = sections[i] ? sections[i].gi : 0;
    var b = (sections[i + 1] && sections[i + 1].gi > a) ? sections[i + 1].gi : words.length;
    return [a, b];
  }
  function secForPage() {
    var i = 0;
    for (var k = 0; k < sections.length; k++) if (sections[k].page <= curPage) i = k;
    playSection(i);
  }
  function playSection(i) {
    if (!secMan || !secMan.sections[i]) return;
    var s2 = secMan.sections[i];
    curSec = i;
    if (sections[i] && sections[i].page && sections[i].page !== curPage) renderPage(sections[i].page);
    paintSecPage();
    if (!s2.audio) {
      if (audio) { try { audio.pause(); } catch (e) {} }
      secWords = []; curIdx = -1; playAll = false;
      toast('القسم ده لسه من غير صوت — بتنقل بس');
      paintSecs();
      return;
    }
    playAll = true;
    var src = secDir + '/' + s2.audio;
    if (audio.getAttribute('src') !== src) {
      audio.src = src;
      try { audio.load(); } catch (e) {}
      try { audio.currentTime = 0; } catch (e) {}
    } else {
      try { audio.currentTime = 0; } catch (e) {}
    }
    secWords = [];
    curIdx = -1;
    var go = function () { play(); };
    if (secCache[i]) { secSetWords(i, secCache[i]); go(); return; }
    var tf = s2.wordsFile || s2.timings || ((s2.n < 10 ? '0' + s2.n : String(s2.n)) + '.json');
    fetch(secDir + '/' + tf + '?v=' + Date.now(), { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) { if (j) { secCache[i] = j; secSetWords(i, j); } go(); })
      .catch(function () { go(); });
  }
  function secSetWords(i, j) {
    /* الأوقات في ملفات المخرج مطلقة من أول العدد — نرجّعها لنسبة القسم نفسه */
    var s2 = secMan && secMan.sections[i];
    var off = 0;
    var first = (j && j.words && j.words[0]) ? +(j.words[0].t0 || 0) : 0;
    if (s2 && s2.start != null && first >= +s2.start - 1) off = +s2.start;
    else if (first > 0.5) off = first;
    var r = secRange(i), map = [];
    for (var k = r[0]; k < r[1]; k++) map.push(k);
    var tw = (j && j.words) || [], out = [], ti = 0, mi = 0;
    var n1 = function (t) { var a = nwords(t); return a.length ? a[0] : ''; };
    var same = function (a, b) { return a && b && (a === b || a.indexOf(b) === 0 || b.indexOf(a) === 0); };
    while (ti < tw.length && mi < map.length) {
      var a = n1(tw[ti].w), b = n1(words[map[mi]].w);
      if (same(a, b)) {
        out.push({ gi: map[mi], t0: Math.max(0, +(tw[ti].t0 || 0) - off), t1: Math.max(0, +(tw[ti].t1 || 0) - off) });
        ti++; mi++;
        continue;
      }
      var jumped = false;
      for (var d = 1; d <= 4 && !jumped; d++) {
        if (same(n1(tw[ti + d] ? tw[ti + d].w : ''), b)) { ti += d; jumped = true; }
        else if (same(n1(words[map[mi + d]] ? words[map[mi + d]].w : ''), a)) { mi += d; jumped = true; }
      }
      if (!jumped) { ti++; mi++; }
    }
    secWords = out;
  }
  function openSecs(opt, startAt, startPage) {
    secMode = true; secMan = null; curSec = -1; secWords = []; secCache = {};
    secDir = String(opt.sections).replace(/\/+$/, '');
    fetch(secDir + '/sections.json?v=' + Date.now(), { cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error('no sections'); return r.json(); })
      .then(function (man) {
        secMan = man;
        return fetch(opt.text + (opt.text.indexOf('?') < 0 ? '?v=' + Date.now() : ''), { cache: 'no-store' })
          .then(function (r) { if (!r.ok) throw new Error('no text'); return r.text(); })
          .then(function (raw) {
            if (audio) audio.removeAttribute('src');
            var d = blocksToDoc(htmlToTextBlocks(raw), opt);
            if (!d) throw new Error('empty text');
            build(d);
            applyPrefs();
            secFind(man);
            renderPage(startPage || 1);
            paintSecPage();
            mode = 'text';
            if (modeBtn) { modeBtn.hidden = !opt.pdf; modeBtn.textContent = 'PDF'; modeBtn.classList.remove('on'); }
            pdfEl.hidden = true; pageEl.hidden = false;
            if (btn) btn.hidden = false;
            if (raf) cancelAnimationFrame(raf);
            raf = requestAnimationFrame(tick);
            swipeInit(bodyEl);
            if (startAt) { var si = 0; for (var k = 0; k < sections.length; k++) if (sections[k].gi <= startAt) si = k; playSection(si); }
          });
      })
      .catch(function () {
        secMode = false;
        if (opt.text) openText(opt, startAt, startPage); else openPdfOnly(opt, startAt);
      });
  }

  function openText(opt, startAt, startPage) {
    var isHtml = /\.html?($|[?#])/i.test(opt.text);
    var url = opt.text + (opt.text.indexOf('?') < 0 ? '?v=' + Date.now() : '');
    fetch(url, { cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error('no text'); return r.text(); })
      .then(function (raw) {
        if (opt.audio) setAudio(opt.audio); else if (audio) audio.removeAttribute('src');
        if (btn) btn.hidden = !opt.audio;
        pdfDoc = null; pdfLoading = null; pdfPage = 0;
        mode = 'text';
        if (modeBtn) { modeBtn.hidden = !opt.pdf; modeBtn.textContent = 'PDF'; modeBtn.classList.remove('on'); }
        box.querySelector('#rSecs').hidden = sections.length < 2;
        pdfEl.hidden = true; pageEl.hidden = false;
        curIdx = -1;
        if (raf) cancelAnimationFrame(raf);
        raf = requestAnimationFrame(tick);
        swipeInit(bodyEl);
        var d0 = isHtml ? blocksToDoc(htmlToTextBlocks(raw), opt) : textToDoc(raw, opt);
        if (!d0) throw new Error('empty text');
        return prepTextDoc(d0, opt).then(function (d) {
        build(d);
        applyPrefs();
        renderPage(startPage || 1);
        pdfDoc = null; pdfLoading = null; pdfPage = 0;
        mode = 'text';
        if (modeBtn) { modeBtn.hidden = !opt.pdf; modeBtn.textContent = 'PDF'; modeBtn.classList.remove('on'); }
        box.querySelector('#rSecs').hidden = sections.length < 2;
        pdfEl.hidden = true; pageEl.hidden = false;
        if (raf) cancelAnimationFrame(raf);
        raf = requestAnimationFrame(tick);
        swipeInit(bodyEl);
        if (opt.sync) applySyncSecs(opt);
        if ((localStorage.getItem('mina-read-mode') || '') === 'pdf' && opt.pdf) setMode('pdf');
        });
      })
      .catch(function () { openPdfOnly(opt, startAt); });
  }

  function open(opt) {
    ensureUI();
    var wasOpen = opened;
    issue = opt;
    syncHolds = {};
    loadHolds(opt.sync || '');
    issuePages = (+opt.pages) || 0;
    /* فتح جديد من غير تحديد صفحة/وقت = نبدأ من الأول */
    if (!(opt.page > 0) && !(opt.t > 0)) {
      pdfPage = 0; curPage = 0;
      if (audio) { try { audio.pause(); } catch (e) {} try { audio.currentTime = 0; } catch (e) {} }
    }
    opened = true;
    if (!wasOpen && window.__nav) window.__nav.push(close);
    /* تصفير وضع الأقسام: عدد مقفول الصوت مينفعش يورّث مسار الأقسام من العدد اللي قبله */
    secMode = false; secMan = null; curSec = -1; secWords = []; secCache = {};
    sections = []; clearSecsUI();
    box.hidden = false;
    document.body.classList.add('locked');
    subEl.textContent = opt.sectionName || '';
    titleEl.textContent = opt.title || opt.label || '';
    tabsUpsert(opt);
    tabsPaint();
    pageEl.classList.remove('rframepage');
    pageEl.style.height = '';
    pageEl.style.overflow = '';
    frameEl = null;
    pageEl.innerHTML = '<p class="rp rloading">بيحمّل العدد…</p>';
    pageEl2.textContent = '';
    sheetEl.hidden = true;
    hideSel();
    if (!audio) {
      audio = document.createElement('audio');
      audio.preload = 'metadata';
      document.body.appendChild(audio);
      audio.addEventListener('play', function () {
        btn.textContent = '⏸';
        if (mode === 'pdf' && audio.currentTime < 1) { pdfHold = 0; if (pdfDoc) showPdfPage(1); }
      });
      audio.addEventListener('pause', function () { btn.textContent = '▶'; });
      /* كل تغيير في موضع الصوت يعيد حساب الكلمة والصفحة فورًا */
      audio.addEventListener('timeupdate', function () { frozen = false; syncSoon(false); });
      audio.addEventListener('seeked', function () { frozen = false; lastSyncT = -1; curIdx = -1; syncSoon(true); });
      audio.addEventListener('seeking', function () { frozen = false; lastSyncT = -1; });
      audio.addEventListener('play', function () { frozen = false; syncSoon(true); });
      audio.addEventListener('ratechange', function () { frozen = false; lastSyncT = -1; syncSoon(true); });
      audio.addEventListener('loadedmetadata', function () { lastSyncT = -1; syncSoon(true); });
      audio.addEventListener('pause', function () { frozen = true; syncSoon(true); });
      audio.addEventListener('waiting', function () { frozen = true; });
      audio.addEventListener('stalled', function () { frozen = true; });
      audio.addEventListener('playing', function () { frozen = false; syncSoon(true); });
      audio.addEventListener('ended', function () {
        btn.textContent = '▶';
        if (secMode && playAll && secMan && curSec >= 0 && curSec + 1 < secMan.sections.length) playSection(curSec + 1);
      });
    }
    if (window.MinaApp) window.MinaApp.pauseAudio();

    var startAt = opt.t || 0, startPage = opt.page || 0;
    /* «اسمع واقرأ» = تزامن كلمة بكلمة. فتح العدد نفسه = النص الكامل. */
    if (opt.sections && opt.text) { openSecs(opt, startAt, startPage); return; }
    if (opt.preferSync && opt.sync) { openSyncDoc(opt, startAt, startPage); return; }
    /* فيه مزامنة وصوت؟ النص المعروض لازم يبقى نفس كلام الصوت (كلمة بكلمة) */
    if (opt.sync && opt.audio) { openSyncDoc(opt, startAt, startPage); return; }
    if (opt.text) { openText(opt, startAt, startPage); return; }
    if (!opt.sync) {
      if ((localStorage.getItem('mina-read-mode') || '') === 'text') toast('العدد ده مفيش له نسخة نصية — بيتفتح PDF');
      openPdfOnly(opt, startAt);
      return;
    }
    openSyncDoc(opt, startAt, startPage);
  }

  function openSyncDoc(opt, startAt, startPage) {
    if (modeBtn) modeBtn.hidden = false;
    fetch(syncUrl(opt.sync, 460), { cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error('no sync'); return r.json(); })
      .then(function (d) {
        /* سجل التاب ممكن يكون فيه اسم PDF قديم (محلي) بعد ما الملف اتنقل؛
           نفضّل رابط العدد الحالي من data.json لو موجود */
        d.pdf = (issue && issue.pdf) || opt.pdf || '';
        build(d);
        if (opt.audio) setAudio(opt.audio); else audio.removeAttribute('src');
        applyPrefs();
        renderPage(startPage || 1);
        curIdx = -1;
        pdfDoc = null; pdfLoading = null; pdfPage = 0;
        mode = 'text';
        modeBtn.hidden = false; modeBtn.textContent = 'PDF'; modeBtn.classList.remove('on');
        if (btn) btn.hidden = !opt.audio;
        box.querySelector('#rSecs').hidden = sections.length < 2;
        pdfEl.hidden = true; pageEl.hidden = false;
        if (raf) cancelAnimationFrame(raf);
        raf = requestAnimationFrame(tick);
        /* العدد فيه صفحات ملهاش صوت؟ نبدأ تحميل الـPDF بدري عشان أول ما يقفز لها تكون جاهزة */
        var _hasUntimed = false;
        if (doc && doc.pages) {
          if (issuePages && issuePages > doc.pages.length) _hasUntimed = true;
          else for (var _i = 0; _i < doc.pages.length; _i++) { if (!doc.pages[_i].blocks || !doc.pages[_i].blocks.length) { _hasUntimed = true; break; } }
        }
        if (_hasUntimed && doc.pdf) {
          try { loadPdf(); } catch (e) {}
        }
        if (startAt) { audio.currentTime = startAt; }
        if ((localStorage.getItem('mina-read-mode') || '') === 'pdf' && opt.pdf) setMode('pdf');
        else if (startPage) { /* صفحة محددة */ }
      })
      .catch(function () { openPdfOnly(opt, startAt); });
  }

  function close() {
    tabsCapture();
    opened = false;
    box.hidden = true;
    tabsPaint();
    if (window.__nav) window.__nav.drop(close);
    document.body.classList.remove('locked');
    if (audio) audio.pause();
    if (raf) { cancelAnimationFrame(raf); raf = null; }
    hideSel();
  }

  window.MinaSync = {
    open: open, close: close,
    pdfIndex: pdfIndex,
    pdfDelete: function (url) {
      return caches.open(PDF_CACHE).then(function (c) { return c.delete(pdfKey(url)); }).then(function () {
        var ix = pdfIndex(); delete ix[url];
        try { localStorage.setItem(PDF_INDEX, JSON.stringify(ix)); } catch (e) {}
        return true;
      });
    },
    pdfTotal: function () {
      var ix = pdfIndex(), t = 0;
      for (var k in ix) t += (ix[k].size || 0);
      return t;
    },
    debug: function () {
      return { mode: mode, pdfPage: pdfPage, hasPdfDoc: !!pdfDoc, pdfPages: (doc && doc.pdfPages) || null,
        docPdf: (doc && doc.pdf) || '', ct: audio ? audio.currentTime : null,
        sec: { on: secMode, cur: curSec, words: secWords.length, total: (secMan && secMan.sections.length) || 0 },
        paused: audio ? audio.paused : null, curPage: curPage,
        pages: (doc && doc.pages ? doc.pages.length : 0),
        blocks: (doc && doc.pages ? doc.pages.reduce(function (a, p) { return a + p.blocks.length; }, 0) : 0),
        issuePages: issuePages };
    },
    probe: function (t) { return { pdfPage: pdfPageForTime(t), textPage: (words[findIdx(t)] || {}).page || null }; },
    getAudio: function () { return audio; },
    getIssue: function () { return issue; },
    go: function (n) { if (mode === 'pdf') showPdfPage(n); else renderPage(n); return n; },
    mode: function (m) { setMode(m); return mode; }
  };
})();
