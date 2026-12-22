// Ultraplan reader: State, helpers and page layout.
// Part of reader.js; see ultraplan-reader-script.ts. No backticks or dollar-brace sequences.
export const ULTRAPLAN_READER_CORE = String.raw`
var BASE = location.pathname.replace(/[^\/]*$/, '');
var NAME_KEY = 'orca.ultraplan.name';
var QUOTE_MAX = 4000;
var memoryName = '';
var clientId = randomId();
var doc = null, revision = -1, presenter = null, liveFrame = null, lastSeq = 0;
var blockEls = {}, blockList = [], anchored = {}, pending = [];
var es = null, closed = false, superseded = false, compare = null;
var me = { presenting: false, token: null, renew: null, sendTimer: null, lastSent: 0, seq: 0 };
var citeAnchor = null;
var follow = { on: false, paused: false };
var draft = null;
var ui = {};

function randomId() {
  var bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  var out = '';
  for (var i = 0; i < bytes.length; i++) out += ('0' + bytes[i].toString(16)).slice(-2);
  return out;
}
function loadName() {
  try { return localStorage.getItem(NAME_KEY) || memoryName; } catch (e) { return memoryName; }
}
function saveName(name) {
  memoryName = name;
  try { localStorage.setItem(NAME_KEY, name); } catch (e) { /* storage denied: keep it for this tab */ }
}
function h(tag, cls, text) {
  var el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text !== undefined && text !== null) el.textContent = text;
  return el;
}
function button(cls, text, onClick) {
  var el = h('button', cls, text);
  el.type = 'button';
  el.addEventListener('click', onClick);
  return el;
}
function fmtTime(iso) {
  var d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  return d.toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}
function post(path, body) {
  return fetch(BASE + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    credentials: 'same-origin',
    cache: 'no-store',
    referrerPolicy: 'same-origin'
  }).then(function (res) {
    return res.json().catch(function () { return {}; }).then(function (data) {
      if (!res.ok) {
        var err = new Error(data.error || ('Request failed (' + res.status + ')'));
        err.status = res.status;
        throw err;
      }
      return data;
    });
  });
}
var toastTimer = null;
function toast(text) {
  ui.toast.textContent = text;
  ui.toast.classList.add('up-show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(function () { ui.toast.classList.remove('up-show'); }, 3500);
}
function isOpen() { return doc && doc.state === 'open' && !closed && !superseded && (!compare || compare.head.reviewId === CURRENT_ID); }

/* ---------- layout ---------- */
function buildLayout() {
  var app = document.getElementById('app');
  app.textContent = '';
  ui.bar = h('header', 'up-bar');
  var brand = h('span', 'up-brand', 'Ultraplan');
  ui.title = h('h1', 'up-title');
  ui.state = h('span', 'up-state');
  ui.live = h('div', 'up-live');
  ui.liveText = h('span', 'up-live-text');
  ui.liveAction = button('up-btn up-btn-quiet', '', onLiveAction);
  ui.present = button('up-btn', 'Live Share', onPresent);
  ui.live.appendChild(ui.liveText);
  ui.live.appendChild(ui.liveAction);
  ui.name = button('up-name', '', function () { askName(null); });
  ui.bar.appendChild(brand);
  ui.bar.appendChild(ui.title);
  ui.bar.appendChild(ui.state);
  ui.bar.appendChild(h('span', 'up-spacer'));
  ui.bar.appendChild(ui.live);
  ui.bar.appendChild(ui.present);
  ui.bar.appendChild(ui.name);

  ui.main = h('div', 'up-main');
  ui.toc = h('nav', 'up-toc');
  ui.doc = h('article', 'up-doc');
  ui.side = h('aside', 'up-side');
  var sideHead = h('div', 'up-side-head');
  ui.count = h('span', 'up-count');
  ui.general = button('up-btn up-btn-quiet', 'Comment on plan', function () { openComposer(null); });
  ui.closeSheet = button('up-btn up-btn-quiet up-sheet-close', 'Close', function () { setSheet(false); });
  sideHead.appendChild(ui.count);
  sideHead.appendChild(h('span', 'up-spacer'));
  sideHead.appendChild(ui.general);
  sideHead.appendChild(ui.closeSheet);
  ui.composer = h('form', 'up-composer');
  ui.composerQuote = h('blockquote', 'up-quote');
  ui.composerText = h('textarea', 'up-input');
  ui.composerText.rows = 4;
  ui.composerText.maxLength = 8000;
  ui.composerText.placeholder = 'Add a comment';
  var row = h('div', 'up-row');
  row.appendChild(h('span', 'up-hint', 'Ctrl+Enter to send'));
  row.appendChild(h('span', 'up-spacer'));
  row.appendChild(button('up-btn up-btn-quiet', 'Cancel', closeComposer));
  ui.composerSend = h('button', 'up-btn up-btn-primary', 'Comment');
  ui.composerSend.type = 'submit';
  row.appendChild(ui.composerSend);
  ui.composer.appendChild(ui.composerQuote);
  ui.composer.appendChild(ui.composerText);
  ui.composer.appendChild(row);
  ui.composer.addEventListener('submit', function (e) { e.preventDefault(); submitDraft(); });
  ui.composerText.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); submitDraft(); }
    if (e.key === 'Escape') closeComposer();
  });
  ui.list = h('div', 'up-list');
  ui.side.appendChild(sideHead);
  ui.side.appendChild(ui.composer);
  ui.side.appendChild(ui.list);
  ui.main.appendChild(ui.toc);
  ui.main.appendChild(ui.doc);
  ui.main.appendChild(ui.side);

  ui.fab = button('up-fab', '', function () { setSheet(!document.body.classList.contains('up-sheet-open')); });
  ui.cite = button('up-cite', 'Comment', function () {
    // Touch browsers may collapse the selection before click; use the anchor captured when shown.
    var anchor = selectionAnchor() || citeAnchor;
    if (anchor) openComposer(anchor);
  });
  ui.cite.addEventListener('mousedown', function (e) { e.preventDefault(); });
  ui.cite.addEventListener('pointerdown', function (e) { e.preventDefault(); });
  ui.toast = h('div', 'up-toast');
  ui.toast.setAttribute('role', 'status');

  app.appendChild(ui.bar);
  app.appendChild(ui.main);
  app.appendChild(ui.fab);
  app.appendChild(ui.cite);
  app.appendChild(ui.toast);
  updateName();
}

function setSheet(open) {
  document.body.classList.toggle('up-sheet-open', open);
}
`
