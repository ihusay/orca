// Ultraplan reader: Snapshots, the event stream and Live Share.
// Part of reader.js; see ultraplan-reader-script.ts. No backticks or dollar-brace sequences.
export const ULTRAPLAN_READER_SESSION = String.raw`
/* ---------- snapshot and events ---------- */
function applySnapshot(snapshot) {
  var next = snapshot.document;
  // A late state fetch must not roll back newer events or reopen a collected review.
  if (doc && (next.revision < revision || (closed && next.state === 'open'))) return;
  var previous = presenter;
  doc = next;
  revision = doc.revision;
  presenter = snapshot.presenter || null;
  if (!presenter || !previous || presenter.clientId !== previous.clientId) {
    follow.on = false;
    follow.paused = false;
    showLiveSelection(null);
  }
  if (me.presenting && (!presenter || presenter.clientId !== clientId)) stopPresentingLocally();
  liveFrame = presenter ? snapshot.frame : null;
  lastSeq = liveFrame ? liveFrame.seq - 1 : 0;
  var known = {};
  for (var i = 0; i < doc.comments.length; i++) known[doc.comments[i].id] = true;
  pending = pending.filter(function (p) { return !known[p.comment.id]; });
  renderDoc();
  renderComments();
  if (doc.state !== 'open') {
    closed = true;
    if (es) es.close();
    if (me.presenting) stopPresentingLocally();
    presenter = null;
    liveFrame = null;
    follow.on = false;
    showLiveSelection(null);
    retireComposer();
  }
  renderState();
  renderLive();
  if (liveFrame) applyFrame(liveFrame);
}
var resyncing = false;
function resync() {
  if (resyncing) return;
  resyncing = true;
  fetch(BASE + 'state', { cache: 'no-store' })
    .then(function (res) { if (!res.ok) throw new Error('gone'); return res.json(); })
    .then(applySnapshot)
    .catch(function () {})
    .then(function () { resyncing = false; });
}
function renderState() {
  var open = isOpen();
  ui.state.textContent = open ? 'Open for comments'
    : compare ? 'Comparing versions'
    : superseded ? 'Older version \u00b7 read-only'
    : (closed && doc && doc.state === 'collected' ? 'Collected \u00b7 read-only' : 'Unavailable');
  ui.state.className = 'up-state ' + (open ? 'up-state-open' : 'up-state-closed');
  ui.general.hidden = !open;
  ui.present.hidden = !open || !!compare;
  document.body.classList.toggle('up-readonly', !open);
}
function connect() {
  es = new EventSource(BASE + 'events?client=' + clientId);
  es.addEventListener('snapshot', function (e) { applySnapshot(JSON.parse(e.data)); });
  es.addEventListener('comment', function (e) {
    var d = JSON.parse(e.data);
    if (doc) applyComment(d.revision, d.comment);
  });
  es.addEventListener('comment-edit', function (e) {
    var d = JSON.parse(e.data);
    if (doc) applyEdit(d.revision, d.comment);
  });
  es.addEventListener('comment-delete', function (e) {
    var d = JSON.parse(e.data);
    if (doc) applyDelete(d.revision, d.id);
  });
  es.addEventListener('presenter', function (e) {
    var d = JSON.parse(e.data);
    presenter = d.presenter;
    lastSeq = 0;
    if (!presenter) {
      liveFrame = null;
      follow.on = false;
      follow.paused = false;
      showLiveSelection(null);
    }
    if (me.presenting && (!presenter || presenter.clientId !== clientId)) stopPresentingLocally();
    renderLive();
  });
  es.addEventListener('live', function (e) { applyFrame(JSON.parse(e.data)); });
  es.addEventListener('collected', function (e) {
    var d = JSON.parse(e.data);
    applySnapshot({ document: d.document, presenter: null, frame: null });
    toast('This review was collected. It is now read-only.');
  });
  es.addEventListener('gone', function (e) {
    closed = true;
    es.close();
    showGone(JSON.parse(e.data).message);
  });
  es.onopen = function () { document.body.classList.remove('up-offline'); };
  es.onerror = function () {
    if (closed) { es.close(); return; }
    document.body.classList.add('up-offline');
    if (es.readyState === 2) {
      // The server refused the stream: show why, or retry shortly.
      fetch(BASE + 'state', { cache: 'no-store' }).then(function (res) {
        if (res.status === 404) { closed = true; showGone('This review no longer exists.'); }
        else setTimeout(connect, 3000);
      }, function () { setTimeout(connect, 3000); });
    }
  };
}
function showGone(message) {
  var app = document.getElementById('app');
  app.textContent = '';
  var box = h('div', 'up-gone');
  box.appendChild(h('h1', null, 'Review unavailable'));
  box.appendChild(h('p', null, message || 'This review no longer exists.'));
  app.appendChild(box);
}

/* ---------- Live Share ---------- */
function renderLive() {
  var other = presenter && presenter.clientId !== clientId;
  ui.present.textContent = other ? '' : me.presenting ? 'Stop sharing' : 'Live Share';
  if (other) {
    // Only the name truncates, so "is sharing" always stays readable.
    ui.present.appendChild(h('span', 'up-sharing-name', presenter.name));
    ui.present.appendChild(document.createTextNode('\u00a0is sharing'));
  }
  ui.present.title = other ? presenter.name + ' is sharing. Only one person can share at a time.' : '';
  ui.present.disabled = !!other;
  ui.present.classList.toggle('up-btn-sharing', !!other);
  ui.present.classList.toggle('up-btn-live', me.presenting);
  ui.live.hidden = !presenter || !isOpen();
  document.body.classList.toggle('up-other-presenting', !!other);
  document.body.classList.toggle('up-following', !!(other && follow.on && !follow.paused));
  if (!presenter) return;
  if (!other) {
    ui.liveText.hidden = false;
    ui.liveText.textContent = 'You are presenting';
    ui.liveAction.hidden = true;
    return;
  }
  ui.liveAction.hidden = false;
  // The disabled Live Share button already names the presenter, so only say it again once following.
  ui.liveText.hidden = !follow.on;
  if (!follow.on) {
    ui.liveText.textContent = '';
    ui.liveAction.textContent = 'Follow';
  } else if (follow.paused) {
    ui.liveText.textContent = 'Paused following ' + presenter.name;
    ui.liveAction.textContent = 'Resume';
  } else {
    ui.liveText.textContent = 'Following ' + presenter.name;
    ui.liveAction.textContent = 'Stop following';
  }
}
function onLiveAction() {
  if (!presenter) return;
  if (!follow.on) { follow.on = true; follow.paused = false; }
  else if (follow.paused) follow.paused = false;
  else { follow.on = false; follow.paused = false; }
  renderLive();
  if (follow.on && !follow.paused && liveFrame) scrollToFrame(liveFrame);
}
function pauseFollow() {
  if (follow.on && !follow.paused) { follow.paused = true; renderLive(); }
}
function onPresent() {
  if (me.presenting) {
    var token = me.token;
    stopPresentingLocally();
    post('live', { op: 'stop', token: token }).catch(function () {});
    renderLive();
    return;
  }
  var name = loadName();
  if (!name) { askName(onPresent); return; }
  post('live', { op: 'start', clientId: clientId, name: name, token: me.token }).then(function (data) {
    me.presenting = true;
    me.token = data.token;
    me.seq = 0;
    follow.on = false;
    me.renew = setInterval(function () {
      post('live', { op: 'renew', token: me.token }).catch(lostPresenter);
    }, 5000);
    renderLive();
    sendFrame();
  }, function (err) { toast(err.message); });
}
function lostPresenter(err) {
  if (err && err.status === 409 && me.presenting) {
    stopPresentingLocally();
    renderLive();
    toast('Live Share ended.');
  }
}
function stopPresentingLocally() {
  me.presenting = false;
  me.token = null;
  clearInterval(me.renew);
  clearTimeout(me.sendTimer);
  me.sendTimer = null;
}
function currentFrame() {
  var top = ui.bar.offsetHeight + 8;
  for (var i = 0; i < blockList.length; i++) {
    var rect = blockList[i].getBoundingClientRect();
    if (rect.bottom > top) {
      var fraction = rect.height > 0 ? Math.min(1, Math.max(0, (top - rect.top) / rect.height)) : 0;
      var selection = null;
      if (hasSelection()) selection = anchorOfRange(window.getSelection().getRangeAt(0), false);
      else if (paintedRange()) selection = anchorOfRange(paintedRange(), false);
      return { blockId: blockList[i].getAttribute('data-block'), fraction: fraction, selection: selection };
    }
  }
  return null;
}
function sendFrame() {
  if (!me.presenting || me.sendTimer) return;
  // At most ten frames a second; the last position always goes out.
  var wait = Math.max(0, me.lastSent + 100 - Date.now());
  me.sendTimer = setTimeout(function () {
    me.sendTimer = null;
    if (!me.presenting) return;
    var frame = currentFrame();
    if (!frame) return;
    me.lastSent = Date.now();
    me.seq += 1;
    post('live', { op: 'frame', token: me.token, seq: me.seq, frame: frame }).catch(lostPresenter);
  }, wait);
}
function applyFrame(frame) {
  if (!frame || frame.seq <= lastSeq) return;
  lastSeq = frame.seq;
  if (frame.clientId === clientId) return;
  liveFrame = frame;
  showLiveSelection(frame.selection);
  if (follow.on && !follow.paused) scrollToFrame(frame);
}
function scrollToFrame(frame) {
  var block = blockEls[frame.blockId];
  if (!block) return;
  var rect = block.getBoundingClientRect();
  var top = ui.bar.offsetHeight + 8;
  window.scrollTo(0, window.pageYOffset + rect.top + rect.height * frame.fraction - top);
}
var liveHighlightApi = !!(window.CSS && CSS.highlights && window.Highlight);
function showLiveSelection(selection) {
  if (liveHighlightApi) CSS.highlights.delete('up-live');
  else unwrap('mark.up-live');
  if (!selection) return;
  var range = rangeOfAnchor(selection);
  if (!range) return;
  if (liveHighlightApi) CSS.highlights.set('up-live', new Highlight(range));
  else wrapRange(range, 'up-live', null);
}

/* ---------- wiring ---------- */
function onUserScrollIntent(e) {
  if (e.type === 'keydown' && ['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '].indexOf(e.key) === -1) return;
  if (e.type === 'keydown' && e.target && /^(INPUT|TEXTAREA)$/.test(e.target.tagName)) return;
  pauseFollow();
}
function start() {
  buildLayout();
  setupPaint();
  setupInline();
  setupVersions();
  var selTimer = null;
  document.addEventListener('selectionchange', function () {
    clearTimeout(selTimer);
    selTimer = setTimeout(function () {
      if (hasSelection() && ui.doc.contains(window.getSelection().anchorNode)) pauseFollow();
      placeCiteButton();
      sendFrame();
    }, 120);
  });
  window.addEventListener('scroll', function () {
    if (ui.cite.classList.contains('up-show')) placeCiteButton();
    sendFrame();
  }, { passive: true });
  window.addEventListener('resize', function () { placeCiteButton(); sendFrame(); });
  window.addEventListener('wheel', onUserScrollIntent, { passive: true });
  window.addEventListener('touchmove', onUserScrollIntent, { passive: true });
  window.addEventListener('keydown', onUserScrollIntent);
  window.addEventListener('pagehide', function () {
    if (me.presenting && navigator.sendBeacon) {
      navigator.sendBeacon(BASE + 'live', JSON.stringify({ op: 'stop', token: me.token }));
    }
  });
  connect();
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
else start();
`
