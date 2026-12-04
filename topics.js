// Topics page — per-chapter circle (ALEKS-style): slice = set (topic group),
// dark = mastered topics, light = learning, pale = ready.
// Interaction: moving around the circle lights the slice under the pointer and
// the center shows that slice's % in its color; only the active slice's topics
// are shown (in the panel under the circle). Tap/click locks a slice open.
// Topic status comes from the latest finished attempt per exam file (examHistory).
(function () {
  var PALETTE = ['#2563eb', '#0891b2', '#059669', '#65a30d', '#d97706', '#dc2626', '#7c3aed', '#db2777', '#0d9488', '#475569', '#9333ea'];
  var STATUS = {
    'Mastered': '#15803d',
    'Learning': '#f59e0b',
    'Ready to Learn': '#2563eb'
  };
  var hist = {};
  try { hist = JSON.parse(localStorage.getItem('examHistory') || '{}'); } catch (e) { hist = {}; }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }
  function tint(hex, f) { // mix hex color with white; f = fraction of white
    var n = parseInt(hex.slice(1), 16);
    var r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    r = Math.round(r + (255 - r) * f); g = Math.round(g + (255 - g) * f); b = Math.round(b + (255 - b) * f);
    return 'rgb(' + r + ',' + g + ',' + b + ')';
  }
  function shortTitle(e) {
    var t = e.title || e.file;
    var pre = (e.category || '') + ' \u2014 ';
    if (t.indexOf(pre) === 0) t = t.slice(pre.length);
    var pre2 = 'Chapter ' + e.chapter + ', ';
    if (t.indexOf(pre2) === 0) t = t.slice(pre2.length);
    return t;
  }
  function wedge(cx, cy, r, a0, a1) {
    if (a1 - a0 >= Math.PI * 2) a1 = a0 + Math.PI * 2 - 0.0001;
    var x0 = cx + r * Math.cos(a0), y0 = cy + r * Math.sin(a0);
    var x1 = cx + r * Math.cos(a1), y1 = cy + r * Math.sin(a1);
    var large = (a1 - a0) > Math.PI ? 1 : 0;
    return 'M' + cx + ' ' + cy + ' L' + x0.toFixed(1) + ' ' + y0.toFixed(1) + ' A' + r + ' ' + r + ' 0 ' + large + ' 1 ' + x1.toFixed(1) + ' ' + y1.toFixed(1) + ' Z';
  }

  var params = new URLSearchParams(location.search);
  var chParam = params.get('ch');

  fetch('index.json', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (idx) {
    var allNremt = (idx.exams || []).filter(function (e) { return e.category === 'Firefighter'; });
    var entries = allNremt.filter(function (e) { return !/macro/.test(e.file); });
    var chapters = [];
    entries.forEach(function (e) { if (chapters.indexOf(e.chapter) === -1) chapters.push(e.chapter); });
    if (chapters.every(function (c) { return /^\d+$/.test(String(c)); })) chapters.sort(function (a, b) { return a - b; });
    if (!chParam) return renderCards(entries, chapters);
    var macro = allNremt.filter(function (e) { return /macro/.test(e.file) && String(e.chapter) === String(chParam); })[0] || null;
    renderChapter(entries.filter(function (e) { return String(e.chapter) === String(chParam); }), chParam, macro);
  }).catch(function () {
    document.getElementById('tp-chapters').textContent = 'Could not load the exam list.';
  });

  function renderCards(entries, chapters) {
    var box = document.getElementById('tp-chapters');
    chapters.forEach(function (ch) {
      var es = entries.filter(function (e) { return e.chapter === ch; });
      var a = document.createElement('a');
      a.className = 'nav-card tp-card';
      a.href = 'topics.html?ch=' + encodeURIComponent(ch);
      var label = /^\d+$/.test(String(ch)) ? 'Chapter ' + ch : String(ch);
      a.innerHTML = esc(label) + '<small>loading\u2026</small>';
      box.appendChild(a);
      // FIREFIGHTER FORK: counts come from the data files themselves —
      // sets = distinct topics across the section's pies.
      Promise.all(es.map(function (e) {
        return fetch(e.file, { cache: 'no-store' }).then(function (r) { return r.json(); }).catch(function () { return null; });
      })).then(function (datas) {
        var topics = {}, questions = 0;
        datas.forEach(function (d) {
          ((d && d.questions) || []).forEach(function (q) { questions++; if (q.topic) topics[q.topic] = true; });
        });
        a.innerHTML = esc(label) + '<small>' + Object.keys(topics).length + ' sets \u00B7 ' + questions + ' questions</small>';
      });
    });
  }

  function statusFor(file, questions) {
    // Evidence per topic, newest wins, from two sources:
    //  - the latest full-set attempt: hist[file]
    //  - the latest topic run:        hist[file + '#topic:' + name]
    var byTopicQ = {};
    questions.forEach(function (q) {
      if (!q.topic) return;
      (byTopicQ[q.topic] || (byTopicQ[q.topic] = [])).push(q);
    });
    var out = {};
    function consider(topic, attempt, runQuestions) {
      if (!attempt) return;
      var missed = {};
      (attempt.missed || []).forEach(function (m) { missed[m.question] = true; });
      var flagged = {};
      (attempt.flagged || []).forEach(function (m) { flagged[m.question] = true; });
      var n = 0, correct = 0, fl = 0;
      runQuestions.forEach(function (q) {
        n++;
        if (!missed[q.question]) correct++;
        if (flagged[q.question]) fl++;
      });
      if (!n) return;
      var ts = Date.parse(attempt.ts || '') || 0;
      if (!out[topic] || ts >= out[topic].ts) {
        out[topic] = { n: n, correct: correct, flagged: fl, ts: ts };
      }
    }
    var setAttempts = hist[file] || [];
    var latestSet = setAttempts.length ? setAttempts[0] : null;
    Object.keys(byTopicQ).forEach(function (topic) {
      consider(topic, latestSet, byTopicQ[topic]);
      var key = file + '#topic:' + topic;
      var tAttempts = hist[key] || [];
      var latestTopic = tAttempts.length ? tAttempts[0] : null;
      consider(topic, latestTopic, byTopicQ[topic]);
    });
    return out;
  }

  function renderChapter(es, ch, macro) {
    document.getElementById('tp-title').textContent = (/^\d+$/.test(String(ch)) ? 'Chapter ' + ch : String(ch)) + ' \u2014 Topics';
    document.getElementById('tp-note').textContent = 'Status from your latest attempt on each topic \u2014 a topic run or a full set run, whichever is newer. Mastered = 80%+ correct. The % is your mastered share.';
    document.getElementById('tp-main').hidden = false;
    if (macro) {
      var mb = document.createElement('p');
      mb.innerHTML = '<a class="tp-practice" href="exam.html?exam=' + encodeURIComponent(macro.file) + '">Chapter ' + ch + ' macro exam \u2014 all questions</a>';
      document.getElementById('tp-main').insertBefore(mb, document.getElementById('tp-main').children[1]);
    }
    Promise.all(es.map(function (e) {
      return fetch(e.file, { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (d) {
        return { entry: e, questions: d.questions || [] };
      }).catch(function () { return { entry: e, questions: [] }; });
    })).then(function (groups) {
      buildChapter(groups, ch);
    });
  }

  function buildChapter(groups, ch) {
    // SCROLL BOOK (Damoni, Dec 4, 2026): the chapter pie is replaced by
    // book rows. Status still comes from statusFor (latest attempt per
    // topic, set run or topic run) - attempts and scores carry over.
    groups.forEach(function (g) {
      g.name = shortTitle(g.entry);
      g.isTextbook = /textbook/.test(g.entry.file);
      var per = statusFor(g.entry.file, g.questions);
      var byTopic = {};
      g.questions.forEach(function (q) {
        if (!q.topic) return;
        var t = byTopic[q.topic] || (byTopic[q.topic] = { name: q.topic, n: 0, topic_n: q.topic_n || 0 });
        t.n++;
      });
      g.topics = Object.keys(byTopic).map(function (k) { return byTopic[k]; }).sort(function (a, b) { return a.topic_n - b.topic_n; });
      g.topics.forEach(function (t) {
        var s = per && per[t.name];
        t.correct = s ? s.correct : 0;
        t.flagged = s ? s.flagged : 0;
        t.status = s ? ((s.correct / s.n) >= 0.8 ? 'Mastered' : 'Learning') : 'Ready to Learn';
      });
      if (g.isTextbook) {
        var attempted = (hist[g.entry.file] || []).length > 0;
        g.topics = [{ name: 'All textbook case questions', n: g.questions.length, topic_n: 0, correct: 0, flagged: 0, status: attempted ? 'Learning' : 'Ready to Learn', all: true }];
      }
    });
    var totalTopics = 0, totalQ = 0, mastered = 0;
    groups.forEach(function (g) {
      totalQ += g.questions.length;
      if (g.isTextbook) return;
      totalTopics += g.topics.length;
      g.topics.forEach(function (t) { if (t.status === 'Mastered') mastered++; });
    });
    var box = document.getElementById('tp-book');
    var html = '<p class="tp-book-stand">' + mastered + ' of ' + totalTopics + ' topics mastered \u00B7 ' + totalQ + ' questions</p>';
    groups.forEach(function (g) {
      html += '<h2 class="tp-book-set">' + esc(g.name) + '</h2>';
      if (!g.isTextbook) {
        html += '<div class="tp-row"><a class="tp-row-link" href="exam.html?exam=' + encodeURIComponent(g.entry.file) + '"><span>Full set exam</span><span class="tp-row-count">every topic in this set \u00B7 ' + g.questions.length + ' questions</span></a></div>';
      }
      g.topics.forEach(function (t, i) {
        var pct = t.n ? Math.round(100 * t.correct / t.n) : 0;
        var href = 'exam.html?exam=' + encodeURIComponent(g.entry.file) + (t.all ? '' : '&topic=' + encodeURIComponent(t.name));
        html += '<div class="tp-row"><a class="tp-row-link" href="' + href + '"><span>' + (i + 1) + '. ' + esc(t.name) + (t.flagged ? ' <span class="tp-flag">\u2605 ' + t.flagged + '</span>' : '') + '</span><span class="tp-row-count">' + t.correct + ' of ' + t.n + ' \u00B7 ' + pct + '%</span></a></div>';
      });
    });
    box.innerHTML = html;
  }
})();
