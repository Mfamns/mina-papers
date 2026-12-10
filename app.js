/* جرايد مينا — PWA */
(function () {
  'use strict';
  var AR = ['٠','١','٢','٣','٤','٥','٦','٧','٨','٩'];
  var $ = function (s) { return document.querySelector(s); };
  var ar = function (v) { return String(v).replace(/\d/g, function (d) { return AR[+d]; }); };
  var esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };

  if (window.pdfjsLib) { pdfjsLib.GlobalWorkerOptions.workerSrc = 'pdf.worker.min.js'; }

  var DATA = { sections: [], issues: [] };
  var filter = 'all';
  var pdfDoc = null, pageNum = 1, currentIssue = null, loadingIssue = null;

  function sec(id) {
    for (var i = 0; i < DATA.sections.length; i++) if (DATA.sections[i].id === id) return DATA.sections[i];
    return { id: id, short: id, name: id, color: '#D8B26A' };
  }

  function loadData() {
    return fetch('data.json?t=' + Date.now(), { cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(function (d) {
        DATA = d || { sections: [], issues: [] };
        DATA.sections = DATA.sections || [];
        DATA.issues = (DATA.issues || []).slice().sort(function (a, b) {
          return String(b.date || '').localeCompare(String(a.date || ''));
        });
        render();
        var deep = decodeURIComponent((location.hash || '').replace(/^#\/?/, ''));
        if (deep) {
          var it = findIssue(deep);
          if (it) setTimeout(function () { openIssue(it, false); }, 60);
        }
      })
      .catch(function () {
        $('#cards').innerHTML = '<p class="empty">مقدرتش أجيب الأعداد دلوقتي. اتأكد من النت وجرّب تاني.</p>';
      });
  }

  function card(issue) {
    var s = sec(issue.section);
    return '<article class="card" style="--c:' + esc(s.color) + '">' +
      '<div class="card-top"><span class="tag">' + esc(s.short) + '</span>' +
      (issue.pages ? '<span class="pages">' + ar(issue.pages) + ' صفحة</span>' : '') + '</div>' +
      '<h3>' + esc(s.name) + '</h3>' +
      '<p class="meta">' + esc(issue.label || issue.date) + (issue.title ? '، ' + esc(issue.title) : '') + '</p>' +
      '<div class="actions">' +
      '<button class="btn primary" data-open="' + esc(issue.id) + '">اقرأ</button>' +
      (issue.audio ? '<button class="btn" data-listen="' + esc(issue.id) + '">اسمع</button>' : '') +
      '</div></article>';
  }

  function row(issue) {
    var s = sec(issue.section);
    return '<button class="row" style="--c:' + esc(s.color) + '" data-open="' + esc(issue.id) + '">' +
      '<span class="dot"></span>' +
      '<span class="row-main"><span class="row-title">' + esc(s.name) + (issue.title ? ' — ' + esc(issue.title) : '') + '</span>' +
      '<span class="row-sub">' + esc(s.short) + (issue.pages ? '، ' + ar(issue.pages) + ' صفحة' : '') + (issue.audio ? '، 🎧' : '') + '</span></span>' +
      '<span class="row-go">اقرأ</span></button>';
  }

  function render() {
    var counts = {};
    DATA.issues.forEach(function (i) { counts[i.section] = (counts[i.section] || 0) + 1; });

    var chips = ['<button class="chip' + (filter === 'all' ? ' on' : '') + '" data-f="all">الكل <b>' + ar(DATA.issues.length) + '</b></button>'];
    DATA.sections.forEach(function (s) {
      if (!counts[s.id]) return;
      chips.push('<button class="chip' + (filter === s.id ? ' on' : '') + '" data-f="' + esc(s.id) + '" style="--c:' + esc(s.color) + '">' +
        esc(s.short) + ' <b>' + ar(counts[s.id]) + '</b></button>');
    });
    $('#filters').innerHTML = chips.join('');

    var list = DATA.issues.filter(function (i) { return filter === 'all' || i.section === filter; });
    var dates = [];
    list.forEach(function (i) { if (dates.indexOf(i.date) < 0) dates.push(i.date); });

    var latest = dates[0];
    var latestIssues = list.filter(function (i) { return i.date === latest; });
    $('#cards').innerHTML = latestIssues.length ? latestIssues.map(card).join('') : '<p class="empty">لسه مفيش أعداد</p>';
    $('#latestLabel').textContent = latestIssues.length ? (latestIssues[0].label || latest) : '';

    $('#archiveList').innerHTML = dates.length ? dates.map(function (d) {
      var items = list.filter(function (i) { return i.date === d; });
      return '<div class="day"><div class="day-head"><span class="day-date">' + esc(items[0].label || d) + '</span>' +
        '<span class="day-count">' + ar(items.length) + ' عدد</span></div>' + items.map(row).join('') + '</div>';
    }).join('') : '<p class="empty">مفيش أعداد في الأرشيف</p>';

    $('#updated').textContent = DATA.updatedLabel ? 'آخر تحديث: ' + DATA.updatedLabel : '';
  }

  /* ---------- viewer ---------- */
  function findIssue(id) {
    for (var i = 0; i < DATA.issues.length; i++) if (DATA.issues[i].id === id) return DATA.issues[i];
    return null;
  }

  function openIssue(issue, play) {
    if (!issue) return;
    currentIssue = issue; pageNum = 1;
    $('#viewer').hidden = false;
    document.body.classList.add('locked');
    $('#vSection').textContent = sec(issue.section).short;
    $('#vTitle').textContent = sec(issue.section).name + (issue.title ? ' — ' + issue.title : '');
    $('#vMeta').textContent = (issue.label || issue.date) + (issue.pages ? '، ' + ar(issue.pages) + ' صفحة' : '');
    var audio = $('#audio');
    if (issue.audio) {
      $('#audioBar').hidden = false;
      if (audio.getAttribute('src') !== issue.audio) audio.src = issue.audio;
      if (play) audio.play().catch(function () {});
    } else {
      $('#audioBar').hidden = true;
      audio.pause(); audio.removeAttribute('src'); audio.load();
    }
    var dl = $('#vDownload');
    dl.href = issue.pdf;
    dl.setAttribute('download', issue.pdf.split('/').pop());

    try { history.pushState({ viewer: 1 }, ''); } catch (e) {}

    $('#stageMsg').hidden = true;
    $('#canvas').style.display = 'block';
    if (pdfDoc) { try { pdfDoc.destroy(); } catch (e) {} pdfDoc = null; }
    var want = issue.id;
    loadingIssue = want;
    pdfjsLib.getDocument({ url: issue.pdf }).promise.then(function (doc) {
      if (loadingIssue !== want) { doc.destroy(); return; }
      pdfDoc = doc;
      $('#vRange').max = doc.numPages;
      renderPage(1);
    }).catch(function () {
      if (loadingIssue !== want) return;
      $('#canvas').style.display = 'none';
      $('#stageMsg').hidden = false;
      $('#stageMsg').textContent = 'مقدرتش أفتح العدد. اتأكد من النت أو حمّله من علامة ⤓.';
    });
  }

  function renderPage(n) {
    if (!pdfDoc) return;
    var total = pdfDoc.numPages;
    pageNum = Math.min(Math.max(1, n), total);
    pdfDoc.getPage(pageNum).then(function (page) {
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
      return page.render({ canvasContext: canvas.getContext('2d'), viewport: vp }).promise;
    }).then(function () {
      $('#vPage').textContent = ar(pageNum) + ' / ' + ar(total);
      $('#vRange').value = pageNum;
      $('#vPrev').disabled = pageNum <= 1;
      $('#vNext').disabled = pageNum >= total;
      $('#stage').scrollTop = 0;
    });
  }

  function closeViewer(fromPop) {
    if ($('#viewer').hidden) return;
    $('#viewer').hidden = true;
    document.body.classList.remove('locked');
    var audio = $('#audio');
    audio.pause();
    if (pdfDoc) { try { pdfDoc.destroy(); } catch (e) {} pdfDoc = null; }
    loadingIssue = null;
    if (!fromPop) { try { history.back(); } catch (e) {} }
  }

  /* ---------- events ---------- */
  document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-open],[data-listen],[data-f]');
    if (!t) return;
    if (t.hasAttribute('data-f')) { filter = t.getAttribute('data-f'); render(); window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
    if (t.hasAttribute('data-listen')) { openIssue(findIssue(t.getAttribute('data-listen')), true); return; }
    openIssue(findIssue(t.getAttribute('data-open')), false);
  });

  $('#vClose').addEventListener('click', function () { closeViewer(false); });
  $('#vPrev').addEventListener('click', function () { renderPage(pageNum - 1); });
  $('#vNext').addEventListener('click', function () { renderPage(pageNum + 1); });
  $('#vRange').addEventListener('input', function (e) { renderPage(parseInt(e.target.value, 10)); });
  window.addEventListener('popstate', function () { closeViewer(true); });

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
    e.preventDefault(); deferredPrompt = e;
    $('#installBtn').hidden = false;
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

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').catch(function () {});
    });
  }

  loadData();
})();
