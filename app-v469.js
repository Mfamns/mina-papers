/* جرايد مينا — PWA */
(function () {
  'use strict';
  var AR = ['٠','١','٢','٣','٤','٥','٦','٧','٨','٩'];
  var $ = function (s) { return document.querySelector(s); };
  var ar = function (v) { return String(v).replace(/\d/g, function (d) { return AR[+d]; }); };
  /* أرقام غربية للعدادات (٥ العربية بتتقري صفر) */
  var num = function (v) { return String(v == null ? '' : v); };
  var esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };

  if (window.pdfjsLib) { pdfjsLib.GlobalWorkerOptions.workerSrc = 'pdf.worker.min.js?v=173'; }

  var DATA = { sections: [], issues: [] };
  var HOURLY_INDEX = 'docs/hourly/index.json';
  var HOURLY_SEC = 'hourly';
  var hourlyCheckAt = 0;
  var filter = 'all';
  var pdfDoc = null, pageNum = 1, currentIssue = null, loadingIssue = null, playingId = null;
  var audio = $('#audio');

  function sec(id) {
    for (var i = 0; i < DATA.sections.length; i++) if (DATA.sections[i].id === id) return DATA.sections[i];
    return { id: id, short: id, name: id, color: '#D8B26A', colors: { primary: '#D8B26A', accent: '#8A6A33' }, logo: '' };
  }
  function col(s) { return (s.colors && s.colors.primary) || s.color || '#D8B26A'; }
  function col2(s) { return (s.colors && s.colors.accent) || s.color || '#8A6A33'; }
  function issueLabel(issue) {
    var s = sec(issue.section);
    return s.name + (issue.title ? ' — ' + issue.title : '');
  }

  /* ---------- القسم التاسع: أخبار صفحات الفيسبوك — مينا الساعة ---------- */
  var AR_MONTH = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
  var AR_DAY = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
  function cairoOf(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return null;
    var p = {};
    new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hour12: false
    }).formatToParts(d).forEach(function (x) { p[x.type] = x.value; });
    var y = +p.year, mo = +p.month, da = +p.day, hh = (+p.hour) % 24, mi = +p.minute;
    if (!y || !mo || !da) return null;
    var wd = new Date(Date.UTC(y, mo - 1, da)).getUTCDay();
    return {
      date: p.year + '-' + p.month + '-' + p.day,
      label: AR_DAY[wd] + ' ' + ar(da) + ' ' + AR_MONTH[mo - 1] + ' ' + ar(y),
      time: hhmm(new Date(2000, 0, 1, hh, mi))
    };
  }
  function loadHourly() {
    return fetch(HOURLY_INDEX + '?x=' + Date.now(), { cache: 'no-cache' })
      .then(function (r) { return r.ok ? r.json() : []; })
      .then(function (list) {
        if (!Array.isArray(list)) list = [];
        var out = [];
        list.forEach(function (e) {
          if (!e || !e.pdf) return;
          var c = cairoOf(e.published_at || '');
          if (!c) return;
          out.push({
            id: String(e.id || e.pdf),
            section: HOURLY_SEC,
            date: c.date,
            at: e.published_at || '',
            label: c.label,
            title: 'الساعة ' + c.time,
            srcUpd: c.time,
            pdf: e.pdf,
            text: e.text || '',
            pages: e.pages || 0,
            hourly: true
          });
        });
        out.sort(function (a, b) { return Date.parse(b.at || 0) - Date.parse(a.at || 0); });
        return out;
      })
      .catch(function () { return []; });
  }
  /* ---------- فهرس الأعداد من ملفات الريبو نفسها (GitHub API عام + كاش) ---------- */
  var GH_OWNER = 'Mfamns', GH_REPO = 'mina-papers';
  var GH_FILES = 'mina-gh-files2', GH_AT = 'mina-gh-at2', GH_EVERY = 10 * 60 * 1000;
  var GH_SECS = ['daily', 'church', 'science', 'tech', 'economy', 'spiritual', 'hymn', 'culture', 'jobs'];
  function ghCache() { try { return JSON.parse(localStorage.getItem(GH_FILES) || 'null'); } catch (e) { return null; } }
  function ghApi(path) {
    return fetch('https://api.github.com/repos/' + GH_OWNER + '/' + GH_REPO + '/contents/' + path + '?ref=main',
      { headers: { Accept: 'application/vnd.github+json' } })
      .then(function (r) { if (!r.ok) throw new Error('gh ' + r.status); return r.json(); });
  }
  function ghLabel(d) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d || '');
    if (!m) return d;
    var dt = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));   /* UTC عشان اسم اليوم ميزحش مع توقيت الجهاز */
    var DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
    var MON = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
    var an = function (n) { return String(n).replace(/[0-9]/g, function (x) { return '٠١٢٣٤٥٦٧٨٩'[+x]; }); };
    return DAYS[dt.getUTCDay()] + ' ' + an(+m[3]) + ' ' + MON[+m[2] - 1] + ' ' + an(+m[1]);
  }
  function ghBuild() {
    return Promise.all([ghApi(''), ghApi('text').catch(function () { return []; }), ghApi('sync').catch(function () { return []; })]).then(function (res) {
      var root = Array.isArray(res[0]) ? res[0] : [], txt = Array.isArray(res[1]) ? res[1] : [];
      var syn = Array.isArray(res[2]) ? res[2] : [];
      var has = {}, textHas = {}, best = {};
      root.forEach(function (f) { if (f && f.name) has[f.name] = 1; });
      txt.forEach(function (f) { if (f && f.name) textHas[f.name] = 1; });
      /* v335: العدد اللي بيتلقط من ملفات الريبو (لسه مش في data.json) كان بيتعرض
         من غير مزامنة، مع إن ملف sync/<id>.json موجود — فالقارئ كان بيفتحه PDF
         لوحده من غير صوت متزامن. هنا بنقرا مجلد sync كمان وبناخد أحدث نسخة. */
      var syncBest = {}, audioBest = {};
      var pick = function (map, name, re) {
        var m = re.exec(name);
        if (!m) return;
        var id = m[1].toLowerCase(), rank = m[2] ? 100 + (+m[3]) : 1;
        if (!map[id] || rank > map[id].rank) map[id] = { rank: rank, name: name };
      };
      syn.forEach(function (f) {
        if (!f || !f.name) return;
        pick(syncBest, f.name, /^([a-z]+-\d{4}-\d{2}-\d{2})(?:-v(\d+))?\.json$/i);
      });
      root.forEach(function (f) {
        if (!f || !f.name) return;
        pick(audioBest, f.name, /^([a-z]+-\d{4}-\d{2}-\d{2})(?:-v(\d+))?\.mp3$/i);
      });
      Object.keys(has).forEach(function (n) {
        var m = /^([a-z]+)-(\d{4}-\d{2}-\d{2})(.*)\.pdf$/i.exec(n);
        if (!m || GH_SECS.indexOf(m[1].toLowerCase()) < 0) return;
        var id = m[1].toLowerCase() + '-' + m[2], suf = m[3] || '';
        var rank = suf === '' ? 1 : (/^-v(\d+)$/.test(suf) ? 100 + (+suf.slice(2)) : (/^-full$/.test(suf) ? 2 : 0));
        if (!best[id] || rank > best[id].rank) best[id] = { id: id, sec: m[1].toLowerCase(), date: m[2], pdf: n, rank: rank };
      });
      var out = Object.keys(best).map(function (id) {
        var b = best[id];
        return { id: id, section: b.sec, date: b.date, pdf: b.pdf,
          audio: audioBest[id] ? audioBest[id].name : (has[id + '.mp3'] ? id + '.mp3' : ''),
          text: textHas[id + '.html'] ? 'text/' + id + '.html' : '',
          sync: syncBest[id] ? syncBest[id].name.replace(/\.json$/i, '') : '' };
      });
      try { localStorage.setItem(GH_FILES, JSON.stringify(out)); localStorage.setItem(GH_AT, String(Date.now())); } catch (e) {}
      return out;
    });
  }
  function ghMerge(list) {
    if (!list || !list.length) return 0;
    DATA.issues = DATA.issues || [];
    var by = {}, added = 0;
    DATA.issues.forEach(function (i) { by[i.id] = i; });
    list.forEach(function (g) {
      var it = by[g.id];
      if (it) {
        /* رابط مطلق في data.json (زي أصول GitHub Releases) بيكسب دايمًا على
           فهرس الريبو — الفهرس ممكن يكون نسخة قديمة بتشاور على ملفات اتنقلت */
        if (g.pdf && it.pdf !== g.pdf && /-v\d+|-full/.test(g.pdf) && !/^https?:/i.test(String(it.pdf || ''))) it.pdf = g.pdf;
        if (g.audio && it.audio === undefined) it.audio = g.audio;   /* v454: audio:'' معناه مستبعد بقصد — مانرجّعوش من الريبو */
        if (g.text && it.text === undefined) it.text = g.text;   /* v457: text:'' معناه مفيش نص بقصد */
        if (g.sync && it.sync === undefined) it.sync = g.sync;   /* v454 */
      } else {
        by[g.id] = { id: g.id, section: g.section, date: g.date, label: ghLabel(g.date), title: '',
          pdf: g.pdf, audio: g.audio, text: g.text, sync: g.sync || '', pages: null, fromRepo: true };
        DATA.issues.push(by[g.id]);
        added++;
      }
    });
    if (added) { sortIssues(); render(); }
    return added;
  }
  function ghSync(force) {
    var last = 0;
    try { last = +localStorage.getItem(GH_AT) || 0; } catch (e) {}
    var cached = ghCache();
    if (!force && cached && Date.now() - last < GH_EVERY) { ghMerge(cached); return Promise.resolve(); }
    return ghBuild().then(ghMerge).catch(function () { if (cached) ghMerge(cached); });
  }

  function mergeHourly(list) {
    /* ضم مش تدمير: أعداد الساعة اللي في data.json تفضل، وفهرس docs/hourly يزوّد اللي مش موجود بس */
    var keep = [], seen = {};
    (DATA.issues || []).forEach(function (i) {
      if (i.section !== HOURLY_SEC) return;
      if (!i.id || seen[i.id]) return;
      seen[i.id] = 1; keep.push(i);
    });
    (list || []).forEach(function (e) {
      if (!e || !e.id || seen[e.id]) return;
      seen[e.id] = 1; keep.push(e);
    });
    DATA.issues = (DATA.issues || []).filter(function (i) { return i.section !== HOURLY_SEC; }).concat(keep);
    sortIssues();
  }
  /* v360: الأعداد اللي تاريخها بعد النهاردة (بتوقيت القاهرة) ما تظهرش في القوائم
     ولا تتحسب كـ«أحدث عدد» — تفضل مخزّنة وتظهر في يومها. */
  function cairoToday() {
    try { return new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' }); }
    catch (e) { return new Date().toISOString().slice(0, 10); }
  }
  function cairoNow() {
    // الوقت المحلي بالقاهرة: ساعة + تاريخ
    try {
      var f = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hour12: false });
      var o = {}; f.formatToParts(new Date()).forEach(function (x) { o[x.type] = x.value; });
      return { date: o.year + '-' + o.month + '-' + o.day, hour: (parseInt(o.hour, 10) % 24) };
    } catch (e) {
      var d = new Date();
      return { date: d.toISOString().slice(0, 10), hour: d.getHours() };
    }
  }
  function cairoTomorrow(t) {
    var d = new Date(t + 'T12:00:00Z');
    d.setUTCDate(d.getUTCDate() + 1);
    return d.toISOString().slice(0, 10);
  }
  // عدد بتاريخ بعد النهاردة يفضل مخفي، إلا عدد بكرة بعد ٥ العصر (قاعدة التسليم)
  function isFutureIssue(i) {
    var n = cairoNow(), t = n.date;
    if (!(i && i.date && String(i.date) > t)) return false;
    if (String(i.date) === cairoTomorrow(t) && n.hour >= 17) return false;
    return true;
  }
  function sortIssues() {
    DATA.issues.sort(function (a, b) {
      var d = String(b.date || '').localeCompare(String(a.date || ''));
      if (d) return d;
      return Date.parse(b.at || 0) - Date.parse(a.at || 0);
    });
  }
  function hourlyIds() {
    return DATA.issues.filter(function (i) { return i.section === HOURLY_SEC; })
      .map(function (i) { return i.id; }).join(',');
  }
  function hourlyRefresh() {
    if (Date.now() - hourlyCheckAt < 60000) return;
    hourlyCheckAt = Date.now();
    var before = hourlyIds();
    loadHourly().then(function (list) {
      mergeHourly(list);
      var after = hourlyIds();
      if (after === before) return;
      render();
      if (after) toastApp('عدد مينا الساعة الجديد نزل');
    });
  }
  document.addEventListener('visibilitychange', function () { if (!document.hidden) hourlyRefresh(); });

  /* ---------- data ---------- */
  function loadData() {
    return Promise.all([
      fetch('data.json?t=' + Date.now(), { cache: 'no-store' }).then(function (r) { return r.json(); }),
      loadHourly()
    ])
      .then(function (res) {
        var d = res[0] || {};
        DATA = Object.assign({}, d);
        DATA.sections = d.sections || []; DATA.issues = (d.issues || []).slice();
        DATA.tiktok = d.tiktok || [];
        DATA.updatedLabel = d.updatedLabel;
        mergeHourly(res[1]);
        render();
        logosMerge();
        var deep = decodeURIComponent((location.hash || '').replace(/^#\/?/, ''));
        if (deep.indexOf('listen/') === 0 || deep.indexOf('read/') === 0) {
          var isRead = deep.indexOf('read/') === 0;
          var rest = deep.slice(7).split('?');
          var qp = {};
          (rest[1] || '').split('&').forEach(function (kv) {
            var p = kv.split('=');
            if (p[0]) qp[p[0]] = p[1];
          });
          var li = findIssue(rest[0]);
          if (li) setTimeout(function () { openSync(li, { t: +(qp.t || 0), page: +(qp.p || 0), preferSync: !isRead }); }, 80);
        } else if (deep) {
          var it = findIssue(deep);
          if (it) setTimeout(function () { openIssue(it, false); }, 60);
        }
      })
      .catch(function () {
        $('#cards').innerHTML = '<p class="empty">مقدرتش أجيب الأعداد دلوقتي. اتأكد من النت وجرّب تاني.</p>';
      });
  }

  function findIssue(id) {
    for (var i = 0; i < DATA.issues.length; i++) if (DATA.issues[i].id === id) return DATA.issues[i];
    return null;
  }

  function openSync(issue, opts) {
    if (!issue) return;
    if (audio && !audio.paused) audio.pause();
    var s = sec(issue.section);
    if (window.MinaSync) window.MinaSync.open({
      id: issue.id, sync: issue.sync || '', text: issue.text || '', sections: issue.sections || '', audio: issue.audio || '', pdf: issue.pdf || '', pages: issue.pages || 0,
      preferSync: !!(opts && opts.preferSync) && !issue.syncOff,
      title: (issue.title ? s.short + ' — ' + issue.title : s.short),
      sectionName: s.name, label: issue.label || issue.date, logo: s.logo || '',
      t: (opts && opts.t) || 0, page: (opts && opts.page) || 0,
      list: DATA.issues.filter(function (x) { return x.sync || x.text; }).map(function (x) {
        var sx = sec(x.section);
        return { id: x.id, sync: x.sync || '', text: x.text || '', sections: x.sections || '', audio: x.audio || '', pdf: x.pdf || '',
          title: (x.title ? sx.short + ' — ' + x.title : sx.short), sectionName: sx.name,
          label: x.label || x.date, list: null };
      })
    });
  }

  /* ---------- جديد / آخر فحص ---------- */
  var SEEN = 'mina-seen', LASTCHK = 'mina-lastcheck';
  function seenSet() { try { return JSON.parse(localStorage.getItem(SEEN) || '[]'); } catch (e) { return []; } }
  /* «جديد» = عدد لسه ما اتفتحش وأحدث من ٤٨ ساعة من تاريخ آخر عدد نزل */
  function newestIssueDate() {
    var d = '';
    (DATA.issues || []).forEach(function (i) { if (!i.placeholder && i.date && i.date > d) d = i.date; });
    return d;
  }
  function isNew(id) {
    if (seenSet().indexOf(id) >= 0) return false;
    var it = findIssue(id);
    if (!it || it.placeholder) return false;
    var nd = newestIssueDate();
    var ndt = nd ? Date.parse(nd) : 0, t = it.date ? Date.parse(it.date) : 0;
    if (!ndt || !t) return true;
    return (ndt - t) <= 2 * 86400000;
  }
  function markSeen(id) {
    var s = seenSet(); if (s.indexOf(id) >= 0) return;
    s.push(id); try { localStorage.setItem(SEEN, JSON.stringify(s)); } catch (e) {}
  }
  function hhmm(d) {
    var h = d.getHours(), m = d.getMinutes(), ap = h < 12 ? 'ص' : 'م', h12 = h % 12 || 12;
    return ar(h12) + ':' + (m < 10 ? '٠' + ar(m) : ar(m)) + ' ' + ap;
  }
  function stampCheck() { try { localStorage.setItem(LASTCHK, String(Date.now())); } catch (e) {} }
  function paintUpdated() {
    var t = +(localStorage.getItem(LASTCHK) || 0);
    $('#updated').textContent = t ? ('آخر فحص: ' + hhmm(new Date(t))) : '';
  }
  function refreshData() {
    return loadData().then(function () { stampCheck(); paintUpdated(); });
  }

  /* ---------- صفحة نماذج الذكاء الاصطناعي ---------- */
  var AISITES = [
    { n: 'ChatGPT', u: 'https://chatgpt.com/', q: 'https://chatgpt.com/?q=', pf: 1, tag: 'بالسؤال', d: 'الأشهر — بيفتح والسؤال متعبّى جوه' },
    { n: 'Claude', u: 'https://claude.ai/new', q: 'https://claude.ai/new?q=', pf: 1, tag: 'بالسؤال', d: 'الأقوى في الكتابة الطويلة — بيفتح بالسؤال' },
    { n: 'Perplexity', u: 'https://www.perplexity.ai/', q: 'https://www.perplexity.ai/?q=', pf: 1, tag: 'بالسؤال', d: 'بيدوّر في الويب وبيجيب المصادر' },
    { n: 'Gemini', u: 'https://gemini.google.com/app', pf: 0, d: 'جوجل — مابياخدش السؤال في اللينك' },
    { n: 'Qwen', u: 'https://chat.qwen.ai/', pf: 0, d: 'مجاني وقوي في العربي — مابياخدش السؤال في اللينك' },
    { n: 'Krea', u: 'https://www.krea.ai/', pf: 0, d: 'صور وتصميم بالذكاء الاصطناعي' },
    { n: 'hyv', u: 'https://hyv.me/', pf: 0, d: 'مساعد شخصي بيشتغل على واتساب وتيليجرام' },
    { n: 'LM Arena', u: 'https://lmarena.ai/', pf: 0, tag: 'مقارنة', d: 'نموذجين بيردّوا على نفس السؤال جنب بعض' }
  ];
  var AI_KEY = 'ai_last_q', AI_HIST = 'ai_hist';
  function aiQ() { var t = $('#aiQ'); return t ? (t.value || '').trim() : ''; }
  function aiStore() {
    var q = aiQ(); if (!q) return;
    try {
      localStorage.setItem(AI_KEY, q);
      var h = JSON.parse(localStorage.getItem(AI_HIST) || '[]');
      h = [q].concat(h.filter(function (x) { return x !== q; })).slice(0, 4);
      localStorage.setItem(AI_HIST, JSON.stringify(h));
    } catch (e) {}
    aiHist();
  }
  function aiHist() {
    var box = $('#aiHist'); if (!box) return;
    var h = [];
    try { h = JSON.parse(localStorage.getItem(AI_HIST) || '[]'); } catch (e) {}
    var cur = aiQ();
    h = h.filter(function (x) { return x !== cur; }).slice(0, 3);
    box.innerHTML = h.length ? '<span class="aihlab">آخر الأسئلة:</span>' + h.map(function (x) {
      return '<button type="button" class="aihchip" data-aih="' + esc(x) + '">' + esc(x.slice(0, 34)) + (x.length > 34 ? '…' : '') + '</button>';
    }).join('') : '';
  }
  function aiCopyText(t, ok) {
    if (!t) { toastApp('اكتب سؤالك الأول'); return; }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(function () { if (ok) ok(); }, function () { aiFallbackCopy(t, ok || function () {}); });
    else aiFallbackCopy(t, ok || function () {});
  }
  function aiRender() {
    var g = $('#aiGrid'); if (!g) return;
    g.innerHTML = AISITES.map(function (s, i) {
      return '<article class="aicard' + (s.pf ? ' pf' : '') + '">' +
        '<b>' + esc(s.n) + '</b>' + (s.tag ? '<i class="aitag">' + esc(s.tag) + '</i>' : '') +
        '<small>' + esc(s.d) + '</small>' +
        '<div class="aibtns">' +
          '<button type="button" class="aigo2" data-aiopen="' + i + '">' + (s.pf ? 'افتح بالسؤال' : 'انسخ وافتح') + '</button>' +
          '<button type="button" class="aigoc" data-aicopy="' + i + '">انسخ</button>' +

        '</div></article>';
    }).join('');
  }
  /* ---------- كروت الموديلات: كل موديل بيرد جوه البرنامج من Pollinations ---------- */
  var AIMODELS = [
    { id: 'openai-fast', name: 'GPT (Luna)', note: 'مجاني، من غير مفتاح' }
  ];
  function aiModelsRender() {
    var box = document.getElementById('aiModels');
    if (!box) return;

    box.innerHTML = '<div class="aiqlab">الموديل المجاني</div>' + AIMODELS.map(function (m, i) {
      return '<article class="aicard aimcard" data-mcard="' + i + '">' +
        '<div class="aiqhead"><b>' + esc(m.name) + '</b><small>' + esc(m.note || '') + '</small></div>' +
        '<div class="aimbody" data-mbody="' + i + '"><span class="aimhint">اكتب سؤالك فوق واضغط «اسأل الموديل ده».</span></div>' +
        '<div class="aibtns"><button type="button" class="aigo2" data-mask="' + i + '">اسأل الموديل ده</button></div>' +
        '</article>';
    }).join('');
  }
  function aiModelAsk(i) {
    var m = AIMODELS[i];
    if (!m) return;
    var q = aiQ();
    if (!q) { toastApp('اكتب سؤالك الأول'); return; }
    aiStore();
    var body = document.querySelector('[data-mbody="' + i + '"]');
    if (!body) return;
    body.innerHTML = '<div class="aistat"><span class="aispin"></span>بيفكر…</div>';
    var ctl = null; try { ctl = new AbortController(); } catch (e) {}
    var to = setTimeout(function () { if (ctl) { try { ctl.abort(); } catch (e) {} } }, 65000);
    fetch(AI_API, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: m.id, messages: [{ role: 'system', content: AI_SYS }, { role: 'user', content: q }] }),
      signal: ctl ? ctl.signal : undefined
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) {
        if (r.ok) {
          var t = ''; try { t = d.choices[0].message.content; } catch (e) {}
          t = String(t || '').trim();
          if (t) return t;
          throw { kind: 'empty' };
        }
        var code = (d && d.error && d.error.code) || '';
        throw { kind: code || ('http' + r.status) };
      });
    }).then(function (t) {
      clearTimeout(to);
      body.innerHTML = '<div class="aitext">' + aiFmt(t) + '</div>';
    }).catch(function (e) {
      clearTimeout(to);
      var msg = 'مش قادر أوصل للموديل ده دلوقتي.';
      var k = (e && e.kind) || '';
      if (k === 'FREE_LIMIT') msg = 'الحد المجاني: رد واحد كل ٤٥ ثانية. استنى شوية وجرّب تاني.';
      else if (k === 'SERVICE_UNAVAILABLE') msg = 'الموديل ده مش متاح على الخطة المجانية دلوقتي.';
      else if (e && e.name === 'AbortError') msg = 'الموديل اتأخر أكتر من دقيقة. جرّب تاني.';
      body.innerHTML = '<div class="aistat err">' + esc(msg) + '</div>';
    });
  }
  document.addEventListener('click', function (e) {
    if (!e.target.closest) return;
    var pu = e.target.closest('[data-posturl]');
    if (pu) { e.preventDefault(); var u = pu.getAttribute('data-posturl'); if (u) window.open(u, '_blank', 'noopener'); return; }
    var a = e.target.closest('[data-mask]');
    if (a) { e.preventDefault(); aiModelAsk(+a.getAttribute('data-mask')); }
  });

  /* ---------- قفل صفحة الذكاء بكود دخول (محلي على الجهاز) ---------- */
  var AI_PIN = 'mina_ai_pin', AI_OK = 'ai_unlocked';
  function aiPinGet() { try { return localStorage.getItem(AI_PIN) || ''; } catch (e) { return ''; } }
  function aiUnlocked() { try { return sessionStorage.getItem(AI_OK) === '1'; } catch (e) { return false; } }
  function aiLockBox() {
    var el = document.getElementById('aiLock');
    if (el) return el;
    el = document.createElement('div');
    el.id = 'aiLock';
    el.className = 'ailock';
    document.body.appendChild(el);
    return el;
  }
  function aiLockShow(mode) {
    var box = aiLockBox();
    var pin = aiPinGet();
    box.innerHTML = '<div class="ailockbox">' +
      '<b>' + (mode === 'set' ? 'اقفل صفحة الذكاء بكود' : 'الصفحة دي خاصة') + '</b>' +
      '<p>' + (mode === 'set' ? 'اكتب كود من ٤ أرقام. هيتحفظ على الجهاز ده بس ومش هيتبعت لأي مكان.' : 'اكتب الكود اللي عملته عشان تفتح صفحة الذكاء.') + '</p>' +
      '<input id="aiPinIn" class="aiqtext aipin" inputmode="numeric" maxlength="6" type="password" placeholder="••••">' +
      '<div class="aibtns"><button type="button" class="aigo2" id="aiPinGo">' + (mode === 'set' ? 'احفظ الكود' : 'افتح') + '</button>' +
      (mode === 'set' ? '<button type="button" class="aigoc" id="aiPinSkip">مش دلوقتي</button>' : '') + '</div>' +
      '<div id="aiPinMsg" class="aistat err"></div></div>';
    box.hidden = false;
    box.dataset.mode = mode;
    var inp = document.getElementById('aiPinIn');
    if (inp) setTimeout(function () { try { inp.focus(); } catch (e) {} }, 200);
  }
  function aiLockHide() { var b = document.getElementById('aiLock'); if (b) b.hidden = true; }
  document.addEventListener('click', function (e) {
    if (!e.target.closest) return;
    if (e.target.closest('#aiCfg')) { e.preventDefault(); aiCfgShow(); return; }
    if (e.target.closest('#aiAdvToggle')) { var adv = document.getElementById('aiAdv'); if (adv) adv.hidden = !adv.hidden; return; }
    if (e.target.closest('#aiCfgClose')) { aiLockHide(); return; }
    if (e.target.closest('#aiCfgSave')) {
      var pv = (document.getElementById('aiCfgPin') || {}).value || '';
      var kv = (document.getElementById('aiCfgKey') || {}).value || '';
      pv = pv.trim(); kv = kv.trim();
      var m = document.getElementById('aiCfgMsg');
      if (pv && !/^\d{4,6}$/.test(pv)) { if (m) { m.className = 'aistat err'; m.textContent = 'كود القفل لازم ٤ لـ٦ أرقام.'; } return; }
      try {
        if (pv) localStorage.setItem(AI_PIN, pv); else localStorage.removeItem(AI_PIN);
        if (kv) localStorage.setItem(GEM_KEY, kv); else localStorage.removeItem(GEM_KEY);
        sessionStorage.setItem(AI_OK, '1');
      } catch (err) {}
      aiLockHide();
      toastApp(kv ? 'اتحفظ المفتاح والكود ✓' : 'اتحفظ الكود ✓');
      return;
    }
    if (e.target.closest('#aiPinSkip')) { aiLockHide(); return; }
    if (e.target.closest('#aiPinGo')) {
      var box = aiLockBox();
      var inp = document.getElementById('aiPinIn');
      var v = inp ? (inp.value || '').trim() : '';
      var msg = document.getElementById('aiPinMsg');
      if (!/^\d{4,6}$/.test(v)) { if (msg) msg.textContent = 'الكود لازم يكون من ٤ لـ٦ أرقام.'; return; }
      if (box.dataset.mode === 'set') {
        try { localStorage.setItem(AI_PIN, v); sessionStorage.setItem(AI_OK, '1'); } catch (err) {}
        aiLockHide(); toastApp('اتقفلت الصفحة بالكود ✓'); return;
      }
      if (v === aiPinGet()) {
        try { sessionStorage.setItem(AI_OK, '1'); } catch (err) {}
        aiLockHide(); toastApp('اتفتحت ✓');
      } else if (msg) msg.textContent = 'الكود غلط.';
      return;
    }
  });

  /* ---------- إعدادات الذكاء: كود القفل + مفتاح Gemini (على الجهاز بس) ---------- */
  function aiCfgShow() {
    var box = aiLockBox();
    var pin = aiPinGet();
    box.dataset.mode = 'cfg';
    box.innerHTML = '<div class="ailockbox">' +
      '<b>إعدادات الذكاء</b>' +
      '<p>الصفحة بتشتغل بالمحرك المجاني على طول، ومفيش أي مفتاح مطلوب عشان تسأل. كل حاجة هنا بتتحفظ على الجهاز ده بس.</p>' +
      '<label class="aicfgl">كود القفل (٤–٦ أرقام)</label>' +
      '<input id="aiCfgPin" class="aiqtext aipin" inputmode="numeric" maxlength="6" type="password" value="' + esc(pin) + '" placeholder="••••">' +
      '<div class="aibtns"><button type="button" class="aigo2" id="aiCfgSave">احفظ</button>' +
      '<button type="button" class="aigoc" id="aiCfgClose">اقفل</button></div>' +
      '<div id="aiCfgMsg" class="aistat"></div>' +
      '<button type="button" class="aiadvbtn" id="aiAdvToggle">إعدادات متقدمة</button>' +
      '<div id="aiAdv" class="aiadv" hidden>' +
      '<label class="aicfgl">مفتاح اختياري (لو انت عايزه بنفسك)</label>' +
      '<input id="aiCfgKey" class="aiqtext" type="text" autocomplete="off" spellcheck="false" value="' + esc(gemKey()) + '" placeholder="اختياري">' +
      '<p class="aiadvnote">ده اختياري بالكامل. لو سبته فاضي الصفحة بتشتغل عادي بالمحرك المجاني.</p>' +
      '</div></div>';
    box.hidden = false;
  }
  /* ---------- أسئلة جاهزة + فهرس الأعداد في البرومبت ---------- */
  var AI_CHIPS = ['ايه قراءات النهاردة؟', 'لخص لي آخر عدد اقتصادي', 'ايه الجديد في العلوم؟', 'مين يوحنا المعمدان؟', 'اكتبلي دعاء قصير للصبح'];
  function aiChipsRender() {
    var box = document.getElementById('aiChips');
    if (!box) return;
    box.innerHTML = AI_CHIPS.map(function (c) {
      return '<button type="button" class="aihchip" data-aichip="' + esc(c) + '">' + esc(c) + '</button>';
    }).join('');
  }
  function aiIssuesCtx() {
    try {
      var list = (DATA && DATA.issues ? DATA.issues : []).filter(function (i) { return !i.placeholder; });
      var secs = {};
      (DATA.sections || []).forEach(function (s) { secs[s.id] = s.short || s.name; });
      var lines = list.slice(0, 14).map(function (i) {
        return '- ' + (secs[i.section] || i.section) + ' — ' + (i.label || i.date) + (i.title ? ' — ' + i.title : '') + (i.pages ? ' (' + i.pages + ' صفحة)' : '');
      });
      return lines.length ? '\n\nأعداد موجودة على تطبيق جرايد مينا دلوقتي (استشهد بيها بالاسم والتاريخ لما السؤال يخصها):\n' + lines.join('\n') : '';
    } catch (e) { return ''; }
  }
  document.addEventListener('click', function (e) {
    if (!e.target.closest) return;
    var c = e.target.closest('[data-aichip]');
    if (c) {
      var q = c.getAttribute('data-aichip');
      var t = document.getElementById('aiQ');
      if (t) t.value = q;
      aiAsk();
    }
  });

  /* ---------- فهرس نصوص الأعداد للشات ---------- */
  var AI_IDX = 'ai_index', AI_IDX_AT = 'ai_index_at';
  function aiIndexGet() { try { var a = JSON.parse(localStorage.getItem(AI_IDX) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
  function aiIndexBuild() {
    var issues = ((DATA && DATA.issues) || []).filter(function (i) { return i.text && !i.placeholder; }).slice(0, 8);
    var out = [];
    var chain = Promise.resolve();
    issues.forEach(function (it) {
      chain = chain.then(function () {
        return fetch(it.text, { cache: 'force-cache' }).then(function (r) { return r.text(); }).then(function (h) {
          var d = document.createElement('div');
          d.innerHTML = h;
          var t = (d.innerText || d.textContent || '').replace(/\s+/g, ' ').trim();
          if (t) out.push({ id: it.id, label: it.label || it.date, section: it.section, title: it.title || '', text: t.slice(0, 2600) });
        }).catch(function () {});
      });
    });
    return chain.then(function () {
      try { localStorage.setItem(AI_IDX, JSON.stringify(out)); localStorage.setItem(AI_IDX_AT, String(Date.now())); } catch (e) {}
      return out;
    });
  }
  function aiIndexCtx(q) {
    var idx = aiIndexGet();
    if (!idx.length) return '';
    var qw = String(q || '').replace(/[^\u0600-\u06FF\s]/g, ' ').split(/\s+/).filter(function (w) { return w.length > 2; });
    if (!qw.length) return '';
    var scored = idx.map(function (it) {
      var sc = 0;
      qw.forEach(function (w) { if (it.text.indexOf(w) >= 0) sc += 2; if ((it.label || '').indexOf(w) >= 0) sc += 2; if ((it.title || '').indexOf(w) >= 0) sc += 1; });
      return { it: it, sc: sc };
    }).sort(function (a, b) { return b.sc - a.sc; }).slice(0, 2).filter(function (x) { return x.sc > 0; });
    if (!scored.length) return '';
    return '\n\nمقتطفات من أعداد مينا (لو استخدمتها استشهد باسم العدد وتاريخه بالحرف):\n' + scored.map(function (x) {
      return '[' + (x.it.label || '') + (x.it.title ? ' — ' + x.it.title : '') + '] ' + x.it.text.slice(0, 700);
    }).join('\n---\n');
  }
  function aiIndexEnsure() {
    var at = +(localStorage.getItem(AI_IDX_AT) || 0);
    if (Date.now() - at > 6 * 3600 * 1000) aiIndexBuild();
  }
  function aiOpen() {
    var page = $('#aiPage'); if (!page) return;
    if (aiPinGet() && !aiUnlocked()) { aiLockShow('enter'); return; }
    if (!$('#aiGrid').children.length) aiRender();
    var t = $('#aiQ');
    if (t && !t.value) { try { t.value = localStorage.getItem(AI_KEY) || ''; } catch (e) {} }
    aiHist();
    aiQaRestore();
    aiQuoteRender();
    aiModelsRender();
    aiChipsRender();
    aiIndexEnsure();
    page.hidden = false;
    var tb = $('#tabAi'); if (tb) { ['tabPapers', 'tabLast', 'tabTl', 'tabVg'].forEach(function (id) { var b = $('#' + id); if (b) b.classList.remove('on'); }); tb.classList.add('on'); }
  }
  function aiClose() { var p = $('#aiPage'); if (p) p.hidden = true; var tb = $('#tabAi'); if (tb) tb.classList.remove('on'); var tp = $('#tabPapers'); if (tp) tp.classList.add('on'); }
  function aiOpenSite(s) {
    var q = aiQ();
    if (!q) { toastApp('اكتب سؤالك الأول'); return; }
    aiStore();
    if (s.pf) { window.open(s.q + encodeURIComponent(q), '_blank', 'noopener'); aiCopyText(q); }
    else { aiCopyText(q); window.open(s.u, '_blank', 'noopener'); }
  }
  function aiOpenAll() {
    var q = aiQ();
    if (!q) { toastApp('اكتب سؤالك الأول'); return; }
    aiStore();
    var pf = AISITES.filter(function (s) { return s.pf; });
    pf.forEach(function (s) { window.open(s.q + encodeURIComponent(q), '_blank', 'noopener'); });
    aiCopyText(q);
    toastApp('فتحت ' + ar(pf.length) + ' نماذج بالسؤال — والباقي السؤال في الحافظة، افتحهم والصقه');
  }

  /* ---------- معاينة الخبر جوه التطبيق (مفيش تاب جديد) ---------- */
  var RDPOST = null, RDTO = null;
  function readOpen(id) {
    var p = ((FEED && FEED.posts) || []).filter(function (x) { return x.id === id; })[0];
    if (!p) { toastApp('الخبر مش موجود'); return; }
    RDPOST = p;
    var ch = ((FEED.channels || []).filter(function (c) { return c.id === p.channel; })[0]) || {};
    $('#rdTitle').textContent = ch.name || 'خبر';
    $('#rdAt').textContent = tlWhen(p.at);
    var img = $('#rdImg');
    if (p.image) { img.src = p.image; img.hidden = false; } else { img.hidden = true; img.removeAttribute('src'); }
    $('#rdTxt').textContent = p.full || p.text || '';
    $('#rdOpen').href = p.url || '#';
    var note = $('#rdNote');
    if (p.full) { note.hidden = true; note.textContent = ''; }
    else if (!p.url) { note.hidden = true; }
    else {
      note.hidden = false;
      note.textContent = 'بنجيب النص الكامل من المصدر…';
      if (RDTO) clearTimeout(RDTO);
      RDTO = setTimeout(function () {
        if (RDPOST !== p || p.full) return;
        note.textContent = 'المصدر مابيسمحش بجلب النص الكامل من المتصفح (تسجيل دخول أو حجب). اللي تحت هو المتاح، وتقدر تفتح الخبر على مصدره من الزرار.';
      }, 5000);
      /* محاولة جلب من المتصفح — لو المصدر رافض CORS بترجع فورًا بالخطأ */
      fetch(p.url, { mode: 'cors' }).then(function (r) { return r.text(); }).then(function (t) {
        if (RDPOST !== p || p.full) return;
        var m = t && t.match(/<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']{80,})/i);
        if (m) { note.textContent = ''; note.hidden = true; $('#rdTxt').textContent = p.text + '\n\n' + m[1]; }
        else { note.textContent = 'المصدر مابيرجّعش نص كامل — اللي تحت هو المتاح، وتقدر تفتحه على مصدره من الزرار.'; }
      }).catch(function () {
        if (RDPOST !== p || p.full) return;
        if (RDTO) clearTimeout(RDTO);
        note.textContent = 'المصدر مابيسمحش بجلب النص الكامل من المتصفح (تسجيل دخول أو حجب). اللي تحت هو المتاح، وتقدر تفتح الخبر على مصدره من الزرار.';
      });
    }
    $('#rdPage').hidden = false;
    window.scrollTo(0, 0);
  }
  function readClose() { var p = $('#rdPage'); if (p) p.hidden = true; }
  document.addEventListener('click', function (e) {
    if (!e.target.closest) return;
    if (e.target.closest('#aiToggle')) { e.preventDefault(); aiOpen(); return; }
    if (e.target.closest('#aiBack')) { e.preventDefault(); aiClose(); return; }
    if (e.target.closest('#rdBack')) { e.preventDefault(); readClose(); return; }
    if (e.target.closest('#tpFull')) {
      if (CURPOST) readOpen(CURPOST.id);
      return;
    }
    if (e.target.closest('#aiCopy')) {
      var q = aiQ();
      if (!q) { toastApp('اكتب سؤالك الأول'); return; }
      aiStore();
      aiCopyText(q, function () { toastApp('اتنسخ — الصقه في أي نموذج'); });
      return;
    }
    if (e.target.closest('#aiAsk')) { e.preventDefault(); aiAsk(); return; }
    if (e.target.closest('#aiMic')) { e.preventDefault(); aiVoice(); return; }
    if (e.target.closest('#aiRetry')) { e.preventDefault(); aiAsk(); return; }
    if (e.target.closest('#aiHide')) { e.preventDefault(); var ab = aiAnsBox(); if (ab) ab.hidden = true; return; }
    if (e.target.closest('#aiCopyAns')) {
      var lastA = (aiQaLoad()[0] || {}).a || '';
      if (lastA) aiCopyText(lastA, function () { toastApp('اتنسخ الرد ✓'); });
      return;
    }
    if (e.target.closest('#aiAll')) { e.preventDefault(); aiOpenAll(); return; }
    var op = e.target.closest('[data-aiopen]');
    if (op) { e.preventDefault(); aiOpenSite(AISITES[+op.getAttribute('data-aiopen')]); return; }
    var cp = e.target.closest('[data-aicopy]');
    if (cp) {
      e.preventDefault();
      var q2 = aiQ();
      if (!q2) { toastApp('اكتب سؤالك الأول'); return; }
      aiStore();
      aiCopyText(q2, function () { toastApp('اتنسخ السؤال ✓'); });
      return;
    }
    var hc = e.target.closest('[data-aih]');
    if (hc) { e.preventDefault(); var tq = $('#aiQ'); if (tq) { tq.value = hc.getAttribute('data-aih'); aiHist(); } return; }
  });
  /* ---------- «اسأل هنا»: رد فوري جوه البرنامج عن طريق Pollinations (مجاني، من غير مفتاح) ---------- */
  var AI_QA = 'ai_qa', AI_BUSY = false, AI_ABORT = null;
  var AI_API = 'https://text.pollinations.ai/openai';
  var AI_SYS = [
    'انت مساعد مصري بيرد بالعربي المصري البسيط، وبتحترم التسمية القبطية الأرثوذكسية في أي كلام ديني أو تاريخي.',
    'قواعد الأسماء (إلزامية):',
    '- يوحنا المعمدان أو القديس يوحنا المعمدان. ممنوع تمامًا: «النبي يحيى» أو «يحيى».',
    '- السيد المسيح أو ربنا يسوع المسيح. ممنوع تمامًا: «النبي عيسى» أو «عيسى».',
    '- السيدة العذراء مريم، القديسة إليصابات، القديس بولس الرسول، القديس أثناسيوس الرسولي... وهكذا لكل الأسماء.',
    '- ممنوع أي لقب أو صياغة إسلامية (النبي فلان، صلى الله عليه، عليه السلام، الرسول بمعنى النبي محمد).',
    'قواعد الشكل: ردّك منسّق بسطور قصيرة؛ استخدم عناوين قصيرة تبدأ بـ«## »، ونقط تبدأ بـ«- »، وتشديد بـ**كده** لما تحتاج. ممنوع جداول، وممنوع مقدمات أو اعتذارات، وابدأ بالإجابة على طول.'
  ].join('\n');
  function aiQaLoad() { try { var a = JSON.parse(localStorage.getItem(AI_QA) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
  function aiQaSave(q, a) {
    try {
      var list = aiQaLoad().filter(function (x) { return x.q !== q; });
      list.unshift({ q: q, a: a, at: Date.now() });
      localStorage.setItem(AI_QA, JSON.stringify(list.slice(0, 10)));
    } catch (e) {}
  }
  function aiAnsBox() { return $('#aiAns'); }
  function aiFmt(txt) {
    var s = esc(String(txt || ''));
    var lines = s.split(/\n+/), out = [];
    lines.forEach(function (ln) {
      var t = ln.replace(/^\s+|\s+$/g, '');
      if (!t) return;
      var h = t.match(/^#{1,4}\s*(.+)$/);
      if (h) { out.push('<b class="aih">' + aiInl(h[1]) + '</b>'); return; }
      var b = t.match(/^[-*•]\s*(.+)$/);
      if (b) { out.push('<span class="aibul">•</span><span class="aili">' + aiInl(b[1]) + '</span>'); return; }
      var n = t.match(/^(\d{1,2})[.)]\s*(.+)$/);
      if (n) { out.push('<span class="aibul ain">' + n[1] + '.</span><span class="aili">' + aiInl(n[2]) + '</span>'); return; }
      out.push('<span class="aip">' + aiInl(t) + '</span>');
    });
    return out.join('');
  }
  function aiInl(s) {
    return s
      .replace(/\*\*([^*]{1,120})\*\*/g, '<b>$1</b>')
      .replace(/\*([^*\n]{1,80})\*/g, '<i>$1</i>')
      .replace(/`([^`]{1,120})`/g, '<b>$1</b>')
      .replace(/\*+/g, '');
  }
  var aiCurEl = null;
  function aiChatHost() {
    var c = document.getElementById('aiChat');
    if (!c) {
      c = document.createElement('div');
      c.id = 'aiChat';
      c.className = 'aichat';
      var ans = document.getElementById('aiAns');
      if (ans && ans.parentNode) ans.parentNode.insertBefore(c, ans);
      else document.querySelector('.aibody').appendChild(c);
    }
    return c;
  }
  function aiAnsPaint(q, state, body) {
    var chat = aiChatHost();
    if (state === 'load' || !aiCurEl) {
      var el = document.createElement('article');
      el.className = 'aicard aimsg';
      el.innerHTML = '<div class="aiansq">' + esc(q) + '</div>' +
        '<div class="aimbody"><div class="aistat"><span class="aispin"></span>بيفكر…</div></div>' +
        '<div class="aimacts"></div>';
      chat.appendChild(el);
      aiCurEl = el;
    }
    if (state === 'load') { chat.scrollTop = chat.scrollHeight; return; }
    var b = aiCurEl.querySelector('.aimbody');
    var a = aiCurEl.querySelector('.aimacts');
    if (state === 'err') {
      b.innerHTML = '<div class="aistat err">' + esc(body || 'مش قادر أوصل للخدمة دلوقتي.') + '</div>';
      a.innerHTML = '<button type="button" class="aigoc" data-airetry>جرّب تاني</button>' +
        '<button type="button" class="aigoc" data-aidel>امسح</button>';
    } else {
      b.innerHTML = '<div class="aitext">' + aiFmt(body) + '</div>';
      a.innerHTML = '<button type="button" class="aigoc" data-aispeak>اقرأ بصوت</button>' +
        '<button type="button" class="aigoc" data-aicopyans>انسخ</button>' +
        '<button type="button" class="aigoc" data-aidel>امسح</button>';
      aiCurEl.dataset.txt = body;
    }
    chat.scrollTop = chat.scrollHeight;
  }
  function aiSpeak(txt) {
    try {
      if (!('speechSynthesis' in window)) { toastApp('الصوت مش مدعوم على الجهاز ده'); return; }
      speechSynthesis.cancel();
      var u = new SpeechSynthesisUtterance(txt);
      u.lang = 'ar-EG'; u.rate = 1.0;
      speechSynthesis.speak(u);
    } catch (e) { toastApp('مش قادر أشغّل الصوت'); }
  }
  var aiRec = null;
  function aiVoice() {
    var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { toastApp('الإدخال بالصوت مش مدعوم في المتصفح ده'); return; }
    if (aiRec) { try { aiRec.stop(); } catch (e) {} aiRec = null; return; }
    try {
      aiRec = new SR();
      aiRec.lang = 'ar-EG';
      aiRec.interimResults = true;
      aiRec.continuous = false;
      var t = document.getElementById('aiQ');
      aiRec.onresult = function (ev) {
        var txt = '';
        for (var i = 0; i < ev.results.length; i++) txt += ev.results[i][0].transcript;
        if (t) { t.value = txt; }
      };
      aiRec.onerror = function () { toastApp('مش قادر أسمع — جرّب تاني'); aiRec = null; };
      aiRec.onend = function () { aiRec = null; var b = document.getElementById('aiMic'); if (b) b.classList.remove('on'); };
      aiRec.start();
      var mb = document.getElementById('aiMic'); if (mb) mb.classList.add('on');
      toastApp('اتكلم…');
    } catch (e) { aiRec = null; toastApp('مش قادر أفتح المايك'); }
  }
  document.addEventListener('click', function (e) {
    if (!e.target.closest) return;
    if (e.target.closest('[data-aispeak]')) {
      var el = e.target.closest('.aimsg');
      if (el) aiSpeak(el.dataset.txt || (el.querySelector('.aitext') || {}).innerText || '');
      return;
    }
    if (e.target.closest('[data-aicopyans]')) {
      var el2 = e.target.closest('.aimsg');
      var txt = el2 ? (el2.dataset.txt || (el2.querySelector('.aitext') || {}).innerText || '') : '';
      if (txt) aiCopyText(txt, function () { toastApp('اتنسخ الرد ✓'); });
      return;
    }
    if (e.target.closest('[data-aidel]')) {
      var el3 = e.target.closest('.aimsg');
      if (el3) { el3.remove(); if (aiCurEl === el3) aiCurEl = null; }
      return;
    }
    if (e.target.closest('[data-airetry]')) { aiAsk(); return; }
  });
  var GEM_KEY = 'gemini_key';
  function gemKey() { try { return localStorage.getItem(GEM_KEY) || ''; } catch (e) { return ''; } }
  function aiAsk() {
    var q = aiQ();
    if (!q) { toastApp('اكتب سؤالك الأول'); return; }
    if (AI_BUSY) return;
    aiStore();
    aiFreeAsk(q);
  }
  /* ---------- المحرك المجاني: Pollinations (افتراضي) ---------- */
  function aiFreeAsk(q) {
    AI_BUSY = true;
    aiAnsPaint(q, 'load');
    try { AI_ABORT = new AbortController(); } catch (e) { AI_ABORT = null; }
    var to = setTimeout(function () { if (AI_ABORT) { try { AI_ABORT.abort(); } catch (e) {} } }, 60000);
    var hist = aiQaLoad().slice(0, 10).reverse();
    var msgs = [{ role: 'system', content: AI_SYS + aiIssuesCtx() + aiIndexCtx(q) }];
    hist.forEach(function (h) {
      if (h.q) msgs.push({ role: 'user', content: h.q });
      if (h.a) msgs.push({ role: 'assistant', content: h.a });
    });
    msgs.push({ role: 'user', content: q });
    function once() {
      return fetch('https://text.pollinations.ai/openai', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: 'openai-fast', messages: msgs }),
        signal: AI_ABORT ? AI_ABORT.signal : undefined
      }).then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (d) {
          if (!r.ok) throw { kind: ((d && d.error && d.error.code) || ('http' + r.status)) };
          var t = ''; try { t = d.choices[0].message.content; } catch (e) {}
          t = String(t || '').trim();
          if (!t) throw { kind: 'EMPTY' };
          return t;
        });
      });
    }
    once().catch(function (e) {
      if (e && e.name === 'AbortError') throw e;
      return new Promise(function (res) { setTimeout(res, 1500); }).then(once);
    }).then(function (txt) {
      AI_BUSY = false; clearTimeout(to);
      aiAnsPaint(q, 'ok', txt);
      aiQaSave(q, txt);
    }).catch(function (e) {
      AI_BUSY = false; clearTimeout(to);
      var msg = 'مش قادر أوصل للخدمة دلوقتي. جرّب تاني.';
      if (e && e.kind === 'FREE_LIMIT') msg = 'الخدمة المجانية بتسمح برد واحد كل ٤٥ ثانية. استنى شوية وجرّب تاني.';
      else if (e && e.name === 'AbortError') msg = 'الخدمة اتأخرت أكتر من دقيقة. جرّب تاني.';
      aiAnsPaint(q, 'err', msg);
    });
  }
  function aiQaRestore() {
    var list = aiQaLoad();
    if (!list.length) return;
    var box = aiAnsBox(); if (!box || !box.hidden) return;
    aiAnsPaint(list[0].q, 'ok', list[0].a);
  }

  /* ---------- اقتباس رد من موقع خارجي جوه البرنامج (v187) ---------- */
  var AI_QUOTES = 'ai_quotes', QT_SITE = null;
  function aiQuoteList() { try { var a = JSON.parse(localStorage.getItem(AI_QUOTES) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
  function aiQuoteSave(site, q, a) {
    try {
      var l = aiQuoteList();
      l.unshift({ site: site, q: q, a: a, at: Date.now() });
      localStorage.setItem(AI_QUOTES, JSON.stringify(l.slice(0, 12)));
    } catch (e) {}
    aiQuoteRender();
  }
  function aiQuoteDel(at) {
    var l = aiQuoteList().filter(function (x) { return x.at !== at; });
    try { localStorage.setItem(AI_QUOTES, JSON.stringify(l)); } catch (e) {}
    aiQuoteRender();
  }
  function aiQuoteHost() {
    var h = document.getElementById('aiQuotes');
    if (!h) {
      h = document.createElement('div');
      h.id = 'aiQuotes';
      h.className = 'aiquotes';
      var ans = document.getElementById('aiAns');
      if (ans && ans.parentNode) ans.parentNode.insertBefore(h, ans.nextSibling);
      else document.querySelector('.aibody').appendChild(h);
    }
    return h;
  }
  function aiQuoteRender() {
    var h = aiQuoteHost(), l = aiQuoteList();
    h.innerHTML = l.length ? '<div class="aiqlab">ردود محفوظة من المواقع</div>' + l.map(function (x) {
      var d = new Date(x.at);
      var when = d.toLocaleDateString('ar-EG', { day: 'numeric', month: 'short' }) + ' · ' + d.toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' });
      return '<article class="aicard aiqcard">' +
        '<div class="aiqhead"><b>' + esc(x.site) + '</b><small>' + esc(when) + '</small>' +
        '<button type="button" class="aiqdel" data-aiqdel="' + x.at + '" aria-label="امسح">✕</button></div>' +
        (x.q ? '<div class="aiansq">' + esc(x.q) + '</div>' : '') +
        '<div class="aitext">' + aiFmt(x.a) + '</div></article>';
    }).join('') : '';
  }
  function aiQuoteSheet(site) {
    QT_SITE = site;
    var sh = document.getElementById('aiQuoteSheet');
    if (!sh) {
      sh = document.createElement('div');
      sh.id = 'aiQuoteSheet';
      sh.className = 'dlsheet';
      sh.hidden = true;
      sh.innerHTML = '<div class="dlbox aiqbox" id="aiQuoteBox"></div>';
      document.body.appendChild(sh);
    }
    var q = aiQ();
    var pfUrl = site.q ? site.q + encodeURIComponent(q) : site.u;
    document.getElementById('aiQuoteBox').innerHTML =
      '<div class="dlhead"><b>اقتبس رد ' + esc(site.n) + '</b><button type="button" id="aiqClose">✕</button></div>' +
      (q ? '<div class="aiansq">' + esc(q) + '</div>' : '<div class="aistat err">اكتب سؤالك الأول فوق.</div>') +
      '<div class="aibtns aqrow">' +
        '<button type="button" class="aigo2" id="aiqOpenExt">افتح ' + esc(site.n) + ' والصق الرد</button>' +
        '<button type="button" class="aigoc" id="aiqCopy">انسخ السؤال</button>' +
      '</div>' +
      '<div class="aibtns aqrow">' +
        '<button type="button" class="aigoc" id="aiqTryFrame">جرّب تفتحه جوه البرنامج</button>' +
      '</div>' +
      '<div id="aiqFrameHost" class="aiqframe" hidden></div>' +
      '<textarea id="aiqText" class="aiqtext" rows="6" placeholder="الصق رد ' + esc(site.n) + ' هنا…"></textarea>' +
      '<div class="aibtns"><button type="button" class="aigo2" id="aiqSave">احفظ الاقتباس</button>' +
      '<button type="button" class="aigoc" id="aiqCancel">إلغاء</button></div>';
    sh.hidden = false;
  }
  function aiQuoteTryFrame(site) {
    var host = document.getElementById('aiqFrameHost');
    var q = aiQ();
    var url = site.q ? site.q + encodeURIComponent(q) : site.u;
    host.hidden = false;
    host.innerHTML = '<div class="aistat"><span class="aispin"></span>بحاول أفتحه جوه البرنامج…</div>';
    var fr = document.createElement('iframe');
    fr.setAttribute('referrerpolicy', 'no-referrer');
    fr.className = 'aiqifr';
    var done = false;
    fr.onload = function () {
      done = true;
      var blocked = false;
      try { var d = fr.contentDocument; if (!d || !d.body || d.body.innerText.trim().length < 40) blocked = true; } catch (e) { blocked = false; }
      if (blocked) host.innerHTML = '<div class="aistat err">الموقع رفض يفتح جوه البرنامج. استخدم «افتح والصق الرد».</div>';
      else host.innerHTML = '<div class="aistat">اتفتح جوه البرنامج.</div>';
      if (!blocked) host.appendChild(fr);
    };
    fr.src = url;
    host.appendChild(fr);
    setTimeout(function () {
      if (!done) {
        try { fr.remove(); } catch (e) {}
        host.innerHTML = '<div class="aistat err">الموقع مش بيفتح جوه البرنامج (رفض أو اتأخر). استخدم «افتح والصق الرد».</div>';
      }
    }, 6000);
  }
  function aiQuoteBind() {
    document.addEventListener('click', function (e) {
      if (!e.target.closest) return;
      var qb = e.target.closest('[data-aiquote]');
      if (qb) { e.preventDefault(); aiQuoteSheet(AISITES[+qb.getAttribute('data-aiquote')]); return; }
      var del = e.target.closest('[data-aiqdel]');
      if (del) { e.preventDefault(); aiQuoteDel(+del.getAttribute('data-aiqdel')); return; }
      if (e.target.closest('#aiqClose') || e.target.closest('#aiqCancel')) { document.getElementById('aiQuoteSheet').hidden = true; return; }
      if (e.target.closest('#aiqOpenExt')) {
        var site = QT_SITE, q = aiQ();
        if (!site || !q) return;
        aiStore();
        if (site.q) window.open(site.q + encodeURIComponent(q), '_blank', 'noopener');
        else { aiCopyText(q); window.open(site.u, '_blank', 'noopener'); }
        toastApp('افتح الموقع والصق رده هنا');
        return;
      }
      if (e.target.closest('#aiqCopy')) { var q2 = aiQ(); if (q2) { aiStore(); aiCopyText(q2, function () { toastApp('اتنسخ السؤال ✓'); }); } return; }
      if (e.target.closest('#aiqTryFrame')) { aiQuoteTryFrame(QT_SITE); return; }
      if (e.target.closest('#aiqSave')) {
        var t = document.getElementById('aiqText');
        var v = t ? (t.value || '').trim() : '';
        if (!v) { toastApp('الصق الرد الأول'); return; }
        aiQuoteSave(QT_SITE.n, aiQ(), v);
        document.getElementById('aiQuoteSheet').hidden = true;
        toastApp('اتحفظ الاقتباس ✓');
        return;
      }
    });
  }
  aiQuoteBind();

  function aiFallbackCopy(t, ok) {
    var ta = document.createElement('textarea'); ta.value = t; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); ok(); } catch (e) { toastApp('مش قادر أنسخ — حدد النص وانسخه بإيدك'); }
    ta.remove();
  }

  /* ---------- سحب لتحت = تحديث شامل من غير ما تسيب التاب (v179) ---------- */
  (function pullRefresh() {
    var startY = 0, dy = 0, active = false, ind = null, busy = false;
    function bar() {
      if (!ind) {
        ind = document.createElement('div');
        ind.className = 'ptr';
        ind.innerHTML = '<span class="ptri"></span><b>اسحب لتحديث البرنامج</b>';
        document.body.appendChild(ind);
      }
      return ind;
    }
    function reset() {
      var b = bar();
      b.classList.remove('on', 'armed', 'busy');
      b.style.transform = 'translate(-50%,-54px)';
      b.querySelector('b').textContent = 'اسحب لتحديث البرنامج';
      dy = 0; active = false;
    }
    function blocked() {
      if (busy) return true;
      if (document.body.classList.contains('locked')) return true;
      if (window.scrollY > 0) return true;
      var sel = '.aipage:not([hidden]),.tlview:not([hidden]),.dlsheet:not([hidden]),.reader:not([hidden]),.exitdlg:not([hidden])';
      return !!document.querySelector(sel);
    }
    document.addEventListener('touchstart', function (e) {
      if (e.touches.length !== 1 || blocked()) return;
      startY = e.touches[0].clientY; active = true; dy = 0;
    }, { passive: true });
    document.addEventListener('touchmove', function (e) {
      if (!active) return;
      dy = e.touches[0].clientY - startY;
      if (dy <= 0) { if (ind) reset(); return; }
      var b = bar(), d = Math.min(dy, 130);
      b.style.transform = 'translate(-50%,' + (d - 54) + 'px)';
      b.classList.add('on');
      b.classList.toggle('armed', dy > 80);
      b.querySelector('b').textContent = dy > 80 ? 'سيب لتحديث البرنامج' : 'اسحب لتحديث البرنامج';
    }, { passive: true });
    document.addEventListener('touchend', function () {
      if (!active) return;
      active = false;
      if (dy > 80 && !busy) {
        busy = true;
        var b = bar();
        b.classList.add('on', 'busy');
        b.querySelector('b').textContent = 'بيحدّث…';
        b.style.transform = 'translate(-50%,10px)';
        var done = function () { setTimeout(function () { busy = false; reset(); }, 700); };
        try { globalRefresh().then(done, done); } catch (e) { done(); }
      } else reset();
    }, { passive: true });
  })();

  /* ---------- تحديث شامل من غير ما أسيب الشاشة اللي أنا فيها ---------- */
  var GR = false;
  function grSpin(on) { var el = $('#grSpin'); if (el) el.hidden = !on; }
  function grWhere() {
    var o = { y: window.pageYOffset || 0, vg: 0, tl: 0, vgOpen: false, tlOpen: false };
    var vg = $('#vgView'), tl = $('#tlView');
    if (vg) { o.vgOpen = !vg.hidden; o.vg = vg.scrollTop; }
    if (tl) { o.tlOpen = !tl.hidden; o.tl = tl.scrollTop; }
    return o;
  }
  function grRestore(o) {
    var put = function () {
      window.scrollTo(0, o.y);
      var vg = $('#vgView'), tl = $('#tlView');
      if (vg && o.vgOpen) vg.scrollTop = o.vg;
      if (tl && o.tlOpen) tl.scrollTop = o.tl;
    };
    put(); requestAnimationFrame(put); setTimeout(put, 260);
  }
  function globalRefresh() {
    if (GR) return Promise.resolve();
    GR = true; grSpin(true);
    var st = grWhere();
    var j = function (u) { return fetch(u + (u.indexOf('?') < 0 ? '?' : '&') + 't=' + Date.now(), { cache: 'no-store' }).then(function (r) { return r.json(); }).catch(function () { return null; }); };
    TIKTOK_TRIED = false;
    return Promise.all([j('data.json'), j('feed.json'), ttLoad(), loadHourly()])
      .then(function (res) {
        var d = res[0];
        if (d) {
          DATA = Object.assign({}, d);
          DATA.sections = d.sections || []; DATA.issues = (d.issues || []).slice();
          DATA.tiktok = d.tiktok || [];
          DATA.updatedLabel = d.updatedLabel;
          mergeHourly(res[3]);
          render();
          logosMerge();
        }
        var f = res[1];
        if (f) { f.channels = f.channels || []; f.posts = f.posts || []; FEED = tlNorm(f); }
        badgePaint();
        if (f) feedApplyBatches().then(function () { badgePaint(); var v2 = $('#vgView'); if (v2 && !v2.hidden) { vgRender(); ttStrip(); } var t2 = $('#tlView'); if (t2 && !t2.hidden) tlPaint(); });
        var vg = $('#vgView');
        if (vg && st.vgOpen) { vgRender(); ttStrip(); }
        if ($('#tlView') && st.tlOpen && FEED) { tlPaint(); }
        if (typeof paintBg === 'function') { try { paintBg(); } catch (e) {} }
        grRestore(st);
        stampCheck(); paintUpdated();
      })
      .catch(function () { toastApp('مش قادر يحدّث دلوقتي — جرّب تاني'); })
      .then(function () { GR = false; grSpin(false); });
  }
  /* ---------- قسم «لُوجُوس»: بيقرا أعداده من ريبو lahoot نفسه (data-driven) ---------- */
  var LOGOS_BASE = 'https://mfamns.github.io/lahoot/';
  var LOGOS_IDX = LOGOS_BASE + 'issues/index.json';
  function logosAbs(u) {
    if (!u) return '';
    return /^https?:/i.test(u) ? u : LOGOS_BASE + String(u).replace(/^\//, '');
  }
  function logosMerge() {
    return fetch(LOGOS_IDX, { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw 0; return r.json(); }).then(function (j) {
      if (!j) return;
      var sec = { id: 'logos', name: 'لُوجُوس — لاهوت وعقيدة', short: 'لوجوس',
                  color: '#6C5CE7', colors: { primary: '#6C5CE7', accent: '#3F3D9E' },
                  logo: LOGOS_BASE + 'assets/logo.png' };
      if (!DATA.sections.some(function (x) { return x.id === 'logos'; })) DATA.sections.push(sec);
      var have = {};
      DATA.issues.forEach(function (i) { have[i.id] = 1; });
      var added = 0;
      (j.issues || []).forEach(function (it) {
        if (!it) return;
        var n = it.issue || it.n || 0;
        var id = it.id || ('logos-' + (n < 10 ? '0' + n : n));
        if (have[id]) return;
        DATA.issues.push({
          id: id,
          section: 'logos',
          date: it.date || '',
          label: it.date || '',
          title: (it.number_ar ? it.number_ar + ' — ' : '') + (it.title || ''),
          pdf: logosAbs(it.pdf_url || it.pdf || ''),
          pages: it.pages || 0,
          audio: it.audio_ready === false ? '' : logosAbs(it.audio_url || it.audio || ''),
          sync: logosAbs(it.sync_url || it.sync || ''),
          text: logosAbs(it.script_url || it.text || ''),
          video: it.video_ready ? logosAbs(it.video_url || '') : '',
          segments: it.segments || []
        });
        have[id] = 1; added++;
      });
      if (added) { try { render(); } catch (e) {} }
    }).catch(function () {});
  }

  function checkForNew() {
    var before = {};
    DATA.issues.forEach(function (i) { before[i.id] = 1; });
    return fetch('data.json?t=' + Date.now(), { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (d) {
      var fresh = ((d && d.issues) || []).filter(function (i) { return !before[i.id]; });
      if (fresh.length) {
        DATA = d; DATA.sections = DATA.sections || []; render();
        toastApp('العدد الجديد نزل: ' + fresh.length + ' عدد');
      }
      stampCheck(); paintUpdated();
    }).catch(function () {});
  }
  function toastApp(msg) {
    var t = document.createElement('div');
    t.className = 'apptoast'; t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(function () { t.remove(); }, 3200);
  }

  /* ---------- render ---------- */
  /* ---------- فيديو العدد: معاينة تيك توك مدمجة جوه البرنامج ---------- */
  function vidOpen(issue) {
    if (!issue) return;
    var url = issue.tiktok || '';
    var tid = url ? tiktokId(url) : '';
    if (!tid && !issue.video) return;
    var sh = document.getElementById('vidSheet');
    if (!sh) {
      sh = document.createElement('div');
      sh.id = 'vidSheet';
      sh.className = 'dlsheet';
      document.body.appendChild(sh);
    }
    var s = sec(issue.section) || {};
    var inner = tid
      ? '<div class="ttframe vidsingle" data-ttid="' + esc(tid) + '"><iframe src="' + tkPlayer(tid) + '" allow="autoplay;encrypted-media;picture-in-picture;fullscreen" allowfullscreen playsinline title="فيديو تيك توك"></iframe></div>'
      : '<video id="vidEl" src="' + esc(issue.video) + '" controls playsinline preload="metadata"></video>';
    sh.innerHTML = '<div class="dlbox vidbox">' +
      '<div class="vidhead"><b>' + esc(s.name || '') + (issue.title ? ' — ' + esc(issue.title) : '') + '</b>' +
      '<button type="button" class="vbtn" id="vidClose" aria-label="اقفل">✕</button></div>' +
      '<p class="vidsub">' + esc(issue.label || issue.date) + ' — ' + (tid ? 'فيديو العدد على تيك توك' : 'فيديو العدد — اسمع واقرأ') + '</p>' +
      inner +
      (url ? '<a class="vidopen" href="' + esc(url) + '" target="_blank" rel="noopener">افتح في تيك توك</a>' : '') +
      '</div>';
    sh.hidden = false;
  }
  function vidClose() {
    var sh = document.getElementById('vidSheet');
    if (!sh) return;
    var v = document.getElementById('vidEl');
    if (v) { try { v.pause(); v.removeAttribute('src'); v.load(); } catch (e) {} }
    sh.hidden = true;
    sh.innerHTML = '';
  }
  document.addEventListener('click', function (e) {
    if (!e.target.closest) return;
    if (e.target.closest('#vidClose')) { vidClose(); return; }
    var sh = document.getElementById('vidSheet');
    if (sh && !sh.hidden && e.target === sh) { vidClose(); return; }
  });

  function card(issue) {
    var s = sec(issue.section);
    if (issue.placeholder) {
      return '<article class="card" style="--c:' + esc(col(s)) + ';--c2:' + esc(col2(s)) + '">' +
        '<div class="card-top"><span class="tag">' + esc(s.short) + '</span></div>' +
        '<h3>' + esc(s.name) + '</h3>' +
        '<p class="meta">مفيش أعداد لسه</p>' +
        '<p class="meta upd">العدد بينزل كل ساعة، وأول ما يوصل هيظهر هنا على طول</p></article>';
    }
    return '<article class="card" role="button" tabindex="0" data-open="' + esc(issue.id) + '" style="--c:' + esc(col(s)) + ';--c2:' + esc(col2(s)) + '">' +
      '<div class="card-top">' +
      (s.logo ? '<img class="logo" src="' + esc(s.logo) + '" alt="">' : '') +
      '<span class="tag">' + esc(s.short) + '</span>' +
      (isNew(issue.id) ? '<span class="newbadge">جديد</span>' : '') +
      (issue.pages ? '<span class="pages">' + ar(issue.pages) + ' صفحة</span>' : '') +
      '</div>' +
      '<h3>' + esc(s.name) + '</h3>' +
      '<p class="meta">' + esc(issue.label || issue.date) + (issue.title ? '، ' + esc(issue.title) : '') + '</p>' +
      (issue.updatedAt ? '<p class="meta upd">آخر تحديث ' + esc(issue.updatedAt) + '</p>' : '') +
      (issue.srcUpd ? '<p class="meta upd">آخر تحديث للمصدر ' + esc(issue.srcUpd) + '</p>' : '') +
      '<div class="actions">' +
      '<button class="btn primary" data-open="' + esc(issue.id) + '">اقرأ' + (isDownloaded(issue) ? ' ✓' : '') + '</button>' +
      (issue.text ? '<button class="btn" data-text="' + esc(issue.id) + '">نص</button>' : '') +
      ((issue.audio && issue.sync && !issue.syncOff) ? '<button class="btn" data-sync="' + esc(issue.id) + '">اسمع واقرأ</button>' : '') +
      ((issue.audio && (!issue.sync || issue.syncOff)) ? '<button class="btn" data-listen="' + esc(issue.id) + '">اسمع</button>' : '') +
      ((issue.tiktok || issue.video) ? '<button class="btn vidbtn" data-vid="' + esc(issue.id) + '">فيديو</button>' : '') +
      '</div></article>';
  }

  function row(issue) {
    var s = sec(issue.section);
    return '<button class="row" style="--c:' + esc(col(s)) + '" data-open="' + esc(issue.id) + '">' +
      '<span class="dot"></span>' +
      '<span class="row-main"><span class="row-title">' + esc(s.name) + (issue.title ? ' — ' + esc(issue.title) : '') + '</span>' +
      '<span class="row-sub">' + esc(s.short) + (issue.pages ? '، ' + num(issue.pages) + ' صفحة' : '') + (issue.audio ? '، 🎧' : '') + ((issue.tiktok || issue.video) ? '، 🎬' : '') + '</span></span>' +
      (isNew(issue.id) ? '<span class="newbadge">جديد</span>' : '') +
      '<span class="row-go">اقرأ</span></button>';
  }

  function emptyState() {
    var grid = DATA.sections.map(function (s) {
      return '<div class="seccard" style="--c:' + esc(col(s)) + '">' +
        (s.logo ? '<img class="logo" src="' + esc(s.logo) + '" alt="">' : '') +
        '<span>' + esc(s.short) + '</span></div>';
    }).join('');
    return '<div class="emptystate">' +
      '<p class="empty">لسه مفيش أعداد مرفوعة</p>' +
      '<p class="empty-sub">أول عدد معتمد هيظهر هنا على طول، والصوت هيبقى جوّه القارئ.</p>' +
      '<div class="secgrid">' + grid + '</div></div>';
  }

  /* ---------- بلوك «آخر أخبار المتحدث باسم الكنيسة» جوه قسم الكنيسة ---------- */
  function chNewsPaint() {
    var host = document.getElementById('chNews');
    if (!host) return;
    var go = FEED ? Promise.resolve(FEED) : fetch('feed.json', { cache: 'no-cache' })
      .then(function (r) { return r.json(); })
      .then(function (d) { d.channels = d.channels || []; d.posts = d.posts || []; FEED = tlNorm(d); return d; })
      .catch(function () { return null; });
    go.then(function (f) {
      var el = document.getElementById('chNews');
      if (!el || !f) return;
      var ch = (f.channels || []).filter(function (c) { return c.id === 'chcopsp'; })[0] || {};
      var ps = (f.posts || []).filter(function (p) { return p.channel === 'chcopsp' && (p.text || p.image); })
        .sort(function (x, y) { return String(y.at).localeCompare(String(x.at)); }).slice(0, 3);
      if (!ps.length) { el.innerHTML = ''; return; }
      el.innerHTML = '<div class="tlgroup">آخر بوستات المتحدث الرسمي</div>' +
        ps.map(function (p) {
          return '<article class="tlcard" style="--c:' + esc(ch.color || '#8A5CC8') + '">' +
            (p.image ? '<img loading="lazy" src="' + esc(p.thumb || p.image) + '" alt="">' : '') +
            '<p>' + esc(String(p.text || '').slice(0, 110)) + '</p>' +
            (p.url ? '<button class="tlfull" type="button" data-posturl="' + esc(p.url) + '">افتح البوست</button>' : '') +
            '</article>';
        }).join('');
    });
  }

  function render() {
    var vis = (DATA.issues || []).filter(function (i) { return !isFutureIssue(i); });
    var counts = {};
    vis.forEach(function (i) { counts[i.section] = (counts[i.section] || 0) + 1; });

    var chips = ['<button class="chip' + (filter === 'all' ? ' on' : '') + '" data-f="all">الكل <b>' + num(vis.length) + '</b></button>'];
    DATA.sections.forEach(function (s) {
      if (s.hidden) return;
      if (!counts[s.id] && vis.length && !s.alwaysShow) return;
      chips.push('<button class="chip' + (filter === s.id ? ' on' : '') + '" data-f="' + esc(s.id) + '" style="--c:' + esc(col(s)) + '">' +
        esc(s.short) + ' <b>' + num(counts[s.id] || 0) + '</b></button>');
    });
    chips.push('<button class="chip' + (filter === 'tiktok' ? ' on' : '') + '" data-f="tiktok" style="--c:#25F4EE">تيك توك <b>' + num(9) + '</b></button>');
    $('#filters').innerHTML = chips.join('');
    $('#filters').style.display = vis.length ? '' : 'none';

    /* قسم تيك توك: كروت فيديو مش أعداد */
    if (filter === 'tiktok') {
      $('#cards').innerHTML = '<p class="empty">بيحمّل فيديوهات تيك توك…</p>';
      $('#archiveList').innerHTML = '';
      var arch0 = $('#archiveList').parentNode; if (arch0) arch0.style.display = 'none';
      fetch('docs/feed/tiktok.json?x=' + Date.now(), { cache: 'no-cache' })
        .then(function (r) { return r.json(); })
        .then(function (d) {
          var items = (d && d.items) || [];
          $('#cards').innerHTML = items.length ? items.map(function (v, i) {
            return '<article class="card tkcard" style="--c:#25F4EE;--c2:#FE2C55">' +
              '<div class="tkcover">' + (v.cover ? '<img src="' + esc(v.cover) + '" alt="" loading="lazy">' : '<span class="tkph">♪</span>') + '</div>' +
              '<h3>' + esc(v.caption || ('مديح ' + ar(i + 1))) + '</h3>' +
              '<p class="tksub">' + esc(v.sub || d.updatedLabel || '') + '</p>' +
              '<div class="actions"><a class="btn primary" href="' + esc(v.url) + '" target="_blank" rel="noopener">افتح على تيك توك</a></div>' +
              '</article>';
          }).join('') : '<p class="empty">مفيش فيديوهات لسه</p>';
        })
        .catch(function () { $('#cards').innerHTML = '<p class="empty">مش قادر أجيب الفيديوهات دلوقتي</p>'; });
      $('#latestLabel').textContent = 'مدايح مينا على تيك توك';
      paintBg();
      return;
    }
    var list = vis.filter(function (i) { return filter === 'all' || i.section === filter; });
    var dates = [];
    list.forEach(function (i) { if (dates.indexOf(i.date) < 0) dates.push(i.date); });

    /* الرئيسية: أحدث عدد لكل قسم، مع احترام موعد النشر */
    var nowMs = Date.now();
    function released(i) { return (!i.publishAt || Date.parse(i.publishAt) <= nowMs) && !isFutureIssue(i); }
    var latestBySec = {}, order = [];
    list.forEach(function (i) {
      if (!released(i) || latestBySec[i.section]) return;
      latestBySec[i.section] = i; order.push(i.section);
    });
    var homeIssues = order.map(function (id) { return latestBySec[id]; });
    var hasHourly = homeIssues.some(function (i) { return i && i.section === HOURLY_SEC; });
    if (!hasHourly) {
      for (var hi = 0; hi < DATA.sections.length; hi++) {
        if (DATA.sections[hi].id === HOURLY_SEC) { homeIssues.push({ id: 'hourly-empty', section: HOURLY_SEC, placeholder: true }); break; }
      }
    }
    $('#cards').innerHTML = (filter === 'church' ? '<div id="chNews" class="chnews"></div>' : '') + (homeIssues.length ? homeIssues.map(card).join('') : emptyState());
    if (filter === 'church') chNewsPaint();
    $('#latestLabel').textContent = homeIssues.length ? (homeIssues[0].label || '') : '';

    var archSec = $('#archiveList').parentNode;
    if (archSec) archSec.style.display = DATA.issues.length ? '' : 'none';
    $('#archiveList').innerHTML = dates.length ? dates.map(function (d) {
      var items = list.filter(function (i) { return i.date === d; });
      return '<div class="day"><div class="day-head"><span class="day-date">' + esc(items[0].label || d) + '</span>' +
        '<span class="day-count">' + ar(items.length) + ' عدد</span></div>' + items.map(row).join('') + '</div>';
    }).join('') : '<p class="empty">' + (filter === HOURLY_SEC
      ? 'مفيش أعداد نزلت لسه — العدد بينزل كل ساعة وهيظهر هنا على طول'
      : 'مفيش أعداد في الأرشيف') + '</p>';

    paintBg();
    xStart();
    document.addEventListener('visibilitychange', function () { if (document.hidden) xStop(); else xStart(); });
    window.addEventListener('resize', function () { if (xmasOn()) { xResize(); } });
    var lc = +(localStorage.getItem(LASTCHK) || 0);
    $('#updated').textContent = [
      DATA.updatedLabel ? 'آخر تحديث: ' + DATA.updatedLabel : '',
      lc ? 'آخر فحص: ' + hhmm(new Date(lc)) : ''
    ].filter(Boolean).join(' · ');
  }

  /* ---------- audio player ---------- */
  function fmt(t) {
    if (!isFinite(t) || t < 0) t = 0;
    var m = Math.floor(t / 60), s = Math.floor(t % 60);
    return ar(m) + ':' + (s < 10 ? '٠' + ar(s) : ar(s));
  }

  function paintPlayer() {
    var dur = audio.duration || 0, cur = audio.currentTime || 0;
    $('#pFill').style.width = dur ? (cur / dur * 100) + '%' : '0%';
    $('#pTime').textContent = fmt(cur);
    $('#pToggle').textContent = audio.paused ? '▶' : '❚❚';
  }

  function setSession(issue) {
    if (!('mediaSession' in navigator)) return;
    var s = sec(issue.section);
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: issue.title ? s.name + ' — ' + issue.title : s.name,
        artist: 'جرايد مينا',
        album: issue.label || issue.date || ''
      });
      navigator.mediaSession.setActionHandler('play', function () { audio.play(); });
      navigator.mediaSession.setActionHandler('pause', function () { audio.pause(); });
      navigator.mediaSession.setActionHandler('seekbackward', function () { audio.currentTime = Math.max(0, audio.currentTime - 15); });
      navigator.mediaSession.setActionHandler('seekforward', function () { audio.currentTime = Math.min(audio.duration || 0, audio.currentTime + 15); });
    } catch (e) {}
  }

  function paintVBtn() {
    var b = document.getElementById('vAudio');
    if (!b) return;
    var on = currentIssue && playingId === currentIssue.id && !audio.paused;
    b.textContent = on ? '⏸' : '▶';
    b.setAttribute('aria-label', on ? 'إيقاف الصوت' : 'تشغيل الصوت');
    b.classList.toggle('on', !!on);
  }

  function playIssue(issue) {
    if (!issue || !issue.audio) return;
    if (playingId === issue.id && !audio.paused) { audio.pause(); return; }
    playingId = issue.id;
    var s = sec(issue.section);
    $('#pTitle').textContent = s.name;
    $('#pSub').textContent = (issue.title ? issue.title + ' · ' : '') + (issue.label || issue.date || '');
    $('#player').hidden = false;
    document.body.classList.add('has-audio');
    if (audio.getAttribute('src') !== issue.audio) audio.src = issue.audio;
    setSession(issue);
    audio.play().catch(function () {});
    render();
  }

  audio.addEventListener('timeupdate', paintPlayer);
  audio.addEventListener('loadedmetadata', paintPlayer);
  audio.addEventListener('play', function () { paintPlayer(); render(); paintVBtn(); if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'playing'; });
  audio.addEventListener('pause', function () { paintPlayer(); render(); paintVBtn(); if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'paused'; });
  audio.addEventListener('ended', function () { paintPlayer(); render(); paintVBtn(); });

  $('#pToggle').addEventListener('click', function () {
    if (audio.paused) audio.play().catch(function () {}); else audio.pause();
  });
  $('#pProg').addEventListener('click', function (e) {
    var r = this.getBoundingClientRect();
    var p = (r.right - e.clientX) / r.width;
    if (audio.duration) audio.currentTime = Math.min(audio.duration, Math.max(0, p * audio.duration));
  });
  $('#pClose').addEventListener('click', function () {
    audio.pause(); audio.removeAttribute('src'); audio.load();
    playingId = null;
    $('#player').hidden = true;
    document.body.classList.remove('has-audio');
    render();
  });

  /* ---------- viewer ---------- */
  function openIssue(issue) {
    if (!issue) return;
    currentIssue = issue; pageNum = 1;
    $('#viewer').hidden = false;
    document.body.classList.add('locked');
    $('#vSection').textContent = sec(issue.section).short;
    $('#vTitle').textContent = issueLabel(issue);
    $('#vMeta').textContent = (issue.label || issue.date) + (issue.pages ? '، ' + ar(issue.pages) + ' صفحة' : '');
    var _ab = $('#vAudio');
    _ab.hidden = !issue.audio;
    _ab.style.display = issue.audio ? '' : 'none';   /* v476: .vbtn display:grid بيتغلّب على [hidden]، فالزرار الميت كان بيظهر */
    paintVBtn();
    var dl = $('#vDownload');
    dl.href = issue.pdf;
    dl.setAttribute('download', issue.pdf.split('/').pop());
    $('#stageMsg').hidden = true;
    $('#canvas').style.display = 'none';
    if (renderTask) { try { renderTask.cancel(); } catch (e) {} renderTask = null; }
    $('#vPage').textContent = '';
    $('#vRange').value = 0;
    if (pdfDoc) { try { pdfDoc.destroy(); } catch (e) {} pdfDoc = null; }
    var want = issue.id;
    loadingIssue = want;
    $('#stageMsg').hidden = false;
    $('#stageMsg').className = 'load';
    $('#stageMsg').textContent = 'بيحمّل العدد…';
    var task = pdfjsLib.getDocument({ url: issue.pdf, disableFontFace: true });
    task.onProgress = function (p) {
      if (loadingIssue !== want || !p || !p.total) return;
      var pct = Math.min(100, Math.round(p.loaded / p.total * 100));
      $('#stageMsg').textContent = 'بيحمّل العدد… ' + ar(pct) + '٪';
    };
    task.promise.then(function (doc) {
      if (loadingIssue !== want) { doc.destroy(); return; }
      pdfDoc = doc;
      $('#vRange').max = doc.numPages;
      $('#vPage').textContent = ar(1) + ' / ' + ar(doc.numPages);
      $('#stageMsg').hidden = true;
      $('#canvas').style.display = 'block';
      renderPage(1);
    }).catch(function () {
      if (loadingIssue !== want) return;
      $('#canvas').style.display = 'none';
      $('#stageMsg').hidden = false;
      $('#stageMsg').className = 'err';
      $('#stageMsg').textContent = 'مقدرتش أفتح العدد. اتأكد من النت أو حمّله من علامة ⤓.';
    });
  }

  var renderTask = null;
  function renderPage(n) {
    if (!pdfDoc) return;
    var doc = pdfDoc;
    var total = doc.numPages;
    pageNum = Math.min(Math.max(1, n), total);
    if (renderTask) { try { renderTask.cancel(); } catch (e) {} renderTask = null; }
    doc.getPage(pageNum).then(function (page) {
      var stage = $('#stage');
      var avail = Math.max(240, stage.clientWidth - 16);
      var base = page.getViewport({ scale: 1 });
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      var vp = page.getViewport({ scale: (avail / base.width) * dpr });
      var canvas = $('#canvas');
      canvas.width = Math.floor(vp.width);
      canvas.height = Math.floor(vp.height);
      canvas.style.width = avail + 'px';
      canvas.style.height = Math.floor(vp.height / dpr) + 'px';
      var task = page.render({ canvasContext: canvas.getContext('2d'), viewport: vp });
      renderTask = task;
      return task.promise;
    }).then(function () {
      if (pdfDoc !== doc) return;
      $('#vPage').textContent = ar(pageNum) + ' / ' + ar(total);
      $('#vRange').value = pageNum;
      $('#vPrev').disabled = pageNum <= 1;
      $('#vNext').disabled = pageNum >= total;
      $('#stage').scrollTop = 0;
    }).catch(function () {});
  }

  function closeViewer(fromPop) {
    if ($('#viewer').hidden) return;
    $('#viewer').hidden = true;
    document.body.classList.remove('locked');
    if (pdfDoc) { try { pdfDoc.destroy(); } catch (e) {} pdfDoc = null; }
    loadingIssue = null;
  }

  /* ---------- events ---------- */
  document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-open],[data-listen],[data-sync],[data-text],[data-vid],[data-f]');
    if (!t) return;
    if (t.hasAttribute('data-f')) { filter = t.getAttribute('data-f'); render(); window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
    if (t.hasAttribute('data-vid')) { var vi = findIssue(t.getAttribute('data-vid')); if (vi) { markSeen(vi.id); render(); vidOpen(vi); } return; }
    if (t.hasAttribute('data-sync')) { var si = findIssue(t.getAttribute('data-sync')); markSeen(si.id); render(); openSync(si, { preferSync: true }); return; }
    if (t.hasAttribute('data-listen')) { var li = findIssue(t.getAttribute('data-listen')); if (li) { markSeen(li.id); render(); openSync(Object.assign({}, li, { sync: '', text: '', sections: '' }), { preferSync: false }); } return; }
    if (t.hasAttribute('data-text')) { var ti = findIssue(t.getAttribute('data-text')); markSeen(ti.id); render(); openSync(ti, { preferSync: false }); return; }
    if (t.hasAttribute('data-listen')) { playIssue(findIssue(t.getAttribute('data-listen'))); return; }
    var it = findIssue(t.getAttribute('data-open'));
    if (it) { markSeen(it.id); render(); }
    /* أعداد اللحن بتفتح على صفحات الـPDF المرسومة (canvas) عشان التشكيل يبان بلونين زي الأصل */
    if (it && it.section === 'hymn' && it.pdf) { openIssue(it); return; }
    /* v455: لو العدد مفيهوش صوت ولا مزامنة ولا نص (صوت مؤرشف) نفتح الـPDF على طول
       بدل قارئ المزامنة — وإلا بيحاول يجيب نص مش موجود ويضرب ٤٠٤ */
    if (it && window.MinaSync && it.pdf && (it.sync || it.audio || it.text)) { openSync(it); return; }
    openIssue(it);
  });

  /* ---------- ملء الشاشة في عارض الـPDF ---------- */
  function vFullToggle() {
    if (document.fullscreenElement || document.webkitFullscreenElement) {
      (document.exitFullscreen || document.webkitExitFullscreen || function () {}).call(document);
      return;
    }
    var el = document.documentElement;
    var req = el.requestFullscreen || el.webkitRequestFullscreen;
    if (!req) { toastApp('ملء الشاشة مش مدعوم في المتصفح ده'); return; }
    try {
      var r = req.call(el, { navigationUI: 'hide' });
      if (r && r.catch) r.catch(function () { toastApp('المتصفح رفض ملء الشاشة'); });
    } catch (e) { toastApp('المتصفح رفض ملء الشاشة'); }
  }
  $('#vFull').addEventListener('click', vFullToggle);
  document.addEventListener('fullscreenchange', function () {
    document.body.classList.toggle('fs-on', !!document.fullscreenElement);
    if (!$('#viewer').hidden && pdfDoc) setTimeout(function () { renderPage(pageNum); }, 150);
  });

  $('#vAudio').addEventListener('click', function () { if (currentIssue) { playIssue(currentIssue); paintVBtn(); } });
  $('#vClose').addEventListener('click', function () { closeViewer(false); });
  $('#vPrev').addEventListener('click', function () { renderPage(pageNum - 1); });
  $('#vNext').addEventListener('click', function () { renderPage(pageNum + 1); });
  $('#vRange').addEventListener('input', function (e) { renderPage(parseInt(e.target.value, 10)); });
  window.addEventListener('hashchange', function () {
    var h = decodeURIComponent((location.hash || '').replace(/^#\/?/, ''));
    if (h.indexOf('listen/') !== 0 && h.indexOf('read/') !== 0) return;
    var isRead2 = h.indexOf('read/') === 0;
    var parts = h.slice(7).split('?'), qp = {};
    (parts[1] || '').split('&').forEach(function (kv) {
      var p = kv.split('='); if (p[0]) qp[p[0]] = p[1];
    });
    var it = findIssue(parts[0]);
    if (it) openSync(it, { t: +(qp.t || 0), page: +(qp.p || 0), preferSync: !isRead2 });
  });


  /* ---------- وضع فتح الأعداد (نص / PDF) من بره القارئ ---------- */
  var READMODE = 'mina-read-mode';
  function readMode() { return localStorage.getItem(READMODE) === 'pdf' ? 'pdf' : 'text'; }
  function paintReadMode() {
    var box = document.getElementById('rmodePick');
    if (!box) return;
    box.querySelectorAll('[data-rm]').forEach(function (b) {
      b.classList.toggle('on', b.getAttribute('data-rm') === readMode());
    });
  }
  (function () {
    var box = document.getElementById('rmodePick');
    if (!box) return;
    box.addEventListener('click', function (e) {
      var b = e.target.closest('[data-rm]'); if (!b) return;
      try { localStorage.setItem(READMODE, b.getAttribute('data-rm')); } catch (x) {}
      paintReadMode();
      toastApp(b.getAttribute('data-rm') === 'pdf' ? 'الأعداد هتفتح على PDF' : 'الأعداد هتفتح على النص');
    });
    paintReadMode();
  })();

  /* ---------- الأعداد المحمّلة ---------- */
  function pdfIx() { return (window.MinaSync && MinaSync.pdfIndex) ? MinaSync.pdfIndex() : {}; }
  function isDownloaded(issue) { return !!(issue && issue.pdf && pdfIx()[issue.pdf]); }
  function sizeTxt(n) {
    if (!n) return '';
    var mb = n / 1048576;
    return (mb >= 1 ? mb.toFixed(1) : (n / 1024).toFixed(0)) + (mb >= 1 ? ' ميجا' : ' كيلو');
  }
  function paintDl() {
    var ix = pdfIx(), list = $('#dlList'), tot = 0, rows = [];
    DATA.issues.forEach(function (it) { if (it.pdf && ix[it.pdf]) { tot += ix[it.pdf].size || 0; rows.push({ it: it, at: ix[it.pdf].at || 0 }); } });
    rows.sort(function (a, b) { return b.at - a.at; });
    $('#dlTotal').textContent = rows.length ? (ar(rows.length) + ' عدد — ' + sizeTxt(tot)) : 'مفيش أعداد محمّلة لسه';
    list.innerHTML = rows.map(function (r) {
      var s = sec(r.it.section);
      return '<div class="dlrow" data-dlopen="' + esc(r.it.id) + '">' +
        '<div class="dlnm"><b>' + esc(s.short || s.name) + '</b><span>' + esc(r.it.label || r.it.date) + ' — ' + esc(r.it.title || '') + '</span></div>' +
        '<span class="dlsz">' + sizeTxt(ix[r.it.pdf].size) + '</span>' +
        '<button class="dldel" data-dldel="' + esc(r.it.pdf) + '" type="button" aria-label="مسح">مسح</button></div>';
    }).join('') || '<p class="dlempty">افتح أي عدد مرة واحدة وهيحفظ نفسه هنا ويبقى يفتح من غير نت.</p>';
  }
  function openDl() { paintDl(); $('#dlSheet').hidden = false; }
  $('#dlBtn').addEventListener('click', openDl);
  $('#dlClose').addEventListener('click', function () { $('#dlSheet').hidden = true; });
  $('#dlSheet').addEventListener('click', function (e) {
    if (e.target.id === 'dlSheet') { $('#dlSheet').hidden = true; return; }
    var del = e.target.closest('[data-dldel]');
    if (del) {
      e.stopPropagation();
      if (window.MinaSync && MinaSync.pdfDelete) MinaSync.pdfDelete(del.getAttribute('data-dldel')).then(function () { paintDl(); render(); });
      return;
    }
    var row = e.target.closest('[data-dlopen]');
    if (row) { $('#dlSheet').hidden = true; openSync(findIssue(row.getAttribute('data-dlopen'))); }
  });


  /* ---------- خلفية لوجوهات الجرايد ---------- */
  var BG = 'mina-bglogos';
  function bgOn() { return localStorage.getItem(BG) !== '0'; }
  function paintBg() {
    var el = document.getElementById('bgLogos');
    if (!el) return;
    if (!bgOn()) { el.innerHTML = ''; el.style.display = 'none'; return; }
    el.style.display = '';
    if (el.childElementCount) return;
    /* العلامات بس — أي لوجو نصّي (زي لوجو التكنولوجيا) مبيتحطش في الخلفية عشان ميتقراش */
    var TEXTLOGOS = ['logo-tech.png'];
    var logos = DATA.sections.map(function (s) { return s.logo; })
      .filter(function (l) { return l && TEXTLOGOS.indexOf(l) < 0; });
    if (!logos.length) return;
    var html = '';
    for (var rep = 0; rep < 2; rep++) {
      logos.forEach(function (src) { html += '<img src="' + esc(src) + '" alt="">'; });
    }
    el.innerHTML = html;
  }

  /* ---------- تأثير الكريسماس: تلج وهدايا ونجوم ---------- */
  var XMAS = 'mina-xmas', xraf = null, xparts = [], xctx = null, xlast = 0;
  function xmasOn() { return localStorage.getItem(XMAS) !== '0'; }
  function xStop() { if (xraf) cancelAnimationFrame(xraf); xraf = null; }
  function xResize() {
    var c = document.getElementById('xmas'); if (!c) return;
    var d = Math.min(window.devicePixelRatio || 1, 2);
    c.width = Math.floor(innerWidth * d); c.height = Math.floor(innerHeight * d);
    c.style.width = innerWidth + 'px'; c.style.height = innerHeight + 'px';
    xctx = c.getContext('2d'); xctx.setTransform(d, 0, 0, d, 0, 0);
  }
  function xSeed() {
    var n = saverOn() ? 22 : 55;
    xparts = [];
    var kinds = ['flake', 'flake', 'flake', 'star', 'gift', 'tree'];
    for (var i = 0; i < n; i++) {
      var k = kinds[i % kinds.length];
      xparts.push({
        k: k, x: Math.random() * innerWidth, y: Math.random() * innerHeight,
        r: k === 'flake' ? 1 + Math.random() * 2.2 : 5 + Math.random() * 4,
        vy: (k === 'flake' ? 12 + Math.random() * 22 : 7 + Math.random() * 12),
        vx: (Math.random() - 0.5) * 9, a: 0.18 + Math.random() * 0.22,
        rot: Math.random() * 6.28, vr: (Math.random() - 0.5) * 0.5
      });
    }
  }
  function xDraw(t) {
    var dt = Math.min(0.05, (t - xlast) / 1000 || 0.016); xlast = t;
    xctx.clearRect(0, 0, innerWidth, innerHeight);
    for (var i = 0; i < xparts.length; i++) {
      var p = xparts[i];
      p.y += p.vy * dt; p.x += p.vx * dt; p.rot += p.vr * dt;
      if (p.y > innerHeight + 20) { p.y = -20; p.x = Math.random() * innerWidth; }
      if (p.x < -20) p.x = innerWidth + 20; if (p.x > innerWidth + 20) p.x = -20;
      xctx.save(); xctx.globalAlpha = p.a; xctx.translate(p.x, p.y); xctx.rotate(p.rot);
      if (p.k === 'flake') {
        xctx.fillStyle = '#EDE3D2'; xctx.beginPath(); xctx.arc(0, 0, p.r, 0, 6.284); xctx.fill();
      } else if (p.k === 'star') {
        xctx.fillStyle = '#E8C07A'; xctx.beginPath();
        for (var j = 0; j < 10; j++) { var rad = j % 2 ? p.r * 0.45 : p.r; var a2 = j * Math.PI / 5 - Math.PI / 2;
          xctx[j ? 'lineTo' : 'moveTo'](Math.cos(a2) * rad, Math.sin(a2) * rad); }
        xctx.closePath(); xctx.fill();
      } else if (p.k === 'gift') {
        xctx.fillStyle = '#C9A45C'; xctx.fillRect(-p.r, -p.r * 0.8, p.r * 2, p.r * 1.6);
        xctx.fillStyle = '#8A5E1C'; xctx.fillRect(-p.r * 0.16, -p.r * 0.8, p.r * 0.32, p.r * 1.6);
        xctx.fillRect(-p.r, -p.r * 0.12, p.r * 2, p.r * 0.24);
      } else {
        xctx.fillStyle = '#3F7A4E'; xctx.beginPath(); xctx.moveTo(0, -p.r); xctx.lineTo(p.r * 0.8, p.r * 0.6);
        xctx.lineTo(-p.r * 0.8, p.r * 0.6); xctx.closePath(); xctx.fill();
        xctx.fillStyle = '#6B4712'; xctx.fillRect(-p.r * 0.14, p.r * 0.6, p.r * 0.28, p.r * 0.4);
      }
      xctx.restore();
    }
    xraf = requestAnimationFrame(xDraw);
  }
  function xStart() {
    var c = document.getElementById('xmas'); if (!c) return;
    if (!xmasOn() || (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches)) {
      c.style.display = 'none'; xStop(); return;
    }
    c.style.display = 'block';
    xResize(); xSeed(); xStop(); xlast = 0; xraf = requestAnimationFrame(xDraw);
  }

  /* ---------- إعدادات التطبيق: توفير البيانات + إدارة القنوات ---------- */
  var SAVER = 'mina-saver', CHOFF = 'mina-tl-off';
  function saverOn() { return localStorage.getItem(SAVER) === '1'; }
  function offSet() { try { return JSON.parse(localStorage.getItem(CHOFF) || '[]'); } catch (e) { return []; } }
  function offSave(l) { try { localStorage.setItem(CHOFF, JSON.stringify(l)); } catch (e) {} }
  /* ---------- مظهر النص: لون / حجم / بولد / خط ---------- */
  var UIK = 'mina-ui';
  function uiGet() { try { return JSON.parse(localStorage.getItem(UIK) || '{}'); } catch (e) { return {}; } }
  function uiSet(k, v) { var u = uiGet(); u[k] = v; try { localStorage.setItem(UIK, JSON.stringify(u)); } catch (e) {} uiApply(); }
  function uiApply() {
    var u = uiGet(), c = document.documentElement.classList;
    c.toggle('ui-gold', u.color === 'gold'); c.toggle('ui-big', u.size === 'big'); c.toggle('ui-bold', u.bold === '1');
    c.toggle('ui-amiri', u.font === 'amiri'); c.toggle('ui-sys', u.font === 'sys');
  }
  uiApply();
  function seg(key, opts) {
    var cur = uiGet()[key] || opts[0][0];
    return '<div class="asseg">' + opts.map(function (o) { return '<button type="button" class="' + (cur === o[0] ? 'on' : '') + '" data-ui="' + key + '" data-v="' + o[0] + '">' + o[1] + '</button>'; }).join('') + '</div>';
  }
  /* ---------- المضاف: إدارة المصادر ---------- */
  function openSrcSheet() {
    var box = $('#srcBox'), sheet = $('#srcSheet');
    if (!FEED) {
      fetch('feed.json', { cache: 'no-cache' }).then(function (r) { return r.json(); }).then(function (d) {
        d.channels = d.channels || []; d.posts = d.posts || []; FEED = tlNorm(d); openSrcSheet();
      }).catch(function () {});
      return;
    }
    var offs = offSet(), fh = FEED.channels.map(function (c) { return fbHandle(c.handle); });
    var cust = custList();
    function row(c, isCust) {
      var off = offs.indexOf(c.id) >= 0;
      var n = FEED.posts.filter(function (p) { return p.channel === c.id; }).length;
      var last = chLastAt(c.id), q = linkQFor(c);
      var sub = last ? ar(n) + ' بوست · آخر تحديث ' + tlWhen(last)
        : (q ? (q.state === 'sent' ? 'اتبعتت ✓ — في انتظار الجمع' : 'في انتظار الجمع') : (c.soon ? 'لسه بيتجمّع' : 'مفيش بوستات'));
      var h = ageH(last);
      var stale = h >= 24 ? ' <b class="staletag">' + (h >= 72 ? 'بايت من ' + ar(Math.floor(h / 24)) + ' يوم' : 'بايت') + '</b>' : '';
      return '<div class="asrow sr"><span class="srn"><span class="srt"><b>' + esc(c.name) + '</b>' +
        (plat2(c) ? '<i class="pb ' + PLATS[plat2(c)][2] + '">' + PLATS[plat2(c)][1] + '</i>' : '') +
        '</span><small>' + esc(sub) + stale + '</small></span>' +
        '<button class="astog' + (off ? '' : ' on') + '" data-sron="' + esc(c.id) + '" type="button">' + (off ? 'مخفي' : 'مفتوح') + '</button>' +
        (isCust ? '<button class="srdel" data-srdel="' + esc(c.id) + '" type="button">✕</button>' : '') + '</div>';
    }
    function plat2(c) {
      if (c.kind) return c.kind;
      var p = FEED.posts.filter(function (x) { return x.channel === c.id && x.url; })[0], u = p ? p.url : '';
      return /tiktok/.test(u) ? 'tiktok' : /t\.me/.test(u) ? 'telegram' : /facebook|fb\.watch/.test(u) ? 'facebook' : /youtu/.test(u) ? 'youtube' : '';
    }
    var qs = linkQ();
    var html = '<div class="dlhead"><b>المضاف</b><button id="srClose" type="button">✕</button></div>' +
      '<p class="ashint">كل المصادر اللي عندك: اللي ضفتها بنفسك واللي بتتجمّع. تقدر تخفي أي مصدر من التايم لاين، وتحذف اللي ضفته.</p>';
    if (cust.length) html += '<h4 class="ash">ضفتها بنفسك</h4>' + cust.map(function (c) { return row(c, true); }).join('');
    html += '<h4 class="ash">مصادر متجمّعة</h4>' + FEED.channels.map(function (c) { return row(c, false); }).join('');
    var gl = grpList();
    html += '<h4 class="ash">مجموعاتي</h4>' + (gl.length ? gl.map(function (g) {
      var gg = grpLast(g);
      return '<div class="asrow sr"><span class="srn"><b>' + esc(g.name) + '</b><small>' + ar(g.chans.length) + ' مصدر' +
        (gg ? ' · آخر تحديث ' + tlWhen(gg) : '') + '</small></span>' +
        '<button class="tlcp" type="button" data-gedit="' + esc(g.id) + '">تعديل</button>' +
        '<button class="srdel" type="button" data-gdel="' + esc(g.id) + '">✕</button></div>';
    }).join('') : '<p class="ashint">مفيش مجموعات لسه. المجموعة بتخليك تعمل تايم لاين واحد من مصادر مختلفة.</p>') +
      '<button class="smore" id="gNew" type="button">+ مجموعة جديدة</button>';
    if (qs.length) {
      html += '<h4 class="ash">في انتظار الجمع</h4>' + qs.map(function (q) {
        return '<div class="asrow sr"><span class="srn"><b>' + esc(q.name || q.handle) + '</b><small>' +
          (q.state === 'sent' ? 'اتبعتت ✓' : q.state === 'failed' ? 'مبعتتش — ابعت واتساب' : 'اتحفظ على الموبايل') +
          ' · ' + esc(String(q.url).slice(0, 42)) + '</small></span>' +
          '<a class="tlcp wa" href="' + esc(waLink(q.url)) + '" target="_blank" rel="noopener">واتساب</a>' +
          '<button class="tlcp" type="button" data-cpl="' + esc(q.url) + '">انسخ</button></div>';
      }).join('');
    }
    html += '<button class="smore" id="srAdd" type="button">+ أضف صفحة أو قناة بلينك</button>';
    box.innerHTML = html;
    box.hidden = false; sheet.hidden = false;
    function repaint() { openSrcSheet(); if (FEED) tlPaint(); }
    $('#srClose').addEventListener('click', function () { sheet.hidden = true; });
    $('#srAdd').addEventListener('click', function () { sheet.hidden = true; var i = $('#sIn'); if (i) { i.focus(); i.scrollIntoView({ block: 'center' }); } });
    box.querySelectorAll('[data-sron]').forEach(function (b) {
      b.addEventListener('click', function () {
        var id = b.getAttribute('data-sron'), l = offSet();
        l = l.indexOf(id) >= 0 ? l.filter(function (x) { return x !== id; }) : l.concat([id]);
        offSave(l); if (tlFilter === id && l.indexOf(id) >= 0) tlFilter = 'all';
        repaint();
      });
    });
    box.querySelectorAll('[data-gedit]').forEach(function (b) {
      b.addEventListener('click', function () { openGroupSheet(b.getAttribute('data-gedit')); });
    });
    box.querySelectorAll('[data-gdel]').forEach(function (b) {
      b.addEventListener('click', function () {
        var id = b.getAttribute('data-gdel'), g = grpOf(id) || {};
        grpSave(grpList().filter(function (x) { return x.id !== id; }));
        if (tlFilter === 'g:' + id) tlFilter = 'all';
        toastApp('اتشالت المجموعة: ' + (g.name || ''));
        repaint();
      });
    });
    var gn = $('#gNew');
    if (gn) gn.addEventListener('click', function () { openGroupSheet(''); });
    box.querySelectorAll('[data-srdel]').forEach(function (b) {
      b.addEventListener('click', function () {
        var id = b.getAttribute('data-srdel');
        var c = custList().filter(function (x) { return x.id === id; })[0] || {};
        custSave(custList().filter(function (x) { return x.id !== id; }));
        tgSave(tgPosts().filter(function (p) { return p.channel !== id; }));
        if (c.handle) linkQSave(linkQ().filter(function (q) { return fbHandle(q.handle) !== fbHandle(c.handle); }));
        if (FEED) FEED.posts = FEED.posts.filter(function (p) { return p.channel !== id; });
        if (tlFilter === id) tlFilter = 'all';
        toastApp('اتشال: ' + (c.name || ''));
        repaint();
      });
    });
  }

  function openGroupSheet(gid) {
    var box = $('#srcBox'), sheet = $('#srcSheet');
    if (!FEED) { openSrcSheet(); return; }
    var g = gid ? grpOf(gid) : null;
    var items = FEED.channels.map(function (c) {
      var p = FEED.posts.filter(function (x) { return x.channel === c.id; })[0];
      return { id: c.id, name: c.name, kind: c.kind || postPlat(p || {}) };
    }).concat(custList().map(function (c) { return { id: c.id, name: c.name, kind: c.kind || 'facebook' }; }));
    var pick = g ? g.chans.slice() : [];
    box.innerHTML = '<div class="dlhead"><b>' + (g ? 'تعديل مجموعة' : 'مجموعة جديدة') + '</b><button id="gBack" type="button">→</button></div>' +
      '<input id="gName" class="gin" type="text" placeholder="اسم المجموعة (مثال: أخبار)" value="' + esc(g ? g.name : '') + '">' +
      '<p class="ashint">اختار المصادر اللي تظهر في تايم لاين المجموعة، بأي منصة.</p>' +
      items.map(function (c) {
        var on = pick.indexOf(c.id) >= 0;
        return '<div class="asrow sr"><span class="srn"><span class="srt"><b>' + esc(c.name) + '</b>' +
          (c.kind && PLATS[c.kind] ? '<i class="pb ' + PLATS[c.kind][2] + '">' + PLATS[c.kind][1] + '</i>' : '') +
          '</span></span><button class="astog' + (on ? ' on' : '') + '" data-gch="' + esc(c.id) + '" type="button">' + (on ? 'مختار' : 'ضيف') + '</button></div>';
      }).join('') +
      '<button class="smore" id="gSave" type="button">حفظ المجموعة</button>' +
      (g ? '<button class="smore srdel" id="gDel" type="button" style="width:100%;margin-top:6px">حذف المجموعة</button>' : '');
    sheet.hidden = false; box.hidden = false;
    box.querySelectorAll('[data-gch]').forEach(function (b) {
      b.addEventListener('click', function () {
        var id = b.getAttribute('data-gch');
        pick = pick.indexOf(id) >= 0 ? pick.filter(function (x) { return x !== id; }) : pick.concat([id]);
        b.classList.toggle('on', pick.indexOf(id) >= 0);
        b.textContent = pick.indexOf(id) >= 0 ? 'مختار' : 'ضيف';
      });
    });
    $('#gBack').addEventListener('click', function () { openSrcSheet(); });
    $('#gSave').addEventListener('click', function () {
      var nm = ($('#gName').value || '').trim();
      if (!nm) { toastApp('اكتب اسم المجموعة'); return; }
      if (!pick.length) { toastApp('اختار مصدر واحد على الأقل'); return; }
      var l = grpList(), nid = g ? g.id : ('gr' + Date.now());
      if (g) l = l.map(function (x) { return x.id === g.id ? { id: g.id, name: nm, chans: pick } : x; });
      else l.push({ id: nid, name: nm, chans: pick });
      grpSave(l);
      tlFilter = 'g:' + nid; DDOPEN = false;
      sheet.hidden = true;
      toastApp('اتحفظت المجموعة: ' + nm);
      if (FEED) tlPaint();
    });
    var gd = $('#gDel');
    if (gd) gd.addEventListener('click', function () {
      grpSave(grpList().filter(function (x) { return x.id !== g.id; }));
      if (tlFilter === 'g:' + g.id) tlFilter = 'all';
      sheet.hidden = true; toastApp('اتشالت المجموعة');
      if (FEED) tlPaint();
    });
  }

  function openAppSettings() {
    var box = $('#appSheetBox'), sheet = $('#appSheet');
    if (!FEED) {
      fetch('feed.json', { cache: 'no-cache' }).then(function (r) { return r.json(); }).then(function (d) {
        d.channels = d.channels || []; d.posts = d.posts || [];
        var st = tgPosts(); if (st.length) d.posts = d.posts.concat(st);
        FEED = tlNorm(d); openAppSettings();
      }).catch(function () {});
    }
    var chans = FEED ? FEED.channels : [];
    box.innerHTML = '<div class="dlhead"><b>إعدادات</b><button id="asClose" type="button">✕</button></div>' +
      '<div class="asrow"><span>توفير البيانات</span><button id="asSaver" class="astog' + (saverOn() ? ' on' : '') + '" type="button">' + (saverOn() ? 'مفتوح' : 'مقفول') + '</button></div>' +
      '<p class="ashint">لما يكون مفتوح: بتظهر معاينة صغيرة للصورة على طول (جودة أقل)، والصورة الكاملة بتتحمّل لما تدوس عليها. مفيش مربع فاضي مكان الصورة.</p>' +
      '<div class="asrow"><span>فيديو بأقل جودة</span><button id="asVid" class="astog' + (vidLow() ? ' on' : '') + '" type="button">' + (vidLow() ? 'مفتوح' : 'مقفول') + '</button></div>' +
      '<p class="ashint">مفيش فيديو بيتحمّل غير لما تدوس تشغيل. يوتيوب بيطلب أقل جودة، وتيك توك وفيسبوك بيفتحوا في برنامجهم عشان ميسحبوش داتا جوه التطبيق.</p>' +
      '<div class="asrow"><span>تأثير الكريسماس</span><button id="asXmas" class="astog' + (xmasOn() ? ' on' : '') + '" type="button">' + (xmasOn() ? 'مفتوح' : 'مقفول') + '</button></div>' +
      '<div class="asrow"><span>خلفية لوجوهات الجرايد</span><button id="asBg" class="astog' + (bgOn() ? ' on' : '') + '" type="button">' + (bgOn() ? 'مفتوح' : 'مقفول') + '</button></div>' +
      '<h4 class="ash">شكل النص</h4>' +
      '<div class="asrow"><span>اللون</span>' + seg('color', [['beige', 'بيج'], ['gold', 'ذهبي']]) + '</div>' +
      '<div class="asrow"><span>الحجم</span>' + seg('size', [['normal', 'عادي'], ['big', 'كبير']]) + '</div>' +
      '<div class="asrow"><span>السُمك</span>' + seg('bold', [['0', 'عادي'], ['1', 'بولد']]) + '</div>' +
      '<div class="asrow"><span>نوع الخط</span>' + seg('font', [['cairo', 'القاهرة'], ['amiri', 'أميري'], ['sys', 'النظام']]) + '</div>' +
      '<h4 class="ash">إدارة القنوات</h4>' +
      (chans.length ? chans.map(function (c) {
        var off = offSet().indexOf(c.id) >= 0;
        return '<div class="asrow"><span>' + esc(c.name) + '</span><button class="astog' + (off ? '' : ' on') + '" data-chon="' + esc(c.id) + '" type="button">' + (off ? 'مقفول' : 'مفتوح') + '</button></div>';
      }).join('') : '<p class="ashint">بيجيب قايمة القنوات…</p>');
    box.querySelectorAll('[data-ui]').forEach(function (b) {
      b.addEventListener('click', function () { uiSet(b.getAttribute('data-ui'), b.getAttribute('data-v')); openAppSettings(); });
    });
    box.hidden = false;
    sheet.hidden = false;
    $('#asClose').addEventListener('click', function () { sheet.hidden = true; });
    var bgBtn = $('#asBg');
    if (bgBtn) bgBtn.addEventListener('click', function () {
      localStorage.setItem(BG, bgOn() ? '0' : '1');
      paintBg(); openAppSettings();
    });
    $('#asXmas').addEventListener('click', function () {
      localStorage.setItem(XMAS, xmasOn() ? '0' : '1');
      openAppSettings(); xStart();
    });
    $('#asVid').addEventListener('click', function () {
      localStorage.setItem(VIDLOW, vidLow() ? '0' : '1');
      openAppSettings(); if (FEED) tlPaint();
    });
    $('#asSaver').addEventListener('click', function () {
      localStorage.setItem(SAVER, saverOn() ? '0' : '1');
      openAppSettings(); render(); if (FEED) tlPaint();
    });
    box.querySelectorAll('[data-chon]').forEach(function (b) {
      b.addEventListener('click', function () {
        var id = b.getAttribute('data-chon'), l = offSet();
        l = l.indexOf(id) >= 0 ? l.filter(function (x) { return x !== id; }) : l.concat([id]);
        offSave(l); openAppSettings(); if (FEED) tlPaint();
      });
    });
  }

  /* ---------- تايم لاين ---------- */
  var DDOPEN = false, FEED = null, tlFilter = 'all', tlDate = '', TLSEEN = 'mina-tl-seen';
  /* ---------- تنظيم التايم لاين ----------
     ترتيب من الأحدث للأقدم على وقت النشر الحقيقي (at)، ومسح أي بند عدّى عليه
     ٥ أيام. المسح على التايم لاين بس — مش بيمس الجرايد ولا المكتبة. */
  var TL_MAX_AGE_MS = 5 * 24 * 3600 * 1000, TL_CUT = 0, TL_RESET_NOTE = false;
  function tlAt(p) {
    var t = new Date(p && p.at).getTime();
    if (isNaN(t) || !t) t = new Date(p && p.scrapedAt).getTime() || 0;
    return t;
  }
  /* القطع بيتحسب من الأحدث في الفيد أو من ساعة الجهاز — الأقدم بينهم.
     كده لو ساعة الموبايل مقدّمة أو متأخرة التايم لاين مايفضاش. */
  function tlReCut(posts) {
    var newest = 0;
    for (var i = 0; i < (posts || []).length; i++) { var t = tlAt(posts[i]); if (t > newest) newest = t; }
    var ref = newest ? Math.min(Date.now(), newest) : Date.now();
    TL_CUT = ref - TL_MAX_AGE_MS;
    return TL_CUT;
  }
  function tlFresh(p) { var t = tlAt(p); return !TL_CUT || (!!t && t >= TL_CUT); }
  function tlNorm(d) {
    if (!d) return d;
    d.channels = d.channels || [];
    var posts = d.posts || [], out = [];
    tlReCut(posts);
    for (var i = 0; i < posts.length; i++) { if (tlFresh(posts[i])) out.push(posts[i]); }
    out.sort(function (a, b) { return tlAt(b) - tlAt(a); });
    d.posts = out;
    return d;
  }
  /* ---------- نقطة تسليم اللينكات ----------
     سيبها فاضية = اللينك بيتحفظ على الموبايل ويظهر «في انتظار الجمع» + زرار واتساب.
     حطّ عنوان endpoint صغير (POST JSON) هنا وهو اللي هيستقبل اللينكات أوتوماتيك. */
  /* فاضي = اللينك بيتحفظ على الموبايل ويظهر «في انتظار الجمع» + زرار واتساب.
     (كان فيه endpoint لـntfy محدش بيقراه، فكان بيقول «اتبعتت» وهو مش باصع لحاجة) */
  var LINKS_ENDPOINT = '';
  var LINKQ = 'mina-link-q';
  function linkQ() { try { return JSON.parse(localStorage.getItem(LINKQ) || '[]'); } catch (e) { return []; } }
  function linkQSave(l) { try { localStorage.setItem(LINKQ, JSON.stringify(l)); } catch (e) {} }
  function linkQFor(ch) {
    var q = linkQ(), h = fbHandle(ch && ch.handle);
    for (var i = 0; i < q.length; i++) {
      if ((ch && q[i].ch === ch.id) || (h && fbHandle(q[i].handle) === h)) return q[i];
    }
    return null;
  }
  function linkState(url, st) {
    linkQSave(linkQ().map(function (x) { return x.url === url ? { url: x.url, handle: x.handle, name: x.name, at: x.at, ch: x.ch, state: st, sent: st === 'sent' ? Date.now() : x.sent } : x; }));
  }
  /* body: اللينك في أول سطر، واسم الصفحة في التاني (لو موجود) — نص عادي بدون headers */
  function handoffLink(entry) {
    if (!LINKS_ENDPOINT) return Promise.resolve('local');
    return fetch(LINKS_ENDPOINT, { method: 'POST', body: entry.url + '\n' + (entry.name || '') })
      .then(function (r) { if (!r.ok) throw new Error('http ' + r.status); linkState(entry.url, 'sent'); return 'sent'; })
      .catch(function () { linkState(entry.url, 'failed'); return 'failed'; });
  }
  function tlSeen() { try { return JSON.parse(localStorage.getItem(TLSEEN) || '[]'); } catch (e) { return []; } }
  function tlMark(id) { var s = tlSeen(); if (s.indexOf(id) < 0) { s.push(id); localStorage.setItem(TLSEEN, JSON.stringify(s)); } }
  var GRP = 'mina-tl-groups';
  function grpList() { try { return JSON.parse(localStorage.getItem(GRP) || '[]'); } catch (e) { return []; } }
  function grpSave(l) { try { localStorage.setItem(GRP, JSON.stringify(l)); } catch (e) {} }
  function grpOf(id) { return grpList().filter(function (g) { return g.id === id; })[0] || null; }
  function grpLast(g) {
    var ts = ((FEED && FEED.posts) || []).filter(function (p) { return g && g.chans.indexOf(p.channel) >= 0; }).map(function (p) { return p.at; }).sort();
    return ts.length ? ts[ts.length - 1] : '';
  }
  function postPlat(p) {
    var u = (p && p.url) || '';
    if (/tiktok/.test(u)) return 'tiktok';
    if (/t\.me/.test(u)) return 'telegram';
    if (/facebook|fb\.watch/.test(u)) return 'facebook';
    if (/youtu/.test(u)) return 'youtube';
    return '';
  }
  function fbHandle(h) { return String(h || '').toLowerCase().replace(/^https?:\/\/(www\.)?(facebook|fb)\.com\//, '').replace(/\/$/, ''); }
  function syncPending() {
    var cl = custList(), keep = [], changed = false, live = {};
    FEED.channels.forEach(function (x) {
      if (FEED.posts.some(function (p) { return p.channel === x.id; })) live[fbHandle(x.handle)] = x.id;
    });
    cl.forEach(function (c) {
      var hit = c.pending && live[fbHandle(c.handle)];
      if (hit) { changed = true; if (tlFilter === c.id) tlFilter = hit; } else keep.push(c);
    });
    if (changed) {
      custSave(keep);
      linkQSave(linkQ().filter(function (q) { return !live[fbHandle(q.handle)]; }));
    }
  }
  function tlWhen(iso) {
    var d = new Date(iso), now = new Date(), diff = (now - d) / 60000;
    if (diff < 60) return ar(Math.max(1, Math.round(diff))) + ' دقيقة';
    if (diff < 1440) return ar(Math.round(diff / 60)) + ' ساعة';
    if (diff < 2880) return 'أمس ' + hhmm(d);
    return ar(d.getDate()) + '/' + ar(d.getMonth() + 1) + ' · ' + hhmm(d);
  }
  function chLastAt(id) {
    var ch = ((FEED && FEED.channels) || []).filter(function (c) { return c.id === id; })[0] || {};
    var ts = ((FEED && FEED.posts) || []).filter(function (p) { return p.channel === id; }).map(function (p) { return p.at; }).sort();
    return ts.length ? ts[ts.length - 1] : (ch.lastAt || '');
  }
  function ageH(iso) { var t = new Date(iso).getTime(); return (t && !isNaN(t)) ? (Date.now() - t) / 36e5 : -1; }
  function chOf(id) {
    return ((FEED && FEED.channels) || []).filter(function (c) { return c.id === id; })[0] ||
      custList().filter(function (c) { return c.id === id; })[0] || {};
  }
  function waLink(url) { return WA + encodeURIComponent('صفحة جديدة للجمع: ' + url); }
  function srcUpdLine(id) {
    if (!id || id === 'all') return '';
    if (id.indexOf('g:') === 0) {
      var gg = grpOf(id.slice(2)); if (!gg) return '';
      var gl2 = grpLast(gg);
      return '<span class="tlsu">مجموعة «' + esc(gg.name) + '» · ' + ar(gg.chans.length) + ' مصدر' + (gl2 ? ' · آخر تحديث ' + tlWhen(gl2) : '') + '</span>';
    }
    var ch = chOf(id), last = chLastAt(id), q = linkQFor(ch);
    if (!last) {
      if (q || ch.pending) return '<span class="tlsu pend">' + (q && q.state === 'sent' ? 'اتبعتت ✓ — في انتظار الجمع' : q && q.state === 'failed' ? 'مبعتتش — جرّب زرار واتساب' : 'في انتظار الجمع') + '</span>' +
        (q ? '<button class="tlcp" type="button" data-cpl="' + esc(q.url) + '">انسخ اللينك</button>' +
          '<a class="tlcp wa" href="' + esc(waLink(q.url)) + '" target="_blank" rel="noopener">ابعت واتساب</a>' : '');
      if (ch.soon) return '<span class="tlsu">المصدر متجهّز — أول بوست هيظهر هنا أول ما يوصل.</span>';
      return '<span class="tlsu">مفيش بوستات متجمّعة من المصدر ده لسه.</span>';
    }
    var h = ageH(last), tag = '';
    if (h >= 72) tag = '<b class="staletag">بايت من ' + ar(Math.floor(h / 24)) + ' يوم</b>';
    else if (h >= 24) tag = '<b class="staletag">المصدر بايت</b>';
    return '<span class="tlsu">آخر تحديث للمصدر: ' + tlWhen(last) + (h >= 24 ? ' · ' + hhmm(new Date(last)) : '') + '</span>' + tag;
  }
  function tlEmptyMsg(id) {
    if (id.indexOf('g:') === 0) return 'مفيش بوستات من مصادر المجموعة دي في آخر ٣٠ يوم.';
    var ch = chOf(id), q = linkQFor(ch);
    if (q && q.state === 'sent') return 'اللينك اتبعتت ✓ — أول ما البوستات توصل هتظهر هنا أوتوماتيك.';
    if (ch.soon) return 'المصدر ده متجهّز في التطبيق، وبوستاته لسه بتتجمّع. أول بوست هيظهر هنا أوتوماتيك.';
    if (ch.pending || ch.kind === 'facebook') return 'اللينك محفوظ في «في انتظار الجمع». أول ما البوستات توصل هتظهر هنا.';
    return 'مفيش بوستات من المصدر ده لسه.';
  }
  function fbHits(q) {
    var n = String(q || '').toLowerCase().trim().replace(/^@/, '');
    if (n.length < 2 || !FEED) return [];
    return FEED.channels.filter(function (c) {
      var h = String(c.handle || '').toLowerCase().replace(/^https?:\/\/(www\.)?facebook\.com\//, '');
      var nm = String(c.name || '').toLowerCase();
      return nm.indexOf(n) >= 0 || (h && (h.indexOf(n) >= 0 || h === n));
    }).slice(0, 8).map(function (c) {
      var ps = FEED.posts.filter(function (p) { return p.channel === c.id; });
      return { ch: c, n: ps.length, last: ps.map(function (p) { return p.at; }).sort().pop() || c.lastAt || '' };
    });
  }
  /* ---------- فيديو: بدون تحميل تلقائي + أقل جودة ---------- */
  var VIDLOW = 'mina-vidlow';
  function vidLow() { return localStorage.getItem(VIDLOW) !== '0'; }
  function ytId(u) {
    var m = String(u || '').match(/(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{6,})/);
    return m ? m[1] : '';
  }
  function vidKind(p) {
    if (!p || p.type !== 'video') return '';
    var u = p.url || '';
    if (ytId(u)) return 'youtube';
    if (/tiktok\.com/.test(u)) return 'tiktok';
    if (/(facebook\.com|fb\.watch)/.test(u)) return 'facebook';
    if (/t\.me\//.test(u)) return 'telegram';
    return 'file';
  }
  function vidFace(p) {
    var k = vidKind(p); if (!k) return '';
    var thumb = p.thumb || p.image || '';
    var label = { youtube: 'يوتيوب', tiktok: 'تيك توك', facebook: 'فيسبوك', telegram: 'تيليجرام', file: 'فيديو' }[k];
    return '<div class="tlvid" data-vid="' + esc(p.id) + '">' +
      (thumb ? '<img loading="lazy" src="' + esc(thumb) + '" alt="">' : '') +
      '<button class="vplay" type="button" aria-label="تشغيل الفيديو"><span>▶</span></button>' +
      '<span class="vtag">' + label + ' · اضغط للتشغيل</span></div>';
  }
  /* بلاير تيك توك الرسمي: player/v1 (نفس اللي oEmbed بيرجّعه) — بيشتغل جوه البرنامج على iOS */
  /* مسار بديل جاهز (مقفول افتراضياً): فيديو مباشر <video> بصوت جوه التطبيق.
     يتفعّل بتغيير TK_DIRECT لـtrue + وجود mp4 في tiktok.json لكل فيديو (حقل video).
     تنبيه: المشاهدة في الحالة دي مش بتتحسب في تيك توك. */
  var TK_DIRECT = false;
  function tkDirect(it) {
    if (!TK_DIRECT || !it || !it.video) return '';
    return '<div class="tkdirect"><span class="tknote">المشاهدة هنا مش بتتحسب على تيك توك</span>' +
      '<video src="' + esc(it.video) + '" controls playsinline preload="metadata" poster="' + esc(it.cover || '') + '"></video></div>';
  }
  function tkPlayer(id) {
    return 'https://www.tiktok.com/player/v1/' + id +
      '?autoplay=1&muted=1&loop=1&controls=1&progress_bar=1&play_button=1&volume_control=1&fullscreen_button=1&timestamp=1&music_info=1&description=1&rel=0&native_context_menu=0&closed_caption=1';
  }
  function tiktokId(u) { var m = String(u || '').match(/\/video\/(\d+)/); return m ? m[1] : ''; }
  /* صفحة الفيديو جوه البرنامج: TikTok Embed الرسمي (embed/v2) بدل ما الدوسة تفتح تيك توك */
  function tkOpen(id, url, cap, date) {
    var old = document.getElementById('tkPage'); if (old) old.remove();
    var d = document.createElement('div'); d.id = 'tkPage'; d.className = 'tkpage';
    d.innerHTML = '<div class="tlbar"><button class="vbtn" type="button" id="tkBack" aria-label="رجوع">→</button><b>تيك توك</b><span>' + esc(date || '') + '</span></div>' +
      '<div class="tkbody">' + '<div class="ttemb"><iframe src="' + tkPlayer(id) + '" allow="accelerometer;autoplay;clipboard-write;encrypted-media;fullscreen;gyroscope;picture-in-picture;web-share" allowfullscreen playsinline title="فيديو تيك توك"></iframe></div>' +
      '<p class="tksnd">الصوت: دوس على أيقونة السماعة جوه مشغل تيك توك</p>' +
      (cap ? '<div class="tkcap">' + esc(cap) + '</div>' : '') +
      (url ? '<a class="tpopen" href="' + esc(url) + '" target="_blank" rel="noopener">افتح في تيك توك</a>' : '') +
      '</div>';
    document.body.appendChild(d);
    d.querySelector('#tkBack').addEventListener('click', function () { d.remove(); });
    /* لو المتصفح منع الصوت التلقائي: دوسة واحدة بتحمّل البلاير من غير كتم */
    var snd = d.querySelector('#tkSound');
    if (snd) snd.addEventListener('click', function () {
      var fr = d.querySelector('.ttemb iframe');
      if (fr) fr.src = tkPlayer(id) + '&muted=0';
      snd.textContent = 'الصوت شغال 🔊';
      snd.disabled = true;
    });
    document.documentElement.style.overflow = 'hidden';
    var closer = function () { d.remove(); document.documentElement.style.overflow = ''; document.removeEventListener('keydown', esc2); };
    var esc2 = function (ev) { if (ev.key === 'Escape') closer(); };
    document.addEventListener('keydown', esc2);
    d.querySelector('#tkBack').addEventListener('click', function () { document.documentElement.style.overflow = ''; });
  }
  function vidEmbed(p) {
    var k = vidKind(p), u = p.url || '';
    if (k === 'youtube') {
      var q = vidLow() ? '&vq=small' : '';
      return '<iframe src="https://www.youtube-nocookie.com/embed/' + ytId(u) + '?rel=0&playsinline=1' + q +
        '" allow="encrypted-media;picture-in-picture;fullscreen" allowfullscreen loading="lazy" title="يوتيوب"></iframe>';
    }
    if (k === 'file') {
      return '<video src="' + esc(u) + '" controls playsinline preload="none" poster="' + esc(p.thumb || p.image || '') + '"></video>';
    }
    if (k === 'tiktok') {
      var tid = tiktokId(u);
      if (tid) return '<div class="ttemb"><iframe src="' + tkPlayer(tid) + '" allow="accelerometer;autoplay;clipboard-write;encrypted-media;fullscreen;gyroscope;picture-in-picture;web-share" allowfullscreen playsinline title="فيديو تيك توك"></iframe></div>';
    }
    return ''; /* فيسبوك/تيليجرام: مفيش تحكم في الجودة، بنفتحه بره */
  }

  var PLATS = { telegram: ['تيليجرام', '\u2708', 'ptg'], tiktok: ['تيك توك', '\u266A', 'ptk'], youtube: ['يوتيوب', '\u25B6', 'pyt'], facebook: ['فيسبوك', 'f', 'pfb'] };
  /* ---------- مصادر أخبار الكنيسة (sources/church-sources.json) ---------- */
  var CHSRC = null, CHSRC_AT = 0;
  function churchSrcLoad(force) {
    if (!force && CHSRC && Date.now() - CHSRC_AT < 300000) return Promise.resolve(CHSRC);
    return fetch('sources/church-sources.json?v=' + Date.now(), { cache: 'no-cache' })
      .then(function (r) { return r.ok ? r.json() : []; })
      .then(function (d) {
        var l = Array.isArray(d) ? d : (d && Array.isArray(d.sources) ? d.sources : []);
        CHSRC = l.filter(function (s) { return s && (s.name || s.url); });
        CHSRC_AT = Date.now();
        return CHSRC;
      })
      .catch(function () { CHSRC = CHSRC || []; return CHSRC; });
  }
  function normUrl(u) {
    return String(u || '').toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/[?#].*$/, '').replace(/\/+$/, '');
  }
  function urlMatch(pUrl, sUrl) {
    var a = normUrl(pUrl), b = normUrl(sUrl);
    if (!a || !b) return false;
    return a === b || a.indexOf(b + '/') === 0 || b.indexOf(a + '/') === 0;
  }
  function srcNameFor(p) {
    if (!CHSRC || !CHSRC.length || !p) return '';
    var link = p.link || p.url || '', hay = String(p.text || '') + ' ' + String(p.channel || '') + ' ' + String(p.source || '');
    for (var i = 0; i < CHSRC.length; i++) {
      var s = CHSRC[i];
      if (s.hashtag && hay.indexOf(s.hashtag) >= 0) return s.name || s.url;
    }
    for (var j = 0; j < CHSRC.length; j++) {
      if (CHSRC[j].url && link && urlMatch(link, CHSRC[j].url)) return CHSRC[j].name || CHSRC[j].url;
    }
    return '';
  }
  function paintSrcStrip() {
    var el = document.getElementById('tlSrcStrip');
    if (!el) return;
    var all = CHSRC || [];
    if (!all.length) { el.hidden = true; el.innerHTML = ''; return; }
    /* الأساسية دايمًا، والثانوية تظهر بس لما يكون ليها بوست في التايم لاين */
    var posts = (FEED && FEED.posts) || [];
    var seen = {}, list = [];
    all.forEach(function (s) {
      if (s.available === false) return;                  /* مصدر محجوب/مش متاح: مسجّل في الملف بس مش معروض */
      var key = normUrl(s.url) || ('n:' + (s.name || ''));
      if (seen[key]) return;                              /* نفس اللينك مسجل مرتين: يظهر مرة واحدة */
      seen[key] = 1;
      if ((s.tier || 'basic') === 'secondary') {
        var has = false;
        for (var i = 0; i < posts.length; i++) if (srcNameFor(posts[i]) === (s.name || s.url)) { has = true; break; }
        if (!has) return;                                 /* الثانوية تظهر لما يطلع منها خبر بس */
      }
      list.push(s);
    });
    if (!list.length) { el.hidden = true; el.innerHTML = ''; return; }
    el.hidden = false;
    el.innerHTML = '<span class="tlsrclbl">مصادر الكنيسة (' + ar(list.length) + ')</span>' + list.map(function (s) {
      var u = s.url || '';
      var ic = s.type === 'youtube' ? '▶' : s.type === 'facebook' ? 'f' : s.type === 'telegram' ? '✈' : '🌐';
      return '<a class="tlsrcchip" href="' + esc(u || '#') + '"' + (u ? ' target="_blank" rel="noopener"' : '') + ' title="' + esc(s.note || '') + '"><span class="tlsrcic">' + ic + '</span>' + esc(s.name || u) + '</a>';
    }).join('');
  }

  function tlPaint() {
    if (!FEED) return;
    syncPending();
    var offs = offSet();
    var withPosts = FEED.channels.filter(function (c) { return offs.indexOf(c.id) < 0 && (c.soon || FEED.posts.some(function (p) { return p.channel === c.id; })); });
    var fh = FEED.channels.map(function (c) { return fbHandle(c.handle); }).filter(Boolean);
    var groups = grpList().map(function (g) { return { id: 'g:' + g.id, gid: g.id, name: g.name, group: true }; });
    var chips = [{ id: 'all', name: 'الكل' }].concat(groups).concat(withPosts).concat(custList().filter(function (c) {
      return fh.indexOf(fbHandle(c.handle)) < 0;
    }));
    var seen = tlSeen();
    function plat(c) {
      var k = c.kind;
      if (!k) { var p = FEED.posts.filter(function (x) { return x.channel === c.id && x.url; })[0], u = p ? p.url : ''; k = /tiktok/.test(u) ? 'tiktok' : /t\.me/.test(u) ? 'telegram' : /facebook|fb\.watch/.test(u) ? 'facebook' : /youtu/.test(u) ? 'youtube' : ''; }
      return k;
    }
    var cur = chips.filter(function (c) { return c.id === tlFilter; })[0] || chips[0];
    function bd(k) { return k && PLATS[k] ? '<span class="pbadge ' + PLATS[k][2] + '"><i>' + PLATS[k][1] + '</i>' + PLATS[k][0] + '</span>' : ''; }
    function inSel(p, c) {
      if (c.id === 'all') return true;
      if (c.group) { var g0 = grpOf(c.gid); return !!g0 && g0.chans.indexOf(p.channel) >= 0; }
      return p.channel === c.id;
    }
    var items = chips.map(function (c) {
      var n = FEED.posts.filter(function (p) { return inSel(p, c); }).length;
      var un = FEED.posts.filter(function (p) { return inSel(p, c) && seen.indexOf(p.id) < 0; }).length;
      var qq = (c.id === 'all' || c.group) ? null : linkQFor(c);
      var last = c.id === 'all' ? '' : (c.group ? grpLast(grpOf(c.gid) || { chans: [] }) : chLastAt(c.id));
      var sub = c.id === 'all' ? 'كل المصادر'
        : c.group ? 'مجموعة · ' + ar((grpOf(c.gid) || { chans: [] }).chans.length) + ' مصدر' + (last ? ' · آخر تحديث ' + tlWhen(last) : '')
        : last ? 'آخر تحديث ' + tlWhen(last)
        : (qq ? (qq.state === 'sent' ? 'اتبعتت ✓ — في انتظار الجمع' : qq.state === 'failed' ? 'مبعتتش — ابعت واتساب' : 'بيتحفظ…')
          : (c.soon ? 'لسه بيتجمّع' : 'في انتظار الجمع'));
      return '<div class="ddi' + (tlFilter === c.id ? ' on' : '') + '" data-ch="' + esc(c.id) + '"><span class="ddn">' + esc(c.name) + '</span>' + bd(plat(c)) +
        '<span class="tlnum">' + ar(n) + '</span>' + (un ? '<span class="tlun">' + ar(un) + '</span>' : '') +
        (c.custom ? '<span class="tldel" data-delch="' + esc(c.id) + '">✕</span>' : '') +
        '<span class="ddlast">' + esc(sub) + '</span></div>';
    }).join('');
    $('#tlChips').innerHTML = '<button type="button" class="ddbtn" data-ddt="1"><span>المصدر: <b>' + esc(cur.name) + '</b></span>' + bd(plat(cur)) + '<em>&#9662;</em></button>' +
      '<div class="ddpanel"' + (DDOPEN ? '' : ' hidden') + '>' + items +
        '<button class="ddadd" type="button" data-src="1">+ المضاف — إدارة المصادر</button></div>';
    var su = $('#tlSrcUpd');
    if (su) { su.innerHTML = srcUpdLine(tlFilter); su.hidden = !su.innerHTML; }
    tlReCut(FEED.posts);
    var now = new Date(), cutoff = TL_CUT, buckets = { 0: [], 1: [], 2: [], 3: [] };
    var gsel = tlFilter.indexOf('g:') === 0 ? grpOf(tlFilter.slice(2)) : null;
    var posts = FEED.posts.filter(function (p) {
      if (gsel) { if (gsel.chans.indexOf(p.channel) < 0) return false; }
      else if (tlFilter !== 'all' && p.channel !== tlFilter) return false;
      var d = new Date(p.at);
      if (d.getTime() < cutoff) return false;
      if (tlDate && String(p.at).slice(0, 10) !== tlDate) return false;
      if (pgQuery.trim() && !postHit(p, pgQuery.trim())) return false;
      return true;
    }).sort(function (x, y) { return String(y.at).localeCompare(String(x.at)); });
    /* فلتر محفوظ بيطلّع صفر نتايج والفيد فيه بوستات؟ رجّع «الكل» وقول للمستخدم */
    if (!posts.length && (tlFilter !== 'all' || tlDate) && FEED.posts.some(function (p) { return tlFresh(p); })) {
      tlFilter = 'all'; tlDate = ''; TL_RESET_NOTE = true;
      var dEl = document.getElementById('tlDate'); if (dEl) dEl.value = '';
      tlPaint(); return;
    }
    var mid = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    posts.forEach(function (p) {
      var d = new Date(p.at);
      var dd = Math.round((mid - new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()) / 864e5);
      buckets[dd <= 0 ? 0 : dd === 1 ? 1 : dd < 7 ? 2 : 3].push(p);
    });
    var titles = ['النهاردة', 'أمس', 'الأسبوع ده', 'الأقدم'], html = '';
    for (var bi = 0; bi < 4; bi++) {
      if (!buckets[bi].length) continue;
      html += '<div class="tlgroup">' + titles[bi] + '</div>';
      html += buckets[bi].map(function (p) {
        var ch = FEED.channels.filter(function (c) { return c.id === p.channel; })[0] || { name: '' };
        return '<article class="tlcard" data-post="' + esc(p.id) + '" style="--c:' + esc(ch.color || '#C8A86E') + '">' +
          (vidKind(p) ? vidFace(p)
            : (p.image ? (saverOn()
              ? '<img class="tlprev" loading="lazy" src="' + esc(p.thumb || p.image) + '" data-thumb="' + esc(p.thumb || p.image) + '" data-full="' + esc(p.image) + '" data-shown="0" alt="">'
              : '<img loading="lazy" src="' + esc(p.image) + '" alt="">')
            : '<div class="tlph" aria-hidden="true"></div>')) +
          '<div class="tlmeta">' + bd(postPlat(p)) + '<span class="tlch">' + esc(ch.name) + '</span>' + (srcNameFor(p) ? '<span class="tlsrc">' + esc(srcNameFor(p)) + '</span>' : '') + '<span class="tlat">' + tlWhen(p.at) + '</span>' +
          (tlSeen().indexOf(p.id) < 0 ? '<span class="newbadge">جديد</span>' : '') + '</div>' +
          '<p>' + esc(p.text.slice(0, 160)) + '</p>' +
          '<button class="tlfull" type="button" data-fullbtn="' + esc(p.id) + '">النص الكامل من المصدر</button></article>';
      }).join('');
    }
    var listEl = $('#tlList');
    if (TL_RESET_NOTE) { html = '<p class="empty">مفيش نتايج للفلتر ده — رجّعنا للكل</p>' + html; TL_RESET_NOTE = false; }
    listEl.innerHTML = html || ('<p class="empty">' + (pgQuery.trim() ? 'مفيش بوستات مطابقة للبحث'
      : tlDate ? 'مفيش بوستات في اليوم ده'
      : (tlFilter !== 'all' ? tlEmptyMsg(tlFilter) : 'مفيش بوستات')) + '</p>');
    /* بديل مؤقت: لو الفيد واقف (مفيش بوست في آخر ٣٦ ساعة) نعرض آخر الأعداد المنشورة */
    var newestAt = '';
    FEED.posts.forEach(function (p) { if (String(p.at || '') > newestAt) newestAt = String(p.at || ''); });
    var stale = !newestAt || (Date.now() - new Date(newestAt).getTime() > 36 * 3600 * 1000);
    if (stale && DATA.issues && DATA.issues.length) {
      var issList = DATA.issues.filter(function (i) { return !isFutureIssue(i); }).slice().sort(function (a, b) { return String(b.date).localeCompare(String(a.date)); }).slice(0, 10);
      var issHtml = '<div class="tlgroup">آخر الأعداد المنشورة — الفيد واقف مؤقتًا</div>' + issList.map(function (it) {
        var s0 = sec(it.section) || {};
        return '<article class="tlcard" style="--c:' + esc(col(s0)) + '">' +
          '<div class="tlmeta"><span class="tlch">' + esc(s0.short || s0.name || '') + '</span><span class="tlat">' + esc(it.label || it.date) + '</span>' +
          (it.audio ? '<span class="tlsrc">🎧 صوت</span>' : '') + '</div>' +
          '<p>' + esc((s0.name || '') + (it.title ? ' — ' + it.title : '')) + (it.pages ? ' · ' + ar(it.pages) + ' صفحة' : '') + '</p>' +
          '<button class="tlfull" type="button" data-openissue="' + esc(it.id) + '">افتح العدد</button></article>';
      }).join('');
    }
    pgCards(tlFilter).then(function (cards) {
      Array.prototype.forEach.call(listEl.querySelectorAll('.pginbrief'), function (n) { n.parentNode.removeChild(n); });
      if (cards) {
        var emp = listEl.querySelector('.empty');
        if (emp) emp.parentNode.removeChild(emp);
        listEl.insertAdjacentHTML('afterbegin', cards);
      }
      if (stale && typeof issHtml === 'string' && issHtml) listEl.insertAdjacentHTML('afterbegin', issHtml);
      var resEl = document.getElementById('pgQRes');
      if (resEl) {
        var q0 = pgQuery.trim();
        resEl.hidden = !q0;
        if (q0) {
          var n0 = (pgHits || 0) + (posts.length || 0);
          resEl.innerHTML = n0
            ? '<b>' + ar(n0) + '</b> نتيجة عن «' + esc(q0) + '» — ' + ar(pgHits || 0) + ' في الصفحات المسحوبة و' + ar(posts.length || 0) + ' في بوستات المصادر'
            : 'مفيش نتايج عن «' + esc(q0) + '» في المحتوى المسحوب';
        }
      }
    });
    var at = tgAt(), last = 0;
    for (var k in at) last = Math.max(last, at[k] || 0);
    var newestAt0 = '';
    FEED.posts.forEach(function (p) { if (String(p.at || '') > newestAt0) newestAt0 = String(p.at || ''); });
    var updLbl = FEED.updatedLabel || '';
    if (newestAt0) {
      var dn = new Date(newestAt0);
      if (!isNaN(dn.getTime())) {
        var hh0 = dn.getHours(), mm0 = dn.getMinutes(), ap0 = hh0 < 12 ? 'ص' : 'م', h12b = hh0 % 12 || 12;
        updLbl = dn.getDate() + '/' + (dn.getMonth() + 1) + '/' + dn.getFullYear() + ' · ' + h12b + ':' + (mm0 < 10 ? '0' + mm0 : mm0) + ' ' + ap0;
      }
    }
    $('#tlUpd').textContent = (updLbl ? 'آخر تحديث ' + updLbl : '') +
      (last ? ' · قنواتي: ' + hhmm(new Date(last)) : '');
  }
  /* دفعات وكيل الأخبار: docs/feed/inbox/index.json → ملفات فيها صفحات وبوستات */
  function inboxLoad() {
    return fetch('docs/feed/inbox/index.json?v=' + Date.now(), { cache: 'no-cache' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (ix) {
        var files = (ix && ix.files) || [];
        if (!files.length) return null;
        return Promise.all(files.slice(-4).map(function (f) {
          return fetch('docs/feed/inbox/' + f + '?v=' + Date.now(), { cache: 'no-cache' })
            .then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; });
        }));
      })
      .then(function (batches) {
        if (!batches || !batches.length) return null;
        var chans = [], posts = [], newest = '';
        batches.forEach(function (b) {
          if (!b || !b.pages) return;
          b.pages.forEach(function (pg) {
            chans.push({ id: pg.id, name: pg.name, handle: pg.handle, kind: '' });
            (pg.posts || []).forEach(function (p) {
              posts.push({ id: p.id, at: p.at, text: p.text, url: p.url, image: p.image, channel: pg.id });
              if (String(p.at || '') > newest) newest = String(p.at || '');
            });
          });
        });
        return posts.length ? { channels: chans, posts: posts, newest: newest } : null;
      })
      .catch(function () { return null; });
  }
  function inboxMerge(extra) {
    if (!extra || !FEED) return false;
    var have = {};
    (FEED.posts || []).forEach(function (p) { have[p.id] = 1; });
    var added = 0;
    extra.posts.forEach(function (p) { if (!have[p.id] && tlFresh(p)) { FEED.posts.push(p); added++; } });
    extra.channels.forEach(function (c) {
      if (!FEED.channels.some(function (x) { return x.id === c.id; })) FEED.channels.push(c);
    });
    if (added && extra.newest) {
      var d0 = new Date(extra.newest);
      if (!isNaN(d0.getTime())) {
        var hh = d0.getHours(), mm = d0.getMinutes(), ap = hh < 12 ? 'ص' : 'م', h12 = hh % 12 || 12;
        FEED.updatedLabel = ar(d0.getDate()) + '/' + ar(d0.getMonth() + 1) + '/' + ar(d0.getFullYear()) + ' · ' + ar(h12) + ':' + (mm < 10 ? '٠' + ar(mm) : ar(mm)) + ' ' + ap;
      }
    }
    return added > 0;
  }

  function tlOpen() {
    $('#tlView').hidden = false;
    var qi = document.getElementById('pgQ'), qc = document.getElementById('pgQClear');
    if (qi && !qi.__w) {
      qi.__w = 1;
      var deb = null;
      qi.addEventListener('input', function () {
        pgQuery = qi.value || '';
        if (qc) qc.hidden = !pgQuery;
        clearTimeout(deb);
        deb = setTimeout(function () { if (FEED) tlPaint(); }, 180);
      });
      if (qc) qc.addEventListener('click', function () {
        qi.value = ''; pgQuery = ''; qc.hidden = true; if (FEED) tlPaint();
      });
    }
    churchSrcLoad().then(function () { paintSrcStrip(); if (FEED) tlPaint(); });
    inboxLoad().then(function (extra) { if (inboxMerge(extra) && FEED) tlPaint(); });
    if (FEED) { tlPaint(); return; }
    fetch('feed.json', { cache: 'no-cache' }).then(function (r) { return r.json(); }).then(function (d) {
      FEED = tlNorm(d); FEED.channels = FEED.channels || []; FEED.posts = FEED.posts || [];
      var stored = tgPosts();
      if (stored.length) FEED.posts = FEED.posts.concat(stored);
      tlPaint();
      inboxLoad().then(function (extra) { if (inboxMerge(extra)) tlPaint(); });
    }).catch(function () { $('#tlList').innerHTML = '<p class="empty">مفيش فيد لسه</p>'; });
  }
  var CURPOST = null, LASTFILE = null;
  var WA = 'https://wa.me/201066166112?text=';
  var SAFE_HOSTS = ['tikwm.com', 'tiktokcdn-us.com', 'tiktokcdn.com', 'tiktok.com', 't.me', 'telegram.org'];
  function mb(n) { return (n / 1048576).toFixed(1); }
  function hostOk(u) {
    try { var h = new URL(u).hostname.toLowerCase();
      return SAFE_HOSTS.some(function (d) { return h === d || h.endsWith('.' + d); });
    } catch (e) { return false; }
  }
  function saveBlob(blob, name) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 5000);
  }
  function fetchProgress(url, name) {
    var t0 = Date.now(), got = 0, total = 0;
    return fetch(url).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      if (!hostOk(r.url)) throw new Error('الرابط اتحوّل لدومين تاني: ' + new URL(r.url).hostname);
      total = +(r.headers.get('content-length') || 0);
      var reader = r.body.getReader(), chunks = [];
      function pump() {
        return reader.read().then(function (x) {
          if (x.done) return;
          chunks.push(x.value); got += x.value.length;
          var sp = got / Math.max(0.2, (Date.now() - t0) / 1000);
          $('#dlInfo').textContent = mb(got) + ' من ' + (total ? mb(total) : '؟') + ' ميجا · ' + (sp / 1048576).toFixed(2) + ' ميجا/ث';
          $('#dlProg .dlbar i').style.width = total ? Math.round(got / total * 100) + '%' : '65%';
          return pump();
        });
      }
      return pump().then(function () {
        var blob = new Blob(chunks, { type: 'audio/mpeg' });
        saveBlob(blob, name + '.mp3');
        LASTFILE = { blob: blob, name: name + '.mp3' };
        $('#tpShareFile').hidden = false;
        $('#dlInfo').textContent = 'اتحمّل ' + name + '.mp3 · ' + mb(blob.size) + ' ميجا — تقدر تحطه نغمة من التحميلات';
        $('#dlProg .dlbar i').style.width = '100%';
      });
    });
  }
  function dlTikTok(p) {
    $('#dlProg').hidden = false;
    $('#dlInfo').textContent = 'بجيب لينك الصوت…';
    $('#dlProg .dlbar i').style.width = '5%';
    return fetch('https://www.tikwm.com/api/?url=' + encodeURIComponent(p.url))
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (!j || j.code !== 0 || !j.data || !j.data.music) throw new Error('مفيش صوت في البوست ده');
        if (!hostOk(j.data.music)) throw new Error('رابط الصوت من دومين غير متوقع');
        var name = 'mina-' + (j.data.id || Date.now());
        return fetchProgress(j.data.music, name);
      })
      .catch(function (e) { $('#dlInfo').textContent = 'التحميل مشي: ' + e.message; });
  }
  function tlPost(id) {
    var p = FEED.posts.filter(function (x) { return x.id === id; })[0]; if (!p) return;
    CURPOST = p;
    var ch = FEED.channels.filter(function (c) { return c.id === p.channel; })[0] || {};
    tlMark(id);
    $('#tpCh').textContent = ch.name || '';
    $('#tpAt').textContent = tlWhen(p.at);
    $('#tpTxt').textContent = p.text;
    var img = $('#tpImg');
    var vbox = $('#tpVid');
    if (!vbox) { vbox = document.createElement('div'); vbox.id = 'tpVid'; img.parentNode.insertBefore(vbox, img); }
    if (vidKind(p)) {
      img.hidden = true; img.removeAttribute('src');
      vbox.innerHTML = vidFace(p); vbox.hidden = false;
    } else {
      vbox.hidden = true; vbox.innerHTML = '';
      if (p.image) { img.src = p.image; img.hidden = false; } else { img.hidden = true; img.removeAttribute('src'); }
    }
    $('#tpLink').href = p.url || '#';
    var fb = $('#tpFull');
    if (fb) fb.hidden = false;
    $('#tpMp3').hidden = !(vidKind(p) && /youtube|youtu\.be|tiktok|facebook|fb\.watch/.test(p.url || ''));
    var canDl = /tiktok\.com/.test(p.url || '');
    $('#tpDl').hidden = !canDl;
    if (canDl) $('#tpMp3').hidden = true;
    $('#tpShareFile').hidden = true;
    $('#dlProg').hidden = true;
    LASTFILE = null;
    $('#tlPost').hidden = false;
    tlPaint();
  }
  /* قنوات مضافة بإيد (بتتحفظ على الموبايل بس) */
  var CUST = 'mina-tl-custom';
  function custList() { try { return JSON.parse(localStorage.getItem(CUST) || '[]'); } catch (e) { return []; } }
  function custSave(l) { try { localStorage.setItem(CUST, JSON.stringify(l)); } catch (e) {} }
  /* ---------- جلب قناة تيليجرام من المتصفح ---------- */
  var TG_POSTS = 'mina-tg-posts', TG_AT = 'mina-tg-at';
  var TG_MAX_DAYS = 5;   /* نفس قاعدة الـfeed: أي بوست أقدم من ٥ أيام يتمسح */
  function tgFresh(l) {
    var cut = Date.now() - TG_MAX_DAYS * 864e5;
    return (l || []).filter(function (p) {
      if (!p || !p.at) return false;
      var t = new Date(p.at).getTime();
      if (isNaN(t)) return false;
      return t >= cut;
    });
  }
  function tgPosts() {
    var raw;
    try { raw = JSON.parse(localStorage.getItem(TG_POSTS) || '[]'); } catch (e) { return []; }
    if (!raw || raw.length === undefined) return [];
    var fresh = tgFresh(raw);
    if (fresh.length !== raw.length) { try { localStorage.setItem(TG_POSTS, JSON.stringify(fresh)); } catch (e) {} }
    return fresh;
  }
  function tgSave(l) { try { localStorage.setItem(TG_POSTS, JSON.stringify(tgFresh(l))); } catch (e) {} }
  function tgAt() { try { return JSON.parse(localStorage.getItem(TG_AT) || '{}'); } catch (e) { return {}; } }
  function tgSetAt(name, ts) { var m = tgAt(); m[name] = ts; try { localStorage.setItem(TG_AT, JSON.stringify(m)); } catch (e) {} }

  function tgParse(html, name, chId) {
    var out = [], parts = String(html).split('<div class="tgme_widget_message_wrap');
    for (var i = 1; i < parts.length; i++) {
      var b = parts[i];
      var m = b.match(/data-post="[^"]*\/(\d+)"/); if (!m) continue;
      var t = b.match(/<time[^>]*datetime="([^"]+)"/);
      var x = b.match(/<div class="tgme_widget_message_text[^"]*"[^>]*>([\s\S]*?)<\/div>/);
      var g = b.match(/background-image:url\('([^']+)'\)/);
      var txt = x ? x[1].replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '') : '';
      txt = txt.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, ' ').trim();
      out.push({ id: 'tg_' + name + '_' + m[1], channel: chId, at: t ? t[1] : '', text: txt,
                 image: g ? g[1] : null, thumb: g ? g[1] : null, url: 'https://t.me/' + name + '/' + m[1], type: 'photo' });
    }
    return out.slice(-30);
  }

  function tgFetch(name, chId) {
    var url = 'https://t.me/s/' + encodeURIComponent(name);
    var tries = [
      { label: 'jina', run: function () { return fetch('https://r.jina.ai/' + url, { headers: { 'x-respond-with': 'html' } }); } },
      { label: 'codetabs', run: function () { return fetch('https://api.codetabs.com/v1/proxy?quest=' + encodeURIComponent(url)); } },
      { label: 'allorigins', run: function () { return fetch('https://api.allorigins.win/raw?url=' + encodeURIComponent(url)); } }
    ];
    var i = 0;
    function next() {
      if (i >= tries.length) return Promise.reject(new Error('كل الطرق فشلت'));
      var t = tries[i++];
      return t.run().then(function (r) {
        if (!r.ok) throw new Error(t.label + ' HTTP ' + r.status);
        return r.text();
      }).then(function (html) {
        if (html.indexOf('tgme_widget_message') < 0) throw new Error(t.label + ': مفيش بوستات في الصفحة');
        var posts = tgParse(html, name, chId);
        if (!posts.length) throw new Error(t.label + ': الصفحة رجعت من غير بوستات');
        return { via: t.label, posts: posts };
      }).catch(function (e) { lastErr = e.message; return next(); });
    }
    var lastErr = '';
    return next().catch(function () { throw new Error(lastErr || 'مش قادر أجيب القناة'); });
  }

  function tgPull(chId, name) {
    $('#tlAddMsg').textContent = 'بيجيب بوستات ' + name + '…';
    return tgFetch(name, chId).then(function (res) {
      var all = tgPosts().filter(function (p) { return p.channel !== chId; }).concat(res.posts);
      all.sort(function (x, y) { return String(y.at).localeCompare(String(x.at)); });
      tgSave(all);
      tgSetAt(chId, Date.now());
      if (FEED) { FEED.posts = FEED.posts.filter(function (p) { return p.channel !== chId; }).concat(res.posts); tlPaint(); }
      $('#tlAddMsg').textContent = 'اتجابت ' + ar(res.posts.length) + ' بوست من ' + name + ' ✓';
    }).catch(function (e) {
      $('#tlAddMsg').textContent = 'مش قادر أجيب القناة: ' + e.message + ' — القناة محفوظة عندك، وهتظهر لما الجلب يشتغل.';
    });
  }

  function custAdd(raw) {
    var v = String(raw || '').trim().replace(/^https?:\/\//, '').replace(/^t\.me\//, '').replace(/^@/, '');
    if (!v) return 'اكتب اسم القناة أو اللينك';
    var list = custList();
    if (list.some(function (c) { return c.handle.toLowerCase() === v.toLowerCase(); })) return 'القناة مضافة بالفعل';
    var id = 'u' + Date.now();
    list.push({ id: id, name: v, handle: v, custom: true, kind: 'telegram' });
    custSave(list); tlPaint();
    tgPull(id, v);
    return null;
  }
  $('#tlAdd').addEventListener('click', function () {
    var box = $('#tlAddBox');
    box.hidden = !box.hidden;
    if (!box.hidden) $('#tlAddInput').focus();
    $('#tlAddMsg').textContent = '';
  });
  $('#tlAddGo').addEventListener('click', function () {
    var err = custAdd($('#tlAddInput').value);
    if (err) { $('#tlAddMsg').textContent = err; return; }
    $('#tlAddMsg').textContent = 'اتضافت على الموبايل ✓';
    $('#tlAddInput').value = '';
  });
  /* ---------- الوضع الكنسي / الكلاسيكي (زرار واحد في الهيدر، ومحفوظ) ---------- */
  var THEME_KEY = 'mina-theme';
  function themeGet() { try { return localStorage.getItem(THEME_KEY) || 'church'; } catch (e) { return 'church'; } }
  function themeApply(t) {
    var church = t === 'church', paper = t === 'paper';
    document.body.classList.toggle('th-church', church);
    document.body.classList.toggle('th-paper', paper);
    var lbl = $('#thLbl'); if (lbl) lbl.textContent = paper ? 'وضع جريدة' : (church ? 'وضع كنسي' : 'الوضع الكلاسيكي');
    var btn = $('#thBtn'); if (btn) btn.setAttribute('aria-pressed', (church || paper) ? 'true' : 'false');
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', paper ? '#EFE6D2' : (church ? '#2A0711' : '#0C0B0A'));
  }
  function themeSet(t) { try { localStorage.setItem(THEME_KEY, t); } catch (e) {} themeApply(t); }
  themeApply(themeGet());
  if ($('#thBtn')) $('#thBtn').addEventListener('click', function () {
    var cur = themeGet();
    themeSet(cur === 'classic' ? 'church' : (cur === 'church' ? 'paper' : 'classic'));
  });
  $('#setBtn').addEventListener('click', openAppSettings);
  $('#tlBtn').addEventListener('click', tlOpen);
  /* ---------- تاب «موجز الأخبار»: فيديوهات النشرات على تيك توك ---------- */
  function vgItems() {
    var out = [];
    (DATA.issues || []).forEach(function (it) {
      var t = it.tiktok;
      if (!t) return;
      var url = typeof t === 'string' ? t : (t.url || '');
      if (!url) return;
      var cover = (typeof t === 'object' && t.cover) || it.cover || '';
      var sc = sec(it.section) || {};
      out.push({ url: url, cover: cover, section: sc.name || it.section || '', title: it.title || '',
        label: it.label || it.date || '', date: it.date || '', id: it.id });
    });
    out.sort(function (a, b) { return String(b.date).localeCompare(String(a.date)); });
    return out;
  }
  /* الأعداد الجديدة لازم تبان في الموجز — حتى لو مفيش ليها فيديو تيك توك */
  var SEEN_KEY = 'mina-seen-issues';
  function seenIssues() { try { return JSON.parse(localStorage.getItem(SEEN_KEY) || '[]'); } catch (e) { return []; } }
  function newIssues() { var seen = seenIssues(); return (DATA.issues || []).filter(function (i) { return seen.indexOf(i.id) < 0; }); }
  function markAllIssuesSeen() { try { localStorage.setItem(SEEN_KEY, JSON.stringify((DATA.issues || []).map(function (i) { return i.id; }))); } catch (e) {} }
  function vgLatest() {
    return (DATA.issues || []).filter(function (i) { return !isFutureIssue(i); })
      .slice().sort(function (a, b) { return String(b.date).localeCompare(String(a.date)); }).slice(0, 8);
  }
  function vgRefresh(btn) {
    if (btn) { btn.disabled = true; btn.dataset.t = btn.textContent; btn.textContent = '…'; }
    return Promise.all([
      fetch('data.json?t=' + Date.now(), { cache: 'no-store' }).then(function (r) { return r.json(); }),
      fetch('feed.json', { cache: 'no-cache' }).then(function (r) { return r.json(); }).catch(function () { return null; })
    ]).then(function (a) {
      if (a[0] && a[0].issues) { DATA.issues = a[0].issues; if (a[0].sections) DATA.sections = a[0].sections; }
      if (a[1]) { FEED = a[1]; FEED.channels = FEED.channels || []; FEED.posts = FEED.posts || []; }
      return feedApplyBatches().then(function () {
        vgRender(); ttStrip(); badgePaint(); if (FEED) tlPaint(); msg('اتحدّث ✓');
      });
    }).catch(function () { msg('مش قادر يحدّث — جرّب تاني'); })
      .then(function () { if (btn) { btn.disabled = false; btn.textContent = btn.dataset.t || 'تحديث'; } });
  }
  /* شريط فيديوهات تيك توك: بيقرا docs/feed/tiktok.json — لو الملف مش موجود أو فاضي الشريط يختفي */
  var TIKTOK = null, TIKTOK_TRIED = false;
  function ttLoad() {
    if (TIKTOK_TRIED) return Promise.resolve(TIKTOK);
    TIKTOK_TRIED = true;
    return fetch('docs/feed/tiktok.json?v=' + Date.now(), { cache: 'no-cache' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) { TIKTOK = (d && d.items) ? d.items.filter(function (x) { return x && x.url; }) : []; return TIKTOK; })
      .catch(function () { TIKTOK = []; return TIKTOK; });
  }
  function ttDate(s) {
    var m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!m) return s || '';
    var mon = ['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'][(+m[2]) - 1] || '';
    var ar = function (x) { return String(+x).replace(/[0-9]/g, function (d) { return '٠١٢٣٤٥٦٧٨٩'[+d]; }); };
    return ar(m[3]) + ' ' + mon + ' ' + ar(m[1]);
  }
  /* ---------- تاب «فيديوهات تيك توك»: مدمجة جوه البرنامج من قايمة data.json ---------- */
  function ttList() {
    var arr = (DATA && DATA.tiktok) || [];
    var out = [];
    arr.forEach(function (x) {
      var u = typeof x === 'string' ? x : (x && x.url);
      var id = (x && typeof x === 'object' && x.id) ? x.id : tiktokId(u);
      if (!u || !id) return;
      out.push({ id: id, url: u, caption: (x && x.caption) || '' });
    });
    return out;
  }
  var TT_OBS = null;
  function ttFrameLoad(f, on) {
    var id = f.getAttribute('data-ttid');
    if (!id) return;
    if (on) {
      if (!f.querySelector('iframe')) {
        f.innerHTML = '<iframe src="' + tkPlayer(id) + '" allow="autoplay;encrypted-media;picture-in-picture;fullscreen" allowfullscreen playsinline title="فيديو تيك توك"></iframe>';
      }
    } else if (f.querySelector('iframe')) {
      f.innerHTML = '';
    }
  }
  function ttFeedRender() {
    var host = document.getElementById('ttFeed');
    if (!host) return;
    var list = ttList();
    if (!list.length) {
      host.innerHTML = '<div class="ttempty">مفيش فيديوهات لسه.<br>أول ما يتحط لينك تيك توك في القايمة هيظهر هنا على طول.</div>';
      return;
    }
    host.innerHTML = list.map(function (it, i) {
      return '<div class="ttitem" data-tti="' + i + '">' +
        '<div class="ttframe" data-ttid="' + esc(it.id) + '"></div>' +
        (it.caption ? '<div class="ttcap">' + esc(it.caption) + '</div>' : '') + '</div>';
    }).join('');
    var frames = Array.prototype.slice.call(host.querySelectorAll('[data-ttid]'));
    if (TT_OBS) { try { TT_OBS.disconnect(); } catch (e) {} TT_OBS = null; }
    if (!('IntersectionObserver' in window)) { if (frames[0]) ttFrameLoad(frames[0], true); return; }
    TT_OBS = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting && en.intersectionRatio >= 0.55) ttFrameLoad(en.target, true);
        else if (!en.isIntersecting) ttFrameLoad(en.target, false);
      });
    }, { root: host, threshold: [0, 0.55, 0.9] });
    frames.forEach(function (f) { TT_OBS.observe(f); });
  }
  function ttFeedOpen() {
    var v = document.getElementById('ttView');
    if (!v) return;
    var others = ['tlView', 'tlPost', 'vgView', 'lastView', 'aiPage', 'rdPage'];
    others.forEach(function (id) { var el = document.getElementById(id); if (el) el.hidden = true; });
    ttFeedRender();
    v.hidden = false;
  }
  function ttFeedOpenAt(id) {
    var list = ttList();
    if (!list.length) return false;
    var hit = -1;
    list.forEach(function (it, i) { if (it.id === id) hit = i; });
    if (hit < 0) return false;
    ttFeedOpen();
    var host = document.getElementById('ttFeed');
    var item = host ? host.querySelector('[data-tti="' + hit + '"]') : null;
    if (item && item.scrollIntoView) setTimeout(function () { try { item.scrollIntoView({ block: 'start' }); } catch (e) {} }, 120);
    return true;
  }
  function ttFeedClose() {
    var v = document.getElementById('ttView');
    if (!v) return;
    v.hidden = true;
    var host = document.getElementById('ttFeed');
    if (host) Array.prototype.forEach.call(host.querySelectorAll('[data-ttid]'), function (f) { ttFrameLoad(f, false); });
  }
  document.addEventListener('click', function (e) {
    if (!e.target.closest) return;
    if (e.target.closest('#ttOpenBtn')) { e.preventDefault(); ttFeedOpen(); return; }
    if (e.target.closest('#ttClose')) { e.preventDefault(); ttFeedClose(); return; }
  });
  /* ---------- «مكتبتي»: كتب من data/library.json ---------- */
  var LIB = null, LIB_AT = 0, BK = null;
  function libLoad(force) {
    if (!force && LIB && Date.now() - LIB_AT < 120000) return Promise.resolve(LIB);
    return fetch('data/library.json?v=' + Date.now(), { cache: 'no-cache' })
      .then(function (r) { return r.ok ? r.json() : []; })
      .then(function (d) {
        var l = Array.isArray(d) ? d : (d && Array.isArray(d.books) ? d.books : []);
        LIB = l.filter(function (b) { return b && (b.title || b.file); });
        LIB_AT = Date.now();
        return LIB;
      })
      .catch(function () { LIB = LIB || []; return LIB; });
  }
  function libRow(b, i) {
    var cov = b.cover
      ? '<img class="bkcover" src="' + esc(b.cover) + '" alt="" loading="lazy" onerror="this.classList.add(\'bkcoverbad\')">'
      : '<div class="bkcover bkcoverbad">📕</div>';
    var meta = [b.author, b.year].filter(Boolean).join(' · ');
    return '<button class="bkrow" type="button" data-bk="' + i + '">' + cov +
      '<span class="bkmeta"><b>' + esc(b.title || 'بدون عنوان') + '</b>' +
      (meta ? '<small>' + esc(meta) + '</small>' : '') +
      (b.note ? '<em>' + esc(b.note) + '</em>' : '') + '</span></button>';
  }
  function libPaint() {
    var host = document.getElementById('libList');
    if (!host) return;
    host.innerHTML = '<p class="libempty">بيحمّل المكتبة…</p>';
    libLoad(true).then(function (list) {
      var cnt = document.getElementById('libCount');
      if (!list.length) { host.innerHTML = '<p class="libempty">مكتبتك فاضية — أول كتاب ينزل هيظهر هنا.</p>'; if (cnt) cnt.textContent = ''; return; }
      host.innerHTML = list.map(libRow).join('');
      if (cnt) {
        var tot = 0, sz = 0;
        list.forEach(function (b) { if (b.bytes) { tot += b.bytes; sz++; } });
        var mbv = tot / 1048576;
        var num = mbv >= 100 ? Math.round(mbv) : Math.round(mbv * 10) / 10;
        var A='٠١٢٣٤٥٦٧٨٩'; var fa=function(v){return String(v).replace(/[0-9]/g,function(d){return A[+d];});};
        cnt.textContent = fa(list.length) + ' كتاب · ' + fa(num) + ' ميجا';
        cnt.classList.toggle('warn', mbv >= 400);
      }
    });
  }
  function libOpen() {
    var v = document.getElementById('libView');
    if (!v) return;
    ['tlView', 'tlPost', 'vgView', 'lastView', 'aiPage', 'rdPage', 'ttView', 'bookView'].forEach(function (id) {
      var el = document.getElementById(id); if (el) el.hidden = true;
    });
    v.hidden = false;
    window.scrollTo(0, 0);
    libPaint();
  }
  function bookOpen(i) {
    libLoad(false).then(function (list) {
      var b = list[i];
      if (!b) return;
      BK = b;
      var v = document.getElementById('bookView');
      document.getElementById('libView').hidden = true;
      document.getElementById('bkBar').textContent = b.title || 'كتاب';
      var meta = [b.author, b.year].filter(Boolean).join(' · ');
      document.getElementById('bkBody').innerHTML =
        (b.cover ? '<img class="bkbig" src="' + esc(b.cover) + '" alt="" onerror="this.style.display=\'none\'">' : '') +
        '<h2 class="bkname">' + esc(b.title || '') + '</h2>' +
        (meta ? '<p class="bkauth">' + esc(meta) + '</p>' : '') +
        (b.note ? '<p class="bknote">' + esc(b.note) + '</p>' : '') +
        '<div class="bkacts">' +
          '<button class="btn primary" type="button" id="bkOpen">افتح الكتاب</button>' +
          '<a class="btn" id="bkDl" href="' + esc(b.file || '#') + '" download>تنزيل</a>' +
        '</div>';
      v.hidden = false;
      window.scrollTo(0, 0);
    });
  }
  document.addEventListener('click', function (e) {
    if (!e.target.closest) return;
    var row = e.target.closest('[data-bk]');
    if (row) { e.preventDefault(); bookOpen(+row.getAttribute('data-bk')); return; }
    if (e.target.closest('#libClose')) { e.preventDefault(); document.getElementById('libView').hidden = true; return; }
    if (e.target.closest('#bkBack')) { e.preventDefault(); document.getElementById('bookView').hidden = true; libOpen(); return; }
    if (e.target.closest('#bkOpen')) {
      e.preventDefault();
      if (!BK || !BK.file) { toastApp('ملف الكتاب لسه مش موجود'); return; }
      document.getElementById('bookView').hidden = true;
      if (window.MinaSync) window.MinaSync.open({
        id: 'book-' + (BK.title || 'x').slice(0, 20), pdf: BK.file, text: '', audio: '', sync: '', sections: '',
        title: BK.title || 'كتاب', sectionName: 'مكتبتي', label: [BK.author, BK.year].filter(Boolean).join(' · '),
        pages: 0, list: []
      });
    }
  });

  /* ---------- «أخبار الصفحات»: كروت من data/pages-feed.json ---------- */
  var PGFEED = 'data/pages-feed.json', PG_CACHE = null, PG_AT = 0;
  var pgQuery = '', pgHits = null;
  /* تطبيع للبحث والمطابقة: همزات/تاء مربوطة/تشكيل/علامات — عشان «الايبارشية» تلاقي «الإيبارشية» */
  function pgNorm(s) {
    return String(s || '').toLowerCase()
      .replace(/[\u064B-\u0655\u0670\u06D6-\u06ED]/g, '')
      .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي')
      .replace(/[^\w\u0600-\u06FF]+/g, ' ').trim();
  }
  function pgHit(p, q) {
    if (!q) return true;
    var hay = pgNorm([p.page, p.text, p.caption, p.hashtag, p.link].join(' '));
    return q.split(/\s+/).every(function (w) { return w && hay.indexOf(w) >= 0; });
  }
  function postHit(p, q) {
    if (!q) return true;
    var ch = (FEED && FEED.channels || []).filter(function (c) { return c.id === p.channel; })[0] || {};
    var hay = pgNorm([p.text, p.caption, p.hashtag, ch.name, ch.handle].join(' '));
    return q.split(/\s+/).every(function (w) { return w && hay.indexOf(w) >= 0; });
  }
  function pgTime(ts) {
    if (!ts) return '';
    var d = new Date(ts);
    if (isNaN(d.getTime())) return String(ts);
    var days = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
    var mons = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
    var hh = d.getHours(), mm = d.getMinutes();
    var ap = hh < 12 ? 'ص' : 'م';
    var h12 = hh % 12; if (h12 === 0) h12 = 12;
    return days[d.getDay()] + ' ' + ar(d.getDate()) + ' ' + mons[d.getMonth()] + ' — ' + ar(h12) + ':' + (mm < 10 ? '٠' + ar(mm) : ar(mm)) + ' ' + ap;
  }
  function pgLoad(force) {
    if (!force && PG_CACHE && Date.now() - PG_AT < 120000) return Promise.resolve(PG_CACHE);
    return fetch(PGFEED + '?v=' + Date.now(), { cache: 'no-cache' })
      .then(function (r) { if (!r.ok) throw new Error('nofeed'); return r.json(); })
      .then(function (d) {
        var list = Array.isArray(d) ? d : (d && Array.isArray(d.posts) ? d.posts : []);
        list = list.filter(function (p) { return p && (p.image || p.text || p.caption); });
        /* نفس قاعدة التايم لاين: أي بوست أقدم من ٥ أيام يتشال */
        var _cut = Date.now() - 5 * 864e5;
        list = list.filter(function (p) {
          var t = new Date(p.ts || '').getTime();
          return !isNaN(t) && t >= _cut;
        });
        list.sort(function (a, b) { return String(b.ts || '').localeCompare(String(a.ts || '')); });
        PG_CACHE = list.slice(0, 50); PG_AT = Date.now();
        return PG_CACHE;
      })
      .catch(function () { PG_CACHE = PG_CACHE || []; return PG_CACHE; });
  }
  function pgCard(p) {
    var img = p.image ? '<img class="pgimg" src="' + esc(p.image) + '" alt="" loading="lazy" onerror="this.classList.add(\'pgimgbad\')">' : '';
    var txt = p.text ? '<div class="pgtext">' + esc(p.text).replace(/\n+/g, '<br>') + '</div>' : '';
    var cap = p.caption ? '<div class="pgcap">' + esc(p.caption) + '</div>' : '';
    var tag = p.hashtag ? '<span class="pgtag">' + esc(p.hashtag) + '</span>' : '';
    var who = p.page ? '<span class="pgpage">من صفحة: ' + esc(p.page) + '</span>' : '';
    var when = p.ts ? '<span class="pgwhen">' + esc(pgTime(p.ts)) + '</span>' : '';
    var inner = '<div class="pgmedia">' + img + '</div>' +
      '<div class="pgbody">' + txt + cap + '<div class="pgfoot">' + who + tag + when + '</div></div>';
    var href = p.link || '';
    return href
      ? '<a class="pgcard" href="' + esc(href) + '" target="_blank" rel="noopener">' + inner + '</a>'
      : '<div class="pgcard">' + inner + '</div>';
  }
  /* المطابقة بالظبط: اسم الصفحة = اسم القناة، أو = مسار اللينك، أو اسم القناة بيبدأ باسم الصفحة.
     (قبل كده كان أي «جوه بعض» — وده اللي كان بيسرّب كروت صفحة تانية.) */
  function pgMatch(p, ch) {
    if (!ch) return true;
    var pn = pgNorm(p.page);
    if (!pn) return false;
    var nm = pgNorm(ch.name), hd = pgNorm(fbHandle(ch.handle));
    if (nm && nm === pn) return true;
    if (hd && hd === pn) return true;
    if (hd && hd.split(' ').indexOf(pn) >= 0) return true;
    if (nm && pn.length >= 4 && nm.indexOf(pn) === 0) return true;
    return false;
  }
  function pgCards(chFilter) {
    return pgLoad(false).then(function (list) {
      var q = pgQuery.trim();
      if (q) {                                   /* البحث بيدوّر في كل الصفحات المسحوبة، مش في المصدر المختار بس */
        var hits = list.filter(function (p) { return pgHit(p, q); });
        pgHits = hits.length;
        return hits.map(function (p) { return '<div class="pginbrief">' + pgCard(p) + '</div>'; }).join('');
      }
      pgHits = null;
      var ch = chFilter && chFilter !== 'all' && chFilter.indexOf('g:') !== 0 ? chOf(chFilter) : null;
      var keep = ch ? list.filter(function (p) { return pgMatch(p, ch); }) : (chFilter && chFilter !== 'all' ? [] : list);
      return keep.map(function (p) { return '<div class="pginbrief">' + pgCard(p) + '</div>'; }).join('');
    });
  }
  window.__pgFeed = function () { return pgLoad(true); };
  if ((location.hash || '') === '#pages') setTimeout(function () { try { tlOpen(); } catch (e) {} }, 400);

  function ttStrip() {
    var host = $('#ttStrip');
    if (!host) return;
    ttLoad().then(function (items) {
      if (!items || !items.length) { host.innerHTML = ''; host.hidden = true; return; }
      host.hidden = false;
      var h = '<div class="vgday">فيديوهات تيك توك</div>';
      items.forEach(function (it) {
        var tid = it.id || tiktokId(it.url);
        h += '<button class="vgrow ttrow" type="button" data-tkid="' + esc(tid) + '" data-tkurl="' + esc(it.url) + '" data-tkcap="' + esc(it.caption || 'فيديو') + '" data-tkdate="' + esc(ttDate(it.date)) + '">' +
          (it.cover ? '<img src="' + esc(it.cover) + '" alt="" loading="lazy" onerror="this.style.visibility=\'hidden\'">' : '<span class="vgph"></span>') +
          '<span class="vgmeta"><b>' + esc(it.caption || 'فيديو') + '</b><small>' + esc(ttDate(it.date)) + '</small></span>' +
          '<span class="vgplay">▶</span></button>';
      });
      host.innerHTML = h;
    });
  }
  document.addEventListener('click', function (e) {
    var oi = e.target.closest ? e.target.closest('[data-openissue]') : null;
    if (oi) {
      e.preventDefault();
      var oid = oi.getAttribute('data-openissue');
      if (oid && window.__readerOpenIssue) window.__readerOpenIssue(oid);
      return;
    }
    var b = e.target.closest ? e.target.closest('[data-tkid]') : null;
    if (!b) return;
    e.preventDefault();
    var fid = b.getAttribute('data-tkid');
    if (ttFeedOpenAt(fid)) return;
    tkOpen(b.getAttribute('data-tkid'), b.getAttribute('data-tkurl'), b.getAttribute('data-tkcap'), b.getAttribute('data-tkdate'));
  });
  function vgRender() {
    var box2 = $('#vgList');
    if (!box2) return;
    var rows = vgItems();
    /* أول زيارة: نسجّل اللي موجود من غير بانر — البانر للحاجات الجديدة بس */
    try { if (!localStorage.getItem(SEEN_KEY)) markAllIssuesSeen(); } catch (e) {}
    var nw = newIssues(), html = '', lastDay = '';
    if (nw.length) html += '<div class="vgnew">فيه ' + String(nw.length).replace(/[0-9]/g, function (d) { return '٠١٢٣٤٥٦٧٨٩'[+d]; }) + ' عدد جديد — دوس «تحديث» فوق</div>';
    var latest = vgLatest();
    if (latest.length) {
      html += '<div class="vgday">أحدث الأعداد</div>';
      html += '<div class="vggrid">';
      latest.forEach(function (it) {
        var s2 = sec(it.section) || {};
        html += '<button class="vgcard" type="button" data-open="' + esc(it.id) + '" style="--c:' + esc(col(s2)) + '">' +
          '<span class="vgthumb" data-l="' + esc(((s2.short || s2.name || it.section || '?') + '').trim().charAt(0)) + '">' + ((THUMB_SET && THUMB_SET.indexOf(it.id + '.jpg') >= 0) ? '<img loading="lazy" src="docs/feed/thumbs/' + esc(it.id) + '.jpg" alt="" onerror="this.style.display=\'none\'">' : '') + '</span>' +
          '<span class="vgcap"><b>' + esc(s2.short || s2.name || it.section || '') + (it.title ? ' — ' + esc(it.title) : '') + '</b>' +
          '<small>' + esc(it.label || it.date || '') + '</small></span></button>';
      });
      html += '</div>';
    }
    if (!rows.length) {
      html += '<div class="vgempty">مفيش فيديوهات لسه.<br>أول ما ينزل فيديو لنشرة أو عدد، هيتضاف هنا ويبقى له غلاف واسم وتاريخ.</div>';
      box2.innerHTML = html;
      markAllIssuesSeen();
      return;
    }
    rows.forEach(function (r) {
      if (r.label !== lastDay) { lastDay = r.label; html += '<div class="vgday">' + esc(r.label) + '</div>'; }
      html += '<a class="vgrow" href="' + esc(r.url) + '" target="_blank" rel="noopener">' +
        (r.cover ? '<img src="' + esc(r.cover) + '" alt="" loading="lazy">' : '<span class="vgph"></span>') +
        '<span class="vgmeta"><b>' + esc(r.section) + (r.title ? ' — ' + esc(r.title) : '') + '</b>' +
        '<small>' + esc(r.label) + '</small></span>' +
        '<span class="vgplay">▶</span></a>';
    });
    box2.innerHTML = html;
    markAllIssuesSeen();
  }
  /* ---------- عدّاد الأخبار الجديدة على الموجز ---------- */
  var VG_LAST = 'mina-vg-lastopen';
  function vgLastOpen() { try { var v = localStorage.getItem(VG_LAST); return v ? Date.parse(v) || 0 : 0; } catch (e) { return 0; } }
  function vgTouch() { try { localStorage.setItem(VG_LAST, new Date().toISOString()); } catch (e) {} }
  function vgNewCount() {
    var t = vgLastOpen(); if (!t) return 0;
    return ((FEED && FEED.posts) || []).filter(function (p) { var d = Date.parse(p.at || ''); return d && d > t; }).length;
  }
  function badgePaint() {
    var n = vgNewCount();
    var txt = n > 99 ? '+٩٩' : (n ? ar(n) : '');
    ['vgBadge', 'tabVgBadge'].forEach(function (id) {
      var el = document.getElementById(id); if (!el) return;
      if (n > 0) { el.textContent = txt; el.hidden = false; } else { el.hidden = true; el.textContent = ''; }
    });
  }
  function vgOpen() { var v = $('#vgView'); if (!v) return; vgTouch(); badgePaint(); vgRender(); ttStrip(); v.hidden = false; window.scrollTo(0, 0); }

  /* ---------- دفعات الأخبار من الريبو مباشرة (من غير انتظار الـworkflow) ---------- */
  var BATCH_IX = 'docs/feed/inbox/index.json';
  var THUMB_SET = null;   /* v453: أسماء الصور المصغّرة اللي موجودة فعلاً — مفيش طلب لصورة مش موجودة */
  try {
    var _ix = new URLSearchParams(location.search).get('ix');
    if (_ix && /^docs\/feed\/[\w\-\/]+\.json$/.test(_ix)) BATCH_IX = _ix;
  } catch (e) {}
  function batchFetch(name) {
    var dir = BATCH_IX.replace(/\/[^\/]+$/, '/');
    /* v452: مفيش محاولة على _processed — جيت هاب بيدجس (چيكل) مش بينشر أي مسار بيبدأ بـ_
       فكل محاولة كانت بترجع 404 وبتضيّع نت على الموبايل. الدفعات المعالَجة بتبقى في feed.json
       أصلاً، فمفيش داعي نجيبها. */
    var u = dir + name + '?v=' + Date.now();
    return fetch(u, { cache: 'no-cache' }).then(function (r) { return r.ok ? r.json() : null; })
      .catch(function () { return null; });
  }
  function batchPosts(d) {
    if (!d) return [];
    var groups = d.pages || (d.posts ? [d] : (Array.isArray(d) ? d : [])), out = [];
    groups.forEach(function (g) {
      if (!g) return;
      var page = g.page || g, ch = null;
      if (page && (page.id || page.name)) {
        ch = { id: page.id || ('chx' + String(page.name || '').slice(0, 8)), name: page.name || 'مصدر',
               handle: page.handle || '', color: page.color || '#C8A86E' };
      }
      (g.posts || []).forEach(function (p) { if (p && p.id) out.push({ post: p, ch: ch }); });
    });
    return out;
  }
  function feedApplyBatches() {
    if (!FEED) FEED = { channels: [], posts: [] };
    FEED.channels = FEED.channels || []; FEED.posts = FEED.posts || [];
    return fetch(BATCH_IX, { cache: 'no-cache' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (ix) {
        if (!ix) return 0;
        if (Array.isArray(ix.thumbs)) {
          THUMB_SET = ix.thumbs;
          var v3 = $('#vgView');
          if (v3 && !v3.hidden) { vgRender(); ttStrip(); }
        }
        var names = Array.isArray(ix) ? ix : (ix.files || []);   /* v452: processed مابنطلبوهاش */
        names = names.map(function (n) { return typeof n === 'string' ? n : (n && (n.file || n.name)) || ''; }).filter(Boolean);
        if (!names.length) return 0;
        return Promise.all(names.map(batchFetch)).then(function (docs) {
          var have = {}, chans = {}, added = 0;
          /* التكرار بيتعرف بالـid وبالرابط — الـingest بيغيّر الـid (بيضيف كود المصدر)، فالرابط هو المفتاح المشترك */
          FEED.posts.forEach(function (p) { if (p.id) have['i:' + p.id] = 1; if (p.url) have['u:' + p.url] = 1; });
          FEED.channels.forEach(function (c) { chans[c.id] = 1; });
          docs.forEach(function (d) {
            batchPosts(d).forEach(function (it) {
              var p = it.post, ch = it.ch;
              if (!p.id || have['i:' + p.id] || (p.url && have['u:' + p.url])) return;
              have['i:' + p.id] = 1; if (p.url) have['u:' + p.url] = 1;
              if (ch && !chans[ch.id]) { chans[ch.id] = 1; FEED.channels.push(ch); }
              FEED.posts.push({ id: p.id, channel: p.channel || (ch && ch.id) || '', at: p.at || '',
                text: p.text || '', image: p.image || '', thumb: p.thumb || p.image || '',
                url: p.url || '', type: p.type || '', full: p.full || '' });
              added++;
            });
          });
          if (added) FEED.posts.sort(function (x, y) { return String(y.at).localeCompare(String(x.at)); });
          return added;
        });
      })
      .catch(function () { return 0; });
  }
  function feedSync() {
    return fetch('feed.json', { cache: 'no-cache' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (f) {
        if (f) { f.channels = f.channels || []; f.posts = f.posts || []; FEED = tlNorm(f); }
        return feedApplyBatches();
      })
      .then(function (n) { badgePaint(); return n; })
      .catch(function () { badgePaint(); return 0; });
  }
  var vgBtn = $('#vgBtn');
  if (vgBtn) vgBtn.addEventListener('click', vgOpen);
  var vgRef = $('#vgRefresh');
  if (vgRef) vgRef.addEventListener('click', function () { vgRefresh(this); });
  var vgListEl = $('#vgList');
  if (vgListEl) vgListEl.addEventListener('click', function (e) {
    var b = e.target.closest('[data-open]'); if (!b) return;
    var v = $('#vgView'); if (v) v.hidden = true;
  }, true);
  /* ===== تبويب «آخر عدد»: قائمة الأعداد كلها من فهرس الريبو + فلترة بالتاريخ وبالقسم ===== */
  var lastSec = 'all', lastDate = 'all';
  function lastRender() {
    var all = (DATA.issues || []).filter(function (i) { return !i.placeholder; }).slice();
    all.sort(function (a, b) {
      if (a.date !== b.date) return a.date < b.date ? 1 : -1;
      return (a.section || '') > (b.section || '') ? 1 : -1;
    });
    var dates = [], secs = [];
    all.forEach(function (i) { if (dates.indexOf(i.date) < 0) dates.push(i.date); if (secs.indexOf(i.section) < 0) secs.push(i.section); });
    var sc = ['<button class="chip' + (lastSec === 'all' ? ' on' : '') + '" data-ls="all">كل الأقسام <b>' + ar(all.length) + '</b></button>'];
    DATA.sections.forEach(function (s) {
      if (secs.indexOf(s.id) < 0) return;
      sc.push('<button class="chip' + (lastSec === s.id ? ' on' : '') + '" data-ls="' + esc(s.id) + '" style="--c:' + esc(col(s)) + '">' + esc(s.short) + '</button>');
    });
    $('#lastSecs').innerHTML = sc.join('');
    var dc = ['<button class="chip' + (lastDate === 'all' ? ' on' : '') + '" data-ld="all">كل التواريخ</button>'];
    dates.forEach(function (d) {
      var one = null;
      for (var i = 0; i < all.length; i++) if (all[i].date === d) { one = all[i]; break; }
      dc.push('<button class="chip' + (lastDate === d ? ' on' : '') + '" data-ld="' + esc(d) + '">' + esc((one && one.label) || d) + '</button>');
    });
    $('#lastDates').innerHTML = dc.join('');
    var list = all.filter(function (i) {
      return (lastSec === 'all' || i.section === lastSec) && (lastDate === 'all' || i.date === lastDate);
    });
    var html = '';
    if (!list.length) html = '<p class="empty">مفيش أعداد بالفلاتر دي</p>';
    else {
      html = '<div class="lasthead"><b>آخر عدد نزل</b></div>' + card(list[0]);
      if (list.length > 1) html += '<div class="lasthead">باقي الأعداد <b>' + ar(list.length - 1) + '</b></div>' + list.slice(1).map(row).join('');
    }
    $('#lastList').innerHTML = html;
    $('#lastCount').textContent = ar(list.length) + ' عدد';
  }
  function closeViews(keep) {
    ['tlView', 'tlPost', 'vgView', 'lastView', 'aiPage', 'rdPage', 'ttView', 'libView', 'bookView'].forEach(function (id) {
      if (id === keep) return;
      var el = document.getElementById(id);
      if (el) el.hidden = true;
    });
  }
  function lastOpen() {
    $('#lastView').hidden = false;
    lastRender();
    window.scrollTo(0, 0);
  }
  if ($('#tabLast')) $('#tabLast').addEventListener('click', function () {
    closeViews('lastView');
    lastOpen();
  });
  if ($('#lastBack')) $('#lastBack').addEventListener('click', function () { $('#lastView').hidden = true; });
  if ($('#lastSecs')) $('#lastSecs').addEventListener('click', function (e) {
    var b = e.target.closest('[data-ls]'); if (!b) return;
    lastSec = b.getAttribute('data-ls'); lastRender();
  });
  if ($('#lastDates')) $('#lastDates').addEventListener('click', function (e) {
    var b = e.target.closest('[data-ld]'); if (!b) return;
    lastDate = b.getAttribute('data-ld'); lastRender();
  });
  if ($('#lastView')) new MutationObserver(function () { if (!$('#lastView').hidden) lastRender(); })
    .observe($('#lastView'), { attributes: true, attributeFilter: ['hidden'] });

  var tabAiB = $('#tabAi');
  if (tabAiB) tabAiB.addEventListener('click', function () { closeViews('aiPage'); aiOpen(); });
  if ($('#tabLib')) $('#tabLib').addEventListener('click', function () { libOpen(); });
  if ($('#aiQ')) $('#aiQ').addEventListener('input', function () { clearTimeout(window.__aiT); window.__aiT = setTimeout(aiStore, 700); });
  var tabVg = $('#tabVg');
  if (tabVg) tabVg.addEventListener('click', function () { closeViews('vgView'); vgOpen(); });
  if ($('#vgView')) new MutationObserver(tabs).observe($('#vgView'), { attributes: true, attributeFilter: ['hidden'] });
  var vgCloseBtn = $('#vgClose');
  if (vgCloseBtn) vgCloseBtn.addEventListener('click', function () { $('#vgView').hidden = true; });

  function tabs() {
    var tlV = $('#tlView'), vgV = $('#vgView'), lsV = $('#lastView'), tTl = $('#tabTl'), tVg = $('#tabVg'), tP = $('#tabPapers'), tL = $('#tabLast');
    var tl = tlV ? !tlV.hidden : false, vg = vgV ? !vgV.hidden : false, ls = lsV ? !lsV.hidden : false;
    if (tTl) tTl.classList.toggle('on', tl);
    if (tVg) tVg.classList.toggle('on', vg);
    if (tL) tL.classList.toggle('on', ls);
    if (tP) tP.classList.toggle('on', !tl && !vg && !ls);
  }
  if ($('#lastView')) new MutationObserver(tabs).observe($('#lastView'), { attributes: true, attributeFilter: ['hidden'] });
  if ($('#tlView')) new MutationObserver(tabs).observe($('#tlView'), { attributes: true, attributeFilter: ['hidden'] });
  $('#tabTl').addEventListener('click', function () { closeViews('tlView'); tlOpen(); });
  $('#tabPapers').addEventListener('click', function () { closeViews(null); window.scrollTo(0, 0); });
  $('#tpBack').addEventListener('click', function () { $('#tlPost').hidden = true; });
  $('#tpShare').addEventListener('click', function () {
    if (!CURPOST) return;
    var url = CURPOST.url || location.href;
    var txt = (CURPOST.text || '').slice(0, 120);
    if (navigator.share) { navigator.share({ title: 'جرايد مينا', text: txt, url: url }).catch(function () {}); return; }
    try { navigator.clipboard.writeText(url); toastApp('اتنسخ اللينك'); } catch (e) { window.open(url, '_blank', 'noopener'); }
  });
  $('#tpDl').addEventListener('click', function () {
    if (CURPOST) dlTikTok(CURPOST);
  });
  $('#tpShareFile').addEventListener('click', function () {
    if (!LASTFILE) return;
    var f = new File([LASTFILE.blob], LASTFILE.name, { type: 'audio/mpeg' });
    if (navigator.canShare && navigator.canShare({ files: [f] })) {
      navigator.share({ files: [f], title: LASTFILE.name }).catch(function () {});
      return;
    }
    saveBlob(LASTFILE.blob, LASTFILE.name);
    toastApp('الشير بالملفات مش مدعوم — الملف اتحمّل تاني');
  });
  $('#tpMp3').addEventListener('click', function () {
    if (!CURPOST) return;
    var msg = 'MP3: ' + (CURPOST.url || '');
    window.open(WA + encodeURIComponent(msg), '_blank', 'noopener');
  });
  $('#tlPost').addEventListener('click', function (e) {
    var vid = e.target.closest('[data-vid]');
    if (vid) { e.preventDefault(); playVid(vid); }
  });
  $('#tlDate').addEventListener('change', function (e) { tlDate = e.target.value || ''; tlPaint(); });
  $('#tlDateClear').addEventListener('click', function () { tlDate = ''; var el = $('#tlDate'); if (el) el.value = ''; tlPaint(); });
  $('#tlChips').addEventListener('click', function (e) {
    if (e.target.closest('[data-ddt]')) { DDOPEN = !DDOPEN; tlPaint(); return; }
    var del = e.target.closest('[data-delch]');
    if (del) {
      e.stopPropagation();
      var id = del.getAttribute('data-delch');
      custSave(custList().filter(function (c) { return c.id !== id; }));
      if (tlFilter === id) tlFilter = 'all';
      tlPaint(); return;
    }
    if (e.target.closest('[data-src]')) { DDOPEN = false; tlPaint(); openSrcSheet(); return; }
    var b = e.target.closest('[data-ch]'); if (!b) return;
    tlFilter = b.getAttribute('data-ch'); DDOPEN = false; tlPaint();
  });
  document.addEventListener('click', function (e) {
    var c = e.target.closest('[data-cpl]'); if (!c) return;
    e.preventDefault();
    var t = c.getAttribute('data-cpl'), ok = function () { toastApp('اتنسخ اللينك'); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(t).then(ok, function () { toastApp('مش قادر أنسخ — اللينك: ' + t); });
    } else {
      var ta = document.createElement('textarea'); ta.value = t; document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); ok(); } catch (x) {} ta.remove();
    }
  });
  function playVid(el) {
    var pid = el.getAttribute('data-vid');
    var p = FEED && FEED.posts.filter(function (x) { return x.id === pid; })[0];
    if (!p) return;
    var html = vidEmbed(p);
    if (html) { el.outerHTML = html; return; }
    if (p.url) window.open(p.url, '_blank', 'noopener');
  }
  $('#tlList').addEventListener('click', function (e) {
    var vid = e.target.closest('[data-vid]');
    if (vid) { e.stopPropagation(); e.preventDefault(); playVid(vid); return; }
    var th = e.target.closest('[data-thumb]');
    if (th) {
      e.stopPropagation();
      var full = th.getAttribute('data-full');
      if (th.getAttribute('data-shown') === '1') {
        var im = document.createElement('img'); im.src = full; im.loading = 'lazy'; im.alt = '';
        th.replaceWith(im); return;
      }
      if (th.tagName === 'IMG') { th.src = full; th.setAttribute('data-shown', '1'); th.classList.remove('tlprev'); return; }
      var im2 = document.createElement('img'); im2.src = th.getAttribute('data-thumb'); im2.loading = 'lazy'; im2.alt = '';
      im2.setAttribute('data-thumb', th.getAttribute('data-thumb'));
      im2.setAttribute('data-full', full);
      im2.setAttribute('data-shown', '1');
      th.replaceWith(im2);
      return;
    }
    var fb = e.target.closest('[data-fullbtn]');
    if (fb) {
      e.preventDefault(); e.stopPropagation();
      var id2 = fb.getAttribute('data-fullbtn');
      var p2 = FEED.posts.filter(function (x) { return x.id === id2; })[0];
      if (p2) readOpen(id2);
      return;
    }
    var c = e.target.closest('[data-post]'); if (!c) return;
    tlPost(c.getAttribute('data-post'));
  });

  var sx = 0, sy = 0;
  var stage = $('#stage');
  stage.addEventListener('touchstart', function (e) { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
  stage.addEventListener('touchend', function (e) {
    var dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
    if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.4) { renderPage(dx > 0 ? pageNum - 1 : pageNum + 1); }
  }, { passive: true });

  document.addEventListener('keydown', function (e) {
    if ($('#viewer').hidden) return;
    if (e.key === 'Escape') closeViewer(false);
    if (e.key === 'ArrowRight') renderPage(pageNum - 1);
    if (e.key === 'ArrowLeft') renderPage(pageNum + 1);
  });

  var rt;
  window.addEventListener('resize', function () {
    if (!pdfDoc) return;
    clearTimeout(rt);
    rt = setTimeout(function () { renderPage(pageNum); }, 250);
  });

  /* ---------- pwa / net ---------- */
  var deferredPrompt = null;
  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault(); deferredPrompt = e; $('#installBtn').hidden = false;
  });
  $('#installBtn').addEventListener('click', function () {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    deferredPrompt.userChoice.finally(function () { deferredPrompt = null; $('#installBtn').hidden = true; });
  });
  window.addEventListener('appinstalled', function () { $('#installBtn').hidden = true; });

  function net() {
    var el = $('#netState');
    var on = navigator.onLine;
    el.textContent = on ? 'متصل' : 'أوفلاين — الأعداد المحفوظة بس';
    el.className = on ? '' : 'off';
  }
  window.addEventListener('online', net);
  window.addEventListener('offline', net);
  net();

  /* ---------- استقبال شير من برّه (Web Share Target) ---------- */
  function parseSource(raw) {
    var s = String(raw || '').trim();
    if (!s) return null;
    var m;
    if ((m = s.match(/t\.me\/(?:s\/)?([A-Za-z0-9_]{3,})/))) return { kind: 'telegram', handle: m[1], name: '@' + m[1] };
    if ((m = s.match(/(?:facebook|fb)\.com\/([A-Za-z0-9_.\-]{2,})\/?/))) {
      if (m[1] === 'profile.php') return { kind: 'facebook', handle: s, name: 'صفحة فيسبوك' };
      return { kind: 'facebook', handle: m[1], name: m[1] };
    }
    if ((m = s.match(/tiktok\.com\/@([A-Za-z0-9_.]{2,})/))) return { kind: 'tiktok', handle: m[1], name: '@' + m[1] };
    return null;
  }
  function handleShare() {
    var q = new URLSearchParams(location.search);
    var raw = q.get('url') || q.get('text') || q.get('title') || '';
    if (!raw) return false;
    var src = parseSource(raw);
    history.replaceState({}, '', location.pathname);
    if (!src) { toastApp('اللينك ده مش معروف — جرّب لينك قناة تيليجرام'); return true; }
    var list = custList();
    var found = list.filter(function (c) { return c.handle.toLowerCase() === src.handle.toLowerCase(); })[0];
    if (!found) {
      found = { id: 'u' + Date.now(), name: src.name, handle: src.handle, custom: true, kind: src.kind };
      list.push(found); custSave(list);
    }
    tlOpen();
    toastApp('المصدر اتضاف: ' + src.name + ' — بيجيب بوستاته دلوقتي');
    setTimeout(function () { tgPull(found.id, src.handle); }, 400);
    return true;
  }

  function scheduleChecks() {
    var now = new Date(), next = null;
    [9, 17, 22].forEach(function (h) {
      var t = new Date(now.getFullYear(), now.getMonth(), now.getDate(), h, 0, 5);
      if (t > now && (!next || t < next)) next = t;
    });
    if (!next) next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 9, 0, 5);
    setTimeout(function () { checkForNew().then(scheduleChecks); }, next - now);
  }
  scheduleChecks();
  stampCheck(); paintUpdated();
  handleShare();

/* ---------- خانة البحث / الإضافة ---------- */
(function () {
  var $s = function (i) { return document.getElementById(i); };
  var res = $s('sRes');
  function msg(t) { res.innerHTML = '<div class="smsg">' + esc(t) + '</div>'; }
  function addSrc(src) {
    var list = custList();
    var f = list.filter(function (c) { return c.handle.toLowerCase() === src.handle.toLowerCase(); })[0];
    if (f) { return f; }
    f = { id: 'u' + Date.now(), name: src.name, handle: src.handle, custom: true, kind: src.kind };
    list.push(f); custSave(list); tlPaint();
    return f;
  }
  function addFb(src, rawUrl) {
    var raw = String(rawUrl || '').trim();
    if (!/^https?:\/\//i.test(raw)) {
      res.innerHTML = '<div class="smsg">ده اسم صفحة مش لينك — الصق لينك الصفحة كامل زي https://www.facebook.com/اسم-الصفحة عشان أقدر أسجّلها وأجيب بوستاتها.</div>';
      return;
    }
    var url = raw;
    var f = addSrc({ kind: 'facebook', handle: src.handle, name: src.name });
    var l = custList(), c = l.filter(function (x) { return x.id === f.id; })[0];
    if (c) { c.pending = true; c.url = url; c.addedAt = Date.now(); custSave(l); }
    var q = linkQ();
    if (!q.some(function (x) { return x.url === url; })) {
      q.push({ url: url, handle: src.handle, name: src.name, at: Date.now(), ch: f.id });
      linkQSave(q);
    }
    if (FEED) tlPaint();
    res.innerHTML = '<div class="smsg" data-fbstate>بيتبعت…</div>' +
      '<a class="smore wa" href="' + esc(waLink(url)) + '" target="_blank" rel="noopener">ابعت اللينك على واتساب</a>' +
      '<button class="smore" type="button" data-cpl="' + esc(url) + '">انسخ اللينك</button>';
    var stateEl = res.querySelector('[data-fbstate]');
    handoffLink({ url: url, handle: src.handle, name: src.name, at: Date.now() }).then(function (st) {
      if (stateEl) stateEl.innerHTML = st === 'sent' ? 'اتبعتت ✓ — أول ما البوستات توصل هتظهر هنا أوتوماتيك.'
        : st === 'failed' ? 'مبعتتش (مشكلة شبكة) — اضغط «ابعت اللينك على واتساب» تحت.'
        : 'اتحفظ على الموبايل.';
      if (FEED) tlPaint();
    });
  }
  function addTg(name, quiet) {
    if (!quiet) msg('بتأكد إن القناة موجودة…');
    var id = 'u' + Date.now();
    return tgFetch(name, id).then(function (r) {
      var f = addSrc({ kind: 'telegram', handle: name, name: '@' + name });
      if (f.id !== id) { r.posts.forEach(function (p) { p.channel = f.id; }); }
      var all = tgPosts().filter(function (p) { return p.channel !== f.id; }).concat(r.posts);
      all.sort(function (x, y) { return String(y.at).localeCompare(String(x.at)); });
      tgSave(all); tgSetAt(f.id, Date.now());
      if (FEED) { FEED.posts = FEED.posts.filter(function (p) { return p.channel !== f.id; }).concat(r.posts); tlPaint(); }
      if (!quiet) msg('اتضافت @' + name + ' وجبت ' + ar(r.posts.length) + ' بوست ✓');
    }).catch(function () { if (quiet) return; msg('مش لاقي قناة تيليجرام عامة باسم «' + name + '» (أو الجلب مش شغال دلوقتي). جرّب الاسم زي ما هو في اللينك t.me/…'); });
  }
  function tkSearch(q) {
    return fetch('https://www.tikwm.com/api/user/search?keywords=' + encodeURIComponent(q) + '&count=6').then(function (r) { return r.json(); })
      .then(function (d) { return (d && d.data && d.data.user_list || []).map(function (x) { return x.user; }); });
  }
  /* بحث عربي متسامح: تشكيل، أ/إ/آ، ى/ي، ة/ه، تطويل */
  function normAr(s) {
    return String(s || '').toLowerCase()
      .replace(/[\u064B-\u0652\u0670\u0640]/g, '')
      .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
      .replace(/[ؤئ]/g, 'ء').replace(/\s+/g, ' ').trim();
  }
  function localHits(q) {
    var n = normAr(q);
    if (!n) return [];
    var all = (FEED ? FEED.posts : []).concat(tgPosts()), seen = {}, out = [];
    all.forEach(function (p) {
      if (!p || seen[p.id]) return;
      seen[p.id] = 1;
      if (normAr(p.text).indexOf(n) >= 0) out.push(p);
    });
    out.sort(function (x, y) { return String(y.at).localeCompare(String(x.at)); });
    return out.slice(0, 25);
  }
  function show(users, posts, q) {
    var h = '';
    users.forEach(function (u, i) {
      h += '<div class="sitem"><img src="' + esc(u.avatarThumb) + '" alt=""><div class="st"><b>' + esc(u.nickname || u.uniqueId) + '</b><small>تيك توك · @' + esc(u.uniqueId) + '</small></div><button data-tk="' + i + '">أضف</button></div>';
    });
    posts.forEach(function (p) {
      var ch = chOf(p.channel);
      h += '<div class="sitem"><div class="st"><b>' + esc((p.text || '').slice(0, 80)) + '</b><small>' +
        (postPlat(p) ? badge(postPlat(p)) : '') + esc(ch.name || '') + ' · ' + tlWhen(p.at) + '</small></div><button data-po="' + esc(p.id) + '">افتح</button></div>';
    });
    res.innerHTML = h || '<div class="smsg">مفيش نتايج لـ «' + esc(q) + '». جرّب لينك القناة.</div>';
    res.onclick = function (e) {
      var b = e.target.closest('button'); if (!b) return;
      if (b.hasAttribute('data-tk')) { var u = users[+b.getAttribute('data-tk')]; addSrc({ kind: 'tiktok', handle: u.uniqueId, name: '@' + u.uniqueId }); msg('اتضاف @' + u.uniqueId + ' (تيك توك) ✓'); }
      if (b.hasAttribute('data-po')) { tlOpen(); setTimeout(function () { tlPost(b.getAttribute('data-po')); }, 200); }
    };
  }
  function go() {
    var q = $s('sIn').value.trim(), src = $s('sSrc').value;
    if (!q) { msg('اكتب اسم القناة أو الصق اللينك'); return; }
    var p = parseSource(q);
    if (p) {
      if (p.kind === 'telegram') return addTg(p.handle);
      if (p.kind === 'facebook') return addFb(p, q);
      addSrc(p); return msg('اتضاف ' + p.name + ' ✓');
    }
    if (/youtu/.test(q)) { return msg('يوتيوب: الصق لينك قناة أو فيديو، البحث بالاسم مش شغال من المتصفح.'); }
    if (src === 'youtube') return msg('يوتيوب: الصق لينك قناة أو فيديو، البحث بالاسم مش شغال من المتصفح.');
    if (src === 'facebook') return msg('ده اسم مش لينك — الصق لينك الصفحة كامل زي https://www.facebook.com/اسم-الصفحة عشان أقدر أسجّلها وأجيب بوستاتها. (البحث في فيسبوك بيشتغل جوّا الصفحات المتجمّعة بس.)');
    var name = q.replace(/^@/, '');
    msg('بدوّر…');
    var jobs = [];
    if (src === 'telegram') return addTg(name);
    var tk = (src === 'all' || src === 'tiktok') ? tkSearch(name).catch(function () { return []; }) : Promise.resolve([]);
    var posts = localHits(q);
    tk.then(function (users) {
      show(users, posts, q);
      if (src === 'all' && /^[A-Za-z0-9_]{3,}$/.test(name)) {
        var d = document.createElement('div'); d.className = 'sitem';
        d.innerHTML = '<div class="st"><b>@' + esc(name) + '</b><small>تيليجرام · تأكّد وأضف</small></div><button>أضف</button>';
        d.querySelector('button').onclick = function () { addTg(name); };
        res.appendChild(d);
      }
    });
  }
  function isAdded(h) { return custList().some(function (c) { return c.handle.toLowerCase() === String(h).toLowerCase(); }); }
  var DONE = '<button disabled class="sdone">تمت الإضافة ✓</button>';
  /* بحث لحظي أثناء الكتابة */
  var st = { q: '', local: [], tk: [], tkBusy: false, tg: null, pv: {} }, seq = 0, tmr = null, ctl = null;
  var PLAT = { telegram: ['تيليجرام', '\u2708', 'ptg'], tiktok: ['تيك توك', '\u266A', 'ptk'], youtube: ['يوتيوب', '\u25B6', 'pyt'], facebook: ['فيسبوك', 'f', 'pfb'], local: ['التايم لاين', '\u2605', 'ploc'] };
  function badge(k) { var p = PLAT[k]; return '<span class="pbadge ' + p[2] + '"><i>' + p[1] + '</i>' + p[0] + '</span>'; }
  function head(k, n) { var p = PLAT[k]; return '<div class="phead ' + p[2] + '"><i>' + p[1] + '</i>' + p[0] + (n ? ' <small>' + ar(n) + '</small>' : '') + '</div>'; }
  function pvHtml(key) {
    var v = st.pv[key]; if (!v) return '';
    if (v.state === 'busy') return '<div class="spv"><span class="sspin"></span> بيجيب آخر البوستات…</div>';
    if (v.state === 'err') return '<div class="spv">المعاينة مش متاحة للمصدر ده دلوقتي (المنصة رفضت الطلب من المتصفح).</div>';
    return '<div class="spv">' + v.posts.map(function (p) {
      return '<a class="spp" href="' + esc(p.url) + '" target="_blank" rel="noopener">' + (p.thumb ? '<img src="' + esc(p.thumb) + '" alt="">' : '') + '<span>' + esc((p.text || '(من غير نص)').slice(0, 110)) + '</span></a>';
    }).join('') + '</div>';
  }
  function act(handle, key, extra) {
    var pv = '<button class="spvb" data-pv="' + esc(key) + '">' + (st.pv[key] ? 'اقفل' : 'معاينة') + '</button>';
    if (isAdded(handle)) return '<div class="sacts">' + DONE + '<button class="sun" data-un="' + esc(handle) + '">إلغاء المتابعة</button>' + pv + '</div>';
    return '<div class="sacts">' + extra + pv + '</div>';
  }
  function paintLive() {
    var h = '';
    if (st.fb && st.fb.length) {
      h += head('facebook', st.fb.length);
      st.fb.forEach(function (f) {
        h += '<div class="sitem ptfb"><div class="st"><b>' + esc(f.ch.name) + '</b><small>' + badge('facebook') +
          ' صفحة متجمّعة · ' + ar(f.n) + ' بوست · ' + (f.last ? 'آخر تحديث ' + tlWhen(f.last) : 'لسه بيتجمّع') +
          '</small></div><button data-fb="' + esc(f.ch.id) + '">افتح</button></div>';
      });
    } else if ($s('sSrc').value === 'facebook' && st.q && st.q.length >= 2 && !st.fbBusy) {
      h += head('facebook');
      h += '<div class="smsg">البحث في فيسبوك بيتعمل جوّا الصفحات المتجمّعة بس. مفيش صفحة بالاسم ده — الصق لينك الصفحة وهيتبعت للجمع.</div>';
    }
    if (st.tg) {
      h += head('telegram');
      var t = st.tg, k = 'tg:' + t.name;
      h += '<div class="sitem ptgb sblock"><div class="srw"><div class="st"><b>@' + esc(t.name) + '</b><small>' + badge('telegram') + ' ' + (t.state === 'busy' ? 'بيتأكد…' : t.state === 'ok' ? 'قناة موجودة (' + ar(t.n) + ' بوست)' : 'مش لاقيها') + '</small></div>' +
        (t.state === 'ok' ? act(t.name, k, t.adding ? '<span class="sspin"></span>' : '<button data-tg="1">أضف</button>') : t.state === 'busy' ? '<span class="sspin"></span>' : '') + '</div>' + pvHtml(k) + '</div>';
    }
    if (st.tk.length || st.tkBusy) {
      h += head('tiktok', st.tk.length);
      st.tk.forEach(function (u, i) {
        var k = 'tk:' + u.uniqueId;
        h += '<div class="sitem ptkb sblock"><div class="srw"><img src="' + esc(u.avatarThumb) + '" alt=""><div class="st"><b>' + esc(u.nickname || u.uniqueId) + '</b><small>' + badge('tiktok') + ' @' + esc(u.uniqueId) + '</small></div>' + act(u.uniqueId, k, '<button data-tk="' + i + '">أضف</button>') + '</div>' + pvHtml(k) + '</div>';
      });
      if (st.tkBusy) h += '<div class="smsg"><span class="sspin"></span> بيدوّر في تيك توك…</div>';
      else if (st.tkMore) h += '<button class="smore" id="sMore">عرض المزيد (' + ar(st.tk.length) + ' لحد دلوقتي)</button>';
      else if (st.tk.length) h += '<div class="smsg">ده آخر ما رجّعه تيك توك: ' + ar(st.tk.length) + ' حساب.</div>';
    }
    if (st.local.length) {
      h += '<div class="phead plocb"><i>\u2605</i>نتايج في البوستات <small>' + ar(st.local.length) + '</small></div>';
      st.local.forEach(function (p) {
        var ch = chOf(p.channel);
        h += '<div class="sitem plocb"><div class="st"><b>' + esc((p.text || '').slice(0, 80)) + '</b><small>' +
          (postPlat(p) ? badge(postPlat(p)) : '') + esc(ch.name || '') + ' · ' + tlWhen(p.at) +
          '</small></div><button data-po="' + esc(p.id) + '">افتح</button></div>';
      });
    }
    if (!h && st.q) h = '<div class="smsg">مفيش نتايج لـ «' + esc(st.q) + '» في البوستات اللي عندنا. البحث بيشتغل على البوستات المتجمّعة بس — ضيف قنواتك من «+ أضف قناة» أو الصق لينك القناة، وبعد ما بوستاتها توصل هتلاقيها في البحث.</div>';
    res.innerHTML = h;
    var mb = $s('sMore');
    if (mb && window.IntersectionObserver) { new IntersectionObserver(function (en, ob) { if (en[0].isIntersecting) { ob.disconnect(); loadMoreTk(); } }, { rootMargin: '200px' }).observe(mb); }
  }
  function loadMoreTk() {
    if (st.tkBusy || !st.tkMore) return;
    var my = seq, q = st.q.replace(/^@/, '');
    st.tkBusy = true; paintLive();
    ctl = window.AbortController ? new AbortController() : null;
    fetch('https://www.tikwm.com/api/user/search?keywords=' + encodeURIComponent(q) + '&count=30&cursor=' + (st.tkCur || 0), ctl ? { signal: ctl.signal } : {})
      .then(function (r) { return r.json(); })
      .then(function (d) {
        if (my !== seq) return;
        var x = (d && d.data) || {}, list = (x.user_list || []).map(function (y) { return y.user; });
        var have = {}; st.tk.forEach(function (u) { have[u.uniqueId] = 1; });
        list.forEach(function (u) { if (!have[u.uniqueId]) st.tk.push(u); });
        st.tkCur = x.cursor; st.tkMore = !!x.hasMore && list.length > 0 && st.tk.length < 300;
        st.tkBusy = false; paintLive();
      }).catch(function () { if (my !== seq) return; st.tkBusy = false; st.tkMore = false; paintLive(); });
  }
  function preview(key) {
    if (st.pv[key]) { delete st.pv[key]; paintLive(); return; }
    var my = seq, kind = key.slice(0, 2), id = key.slice(3);
    st.pv[key] = { state: 'busy' }; paintLive();
    var job;
    if (kind === 'tg') job = tgFetch(id, 'tmp').then(function (r) { return r.posts.slice(-5).reverse(); });
    else job = fetch('https://www.tikwm.com/api/user/posts?unique_id=' + encodeURIComponent(id) + '&count=5&cursor=0').then(function (r) { return r.json(); }).then(function (d) {
      var v = (d && d.data && d.data.videos) || []; if (!v.length) throw new Error('x');
      return v.slice(0, 5).map(function (x) { return { text: x.title, thumb: x.cover, url: 'https://www.tiktok.com/@' + id + '/video/' + x.video_id }; });
    });
    job.then(function (posts) { if (my !== seq || !st.pv[key]) return; st.pv[key] = { state: 'ok', posts: posts }; paintLive(); })
      .catch(function () { if (my !== seq || !st.pv[key]) return; st.pv[key] = { state: 'err' }; paintLive(); });
  }
  function unfollow(handle) {
    var l = custList(), gone = l.filter(function (c) { return c.handle.toLowerCase() === handle.toLowerCase(); });
    custSave(l.filter(function (c) { return gone.indexOf(c) < 0; }));
    gone.forEach(function (c) {
      tgSave(tgPosts().filter(function (p) { return p.channel !== c.id; }));
      if (FEED) FEED.posts = FEED.posts.filter(function (p) { return p.channel !== c.id; });
      if (tlFilter === c.id) tlFilter = 'all';
    });
    tlPaint(); paintLive();
  }
  res.addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    if (b.hasAttribute('data-tk')) { var u = st.tk[+b.getAttribute('data-tk')]; addSrc({ kind: 'tiktok', handle: u.uniqueId, name: '@' + u.uniqueId }); paintLive(); }
    else if (b.hasAttribute('data-fb')) { var cid = b.getAttribute('data-fb'); tlFilter = cid; tlPaint(); toastApp('المصدر: ' + (chOf(cid).name || '')); }
    else if (b.hasAttribute('data-po')) { tlOpen(); setTimeout(function () { tlPost(b.getAttribute('data-po')); }, 200); }
    else if (b.hasAttribute('data-pv')) preview(b.getAttribute('data-pv'));
    else if (b.hasAttribute('data-un')) unfollow(b.getAttribute('data-un'));
    else if (b.id === 'sMore') loadMoreTk();
    else if (b.hasAttribute('data-tg')) { st.tg.adding = true; paintLive(); addTg(st.tg.name, true).then(function () { if (st.tg) st.tg.adding = false; paintLive(); }); }
  });
  function live() {
    var q = $s('sIn').value.trim(), src = $s('sSrc').value;
    seq++; var my = seq;
    if (ctl) { try { ctl.abort(); } catch (e) {} ctl = null; }
    clearTimeout(tmr);
    st = { q: q, local: [], tk: [], tkBusy: false, tg: null, pv: {}, tkMore: false, tkCur: 0, fb: [] };
    if (!q) { res.innerHTML = ''; return; }
    if (parseSource(q) || /^https?:|youtu/.test(q)) { res.innerHTML = '<div class="smsg">لينك: دوس «أضف»</div>'; return; }
    st.local = localHits(q);
    if (src === 'all' || src === 'facebook') st.fb = fbHits(q);
    var name = q.replace(/^@/, '');
    var wantTk = (src === 'all' || src === 'tiktok') && name.length >= 2;
    var wantTg = (src === 'all' || src === 'telegram') && /^[A-Za-z0-9_]{4,}$/.test(name);
    st.tkBusy = wantTk; if (wantTg) st.tg = { name: name, state: 'busy' };
    paintLive();
    tmr = setTimeout(function () {
      if (my !== seq) return;
      if (wantTk) { st.tkMore = true; st.tkBusy = false; loadMoreTk(); }
      if (wantTg) {
        Promise.race([tgFetch(name, 'tmp'), new Promise(function (_, rej) { setTimeout(function () { rej(new Error('t')); }, 9000); })]).then(function (r) { if (my !== seq) return; st.tg = { name: name, state: 'ok', n: r.posts.length }; paintLive(); })
          .catch(function () { if (my !== seq) return; st.tg = { name: name, state: 'no' }; paintLive(); });
      }
    }, 250);
  }
  $s('sIn').addEventListener('input', live);
  $s('sSrc').addEventListener('change', live);
  $s('sGo').addEventListener('click', go);
  $s('sIn').addEventListener('keydown', function (e) { if (e.key === 'Enter') go(); });
})();

  /* ---------- تحديث النسخة ---------- */
  /* الكاشات اللي فيها حاجة بتاعة مينا — ممنوع تتمسح مع أي تحديث */
  var KEEP_CACHES = ['mina-pdfs', 'mina-audio', 'mina-feed-v1', 'mina-issues'];
  function clearAndReload() {
    var jobs = [];
    if ('caches' in window) {
      jobs.push(caches.keys().then(function (keys) {
        return Promise.all(keys.filter(function (k) { return KEEP_CACHES.indexOf(k) < 0; })
          .map(function (k) { return caches.delete(k); }));
      }));
    }
    if ('serviceWorker' in navigator) {
      jobs.push(navigator.serviceWorker.getRegistrations().then(function (rs) {
        return Promise.all(rs.map(function (r) { return r.unregister(); }));
      }));
    }
    Promise.all(jobs).catch(function () {}).then(function () {
      location.href = location.pathname + '?t=' + Date.now();
    });
  }

  function rfAll() { globalRefresh().then(function () { toastApp('اتحدّث: ' + hhmm(new Date())); }); }
  $('#refreshBtn').addEventListener('click', rfAll);
  ['#rfTl', '#rfAi', '#rfLast', '#rfLib'].forEach(function (sel) {
    var b = document.querySelector(sel);
    if (b) b.addEventListener('click', function (e) { e.preventDefault(); rfAll(); });
  });
  /* سحب لتحت من أول الصفحة = نفس التحديث الشامل */
  (function () {
    var sy = 0, armed = false;
    document.addEventListener('touchstart', function (e) {
      if (e.touches.length !== 1) return;
      sy = e.touches[0].clientY;
      armed = (window.pageYOffset || 0) <= 0 && !document.querySelector('.reader:not([hidden]),.tlview:not([hidden]),.tlpost:not([hidden]),.tkpage,.viewer:not([hidden])');
    }, { passive: true });
    document.addEventListener('touchmove', function (e) {
      if (!armed || e.touches.length !== 1) return;
      if (e.touches[0].clientY - sy > 90) { armed = false; globalRefresh().then(function () { toastApp('اتحدّث: ' + hhmm(new Date())); }); }
    }, { passive: true });
  })();
  /* «تحديث» هو الطريق الوحيد لتغيير النسخة */
  $('#updateNow').addEventListener('click', function () {
    var w = swReg && swReg.waiting;
    $('#updateBar').hidden = true;
    UPD_SEEN = '';
    if (w) { w.postMessage({ type: 'SKIP_WAITING' }); setTimeout(function () { location.reload(); }, 1500); }
    else { clearAndReload(); }
  });

  var swReg = null, reloading = false;
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('controllerchange', function () {
      if (reloading) return;
      reloading = true;
      location.reload();
    });
    window.addEventListener('load', function () {
      /* رقم النسخة من مكان واحد بس: اسم الكاش في sw.js */
      fetch('sw.js', { cache: 'no-store' }).then(function (r) { return r.text(); }).then(function (t) {
        var m = /mina-papers-v(\d+)/.exec(t || '');
        var v = m ? m[1] : '460';
        var el = document.getElementById('verStamp');
        if (el) el.textContent = 'نسخة ' + v;
        return navigator.serviceWorker.register('sw.js?v=' + v);
      }).catch(function () { return navigator.serviceWorker.register('sw.js'); }).then(function (reg) {
        swReg = reg;
        if (reg.waiting && navigator.serviceWorker.controller) { $('#updateBar').hidden = false; }
        reg.addEventListener('updatefound', function () {
          var nw = reg.installing;
          if (!nw) return;
          nw.addEventListener('statechange', function () {
            if (nw.state === 'installed' && navigator.serviceWorker.controller) { $('#updateBar').hidden = false; }
          });
        });
        reg.update().catch(function () {});
        /* فحص نسخة جديدة كل ما يرجع للتطبيق، وكل ١٥ دقيقة وهو مفتوح */
        document.addEventListener('visibilitychange', function () { if (!document.hidden) reg.update().catch(function () {}); });
        setInterval(function () { reg.update().catch(function () {}); }, 15 * 60 * 1000);
      }).catch(function () {});
    });
  }


  /* ---------- كشف النسخة الجديدة بدون ما يقفل ويفتح ---------- */
  var APP_CACHE = (function () {
    /* نسخة البرنامج الشغّالة دلوقتي — من استامب الفوتر أو من رابط السكربت */
    var n = 0, el = document.getElementById('verStamp');
    if (el) { var m0 = (el.textContent || '').match(/(\d+)/); if (m0) n = +m0[1]; }
    if (!n) {
      var sc = document.querySelector('script[src*="sync.js?v"]');
      if (sc) { var m1 = (sc.getAttribute('src') || '').match(/v(\d+)/); if (m1) n = +m1[1]; }
    }
    return 'mina-papers-v' + (n || 0);
  })();
  var UPD_BUSY = false, UPD_SEEN = '';
  function readerOpen() { var r = document.getElementById('reader'); return !!(r && !r.hidden); }
  function idleNow() { return !readerOpen() && audio.paused && !document.querySelector('.dlprog:not([hidden])'); }
  function pollVersion(fromForeground) {
    if (UPD_BUSY || !navigator.onLine) return;
    UPD_BUSY = true;
    fetch('sw.js?t=' + Date.now(), { cache: 'no-cache' }).then(function (r) { return r.ok ? r.text() : ''; }).then(function (t) {
      var m = t.match(/mina-papers-v(\d+)/);
      if (!m || ('mina-papers-v' + m[1]) === APP_CACHE) return;
      UPD_SEEN = m[1];
      var bar = $('#updateBar');
      bar.querySelector('span').textContent = 'فيه نسخة جديدة (' + ar(m[1]) + ') من التطبيق';
      bar.hidden = false;
      /* مفيش تحديث تلقائي: النسخة الجديدة بتستنى لحد ما يدوس «تحديث» بنفسه */
      void fromForeground;
    }).catch(function () {}).then(function () { UPD_BUSY = false; });
  }
  document.addEventListener('visibilitychange', function () { if (!document.hidden) pollVersion(false); });
  window.addEventListener('online', function () { pollVersion(false); });
  setInterval(function () { if (!document.hidden) pollVersion(false); }, 60000);
  setTimeout(function () { pollVersion(false); }, 4000);

  /* v475: إعادة رسم عند حدود ٥ العصر — العدد اللي تاريخه بكرة يظهر لوحده من غير refresh */
  var VIS_BOUNDARY_KEY = (function () { var n = cairoNow(); return n.date + '|' + (n.hour >= 17 ? 'pm' : 'am'); })();
  function visBoundaryCheck() {
    var n = cairoNow(), key = n.date + '|' + (n.hour >= 17 ? 'pm' : 'am');
    if (key === VIS_BOUNDARY_KEY) return false;
    VIS_BOUNDARY_KEY = key;
    render();
    return true;
  }
  try { window.__visBoundaryCheck = visBoundaryCheck; } catch (e) {}
  setInterval(function () { if (!document.hidden) visBoundaryCheck(); }, 30000);

  /* الموجز: نجيب feed.json كل ٥ دقايق من غير reload، والعدّاد يتحدّث لوحده */
  try { if (!localStorage.getItem(VG_LAST)) vgTouch(); } catch (e) {}
  feedSync();
  badgePaint();
  setInterval(function () {
    if (document.hidden) return;
    feedSync().then(function () {
      var vgv = $('#vgView');
      if (vgv && !vgv.hidden) { vgRender(); ttStrip(); }
      var tlv = $('#tlView');
      if (tlv && !tlv.hidden) tlPaint();
    });
  }, 5 * 60 * 1000);

  /* ?reset=1: تنظيف كامل للكاش والـservice worker (لينك للطوارئ) */
  if (/[?&]reset=1/.test(location.search)) { clearAndReload(); return; }

  window.MinaApp = {
    pauseAudio: function () { if (!audio.paused) audio.pause(); }
  };

  /* ===== جسر للقارئ: قائمة الأعداد وفتح عدد تاني من جوه القارئ ===== */
  window.__readerIssues = function () {
    return (DATA.issues || []).filter(function (i) { return !i.placeholder; }).map(function (i) {
      var s = sec(i.section);
      return { id: i.id, section: i.section, sectionName: s.name, short: s.short,
        date: i.date, label: i.label || i.date, pages: i.pages || 0, audio: !!i.audio };
    });
  };
  window.__readerOpenIssue = function (id) {
    var it = findIssue(id);
    if (it) { markSeen(it.id); render(); openSync(it); return true; }
    return false;
  };
  /* فتح عدد من تاب: بيفتح على نفس الصفحة والوقت اللي كان واقف عليهم */
  window.__readerOpenIssueAt = function (id, pos) {
    var it = findIssue(id);
    if (!it) return false;
    markSeen(it.id); render();
    openSync(it, { preferSync: true, page: (pos && pos.page) || 0, t: (pos && pos.t) || 0 });
    return true;
  };

  /* ===== زرار الريفريش العائم: يحدّث كل حاجة من غير reload ولا تغيير تبويب ===== */
  (function () {
    var fab = document.getElementById('fabRefresh'), note = document.getElementById('fabNote');
    if (!fab) return;
    var busy = false, hideT = null;
    function say(t, keep) {
      if (!note) return;
      if (hideT) { clearTimeout(hideT); hideT = null; }
      note.textContent = t || '';
      note.classList.toggle('on', !!t);
      if (t && !keep) hideT = setTimeout(function () { note.classList.remove('on'); }, 2800);
    }
    fab.addEventListener('click', function () {
      if (busy) return;
      if (navigator.onLine === false) { say('مفيش نت دلوقتي — جرّب لما الاتصال يرجع'); return; }
      busy = true; fab.classList.add('busy'); say('بيتحدث…', true);
      var t0 = Date.now();
      var jobs = [loadData(), ghSync(true)];
      try { jobs.push(loadHourly().then(mergeHourly)); } catch (e) {}
      try {
        if ('serviceWorker' in navigator && navigator.serviceWorker.getRegistration) {
          navigator.serviceWorker.getRegistration().then(function (r) { if (r) r.update(); }).catch(function () {});
        }
      } catch (e) {}
      Promise.all(jobs).then(function () {
        var wait = Math.max(0, 700 - (Date.now() - t0));
        setTimeout(function () {
          busy = false; fab.classList.remove('busy');
          say('آخر تحديث: ' + hhmm(new Date()));
        }, wait);
      }).catch(function () {
        busy = false; fab.classList.remove('busy');
        say('مش قادر أحدّث دلوقتي — جرّب تاني');
      });
    });
  })();

  loadData().then(function () { ghSync(); });
  document.addEventListener('visibilitychange', function () { if (!document.hidden) ghSync(); });
})();


/* ===== رجوع الموبايل: خطوة خطوة جوه البرنامج، والخروج بس بموافقة ===== */
(function () {
  var OVERLAYS = [
    ['#rdPage', '#rdBack'],
    ['#aiPage', '#aiBack'],
    ['#dlSheet', '#dlClose'],
    ['#tlPost', '#tpBack'],
    ['#tlView', null],
    ['#lastView', '#lastBack'],
    ['#vgView', '#vgClose'],
    ['#viewer', '#vClose']
  ];
  var stack = [], guard = false, backSteps = 0, confirmed = false, busy = false, dlg = null;

  function pushGuard() {
    if (guard || stack.length) return;
    try { history.pushState({ instHome: 1 }, ''); guard = true; } catch (e) {}
  }
  function push(it) {
    if (stack.indexOf(it) >= 0) return;
    stack.push(it);
    guard = false;
    try { history.pushState({ instLayer: stack.length }, ''); } catch (e) {}
  }
  function runClose(it) {
    var wasBusy = busy; busy = true;
    try {
      if (it.fn) it.fn();
      else {
        var b = it.closeSel && document.querySelector(it.closeSel);
        if (b) b.click(); else if (it.el) it.el.hidden = true;
      }
    } catch (e) {}
    busy = wasBusy;
  }
  function drop(it) {
    var i = stack.indexOf(it);
    if (i < 0) return;
    stack.splice(i, 1);
    if (busy) return;
    if (i === stack.length) {
      backSteps++;
      try { history.back(); } catch (e) {}
      setTimeout(function () { if (backSteps > 0) backSteps--; }, 800);
    }
  }
  function watch(sel, closeSel) {
    var el = document.querySelector(sel);
    if (!el) return;
    var it = { el: el, closeSel: closeSel };
    var apply = function () { if (el.hidden) drop(it); else push(it); };
    new MutationObserver(apply).observe(el, { attributes: true, attributeFilter: ['hidden'] });
    apply();
  }
  OVERLAYS.forEach(function (o) { watch(o[0], o[1]); });

  window.__nav = {
    push: function (fn) { var it = { fn: fn }; push(it); return it; },
    drop: function (fn) {
      for (var i = 0; i < stack.length; i++) if (stack[i].fn === fn) { drop(stack[i]); return; }
    }
  };

  function askExit() {
    if (!dlg) {
      dlg = document.createElement('div');
      dlg.className = 'exitdlg';
      dlg.innerHTML = '<div class="exitbox"><p>انت عايز تخرج من البرنامج؟</p>' +
        '<div class="exitbtns"><button type="button" class="btn gold" id="exitYes">نعم</button>' +
        '<button type="button" class="btn" id="exitNo">لأ</button></div></div>';
      document.body.appendChild(dlg);
      dlg.querySelector('#exitYes').addEventListener('click', function () {
        confirmed = true; dlg.hidden = true;
        try { history.back(); } catch (e) {}
      });
      dlg.querySelector('#exitNo').addEventListener('click', function () {
        dlg.hidden = true; pushGuard();
      });
    }
    dlg.hidden = false;
  }

  window.addEventListener('popstate', function () {
    if (backSteps > 0) { backSteps--; return; }
    if (confirmed) return;
    if (stack.length) {
      var it = stack.pop();
      runClose(it);
      return;
    }
    if (dlg && !dlg.hidden) { dlg.hidden = true; pushGuard(); return; }
    askExit();
  });

  pushGuard();
})();

/* ===== فقاعة اللمس: على أي مربع جوه التطبيق، وفوق أي مكان فاضي بره قارئ البي دي اف ونص الخبر ===== */
(function () {
  var SEL = '.card,.btn,.row,.install,.vbtn,a.vgrow,button,[data-open],[data-listen],[data-sync]';
  var NOHOST = '#rBody,#rPdf,.rpage,.rbar,.rfoot,.rsecs,.rjumpbar,.rsheet';
  function reduced() { return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches; }
  function burst(el, x, y) {
    var cs = getComputedStyle(el);
    if (cs.position === 'static') el.classList.add('rp-host');
    var r = el.getBoundingClientRect();
    var size = Math.max(r.width, r.height) * 1.7;
    var s = document.createElement('span');
    s.className = 'rp-ripple';
    s.style.width = s.style.height = size + 'px';
    s.style.left = (x - r.left) + 'px';
    s.style.top = (y - r.top) + 'px';
    el.appendChild(s);
    setTimeout(function () { if (s.parentNode) s.parentNode.removeChild(s); }, 700);
  }
  function dot(x, y) {
    var s = document.createElement('span');
    s.className = 'rp-dot';
    s.style.left = x + 'px'; s.style.top = y + 'px';
    document.body.appendChild(s);
    setTimeout(function () { if (s.parentNode) s.parentNode.removeChild(s); }, 650);
  }
  document.addEventListener('pointerdown', function (e) {
    if (e.button && e.button !== 0) return;
    if (reduced()) return;
    var t = e.target;
    if (!t || !t.closest) return;
    var el = t.closest(SEL);
    if (el) { burst(el, e.clientX, e.clientY); return; }
    if (t.closest(NOHOST)) return;   /* جوه البي دي اف أو نص الخبر: اللمسة عادية بدون فقاعة */
    dot(e.clientX, e.clientY);
  }, { passive: true });
})();
