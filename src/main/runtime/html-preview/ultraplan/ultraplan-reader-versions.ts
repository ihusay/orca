// Ultraplan reader: Version picker, read-only older rounds, and a line diff between rounds.
// Part of reader.js; see ultraplan-reader-script.ts. No backticks or dollar-brace sequences.
export const ULTRAPLAN_READER_VERSIONS = String.raw`
/* ---------- versions ---------- */
var versions = [];
var CURRENT_ID = BASE.replace(/\/$/, '').split('/').pop();
var DIFF_CONTEXT = 2;

function setupVersions() {
  ui.ver = button('up-ver', '', toggleVersions);
  ui.ver.hidden = true;
  ui.ver.setAttribute('aria-haspopup', 'menu');
  ui.bar.insertBefore(ui.ver, ui.live);
  ui.verMenu = h('div', 'up-ver-menu');
  ui.verMenu.setAttribute('role', 'menu');
  document.body.appendChild(ui.verMenu);
  ui.banner = h('div', 'up-banner');
  ui.banner.hidden = true;
  ui.main.parentNode.insertBefore(ui.banner, ui.main);
  document.addEventListener('click', function (e) {
    if (!ui.verMenu.classList.contains('up-show') || ui.verMenu.contains(e.target) || ui.ver.contains(e.target)) return;
    ui.verMenu.classList.remove('up-show');
  });
  loadVersions(function () {
    var wanted = new URLSearchParams(location.search).get('compare');
    if (wanted && wanted !== CURRENT_ID && versionIndex(wanted) >= 0) enterCompare(wanted);
  });
}
function loadVersions(then) {
  fetch(BASE + 'versions', { cache: 'no-store', credentials: 'same-origin', referrerPolicy: 'same-origin' })
    .then(function (res) { return res.ok ? res.json() : { versions: [] }; })
    .then(function (data) { versions = data.versions || []; renderVersions(); if (then) then(); })
    .catch(function () { /* the picker stays as it was */ });
}
function versionUrl(id) {
  return BASE.replace(/[^\/]+\/$/, id + '/');
}
function versionIndex(id) {
  for (var i = 0; i < versions.length; i++) if (versions[i].reviewId === id) return i;
  return -1;
}
function versionLabel(id) {
  var i = versionIndex(id);
  return i >= 0 ? 'v' + (i + 1) : 'another version';
}
function renderVersions() {
  var index = versionIndex(CURRENT_ID);
  var wasSuperseded = superseded;
  superseded = index >= 0 && index < versions.length - 1;
  if (superseded && !wasSuperseded) {
    retireComposer();
    renderState();
    renderLive();
  }
  ui.ver.hidden = versions.length < 2 || index < 0;
  if (ui.ver.hidden) { ui.banner.hidden = true; return; }
  ui.ver.textContent = 'v' + (index + 1) + ' \u25be';
  ui.ver.title = 'Version ' + (index + 1) + ' of ' + versions.length + ': switch or compare versions';
  renderBanner(index);
  ui.verMenu.textContent = '';
  for (var j = versions.length - 1; j >= 0; j--) ui.verMenu.appendChild(versionItem(versions[j], j, j === index));
}
function renderBanner(index) {
  ui.banner.textContent = '';
  var latest = versions[versions.length - 1];
  if (compare) {
    ui.banner.hidden = false;
    ui.banner.appendChild(h('span', null, 'Comparing ' + versionLabel(compare.base.reviewId) + ' \u2192 ' + versionLabel(compare.head.reviewId) + '.'));
    ui.banner.appendChild(button('up-banner-link', 'Exit compare', exitCompare));
    return;
  }
  ui.banner.hidden = !superseded;
  if (!superseded) return;
  ui.banner.appendChild(h('span', null, 'Version ' + (index + 1) + ' of ' + versions.length + ' is read-only. Comments go on the latest version.'));
  var open = h('a', 'up-banner-link', 'Open latest');
  open.href = versionUrl(latest.reviewId);
  ui.banner.appendChild(open);
  ui.banner.appendChild(button('up-banner-link', 'Compare with latest', function () { enterCompare(latest.reviewId); }));
}
function versionItem(version, index, current) {
  var item = h('div', 'up-ver-item' + (current ? ' up-current' : ''));
  item.setAttribute('role', 'menuitem');
  var link = h('a', 'up-ver-open');
  link.href = versionUrl(version.reviewId);
  if (current) link.addEventListener('click', function (e) { e.preventDefault(); ui.verMenu.classList.remove('up-show'); });
  var head = h('div', 'up-ver-head');
  var latest = index === versions.length - 1;
  head.appendChild(h('span', null, 'Version ' + (index + 1) + (current ? ' (viewing)' : '') + (latest ? ' \u00b7 latest' : '')));
  head.appendChild(h('span', 'up-ver-state', !latest ? 'Read-only' : version.state === 'open' ? 'Open' : 'Collected'));
  link.appendChild(head);
  var count = version.comments === 1 ? '1 comment' : version.comments + ' comments';
  link.appendChild(h('div', 'up-ver-meta', fmtTime(version.createdAt) + ' \u00b7 ' + count));
  if (doc && version.title !== doc.title) link.appendChild(h('div', 'up-ver-meta', version.title));
  item.appendChild(link);
  if (!current) {
    var diff = button('up-ver-diff', 'Compare', function () { enterCompare(version.reviewId); });
    diff.title = 'Show what changed between this version and the one you are viewing';
    item.appendChild(diff);
  }
  return item;
}
function toggleVersions() {
  if (ui.verMenu.classList.contains('up-show')) { ui.verMenu.classList.remove('up-show'); return; }
  var rect = ui.ver.getBoundingClientRect();
  ui.verMenu.classList.add('up-show');
  var width = ui.verMenu.offsetWidth;
  ui.verMenu.style.top = (rect.bottom + 6) + 'px';
  ui.verMenu.style.left = Math.max(8, Math.min(rect.right - width, document.documentElement.clientWidth - width - 8)) + 'px';
  loadVersions();
}

/* ---------- compare: a line diff where each block is one line ---------- */
function enterCompare(id) {
  ui.verMenu.classList.remove('up-show');
  if (ui.composerText.value.trim()) { toast('Send or cancel your comment first.'); return; }
  fetch(BASE + 'diff?against=' + encodeURIComponent(id), { cache: 'no-store', credentials: 'same-origin', referrerPolicy: 'same-origin' })
    .then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        if (!res.ok) throw new Error(data.error || 'Could not compare versions.');
        return data;
      });
    })
    .then(function (data) {
      // A comment may have been started while the versions were being compared.
      if (ui.composerText.value.trim()) { toast('Send or cancel your comment first.'); return; }
      closeComposer();
      if (me.presenting) onPresent();
      compare = data;
      setCompareUrl(id);
      document.body.classList.add('up-comparing');
      renderVersions();
      renderState();
      renderLive();
      renderDoc();
      window.scrollTo(0, 0);
    }, function (err) { toast(err.message); });
}
function exitCompare() {
  compare = null;
  setCompareUrl(null);
  document.body.classList.remove('up-comparing');
  renderVersions();
  renderState();
  renderLive();
  if (doc) { renderDoc(); renderComments(); }
}
function setCompareUrl(id) {
  if (!history.replaceState) return;
  history.replaceState(null, '', location.pathname + (id ? '?compare=' + encodeURIComponent(id) : ''));
}
function isChange(entry) {
  if (entry.op !== 'code') return entry.op !== 'same';
  for (var i = 0; i < entry.lines.length; i++) if (entry.lines[i].op !== 'same') return true;
  return false;
}
function renderCompare() {
  var parked = parkComposer();
  blockEls = {};
  blockList = [];
  ui.doc.textContent = '';
  ui.toc.textContent = '';
  ui.title.textContent = compare.head.title;
  document.title = compare.head.title + ' \u00b7 Compare \u00b7 Ultraplan';
  ui.doc.appendChild(h('h1', 'up-doc-title', compare.head.title));
  var head = h('div', 'up-diff-head');
  head.appendChild(h('span', null, versionLabel(compare.base.reviewId) + ' \u2192 ' + versionLabel(compare.head.reviewId)));
  head.appendChild(h('span', 'up-diff-stat up-diff-stat-add', '+' + compare.added));
  head.appendChild(h('span', 'up-diff-stat up-diff-stat-del', '\u2212' + compare.removed));
  ui.doc.appendChild(head);
  var entries = compare.entries;
  if (compare.base.title !== compare.head.title) {
    ui.doc.appendChild(diffLine('del', h('p', 'up-p', 'Title: ' + compare.base.title)));
    ui.doc.appendChild(diffLine('add', h('p', 'up-p', 'Title: ' + compare.head.title)));
  }
  var near = [];
  for (var i = 0; i < entries.length; i++) near.push(false);
  var any = false;
  for (var j = 0; j < entries.length; j++) {
    if (!isChange(entries[j])) continue;
    any = true;
    for (var k = Math.max(0, j - DIFF_CONTEXT); k <= Math.min(entries.length - 1, j + DIFF_CONTEXT); k++) near[k] = true;
  }
  if (!any) ui.doc.appendChild(h('p', 'up-diff-none', 'No changes between these versions.'));
  var tocList = h('ol');
  var hunk = 0;
  for (var n = 0; n < entries.length; n++) {
    if (!near[n] && any) {
      var end = n;
      while (end < entries.length && !near[end]) end++;
      ui.doc.appendChild(foldButton(entries.slice(n, end)));
      n = end - 1;
      continue;
    }
    var el = renderDiffEntry(entries[n]);
    if (isChange(entries[n]) && (n === 0 || !isChange(entries[n - 1]))) {
      hunk++;
      var li = h('li');
      li.appendChild(button('up-toc-link', 'Change ' + hunk + ': ' + clip(blockText(entries[n].block), 40), scrollToBlock(el)));
      tocList.appendChild(li);
    }
    ui.doc.appendChild(el);
  }
  if (tocList.childNodes.length) {
    ui.toc.appendChild(h('div', 'up-toc-head', 'Changes'));
    ui.toc.appendChild(tocList);
  }
  reindexCompare();
  if (parked) restoreComposer();
}
// Only lines that exist in this version (unchanged and added) keep block anchors, and only when this
// version is the newer side; removed lines stay out of selections, quotes and highlights.
function reindexCompare() {
  var own = compare.head.reviewId === CURRENT_ID;
  var els = ui.doc.querySelectorAll('[data-block]');
  blockEls = {};
  blockList = [];
  for (var i = 0; i < els.length; i++) {
    if (!own) { els[i].removeAttribute('data-block'); continue; }
    blockEls[els[i].getAttribute('data-block')] = els[i];
    blockList.push(els[i]);
  }
  unwrap('mark.up-hl');
  anchored = {};
  if (own && doc) for (var j = 0; j < doc.comments.length; j++) highlightComment(doc.comments[j]);
}
function expandFolds() {
  var folds = ui.doc.querySelectorAll('.up-diff-fold');
  for (var i = 0; i < folds.length; i++) folds[i].click();
}
function clip(text, max) {
  text = text.replace(/\s+/g, ' ').trim();
  return text.length > max ? text.slice(0, max - 1) + '\u2026' : text;
}
function diffLine(op, content) {
  var row = h('div', 'up-diff up-diff-' + op);
  row.appendChild(h('span', 'up-diff-sign', op === 'add' ? '+' : op === 'del' ? '\u2212' : ''));
  var body = h('div', 'up-diff-body');
  body.appendChild(content);
  row.appendChild(body);
  return row;
}
function renderDiffEntry(entry) {
  if (entry.op === 'del') {
    var gone = renderBlock(entry.block);
    var marked = gone.hasAttribute('data-block') ? [gone] : gone.querySelectorAll('[data-block]');
    for (var m = 0; m < marked.length; m++) marked[m].removeAttribute('data-block');
    return diffLine('del', gone);
  }
  if (entry.op !== 'code') return diffLine(entry.op, renderBlock(entry.block));
  var outer = h('div', 'up-code');
  if (entry.block.lang) outer.appendChild(h('span', 'up-lang', entry.block.lang));
  var pre = h('pre', 'up-diff-pre');
  for (var i = 0; i < entry.lines.length; i++) {
    var line = entry.lines[i];
    var row = h('div', 'up-diff-code up-diff-' + line.op);
    row.appendChild(h('span', 'up-diff-sign', line.op === 'add' ? '+' : line.op === 'del' ? '\u2212' : ' '));
    row.appendChild(h('code', null, line.text || ' '));
    pre.appendChild(row);
  }
  outer.appendChild(pre);
  return diffLine('same', outer);
}
function foldButton(hidden) {
  var label = hidden.length === 1 ? '1 unchanged line' : hidden.length + ' unchanged lines';
  var fold = button('up-diff-fold', '\u22ef ' + label, function () {
    for (var i = 0; i < hidden.length; i++) fold.parentNode.insertBefore(renderDiffEntry(hidden[i]), fold);
    fold.parentNode.removeChild(fold);
    reindexCompare();
  });
  return fold;
}
`
