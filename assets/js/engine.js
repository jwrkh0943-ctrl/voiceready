/* VoiceReady engine — TTS risk scan, script correction, pauses, beat sheet,
   captions and pronunciation list. Pure functions, no DOM, no network.
   Also loadable in Node for tests (module.exports when present). */
(function (root) {
  'use strict';

  /* ------------------------------------------------------------------ *
   * Plan data. Monthly list prices, checked November 2026.
   * Characters/credits: Text to Speech on the web app bills 1 credit per
   * character; via the API, Flash/Turbo bill 0.5 per character.
   * ------------------------------------------------------------------ */
  var PLANS = [
    { name: 'Free',    credits: 10000,   price: 0,   commercial: false, note: 'No commercial licence' },
    { name: 'Starter', credits: 30000,   price: 6,   commercial: true,  note: 'Commercial licence' },
    { name: 'Creator', credits: 121000,  price: 22,  commercial: true,  note: 'Commercial licence' },
    { name: 'Pro',     credits: 600000,  price: 99,  commercial: true,  note: 'Commercial licence' },
    { name: 'Scale',   credits: 1800000, price: 299, commercial: true,  note: '3 seats' }
  ];
  var PRICE_CHECKED = 'November 2026';

  var MODELS = {
    v4:    { id: 'eleven_v4',             label: 'Eleven v4',       pause: 'audio', normalization: 'good' },
    v3:    { id: 'eleven_v3',             label: 'Eleven v3',       pause: 'audio', normalization: 'good' },
    mv2:   { id: 'eleven_multilingual_v2', label: 'Multilingual v2', pause: 'break', normalization: 'best' },
    flash: { id: 'eleven_flash_v2_5',     label: 'Flash v2.5',      pause: 'break', normalization: 'weak' }
  };

  /* Text that should survive number normalisation untouched. */
  var PROTECT = [
    '4K', '8K', '1080p', '1440p', '4K', '5G', '4G', '3D', '2D', 'MP3', 'MP4', 'MP5',
    'H.264', 'H.265', 'GPT-4o', 'GPT-4', 'GPT-3', 'B2B', 'B2C', 'SaaS', 'iOS', 'iPadOS',
    'macOS', 'Windows', 'wifi', 'Wi-Fi'
  ];

  /* Brand names whose spoken form is not just the split words. */
  var BRAND_SAY = {
    'iPhone': 'eye phone', 'iPad': 'eye pad', 'iMac': 'eye mac', 'iOS': 'eye O S',
    'iPadOS': 'eye pad O S', 'macOS': 'mac O S', 'eBay': 'ee bay', 'YouTube': 'you tube',
    'OpenAI': 'open A I', 'ElevenLabs': 'eleven labs', 'ChatGPT': 'chat G P T',
    'TikTok': 'tick tock', 'LinkedIn': 'linked in', 'GitHub': 'git hub',
    'WhatsApp': 'whats app', 'PayPal': 'pay pal', 'Wi-Fi': 'why fye', 'WordPress': 'word press',
    'JavaScript': 'java script', 'DeepMind': 'deep mind', 'Midjourney': 'mid journey'
  };

  /* Acronyms we are confident should be read letter by letter. */
  var SPACED_ACRONYMS = {
    'AI': 'A I', 'API': 'A P I', 'ROI': 'R O I', 'SEO': 'S E O', 'CTA': 'C T A',
    'CEO': 'C E O', 'CFO': 'C F O', 'CMO': 'C M O', 'CTO': 'C T O', 'FAQ': 'F A Q',
    'TTS': 'T T S', 'STT': 'S T T', 'SSML': 'S S M L', 'CRM': 'C R M', 'KPI': 'K P I',
    'B2B': 'B to B', 'B2C': 'B to C', 'UGC': 'U G C', 'SOP': 'S O P', 'MVP': 'M V P',
    'CPC': 'C P C', 'CPM': 'C P M', 'RPM': 'R P M', 'USD': 'U S D', 'GBP': 'G B P',
    'EUR': 'E U R', 'HTML': 'H T M L', 'CSS': 'C S S', 'JSON': 'J S O N', 'SDK': 'S D K',
    'PDF': 'P D F', 'CSV': 'C S V', 'Q&A': 'Q and A', 'DIY': 'D I Y', 'ASAP': 'A S A P',
    'DM': 'D M', 'PM': 'P M', 'AM': 'A M', 'OK': 'okay', 'ID': 'I D', 'UI': 'U I', 'UX': 'U X'
  };

  var SAFE_ACRONYMS = {  // read fine as a word or as letters by every model
    'NASA': 1, 'NATO': 1, 'UNESCO': 1, 'COVID': 1, 'USA': 1, 'UK': 1, 'EU': 1, 'TV': 1,
    'FAQ': 1, 'OK': 1, 'AM': 1, 'PM': 1, 'CEO': 0
  };

  var ABBREV = {
    'e.g.': 'for example', 'i.e.': 'that is', 'etc.': 'and so on', 'vs.': 'versus',
    'approx.': 'approximately', 'w/': 'with', 'w/o': 'without', 'incl.': 'including',
    'dept.': 'department', 'est.': 'estimated', 'min.': 'minutes', 'hrs.': 'hours',
    'no.': 'number', 'b/c': 'because', 'tmrw': 'tomorrow', 'thx': 'thanks'
  };

  var UNIT_WORDS = {
    km: 'kilometers', kg: 'kilograms', lbs: 'pounds', lb: 'pounds', mi: 'miles',
    ft: 'feet', cm: 'centimeters', mm: 'millimeters', ms: 'milliseconds',
    gb: 'gigabytes', mb: 'megabytes', tb: 'terabytes', kb: 'kilobytes',
    ghz: 'gigahertz', mhz: 'megahertz', kwh: 'kilowatt hours', kw: 'kilowatts',
    oz: 'ounces', ml: 'milliliters', hrs: 'hours', hr: 'hours', sec: 'seconds',
    min: 'minutes', wk: 'weeks', mo: 'months', yr: 'years', yrs: 'years'
  };

  var NOUN_STOP = ['and', 'but', 'or', 'nor', 'in', 'on', 'of', 'to', 'for', 'per', 'a', 'an',
    'the', 'more', 'less', 'plus', 'from', 'with', 'than', 'as', 'at', 'by', 'over', 'under',
    'every', 'each', 'was', 'is', 'were', 'are', 'has', 'have', 'had', 'will', 'would', 'can',
    'could', 'should', 'may', 'might', 'which', 'that', 'this', 'it', 'we', 'you', 'they',
    'i', 'he', 'she', 'there', 'here', 'if', 'when', 'while', 'after', 'before', 'about',
    'into', 'onto', 'up', 'down', 'off', 'out', 'ago', 'later', 'today', 'now'];

  var CONTRAST = ['but', 'however', 'so', 'because', 'now', 'here', 'heres', "here's",
    'look', 'first', 'second', 'third', 'finally', 'and', 'that', "that's", 'thats',
    'why', 'still', 'yet', 'instead', 'meanwhile', 'then', 'next', 'also'];

  /* ------------------------------------------------------------------ *
   * Numbers
   * ------------------------------------------------------------------ */
  var ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight',
    'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen',
    'seventeen', 'eighteen', 'nineteen'];
  var TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy',
    'eighty', 'ninety'];
  var ORDINAL_ONES = ['zeroth', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth',
    'seventh', 'eighth', 'ninth', 'tenth', 'eleventh', 'twelfth', 'thirteenth',
    'fourteenth', 'fifteenth', 'sixteenth', 'seventeenth', 'eighteenth', 'nineteenth'];
  var ORDINAL_TENS = ['', '', 'twentieth', 'thirtieth', 'fortieth', 'fiftieth',
    'sixtieth', 'seventieth', 'eightieth', 'ninetieth'];

  function under100(n) {
    if (n < 20) return ONES[n];
    var t = Math.floor(n / 10), o = n % 10;
    return o ? TENS[t] + '-' + ONES[o] : TENS[t];
  }
  function under1000(n) {
    if (n < 100) return under100(n);
    var h = Math.floor(n / 100), r = n % 100;
    return ONES[h] + ' hundred' + (r ? ' ' + under100(r) : '');
  }
  function intWords(n) {
    n = Math.round(Math.abs(n));
    if (n < 1000) return under1000(n);
    var units = [[1e9, 'billion'], [1e6, 'million'], [1e3, 'thousand']];
    for (var i = 0; i < units.length; i++) {
      var v = units[i][0];
      if (n >= v) {
        var head = Math.floor(n / v), rest = n % v;
        var out = (head < 1000 ? under1000(head) : intWords(head)) + ' ' + units[i][1];
        return rest ? out + ' ' + intWords(rest) : out;
      }
    }
    return String(n);
  }
  function ordinalWords(n) {
    if (n < 20) return ORDINAL_ONES[n];
    if (n < 100) {
      var t = Math.floor(n / 10), o = n % 10;
      return o ? TENS[t] + '-' + ORDINAL_ONES[o] : ORDINAL_TENS[t];
    }
    var parts = intWords(n).split(' ');
    var last = parts.pop();
    var map = { one: 'first', two: 'second', three: 'third', five: 'fifth',
      eight: 'eighth', nine: 'ninth', twelve: 'twelfth' };
    if (map[last]) last = map[last];
    else if (/y$/.test(last)) last = last.replace(/y$/, 'ieth');
    else last = last + 'th';
    parts.push(last);
    return parts.join(' ');
  }
  function yearWords(n) {
    if (n === 2000) return 'two thousand';
    if (n >= 2000 && n < 2010) return 'two thousand ' + ONES[n % 100];
    if (n >= 1900 && n < 2000) return 'nineteen ' + (n % 100 === 0 ? 'hundred' : under100(n % 100));
    if (n >= 2010 && n < 2100) return 'twenty ' + under100(n % 100);
    return intWords(n);
  }
  function digitsWords(s) {
    return s.split('').map(function (d) { return ONES[+d]; }).join(' ');
  }
  function decimalWords(s) {
    var parts = String(s).split('.');
    return intWords(parseInt(parts[0], 10)) + ' point ' + digitsWords(parts[1]);
  }
  function num(s) { return parseFloat(String(s).replace(/,/g, '')); }
  function spokenNumber(s, opts) {
    s = String(s).trim();
    if (/^\d{1,3}(,\d{3})+$/.test(s)) return intWords(num(s));
    if (/^\d+\.\d+$/.test(s)) return decimalWords(s);
    if (/^\d{4}$/.test(s) && opts && opts.years !== false && +s >= 1900 && +s <= 2099) return yearWords(+s);
    if (/^\d{5,}$/.test(s)) return digitsWords(s);
    return intWords(num(s));
  }

  /* ------------------------------------------------------------------ *
   * Text helpers
   * ------------------------------------------------------------------ */
  function clean(t) {
    return String(t || '').replace(/[ \t\u00A0]+/g, ' ').replace(/ *\n */g, '\n').trim();
  }
  function countWords(t) {
    var c = clean(t).replace(/\n+/g, ' ');
    if (!c) return 0;
    var m = c.match(/[A-Za-z0-9\u00C0-\uFFFF'’\-]+/g);
    return m ? m.length : 0;
  }
  function paragraphs(t) {
    return clean(t).split(/\n\s*\n/).map(function (p) { return p.replace(/\n/g, ' ').trim(); })
      .filter(function (p) { return p.length > 0; });
  }
  function sentences(t) {
    var src = clean(t).replace(/\n+/g, ' ');
    if (!src) return [];
    /* A sentence ends where punctuation is followed by whitespace. Marking the
       boundary (instead of matching whole sentences) keeps the text before a
       version number like "v2.5" — a dot between digits is not a boundary. */
    var marked = src.replace(/([.!?]+["'”’)]*)(?=\s)/g, '$1\uE011');
    return marked.split('\uE011').map(function (s) { return s.trim(); }).filter(Boolean);
  }
  function fmtTime(sec) {
    sec = Math.max(0, Math.round(sec));
    var m = Math.floor(sec / 60), s = sec % 60;
    return m + ':' + (s < 10 ? '0' + s : s);
  }
  function fmtClock(sec) {
    var m = Math.floor(sec / 60), s = Math.round(sec % 60);
    if (s === 60) { m++; s = 0; }
    return m + 'm ' + (s < 10 ? '0' + s : s) + 's';
  }
  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }
  function titleCase(w) {
    return w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
  }
  function capitalize(s) {
    return s.replace(/(^\s*|[.!?]\s+)([a-z])/g, function (m, pre, ch) { return pre + ch.toUpperCase(); });
  }

  /* ------------------------------------------------------------------ *
   * Scan — find the things a TTS model gets wrong
   * ------------------------------------------------------------------ */
  function push(list, item) {
    if (list.length > 400) return;
    list.push(item);
  }

  function scan(text, opts) {
    opts = opts || {};
    var model = MODELS[opts.model] || MODELS.v4;
    var issues = [];
    var moneySpans = [];
    var t = String(text || '');
    var words = countWords(t);
    if (!t.trim()) return { issues: issues, counts: emptyCounts(), words: 0, model: model };

    /* 1 — currency */
    reEach(t, /\$\s?\d[\d,]*(?:\.\d+)?(?:\s?(?:thousand|million|billion|[kKmMbB])(?![A-Za-z]))?(?:\s?\/\s?(?:mo|month|yr|year|day|week|hr|hour))?/gi, function (m, at) {
      moneySpans.push({ s: at, e: at + m.length });
      var risky = model.id === 'eleven_flash_v2_5';
      push(issues, {
        type: 'numbers', severity: risky ? 'high' : 'medium', found: m.trim(), index: at,
        message: risky
          ? 'Documented Flash failure: Flash v2.5 reads some currency as "one thousand thousand dollars". Spell it out.'
          : 'Currency is normalised inconsistently across models. Write the spoken form so every model reads it the same.',
        fix: currencySpoken(m)
      });
    });

    /* 2 — percent, multipliers, ratios */
    reEach(t, /\b\d[\d,]*(?:\.\d+)?\s?%/g, function (m, at) {
      moneySpans.push({ s: at, e: at + m.length });
      push(issues, { type: 'numbers', severity: 'medium', found: m.trim(), index: at,
        message: 'A percent sign is read three different ways depending on the model and language. Write "percent".',
        fix: spokenNumber(m.replace(/[%\s]/g, '')) + ' percent' });
    });
    reEach(t, /\b\d+\s?[xX]\b(?![\w-])/g, function (m, at) {
      push(issues, { type: 'numbers', severity: 'low', found: m.trim(), index: at,
        message: 'A trailing "x" can be read as the letter instead of "times".',
        fix: spokenNumber(m.replace(/\s?[xX]$/, '')) + ' times' });
    });
    reEach(t, /\b24\s?\/\s?7\b/g, function (m, at) {
      moneySpans.push({ s: at, e: at + m.length });
      push(issues, { type: 'numbers', severity: 'high', found: m.trim(), index: at,
        message: 'Slashes are not spoken. "24/7" can come out as "twenty four slash seven".',
        fix: 'twenty-four seven' });
    });

    /* 3 — numbers with k/m/b and units */
    reEach(t, /\b\d[\d,]*(?:\.\d+)?\s?[kKmMbB]\b/g, function (m, at) {
      moneySpans.push({ s: at, e: at + m.length });
      push(issues, { type: 'numbers', severity: 'high', found: m.trim(), index: at,
        message: 'The letter is often read as a letter: "10k" becomes "ten kay". Expand it.',
        fix: expandSuffix(m) });
    });
    reEach(t, /\b\d[\d,]*(?:\.\d+)?\s?(?:km|kg|lbs?|mi|ft|cm|mm|ms|gb|mb|tb|kb|ghz|mhz|kwh|kw|oz|ml|hrs?|mins?|secs?|wks?|mo|yrs?)\b/gi, function (m, at) {
      push(issues, { type: 'numbers', severity: 'medium', found: m.trim(), index: at,
        message: 'Unit abbreviations are read letter by letter on some voices.',
        fix: unitSpoken(m) });
    });

    function inMoney(at) {
      return moneySpans.some(function (x) { return at >= x.s && at < x.e; });
    }

    /* 4 — ordinals, decimals, long digit strings, years */
    reEach(t, /\b\d+(?:st|nd|rd|th)\b/gi, function (m, at) {
      if (inMoney(at)) return;
      var n = parseInt(m, 10);
      push(issues, { type: 'numbers', severity: 'low', found: m.trim(), index: at,
        message: 'Ordinal suffixes are not always recognised.',
        fix: ordinalWords(n) });
    });
    reEach(t, /\b\d+\.\d+\b/g, function (m, at) {
      if (inMoney(at)) return;
      push(issues, { type: 'numbers', severity: 'medium', found: m.trim(), index: at,
        message: 'A decimal point is silent. Write "point" so the model does not say "dot".',
        fix: decimalWords(m) });
    });
    reEach(t, /\b\d{5,}\b/g, function (m, at) {
      if (inMoney(at)) return;
      push(issues, { type: 'numbers', severity: 'medium', found: m.trim(), index: at,
        message: 'Long digit strings are read as one giant number ("one hundred twenty-three thousand…") instead of digits.',
        fix: digitsWords(m) });
    });
    reEach(t, /\b(?:19|20)\d{2}\b/g, function (m, at) {
      if (inMoney(at)) return;
      push(issues, { type: 'numbers', severity: 'low', found: m.trim(), index: at,
        message: 'Some models read a year as a cardinal number ("two thousand twenty-six" is fine, "twenty twenty-six" is human). Check it by ear.',
        fix: yearWords(+m) });
    });
    reEach(t, /\b\d{1,3}(?:,\d{3})+\b/g, function (m, at) {
      if (inMoney(at)) return;
      push(issues, { type: 'numbers', severity: 'medium', found: m.trim(), index: at,
        message: 'Thousands separators are dropped or read as a pause. Spell the number.',
        fix: intWords(num(m)) });
    });

    /* 5 — acronyms */
    reEach(t, /\b[A-Z]{2,6}\b/g, function (m, at) {
      if (SAFE_ACRONYMS[m] === 1) return;
      /* A shouted ordinary word ("BEFORE") is not an acronym; the all-caps rule
         below turns it into normal case instead. */
      if (!SPACED_ACRONYMS[m] && m.length >= 4 && /[AEIOUY]/.test(m)) return;
      push(issues, { type: 'acronyms', severity: 'medium', found: m, index: at,
        message: 'Acronym: the model chooses letters or a word, and different voices choose differently. Decide now.',
        fix: SPACED_ACRONYMS[m] || null });
    });

    /* 6 — ALL CAPS emphasis */
    reEach(t, /\b[A-Z]{3,}\b/g, function (m, at) {
      if (SPACED_ACRONYMS[m] || SAFE_ACRONYMS[m]) return;
      if (/^[A-Z]{3,}$/.test(m) && issues.some(function (i) { return i.type === 'acronyms' && i.found === m; })) return;
      var mid = /[a-z0-9,;:]\s+$/.test(t.slice(0, at));
      push(issues, { type: 'acronyms', severity: 'low', found: m, index: at,
        message: 'All-caps words are read as acronyms ("VERY" can be spelled out). Use normal case for emphasis.',
        fix: mid ? m.toLowerCase() : titleCase(m) });
    });

    /* 7 — brand / camelCase names */
    reEach(t, /\b(?:[a-z]+[A-Z][A-Za-z0-9]*|[A-Z][a-z]+[A-Z][A-Za-z0-9]*)\b/g, function (m, at) {
      push(issues, { type: 'brands', severity: 'high', found: m, index: at,
        message: 'Camel-case brand name: the model has to guess where the words split. Add it to the pronunciation dictionary.',
        fix: splitCamel(m) });
    });

    /* 8 — abbreviations */
    Object.keys(ABBREV).forEach(function (k) {
      var re = new RegExp('(^|[^A-Za-z])' + k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![A-Za-z])', 'gi');
      reEach(t, re, function (m, at) {
        push(issues, { type: 'acronyms', severity: 'low', found: k, index: at,
          message: 'Abbreviation: text normalisation handles it inconsistently, and some models read the dots.',
          fix: ABBREV[k] });
      });
    });

    /* 9 — punctuation that is spoken or breaks the flow */
    reEach(t, /\([^)]{0,80}\)/g, function (m, at) {
      push(issues, { type: 'punctuation', severity: 'medium', found: m, index: at,
        message: 'Parentheses are not audible; the aside runs into the sentence without a pause. Use commas or a separate sentence.',
        fix: ', ' + m.replace(/^\(|\)$/g, '') + ',' });
    });
    reEach(t, /[A-Za-z0-9]\/[A-Za-z0-9]/g, function (m, at) {
      var after = t.slice(at + 1, at + 9);
      var tokenStart = at, tokenEnd = at + m.length;
      while (tokenStart > 0 && !/\s/.test(t.charAt(tokenStart - 1))) tokenStart--;
      while (tokenEnd < t.length && !/\s/.test(t.charAt(tokenEnd))) tokenEnd++;
      var token = t.slice(tokenStart, tokenEnd);
      if (/https?:\/\/|www\.|\.(?:com|net|org|io|co|ly|app|dev|ai)\b/i.test(token)) return; /* link or domain */
      if (/^\/\s?(?:mo|month|yr|year|day|week|hr|hour|k|m|b)\b/i.test(after)) return;      /* price per unit */
      if (m === '4/7' && /2$/.test(t.slice(Math.max(0, at - 1), at))) return;                /* 24/7 handled above */
      push(issues, { type: 'punctuation', severity: 'high', found: m, index: at,
        message: 'A slash is read "slash" or skipped. Write the word.',
        fix: m.replace('/', m.toLowerCase() === 'and/or' ? ' or ' : ' or ') });
    });
    reEach(t, /;/g, function (m, at) {
      push(issues, { type: 'punctuation', severity: 'medium', found: ';', index: at,
        message: 'A semicolon gives no pause and no sentence break. Use a period.',
        fix: '.' });
    });
    reEach(t, /\s[—–]\s/g, function (m, at) {
      push(issues, { type: 'punctuation', severity: 'low', found: m.trim(), index: at,
        message: 'A dash can add a short pause, or be read as "dash". A comma is more reliable.',
        fix: ', ' });
    });
    reEach(t, /…|\.\.\./g, function (m, at) {
      push(issues, { type: 'punctuation', severity: 'low', found: m, index: at,
        message: 'An ellipsis adds hesitation the voice may overplay. Use a period, or an explicit pause tag.',
        fix: '.' });
    });
    reEach(t, /[!?]{2,}/g, function (m, at) {
      push(issues, { type: 'punctuation', severity: 'low', found: m, index: at,
        message: 'Repeated punctuation can make the model shout or glitch.',
        fix: m.charAt(0) });
    });

    /* 10 — symbols, emoji, links */
    reEach(t, /https?:\/\/\S+|www\.\S+/gi, function (m, at) {
      push(issues, { type: 'symbols', severity: 'high', found: truncate(m, 44), index: at,
        message: 'A URL is read letter by letter for ten seconds. Say where it goes instead ("link in the description").',
        fix: '' });
    });
    reEach(t, /[@#][A-Za-z0-9_]{2,}/g, function (m, at) {
      push(issues, { type: 'symbols', severity: 'medium', found: m, index: at,
        message: '@ and # are either read out ("at", "hash") or dropped.',
        fix: m.slice(1) });
    });
    reEach(t, /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}\u{200D}]/gu, function (m, at) {
      push(issues, { type: 'symbols', severity: 'low', found: m, index: at,
        message: 'Emoji are dropped or described out loud, and they still count as characters.',
        fix: '' });
    });
    reEach(t, /&/g, function (m, at) {
      push(issues, { type: 'symbols', severity: 'low', found: '&', index: at,
        message: 'An ampersand may be skipped. Write "and".',
        fix: 'and' });
    });
    var nonLatin = {};
    reEach(t, /[\u3040-\u30FF\u4E00-\u9FFF\uAC00-\uD7AF\u0400-\u04FF]/g, function (m, at) {
      if (nonLatin[m]) return;
      nonLatin[m] = 1;
      var englishOnly = model.id === 'eleven_flash_v2_5';
      push(issues, { type: 'symbols', severity: englishOnly ? 'high' : 'medium', found: m, index: at,
        message: englishOnly
          ? 'Flash v2 / v2.5 are English-only. This character will be skipped or mangled — use a multilingual model.'
          : 'Non-Latin characters are read only on multilingual models, and accents can drift. Check this line by ear.',
        fix: null });
    });

    /* 11 — sentence length */
    sentences(t).forEach(function (s) {
      var w = countWords(s);
      if (w > 25) {
        push(issues, { type: 'sentences', severity: w > 40 ? 'high' : 'medium', found: truncate(s, 68), index: t.indexOf(s.slice(0, 24)),
          message: w + ' words in one sentence. TTS flattens long sentences: no breath, no emphasis, and the listener loses the thread.',
          fix: null, extra: w });
      }
    });

    /* 12 — structure */
    paragraphs(t).forEach(function (p, i) {
      var w = countWords(p);
      if (w > 90) {
        push(issues, { type: 'sentences', severity: 'low', found: 'Paragraph ' + (i + 1) + ' — ' + w + ' words', index: 0,
          message: 'One paragraph this long is hard to block for video and one long generation is more likely to drift. Break it at a sentence boundary.',
          fix: null });
      }
    });
    if (paragraphs(t).length === 1 && words > 140) {
      push(issues, { type: 'sentences', severity: 'low', found: 'No paragraph breaks', index: 0,
        message: 'Paragraphs are what the beat sheet and the pauses are built from. Add a blank line every 2–4 sentences.',
        fix: null });
    }

    /* de-duplicate identical finds at the same index */
    var seen = {}, unique = [];
    issues.forEach(function (i) {
      var k = i.type + '|' + i.found + '|' + i.index;
      if (seen[k]) return;
      seen[k] = 1;
      unique.push(i);
    });
    unique.sort(function (a, b) { return a.index - b.index; });

    return { issues: unique, counts: countByType(unique), words: words, model: model };
  }

  function emptyCounts() {
    return { numbers: 0, acronyms: 0, brands: 0, sentences: 0, punctuation: 0, symbols: 0 };
  }
  function countByType(list) {
    var c = emptyCounts();
    list.forEach(function (i) { if (c[i.type] !== undefined) c[i.type]++; });
    return c;
  }
  function truncate(s, n) { s = String(s); return s.length > n ? s.slice(0, n - 1) + '…' : s; }
  function reEach(text, re, fn) {
    var m, guard = 0;
    re.lastIndex = 0;
    while ((m = re.exec(text)) !== null && guard++ < 500) {
      fn(m[0], m.index, m);
      if (m[0].length === 0) re.lastIndex++;
    }
  }

  /* ------------------------------------------------------------------ *
   * Score
   * ------------------------------------------------------------------ */
  var WEIGHT = { high: 5, medium: 3, low: 1.2 };

  function score(issues, words) {
    var penalty = 0, high = 0;
    issues.forEach(function (i) {
      penalty += WEIGHT[i.severity] || 2;
      if (i.severity === 'high') high++;
    });
    if (!issues.length) return 100;
    /* Density (per word) plus a floor for absolute damage: one bad price in a
       40-word script should not hide behind a long word count. */
    var baseline = Math.max(80, words);
    var deduction = (penalty * 120) / baseline + high * 2;
    return Math.max(3, Math.min(99, Math.round(100 - deduction)));
  }
  function grade(s) {
    if (s >= 92) return { title: 'Record-ready', note: 'Nothing here should surprise the voice model. Generate it.' };
    if (s >= 80) return { title: 'Mostly clean', note: 'A couple of small fixes and this is safe to generate.' };
    if (s >= 62) return { title: 'Robotic in places', note: 'The high-risk items are what make a voice sound like a machine.' };
    if (s >= 40) return { title: 'Needs a pass', note: 'Enough risk here that listeners will notice the voice before the content.' };
    return { title: 'Rewrite the risky parts', note: 'This script fights the model. Fix the numbers, names and long sentences before generating.' };
  }

  /* ------------------------------------------------------------------ *
   * Corrections
   * ------------------------------------------------------------------ */
  function currencySpoken(raw) {
    var m = raw.match(/^\$\s?([\d,]*\.?\d+)(?:\s?([kKmMbB])(?![A-Za-z]))?(?:\s?\/\s?(mo|month|yr|year|day|week|hr|hour))?$/);
    if (!m) return null;
    var n = num(m[1]), mult = 1;
    if (m[2]) mult = ({ k: 1e3, m: 1e6, b: 1e9 })[m[2].toLowerCase()];
    n = n * mult;
    var unit = n === 1 ? 'dollar' : 'dollars';
    var per = m[3] ? ' a ' + ({ mo: 'month', month: 'month', yr: 'year', year: 'year',
      day: 'day', week: 'week', hr: 'hour', hour: 'hour' })[m[3]] : '';
    var spoken = (n % 1 === 0) ? intWords(n) : decimalWords(String(n));
    return spoken + ' ' + unit + per;
  }
  function expandSuffix(raw) {
    var m = raw.match(/^([\d,]*\.?\d+)\s?([kKmMbB])$/);
    if (!m) return raw;
    var mult = ({ k: 1e3, m: 1e6, b: 1e9 })[m[2].toLowerCase()];
    var n = num(m[1]) * mult;
    return n % 1 === 0 ? intWords(n) : decimalWords(String(n));
  }
  function unitSpoken(raw) {
    var m = raw.match(/^([\d,]*\.?\d+)\s?([A-Za-z]+)$/);
    if (!m) return raw;
    var u = UNIT_WORDS[m[2].toLowerCase()];
    if (!u) return raw;
    var n = num(m[1]);
    var spoken = (n % 1 === 0) ? intWords(n) : decimalWords(String(n));
    return spoken + ' ' + u;
  }
  function splitCamel(w) {
    if (BRAND_SAY[w]) return BRAND_SAY[w];
    var parts = w.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2');
    return parts;
  }

  function correct(text, opts) {
    opts = opts || {};
    var model = MODELS[opts.model] || MODELS.v4;
    var out = String(text || '');
    var changes = [];
    function note(from, to) { changes.push({ from: from, to: to }); }

    /* Protect tokens we must not touch. Markers use private-use letters only,
       so the number and capital-letter passes cannot rewrite them. */
    var stash = {};
    PROTECT.forEach(function (tok, i) {
      var key = String.fromCharCode(65 + (i % 26));
      var re = new RegExp('(^|[^A-Za-z0-9])(' + tok.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')(?![A-Za-z0-9])', 'g');
      out = out.replace(re, function (m, pre, hit) {
        stash[key] = hit;
        return pre + '\uE000' + key + '\uE001';
      });
    });

    /* links and handles */
    out = out.replace(/https?:\/\/\S+|www\.\S+/gi, function (m) { note(m, ''); return ''; });
    /* a removed link often leaves "…, link:" dangling at the end of a line */
    out = out.replace(/[ \t]*(?:[—–,-][ \t]*)?\blink:[ \t]*(?=$|\n)/gi, '.');
    out = out.replace(/[@#]([A-Za-z0-9_]{2,})/g, function (m, w) { note(m, w); return w; });
    /* emoji */
    out = out.replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}\u{200D}]/gu, function (m) { note(m, ''); return ''; });

    /* abbreviations */
    Object.keys(ABBREV).forEach(function (k) {
      var re = new RegExp('(^|[^A-Za-z])(' + k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')(?![A-Za-z])', 'gi');
      out = out.replace(re, function (m, pre) { note(k, ABBREV[k]); return pre + ABBREV[k]; });
    });

    /* version numbers: "v2.5" -> "version two point five" */
    out = out.replace(/\bv(\d+(?:\.\d+)?)\b/gi, function (m, n) {
      var say = 'version ' + spokenNumber(n, { years: false });
      note(m, say);
      return say;
    });

    /* currency with a spelled multiplier: "$6 million" */
    out = out.replace(/\$\s?([\d,]*\.?\d+)\s?(thousand|million|billion)\b(?:\s?\/\s?(mo|month|yr|year|day|week|hr|hour))?/gi, function (m, n, mult, per, offset, whole) {
      var v = num(n);
      var spoken = (v % 1 === 0) ? intWords(v) : decimalWords(String(v));
      var singular = (v === 1 && mult.toLowerCase() !== 'million');
      if (!per) {
        /* "$6 million mistake" -> "six million dollar mistake" */
        var next = (whole || '').slice(offset + m.length).replace(/^\s+/, '').split(/\s+/)[0] || '';
        var nounPath = /^[A-Za-z]/.test(next) && NOUN_STOP.indexOf(next.toLowerCase().replace(/[^a-z']/g, '')) === -1;
        if (nounPath) singular = true;
      }
      var tail = ' ' + mult.toLowerCase() + (singular ? ' dollar' : ' dollars');
      var period = per ? ' a ' + ({ mo: 'month', month: 'month', yr: 'year', year: 'year', day: 'day', week: 'week', hr: 'hour', hour: 'hour' })[per] : '';
      var say = spoken + tail + period;
      note(m, say);
      return say;
    });

    /* currency */
    out = out.replace(/\$\s?([\d,]*\.?\d+)(?:\s?([kKmMbB])(?![A-Za-z]))?(?:\s?\/\s?(mo|month|yr|year|day|week|hr|hour))?/g, function (m) {
      var s = currencySpoken(m);
      if (!s) return m;
      note(m, s); return s;
    });
    out = out.replace(/£\s?([\d,]*\.?\d+)(?:\s?([kKmMbB])(?![A-Za-z]))?/g, function (m, n, suf) {
      var mul = suf ? ({ k: 1e3, m: 1e6, b: 1e9 })[suf.toLowerCase()] : 1;
      var v = num(n) * mul;
      var s = (v % 1 === 0 ? intWords(v) : decimalWords(String(v))) + (v === 1 ? ' pound' : ' pounds');
      note(m, s); return s;
    });
    out = out.replace(/€\s?([\d,]*\.?\d+)(?:\s?([kKmMbB])(?![A-Za-z]))?/g, function (m, n, suf) {
      var mul = suf ? ({ k: 1e3, m: 1e6, b: 1e9 })[suf.toLowerCase()] : 1;
      var v = num(n) * mul;
      var s = (v % 1 === 0 ? intWords(v) : decimalWords(String(v))) + (v === 1 ? ' euro' : ' euros');
      note(m, s); return s;
    });

    /* percentages, multipliers, 24/7 */
    out = out.replace(/\b(\d[\d,]*(?:\.\d+)?)\s?%/g, function (m, n) {
      var s = spokenNumber(n) + ' percent'; note(m, s); return s;
    });
    out = out.replace(/\b(\d+)\s?[xX]\b(?![\w-])/g, function (m, n) {
      var s = intWords(+n) + ' times'; note(m, s); return s;
    });
    out = out.replace(/\b24\s?\/\s?7\b/g, function (m) { note(m, 'twenty-four seven'); return 'twenty-four seven'; });

    /* k/m/b suffixes */
    out = out.replace(/\b(\d[\d,]*(?:\.\d+)?)\s?([kKmMbB])\b/g, function (m) {
      var s = expandSuffix(m.replace(/\s/g, '')); note(m, s); return s;
    });
    /* units */
    out = out.replace(/\b(\d[\d,]*(?:\.\d+)?)\s?(km|kg|lbs?|mi|ft|cm|mm|ms|gb|mb|tb|kb|ghz|mhz|kwh|kw|oz|ml|hrs?|mins?|secs?|wks?|mo|yrs?)\b/gi, function (m) {
      var s = unitSpoken(m); if (s === m) return m; note(m, s); return s;
    });

    /* ordinals */
    out = out.replace(/\b(\d+)(st|nd|rd|th)\b/gi, function (m, n) {
      var s = ordinalWords(+n); note(m, s); return s;
    });
    /* long digit strings before decimals/years */
    out = out.replace(/\b\d{5,}\b/g, function (m) {
      var s = digitsWords(m); note(m, s); return s;
    });
    /* decimals */
    out = out.replace(/\b(\d+)\.(\d+)\b/g, function (m) {
      var s = decimalWords(m); note(m, s); return s;
    });
    /* years */
    out = out.replace(/\b(19|20)(\d{2})\b/g, function (m) {
      var s = yearWords(+m); note(m, s); return s;
    });
    /* grouped numbers then plain integers */
    out = out.replace(/\b\d{1,3}(?:,\d{3})+\b/g, function (m) {
      var s = intWords(num(m)); note(m, s); return s;
    });
    out = out.replace(/\b\d+\b/g, function (m, offset, whole) {
      var prev = whole.charAt(offset - 1);
      if (prev === '.' || prev === '/' || prev === ':' || prev === '#') return m;
      if (m.length > 1 && /^0/.test(m)) return m;
      var s = intWords(+m); note(m, s); return s;
    });

    /* punctuation */
    out = out.replace(/\(([^)]{1,120})\)/g, function (m, inner) {
      var s = ', ' + inner.trim().replace(/[,.]$/, '') + ','; note(m, s); return s;
    });
    out = out.replace(/([A-Za-z0-9])\/([A-Za-z0-9])/g, function (m, a, b) { note(m, a + ' or ' + b); return a + ' or ' + b; });
    out = out.replace(/;/g, function (m) { note(m, '.'); return '.'; });
    out = out.replace(/\s?[—–]\s?/g, function (m) { note(m, ', '); return ', '; });
    out = out.replace(/…|\.\.\./g, function (m) { note(m, '.'); return '.'; });
    out = out.replace(/([!?])\1+/g, function (m, c) { note(m, c); return c; });
    out = out.replace(/&/g, function (m) { note(m, 'and'); return 'and'; });

    /* acronyms and all-caps emphasis */
    out = out.replace(/\b[A-Z]{2,6}\b/g, function (m) {
      if (SPACED_ACRONYMS[m]) { note(m, SPACED_ACRONYMS[m]); return SPACED_ACRONYMS[m]; }
      return m;
    });
    out = out.replace(/\b[A-Z]{3,}\b/g, function (m, offset, whole) {
      if (SPACED_ACRONYMS[m] || SAFE_ACRONYMS[m]) return m;
      var midSentence = /[a-z0-9,;:]\s+$/.test(whole.slice(0, offset));
      var s = midSentence ? m.toLowerCase() : titleCase(m);
      note(m, s); return s;
    });

    /* restore protected tokens */
    out = out.replace(/\uE000([A-Z])\uE001/g, function (m, ch) { return stash[ch] || m; });

    /* tidy: fix comma runs, spacing, recase sentence starts */
    out = out.replace(/,\s*,+/g, ',').replace(/\s+,/g, ',');
    out = out.replace(/,\./g, '.').replace(/\.\s*\./g, '.');
    out = out.replace(/[ \t]{2,}/g, ' ');
    out = out.replace(/ *\n */g, '\n');
    out = out.replace(/\n{3,}/g, '\n\n');
    out = capitalize(out.trim());

    return { text: out, changes: changes };
  }

  /* ------------------------------------------------------------------ *
   * Pauses
   * ------------------------------------------------------------------ */
  function startsWithContrast(sentence) {
    var first = sentence.replace(/^["“'(\s]+/, '').split(/\s+/)[0] || '';
    first = first.toLowerCase().replace(/[^a-z']/g, '');
    return CONTRAST.indexOf(first) !== -1;
  }

  function pauseToken(style, length) {
    if (style === 'audio') return length === 'long' ? '[long pause]' : length === 'short' ? '[short pause]' : '[pause]';
    if (style === 'break') return '<break time="' + (length === 'long' ? '0.9' : length === 'short' ? '0.3' : '0.5') + 's" />';
    if (style === 'punctuation') return length === 'long' ? '\n\n' : ' — ';
    return '';
  }

  /* Insert pause markers into an already-corrected script. */
  function addPauses(text, opts) {
    opts = opts || {};
    var model = MODELS[opts.model] || MODELS.v4;
    var style = opts.style && opts.style !== 'auto' ? opts.style : (model.pause === 'audio' ? 'audio' : 'break');
    var density = opts.density || 'medium';
    if (style === 'none') return clean(text);

    var paras = paragraphs(text);
    var sep = ' ';
    var out = paras.map(function (p) {
      if (density === 'light' || style === 'punctuation') {
        return p;
      }
      var list = sentences(p);
      return list.map(function (s, i) {
        if (i === 0) return s;
        return (startsWithContrast(s) ? pauseToken(style, 'pause') + sep : sep) + s;
      }).join('');
    }).join(style === 'punctuation' ? '\n\n' : (density === 'off' ? '\n\n' : ' ' + pauseToken(style, 'long') + '\n\n'));

    if (style === 'punctuation' && density !== 'light') {
      out = out.replace(/\.\s*\n\n/g, '.\n\n');
    }
    return out;
  }

  /* ------------------------------------------------------------------ *
   * Length, credits, plan
   * ------------------------------------------------------------------ */
  function stats(text, opts) {
    opts = opts || {};
    var wpm = Math.max(80, Math.min(240, opts.wpm || 150));
    var t = clean(text);
    var words = countWords(t);
    var chars = t.replace(/\n+/g, ' ').length;
    var seconds = words / wpm * 60;
    var credits = chars; // web app: 1 credit per character, all models
    return {
      words: words, chars: chars, seconds: seconds, credits: credits, wpm: wpm,
      runtime: fmtTime(seconds), runtimeLong: fmtClock(seconds),
      sentences: sentences(t).length, paragraphs: paragraphs(t).length
    };
  }

  function planFit(credits) {
    for (var i = 0; i < PLANS.length; i++) {
      if (PLANS[i].credits >= credits) {
        var p = PLANS[i];
        var pct = Math.round((credits / p.credits) * 1000) / 10;
        var videos = Math.floor(p.credits / Math.max(1, credits));
        return {
          plan: p, pct: pct, videos: videos, over: false,
          perVideo: p.price === 0 ? 0 : p.price / Math.max(1, videos)
        };
      }
    }
    return { plan: null, pct: 100, videos: 0, over: true, perVideo: 0 };
  }

  /* ------------------------------------------------------------------ *
   * Beat sheet
   * ------------------------------------------------------------------ */
  function beatSheet(text, opts) {
    opts = opts || {};
    var wpm = Math.max(80, Math.min(240, opts.wpm || 150));
    var rows = [], t = 0;
    paragraphs(text).forEach(function (p, i) {
      var w = countWords(p);
      var dur = w / wpm * 60;
      rows.push({
        index: i + 1, start: fmtTime(t), startSec: t, length: fmtTime(dur), seconds: dur,
        words: w, changes: Math.max(1, Math.ceil(dur / 4)),
        opening: p.split(/\s+/).slice(0, 8).join(' ') + (w > 8 ? '…' : '')
      });
      t += dur;
    });
    return rows;
  }

  function beatMarkdown(rows) {
    var out = '| # | Start | Length | Words | Visual changes | Opening words |\n|---|---|---|---|---|---|\n';
    rows.forEach(function (r) {
      out += '| ' + r.index + ' | ' + r.start + ' | ' + r.length + ' | ' + r.words + ' | ' +
        r.changes + ' | ' + r.opening.replace(/\|/g, '/') + ' |\n';
    });
    return out;
  }
  function beatCsv(rows) {
    var lines = ['index,start,length,words,visual_changes,opening_words'];
    rows.forEach(function (r) {
      lines.push([r.index, r.start, r.length, r.words, r.changes,
        '"' + r.opening.replace(/"/g, "'") + '"'].join(','));
    });
    return lines.join('\n');
  }

  /* ------------------------------------------------------------------ *
   * Caption cards
   * ------------------------------------------------------------------ */
  function wrap(sentence, maxChars) {
    var words = sentence.split(/\s+/), lines = [], line = '';
    words.forEach(function (w) {
      if (!line) line = w;
      else if ((line + ' ' + w).length <= maxChars) line += ' ' + w;
      else { lines.push(line); line = w; }
    });
    if (line) lines.push(line);
    return lines;
  }
  function captions(text, opts) {
    opts = opts || {};
    var maxChars = opts.maxChars || 18, maxLines = opts.maxLines || 2;
    var wpm = Math.max(80, Math.min(240, opts.wpm || 150));
    var cards = [];
    sentences(text).forEach(function (s) {
      /* break one long sentence into readable caption chunks */
      var chunks = [], buf = [];
      wrap(s, maxChars).forEach(function (line) {
        buf.push(line);
        if (buf.length === maxLines) { chunks.push(buf.join('\n')); buf = []; }
      });
      if (buf.length) chunks.push(buf.join('\n'));
      chunks.forEach(function (c) {
        var w = countWords(c);
        cards.push({ text: c, seconds: w / wpm * 60, words: w });
      });
    });
    return cards;
  }
  function captionsText(cards) {
    return cards.map(function (c, i) {
      return (i + 1) + '. ' + c.text.replace(/\n/g, ' / ') + '  (' + c.seconds.toFixed(1) + 's)';
    }).join('\n');
  }

  /* ------------------------------------------------------------------ *
   * Pronunciation list
   * ------------------------------------------------------------------ */
  function pronunciation(text) {
    var rows = [], seen = {};
    reEach(String(text || ''), /\b[A-Z]{2,6}\b/g, function (m) {
      if (seen[m] || SAFE_ACRONYMS[m] === 1) return;
      if (!SPACED_ACRONYMS[m] && m.length >= 4 && /[AEIOUY]/.test(m)) return; /* ordinary shouted word */
      seen[m] = 1;
      rows.push({ word: m, why: SPACED_ACRONYMS[m] ? 'Acronym — read as letters' : 'Acronym — decide letters or word',
        say: (SPACED_ACRONYMS[m] || m.split('').join(' ')), kind: 'acronym' });
    });
    reEach(String(text || ''), /\b(?:[a-z]+[A-Z][A-Za-z0-9]*|[A-Z][a-z]+[A-Z][A-Za-z0-9]*)\b/g, function (m) {
      if (seen[m]) return;
      seen[m] = 1;
      rows.push({ word: m, why: 'Brand / camel-case name', say: splitCamel(m), kind: 'brand' });
    });
    reEach(String(text || ''), /\b([A-Z][a-z]{2,})(?=\s|,|\.)/g, function (m) {
      if (seen[m]) return;
      return; /* ordinary capitalised words are not pronunciation risks */
    });
    return rows;
  }
  function pronCsv(rows) {
    var lines = ['word,why,say_it_like,tag'];
    rows.forEach(function (r) {
      lines.push(['"' + r.word + '"', '"' + r.why + '"', '"' + r.say + '"', r.kind].join(','));
    });
    return lines.join('\n');
  }
  function pronPls(rows) {
    var body = rows.map(function (r) {
      return '  <lexeme>\n    <grapheme>' + esc(r.word) + '</grapheme>\n    <alias>' + esc(r.say) + '</alias>\n  </lexeme>';
    }).join('\n');
    return '<?xml version="1.0" encoding="UTF-8"?>\n' +
      '<lexicon version="1.0" xmlns="http://www.w3.org/2005/01/pronunciation-lexicon"\n' +
      '  xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"\n' +
      '  xsi:schemaLocation="http://www.w3.org/2005/01/pronunciation-lexicon http://www.w3.org/TR/2007/CR-pronunciation-lexicon-20071212/pls.xsd"\n' +
      '  alphabet="cmu-arpabet" xml:lang="en-US">\n' + body + '\n</lexicon>\n';
  }

  /* ------------------------------------------------------------------ *
   * Analyze: everything the UI needs in one call
   * ------------------------------------------------------------------ */
  function analyze(text, opts) {
    opts = opts || {};
    var s = scan(text, opts);
    var st = stats(text, opts);
    var sc = score(s.issues, st.words);
    var fit = planFit(st.credits);
    var high = s.issues.filter(function (i) { return i.severity === 'high'; }).length;
    return {
      issues: s.issues, counts: s.counts, words: st.words, chars: st.chars,
      seconds: st.seconds, credits: st.credits, runtime: st.runtime,
      sentences: st.sentences, paragraphs: st.paragraphs,
      score: sc, grade: grade(sc), plan: fit, high: high, model: s.model
    };
  }

  var SAMPLES = {
    messy: 'Most creators blame the algorithm when their faceless channel stalls. But that\'s rarely the reason. ' +
      'In 2024, we tested 1,200 shorts across 3 channels, and the ones with AI voiceovers lost 38% of viewers in the first 8 seconds. ' +
      'Here\'s why: ElevenLabs v2 reads "$1,200/mo" as twelve hundred dollars per month only sometimes — on Flash v2.5 it says "one thousand thousand dollars" (yes, really). ' +
      'So we built an SOP: 24/7 scripts go through an API check, the ROI math gets spelled out, and every brand like iPhone or OpenAI gets a pronunciation dictionary entry. ' +
      'It works! But only if you check the script BEFORE you hit generate. 😅 ' +
      'Want the 45-prompt system we use? It covers hooks, CTA\'s, and the 3-step beat sheet — link: https://example.com/kit',
    clean: 'Most creators blame the algorithm when their channel stalls. It is almost never the algorithm. ' +
      'The video simply sounds like a placeholder.\n\n' +
      'Here is the test I run before any script goes to the voice tool. Read the first line out loud. ' +
      'If it could belong to any other channel, rewrite it.\n\n' +
      'The fix is not more editing. It is one decision: the thing you believe about this topic that most videos ignore. ' +
      'Say that first, and the rest of the script has somewhere to stand.'
  };

  var api = {
    PLANS: PLANS, MODELS: MODELS, PRICE_CHECKED: PRICE_CHECKED, SAMPLES: SAMPLES,
    analyze: analyze, scan: scan, correct: correct, addPauses: addPauses, stats: stats,
    planFit: planFit, beatSheet: beatSheet, beatMarkdown: beatMarkdown, beatCsv: beatCsv,
    captions: captions, captionsText: captionsText, pronunciation: pronunciation,
    pronCsv: pronCsv, pronPls: pronPls, countWords: countWords, sentences: sentences,
    paragraphs: paragraphs, fmtTime: fmtTime, grade: grade, esc: esc,
    intWords: intWords, yearWords: yearWords, spokenNumber: spokenNumber
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.VR = api;
})(typeof window !== 'undefined' ? window : globalThis);
