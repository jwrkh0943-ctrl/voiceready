/* VoiceReady — main tool UI. Reads VR (engine.js). No network calls. */
(function () {
  'use strict';
  var VR = window.VR;
  var $ = function (id) { return document.getElementById(id); };
  var ELEVEN = 'https://try.elevenlabs.io/t0wwjabuaaqx';

  var state = { text: '', model: 'v4', wpm: 150, format: 'long', result: null };

  var TYPE_LABEL = {
    numbers: 'Numbers', acronyms: 'Acronyms', brands: 'Brand names',
    sentences: 'Sentences', punctuation: 'Punctuation', symbols: 'Symbols'
  };

  function currentText() { return $('script').value || ''; }

  /* ---------------- toast ---------------- */
  var toastTimer;
  function toast(msg) {
    var el = $('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, 1900);
  }

  function copy(text, msg) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { toast(msg || 'Copied'); },
        function () { fallbackCopy(text, msg); });
    } else fallbackCopy(text, msg);
  }
  function fallbackCopy(text, msg) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); toast(msg || 'Copied'); }
    catch (e) { toast('Select the text and copy it manually'); }
    document.body.removeChild(ta);
  }
  function download(name, text, type) {
    var blob = new Blob([text], { type: type || 'text/plain;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
    toast('Downloaded ' + name);
  }

  /* ---------------- render ---------------- */
  function render() {
    var text = currentText();
    state.text = text;
    var res = VR.analyze(text, { model: state.model, wpm: state.wpm });
    state.result = res;

    renderScore(res, text);
    renderPlan(res);
    renderIssues(res, text);
    renderFixed(res, text);
    renderBeats(text);
    renderCaptions(text);
    renderPron(text);

    $('issue-badge').textContent = res.issues.length ? res.issues.length : '';
    $('issue-badge').style.display = res.issues.length ? 'inline-block' : 'none';
  }

  function renderScore(res, text) {
    var ring = $('score-ring'), num = $('score-val');
    if (!text.trim()) {
      ring.style.setProperty('--pct', 0);
      num.textContent = '—';
      $('grade-title').textContent = 'Waiting for a script';
      $('grade-note').textContent = 'Paste a script or load the sample. Nothing leaves your browser.';
    } else {
      ring.style.setProperty('--pct', res.score);
      ring.style.setProperty('--ring', res.score >= 80 ? 'var(--good)' : res.score >= 55 ? 'var(--warn)' : 'var(--bad)');
      num.textContent = res.score;
      $('grade-title').textContent = res.grade.title;
      var high = res.high;
      $('grade-note').textContent = high
        ? res.grade.note + ' ' + high + ' high-risk item' + (high === 1 ? '' : 's') + ' to fix first.'
        : res.grade.note;
    }
    ['numbers', 'acronyms', 'brands', 'sentences', 'punctuation', 'symbols'].forEach(function (k) {
      var el = $('c-' + k);
      var v = res.counts[k] || 0;
      el.querySelector('b').textContent = v;
      el.classList.toggle('hot', v > 0);
    });
    $('stat-chars').textContent = res.chars.toLocaleString();
    $('stat-words').textContent = res.words.toLocaleString();
    $('stat-time').textContent = VR.fmtTime(res.seconds);
    $('stat-credits').textContent = res.credits.toLocaleString();
    $('stat-credits-sub').textContent = state.model === 'flash' ? 'web credits' : 'credits';
  }

  function renderPlan(res) {
    var box = $('plan-box');
    if (!state.text.trim() || res.credits === 0) {
      box.className = 'plan';
      box.innerHTML = '<div class="plan-top"><span class="plan-name">Which plan covers it?</span></div>' +
        '<p>Paste a script and VoiceReady tells you the cheapest ElevenLabs plan that covers one video this length — and what percentage of the month it eats.</p>' +
        '<p class="tiny muted" style="margin:0">ElevenLabs bills Text to Speech at about 1 credit per character. List prices checked ' + VR.PRICE_CHECKED + '.</p>';
      return;
    }
    var fit = res.plan;
    if (fit.over) {
      box.className = 'plan over';
      box.innerHTML = '<div class="plan-top"><span class="plan-name">Longer than one Pro month</span>' +
        '<span class="plan-price">' + res.credits.toLocaleString() + ' credits</span></div>' +
        '<p>This script is above the Pro allowance (600,000 credits). On the web you would generate it in parts, or move to Scale (1.8M credits). Either way, check the risky lines first: a regeneration costs the whole script again.</p>' +
        '<div class="actions"><a class="btn btn-primary btn-sm" href="' + ELEVEN + '" target="_blank" rel="sponsored noopener">See ElevenLabs plans</a>' +
        '<a class="btn btn-sm" href="script-length.html">Split it in the calculator</a></div>';
      return;
    }
    var p = fit.plan, pct = Math.min(100, fit.pct);
    var priceTxt = p.price === 0 ? 'free' : '$' + p.price + '/mo';
    var cta = p.price === 0
      ? '<p class="tiny" style="margin:8px 0 0;color:#FFD9A0"><b>Free has no commercial licence.</b> If this is client work or a monetised channel, you need Starter or above.</p>'
      : '';
    box.className = 'plan';
    box.innerHTML =
      '<div class="plan-top"><span class="plan-name">' + p.name + ' — ' + priceTxt + '</span>' +
      '<span class="plan-price">' + p.credits.toLocaleString() + ' credits / month</span></div>' +
      '<p><b>' + fit.pct + '% of one month</b> for a single video this length' +
      (fit.videos > 1 ? ' — about <b>' + fit.videos + ' videos</b> like this per month on ' + p.name + '.' : '.') + '</p>' +
      '<div class="bar"><i style="width:' + pct + '%"></i></div>' +
      '<p class="tiny muted" style="margin:6px 0 0">' + p.note + '. Voice cost per video on this plan: ' +
      (p.price === 0 ? '$0' : '$' + fit.perVideo.toFixed(2)) + '. Prices checked ' + VR.PRICE_CHECKED + '.</p>' + cta +
      '<div class="actions"><a class="btn btn-primary btn-sm" href="' + ELEVEN + '" target="_blank" rel="sponsored noopener">' +
      (p.price === 0 ? 'Start free on ElevenLabs' : 'Start on ' + p.name + ' →') + '</a>' +
      '<a class="btn btn-sm" href="script-length.html">Monthly cost math</a></div>';
  }

  function renderIssues(res, text) {
    var list = $('issues-list'), empty = $('issues-empty');
    if (!text.trim()) {
      list.innerHTML = '';
      empty.hidden = false;
      empty.textContent = 'Nothing to scan yet. Paste a script above.';
      return;
    }
    if (!res.issues.length) {
      list.innerHTML = '';
      empty.hidden = false;
      empty.textContent = 'Clean. No numbers, acronyms, brand names, long sentences or stray symbols found. Generate it, then check the pronunciation by ear once.';
      return;
    }
    empty.hidden = true;
    list.innerHTML = res.issues.map(function (i, n) {
      var fix = '';
      if (i.fix) {
        fix = '<div class="fix"><span>Say it as</span><code>' + VR.esc(i.fix) + '</code>' +
          '<button class="btn btn-sm" data-copy="' + n + '">Copy</button></div>';
      } else if (i.type === 'sentences') {
        fix = '<div class="fix"><span>Fix by hand</span><span>Split at a conjunction (and / but / so) or start a new sentence.</span></div>';
      }
      return '<div class="issue">' +
        '<div class="issue-head"><span class="sev ' + i.severity + '"></span>' +
        '<span class="tag">' + (TYPE_LABEL[i.type] || i.type) + '</span>' +
        '<code class="found">' + VR.esc(i.found) + '</code></div>' +
        '<p class="msg">' + VR.esc(i.message) + '</p>' + fix + '</div>';
    }).join('');
    list.querySelectorAll('[data-copy]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var i = res.issues[+btn.getAttribute('data-copy')];
        copy(i.fix, 'Copied: ' + i.fix.slice(0, 40));
      });
    });
  }

  function correctedText() {
    var c = VR.correct(state.text, { model: state.model });
    var withPauses = VR.addPauses(c.text, {
      model: state.model,
      style: $('pause-style').value,
      density: $('pause-density').value
    });
    return { original: c.text, out: withPauses, changes: c.changes };
  }

  function highlightPauses(str) {
    var html = VR.esc(str);
    return html.replace(/(\[(?:short |long )?pause\]|<break time="[\d.]+s" \/>)/g, '<mark>$1</mark>');
  }

  function renderFixed(res, text) {
    var out = $('fixed-out');
    if (!text.trim()) {
      out.innerHTML = '<span class="muted">The corrected copy appears here.</span>';
      $('fixed-note').textContent = '';
      return;
    }
    var c = correctedText();
    out.innerHTML = highlightPauses(c.out);
    var n = c.changes.length;
    $('fixed-note').textContent = n
      ? n + ' automatic change' + (n === 1 ? '' : 's') + '. Pause markers are highlighted — they count as characters too.'
      : 'No automatic changes. Choose a pause style below if you want breaths.';
  }

  function renderBeats(text) {
    var rows = VR.beatSheet(text, { wpm: state.wpm });
    var body = $('beats-body');
    $('beats-summary').textContent = rows.length
      ? rows.length + ' beats · ' + VR.fmtTime(VR.stats(text, { wpm: state.wpm }).seconds) + ' total · one visual change every ~4s'
      : 'Paste a script to build the beat sheet.';
    if (!rows.length) {
      body.innerHTML = '<tr><td colspan="6" class="muted">No script yet.</td></tr>';
      return;
    }
    body.innerHTML = rows.map(function (r) {
      return '<tr><td class="num">' + r.index + '</td><td class="mono">' + r.start + '</td>' +
        '<td class="mono">' + r.length + '</td><td class="num">' + r.words + '</td>' +
        '<td class="num' + (r.seconds > 60 ? ' flag' : '') + '">' + r.changes + '</td>' +
        '<td>' + VR.esc(r.opening) + '</td></tr>';
    }).join('');
  }

  function renderCaptions(text) {
    var cards = VR.captions(text, { wpm: state.wpm, maxChars: 18, maxLines: 2 });
    var list = $('captions-list');
    $('captions-summary').textContent = cards.length
      ? cards.length + ' cards · 2 lines × 18 characters · timings assume the same speaking pace'
      : 'Sentence-split caption cards appear here.';
    if (!cards.length) { list.innerHTML = '<div class="empty">No script yet.</div>'; return; }
    list.innerHTML = cards.slice(0, 40).map(function (c, i) {
      return '<div class="cap"><pre>' + VR.esc(c.text) + '</pre>' +
        '<small>Card ' + (i + 1) + ' · ' + c.seconds.toFixed(1) + 's</small></div>';
    }).join('') + (cards.length > 40 ? '<div class="empty">Showing 40 of ' + cards.length + ' cards. Copy all to get every card.</div>' : '');
  }

  function renderPron(text) {
    var rows = VR.pronunciation(text);
    var body = $('pron-body');
    $('pron-summary').textContent = rows.length
      ? rows.length + ' word' + (rows.length === 1 ? '' : 's') + ' to teach the model — export as a pronunciation dictionary'
      : 'Acronyms and brand names from your script land here.';
    if (!rows.length) {
      body.innerHTML = '<tr><td colspan="3" class="muted">No risky words found.</td></tr>';
      return;
    }
    body.innerHTML = rows.map(function (r) {
      return '<tr><td class="mono">' + VR.esc(r.word) + '</td><td>' + VR.esc(r.why) + '</td>' +
        '<td class="mono">' + VR.esc(r.say) + '</td></tr>';
    }).join('');
  }

  /* ---------------- tabs ---------------- */
  function initTabs() {
    var tabs = Array.prototype.slice.call(document.querySelectorAll('.tab'));
    tabs.forEach(function (tab) {
      tab.addEventListener('click', function () {
        tabs.forEach(function (t) {
          var on = t === tab;
          t.setAttribute('aria-selected', on ? 'true' : 'false');
          var panel = $(t.getAttribute('aria-controls'));
          if (panel) panel.hidden = !on;
        });
      });
    });
  }

  /* ---------------- wiring ---------------- */
  function init() {
    var script = $('script');
    var debounce;
    script.addEventListener('input', function () {
      clearTimeout(debounce);
      debounce = setTimeout(render, 220);
    });

    $('model').addEventListener('change', function () {
      state.model = this.value;
      /* pause style follows the model unless the user picked one */
      var auto = VR.MODELS[state.model].pause === 'audio' ? 'audio' : 'break';
      $('pause-style').value = 'auto';
      $('pause-style').dataset.auto = auto;
      render();
    });

    $('wpm').addEventListener('input', function () {
      state.wpm = +this.value;
      $('wpm-out').textContent = this.value + ' wpm';
      render();
    });

    $('format').addEventListener('change', function () {
      state.format = this.value;
      var map = { short: 172, long: 150, podcast: 140 };
      var w = map[state.format] || 150;
      $('wpm').value = w;
      state.wpm = w;
      $('wpm-out').textContent = w + ' wpm';
      render();
    });

    $('pause-style').addEventListener('change', function () { renderFixed(state.result, state.text); });
    $('pause-density').addEventListener('change', function () { renderFixed(state.result, state.text); });

    $('sample-messy').addEventListener('click', function () {
      script.value = VR.SAMPLES.messy; render(); script.focus();
    });
    $('sample-clean').addEventListener('click', function () {
      script.value = VR.SAMPLES.clean; render(); script.focus();
    });
    $('clear-script').addEventListener('click', function () {
      script.value = ''; render(); script.focus();
    });

    $('copy-fixed').addEventListener('click', function () {
      if (!state.text.trim()) return toast('Nothing to copy yet');
      copy(correctedText().out, 'Corrected script copied');
    });
    $('download-fixed').addEventListener('click', function () {
      if (!state.text.trim()) return toast('Nothing to download yet');
      download('voiceready-script.txt', correctedText().out);
    });
    $('copy-issues').addEventListener('click', function () {
      if (!state.result || !state.result.issues.length) return toast('No issues to copy');
      var lines = ['VoiceReady — ' + state.result.issues.length + ' issues (score ' + state.result.score + '/100)', ''];
      state.result.issues.forEach(function (i, n) {
        lines.push((n + 1) + '. [' + (TYPE_LABEL[i.type] || i.type) + '] ' + i.found);
        lines.push('   ' + i.message);
        if (i.fix) lines.push('   → ' + i.fix);
      });
      copy(lines.join('\n'), 'Issue list copied');
    });
    $('copy-beats').addEventListener('click', function () {
      var rows = VR.beatSheet(state.text, { wpm: state.wpm });
      if (!rows.length) return toast('No script yet');
      copy(VR.beatMarkdown(rows), 'Beat sheet copied as Markdown');
    });
    $('download-beats').addEventListener('click', function () {
      var rows = VR.beatSheet(state.text, { wpm: state.wpm });
      if (!rows.length) return toast('No script yet');
      download('beat-sheet.csv', VR.beatCsv(rows), 'text/csv;charset=utf-8');
    });
    $('copy-captions').addEventListener('click', function () {
      var cards = VR.captions(state.text, { wpm: state.wpm });
      if (!cards.length) return toast('No script yet');
      copy(VR.captionsText(cards), 'Caption cards copied');
    });
    $('copy-pron-csv').addEventListener('click', function () {
      var rows = VR.pronunciation(state.text);
      if (!rows.length) return toast('No risky words found');
      copy(VR.pronCsv(rows), 'Pronunciation CSV copied');
    });
    $('copy-pron-pls').addEventListener('click', function () {
      var rows = VR.pronunciation(state.text);
      if (!rows.length) return toast('No risky words found');
      copy(VR.pronPls(rows), 'PLS dictionary copied');
    });

    /* keyboard shortcut: cmd/ctrl + enter re-scans immediately */
    document.addEventListener('keydown', function (e) {
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); render(); toast('Rescanned'); }
    });

    initTabs();
    script.value = VR.SAMPLES.messy;
    render();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
