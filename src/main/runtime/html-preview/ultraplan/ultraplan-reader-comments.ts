// Ultraplan reader: Comment list, composer and reviewer names.
// Part of reader.js; see ultraplan-reader-script.ts. No backticks or dollar-brace sequences.
export const ULTRAPLAN_READER_COMMENTS = String.raw`
/* ---------- comments panel ---------- */
function position(comment) {
  if (!comment.anchor) return [-1, 0];
  var idx = -1;
  for (var i = 0; i < doc.blocks.length; i++) if (doc.blocks[i].id === comment.anchor.startBlock) { idx = i; break; }
  return [idx, comment.anchor.startOffset];
}
function renderComments() {
  var restoreFocus = keepEditFocus();
  ui.list.textContent = '';
  var items = doc.comments.slice().sort(function (a, b) {
    var pa = position(a), pb = position(b);
    return pa[0] - pb[0] || pa[1] - pb[1];
  });
  var n = items.length;
  ui.count.textContent = n === 1 ? '1 comment' : n + ' comments';
  ui.fab.textContent = '\ud83d\udcac ' + ui.count.textContent + ' \u00b7 View all';
  if (!n && !pending.length) {
    ui.list.appendChild(h('p', 'up-empty', isOpen() ? 'Select text in the plan to comment on it. On a touch screen, touch and hold, then drag.' : 'No comments.'));
  }
  for (var i = 0; i < items.length; i++) ui.list.appendChild(card(items[i], null));
  for (var j = 0; j < pending.length; j++) ui.list.appendChild(card(pending[j].comment, pending[j]));
  restoreFocus();
}
function card(comment, pend) {
  var el = h('article', 'up-card');
  el.setAttribute('data-c', comment.id);
  var head = h('div', 'up-card-head');
  head.appendChild(h('span', 'up-author', comment.author));
  head.appendChild(h('span', 'up-time', pend ? (pend.error ? 'Not sent' : 'Sending\u2026') : timeLabel(comment)));
  el.appendChild(head);
  if (comment.anchor) {
    var quote = h('blockquote', 'up-quote', comment.anchor.quote);
    if (!pend && !compare && !anchored[comment.id]) {
      el.classList.add('up-unmatched');
      quote.title = 'This text could not be found in the plan.';
    }
    el.appendChild(quote);
  }
  if (!pend && editing && editing.id === comment.id) el.appendChild(editBox());
  else el.appendChild(h('p', 'up-text', comment.text));
  var tools = pend ? null : commentTools(comment, false);
  if (tools) el.appendChild(tools);
  if (pend && pend.error) {
    var row = h('div', 'up-row');
    row.appendChild(h('span', 'up-error', pend.error));
    row.appendChild(h('span', 'up-spacer'));
    if (pend.retryable) row.appendChild(button('up-btn up-btn-quiet', 'Retry', function () { sendComment(pend); }));
    row.appendChild(button('up-btn up-btn-quiet', 'Discard', function () { dropPending(comment.id); renderComments(); }));
    el.appendChild(row);
  }
  if (!pend) el.addEventListener('click', function () { focusComment(comment.id, true); });
  return el;
}
function timeLabel(comment) {
  var when = fmtTime(comment.createdAt);
  return comment.editedAt ? when + ' \u00b7 edited' : when;
}
function flash(el) {
  el.classList.remove('up-flash');
  void el.offsetWidth;
  el.classList.add('up-flash');
}
function focusComment(id, fromCard) {
  if (fromCard && compare && !ui.doc.querySelector('mark[data-c="' + id + '"]')) expandFolds();
  var cardEl = ui.list.querySelector('[data-c="' + id + '"]');
  var marks = ui.doc.querySelectorAll('mark[data-c="' + id + '"]');
  var active = ui.doc.querySelectorAll('mark.up-active');
  for (var i = 0; i < active.length; i++) active[i].classList.remove('up-active');
  for (var j = 0; j < marks.length; j++) marks[j].classList.add('up-active');
  if (fromCard && marks.length) {
    pauseFollow();
    if (window.matchMedia('(max-width: 760px)').matches) setSheet(false);
    marks[0].scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
  if (cardEl) {
    if (!fromCard) setSheet(true);
    cardEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    flash(cardEl);
  }
}

/* ---------- composing ---------- */
function hasSelection() {
  var sel = window.getSelection();
  return sel && sel.rangeCount > 0 && !sel.isCollapsed;
}
function selectionAnchor() {
  var sel = window.getSelection();
  if (!sel || !sel.rangeCount || sel.isCollapsed) return null;
  return anchorOfRange(sel.getRangeAt(0), true);
}
function placeCiteButton() {
  if (!isOpen() || !hasSelection()) {
    // Keep the captured anchor briefly: a tap on the button may collapse the selection first.
    if (ui.cite.classList.contains('up-show')) setTimeout(function () { if (!hasSelection()) citeAnchor = null; }, 800);
    ui.cite.classList.remove('up-show');
    return;
  }
  var range = window.getSelection().getRangeAt(0);
  var trimmed = normalizedRange(range);
  if (!trimmed) { ui.cite.classList.remove('up-show'); return; }
  // Measure the trimmed range: a selection ending at the next block's start adds an empty rect there.
  var rect = lastVisibleRect(trimmed) || trimmed.getBoundingClientRect();
  ui.cite.classList.add('up-show');
  var w = ui.cite.offsetWidth || 90, ht = ui.cite.offsetHeight || 32;
  var x = Math.max(rect.left, rect.right - w / 2);
  x = Math.min(window.innerWidth - w - 8, Math.max(8, x));
  var y = rect.bottom + 6;
  if (y + ht > window.innerHeight - 8) y = Math.max(8, rect.top - ht - 6);
  ui.cite.style.left = x + 'px';
  ui.cite.style.top = y + 'px';
  citeAnchor = anchorOfRange(range, true);
}
function lastVisibleRect(range) {
  var rects = range.getClientRects();
  for (var i = rects.length - 1; i >= 0; i--) {
    if (rects[i].width > 1 && rects[i].height > 0) return rects[i];
  }
  return null;
}
function openComposer(anchor, after) {
  if (!isOpen()) return;
  draft = { anchor: anchor };
  ui.composerQuote.textContent = anchor ? anchor.quote : 'Whole plan';
  ui.composerQuote.classList.toggle('up-general', !anchor);
  ui.composer.classList.add('up-show');
  document.body.classList.add('up-composing');
  ui.cite.classList.remove('up-show');
  citeAnchor = null;
  if (after) { placeInline(after); return; }
  setSheet(true);
  ui.composerText.focus();
}
// The review stopped taking comments: words already typed stay on screen to be copied.
function retireComposer() {
  if (!ui.composerText.value.trim()) { closeComposer(); return; }
  ui.composer.classList.add('up-unsent');
  ui.composerSend.disabled = true;
  toast('Your comment was not sent. Copy it before you close it.');
}
function closeComposer() {
  draft = null;
  ui.composer.classList.remove('up-unsent');
  ui.composerSend.disabled = false;
  ui.composerText.value = '';
  ui.composer.classList.remove('up-show');
  document.body.classList.remove('up-composing');
  unplaceInline();
}
function submitDraft() {
  if (!draft || ui.composerSend.disabled) return;
  var text = ui.composerText.value.trim();
  if (!text) { ui.composerText.focus(); return; }
  var name = loadName();
  if (!name) {
    // Keep the quote and draft while asking who is commenting.
    askName(submitDraft);
    return;
  }
  var comment = { id: randomId() + randomId().slice(0, 8), author: name, text: text, createdAt: '' };
  if (draft.anchor) comment.anchor = draft.anchor;
  var pend = { comment: comment, error: null, retryable: false, tries: 0 };
  pending.push(pend);
  closeComposer();
  window.getSelection().removeAllRanges();
  renderComments();
  sendComment(pend);
}
function dropPending(id) {
  pending = pending.filter(function (p) { return p.comment.id !== id; });
}
function sendComment(pend) {
  pend.error = null;
  pend.tries += 1;
  renderComments();
  var c = pend.comment;
  post('comments', { id: c.id, author: c.author, text: c.text, anchor: c.anchor || null })
    .then(function (data) {
      dropPending(c.id);
      applyComment(data.revision, data.comment);
      renderComments();
    })
    .catch(function (err) {
      // Network failures retry with the same id; the server stores each id once.
      var transient = !err.status || err.status >= 500 || err.status === 429;
      if (transient && pend.tries < 4 && !err.status) {
        setTimeout(function () { sendComment(pend); }, 800 * pend.tries);
        return;
      }
      pend.error = err.message || 'Could not send.';
      pend.retryable = transient;
      if (err.status === 409) loadVersions();
      toast('Comment not sent: ' + pend.error);
      renderComments();
    });
}

/* ---------- names ---------- */
function updateName() {
  var name = loadName();
  ui.name.textContent = name || 'Set your name';
  ui.name.title = name ? 'Commenting as ' + name + ' (click to rename)' : 'Choose the name shown on your comments';
}
function askName(then) {
  var shade = h('div', 'up-shade');
  var box = h('form', 'up-dialog');
  box.appendChild(h('h2', null, loadName() ? 'Change your name' : 'What is your name?'));
  box.appendChild(h('p', 'up-hint', 'Shown on your comments. Earlier comments keep the name they were sent with.'));
  var input = h('input', 'up-input');
  input.maxLength = 60;
  input.value = loadName();
  input.autocomplete = 'nickname';
  box.appendChild(input);
  var row = h('div', 'up-row');
  row.appendChild(h('span', 'up-spacer'));
  row.appendChild(button('up-btn up-btn-quiet', 'Cancel', function () { close(); }));
  var ok = h('button', 'up-btn up-btn-primary', 'Save');
  ok.type = 'submit';
  row.appendChild(ok);
  box.appendChild(row);
  shade.appendChild(box);
  document.body.appendChild(shade);
  input.focus();
  input.select();
  function close() { document.body.removeChild(shade); }
  shade.addEventListener('mousedown', function (e) { if (e.target === shade) close(); });
  box.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });
  box.addEventListener('submit', function (e) {
    e.preventDefault();
    var name = input.value.replace(/\s+/g, ' ').trim();
    if (!name) { input.focus(); return; }
    saveName(name.slice(0, 60));
    updateName();
    close();
    if (then) then();
  });
}
`
