/* Quick scan widget for the guide pages. Requires engine.js. */
(function () {
  'use strict';
  var VR = window.VR;
  if (!VR) return;
  var $ = function (id) { return document.getElementById(id); };
  var box = $('q-text');
  if (!box) return;
  var TYPE = { numbers: 'Numbers', acronyms: 'Acronyms', brands: 'Brand names', sentences: 'Long sentences', punctuation: 'Punctuation', symbols: 'Symbols' };

  function esc(s) { return VR.esc(s); }

  function run() {
    var text = box.value.slice(0, 4000);
    var res = VR.analyze(text, { model: 'v4', wpm: 150 });
    var result = $('q-result');
    result.classList.add('on');
    $('q-score').textContent = text.trim() ? res.score : '—';
    var g = res.grade;
    $('q-grade').textContent = text.trim()
      ? g.title + ' · ' + res.issues.length + ' issue' + (res.issues.length === 1 ? '' : 's') + ' · ' + res.runtime + ' at 150 wpm'
      : 'Paste a script first.';
    var bar = $('q-bar');
    bar.style.width = (text.trim() ? res.score : 0) + '%';
    var list = $('q-list');
    if (!text.trim()) { list.innerHTML = ''; return; }
    if (!res.issues.length) {
      list.innerHTML = '<li><span class="sev low"></span><span>Nothing obvious. Read the trickiest name out loud once before you generate.</span></li>';
      return;
    }
    var order = { high: 0, medium: 1, low: 2 };
    var top = res.issues.slice().sort(function (a, b) {
      return (order[a.severity] - order[b.severity]) || (a.index - b.index);
    }).slice(0, 4);
    list.innerHTML = top.map(function (i) {
      return '<li><span class="sev ' + i.severity + '"></span><span><b>' + (TYPE[i.type] || i.type) + '</b> · <code>' + esc(i.found) + '</code><br>' +
        esc(i.message) + (i.fix ? '<br><span class="mono" style="color:#B6F5C9">→ ' + esc(i.fix) + '</span>' : '') + '</span></li>';
    }).join('');
    var more = $('q-more');
    if (more) {
      more.textContent = res.issues.length > 4
        ? 'and ' + (res.issues.length - 4) + ' more, plus the corrected script and plan fit, in the full doctor'
        : 'Corrected script, pauses, beat sheet and plan fit are in the full doctor';
    }
  }

  $('q-run').addEventListener('click', run);
  if ($('q-sample')) {
    $('q-sample').addEventListener('click', function () {
      box.value = VR.SAMPLES.messy;
      run();
    });
  }
  var t;
  box.addEventListener('input', function () {
    clearTimeout(t);
    t = setTimeout(run, 300);
  });
})();
