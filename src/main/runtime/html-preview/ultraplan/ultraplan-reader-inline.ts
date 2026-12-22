// Ultraplan reader: Touch actions under painted text, the inline composer and comment bubbles.
// Part of reader.js; see ultraplan-reader-script.ts. No backticks or dollar-brace sequences.
export const ULTRAPLAN_READER_INLINE = String.raw`
/* ---------- actions under painted text ---------- */
var inline = { after: null };

function setupInline() {
  ui.actions = h('div', 'up-actions');
  ui.actions.appendChild(button('up-btn up-btn-primary', 'Comment', commentOnPaint));
  ui.actions.appendChild(button('up-btn', 'Voice comment', function () { toast('Voice comments are coming soon.'); }));
  ui.actions.appendChild(button('up-btn up-btn-quiet', 'Cancel', clearPaint));
  ui.bubble = h('div', 'up-bubble');
  document.body.appendChild(ui.actions);
  document.body.appendChild(ui.bubble);
  document.addEventListener('click', function (e) {
    if (!ui.bubble.classList.contains('up-show') || ui.bubble.contains(e.target)) return;
    hideBubble();
  });
}
function showActions() {
  var boxes = ui.paintLayer.childNodes;
  if (!boxes.length || inline.after) return;
  var last = boxes[boxes.length - 1];
  var top = parseFloat(last.style.top) + parseFloat(last.style.height) + 8;
  ui.actions.classList.add('up-show');
  var width = ui.actions.offsetWidth, height = ui.actions.offsetHeight;
  ui.actions.style.left = Math.max(8, Math.min(parseFloat(last.style.left), document.documentElement.clientWidth - width - 8)) + 'px';
  ui.actions.style.top = top + 'px';
  var overflow = top + height - window.pageYOffset - (window.innerHeight - ui.fab.offsetHeight - 8);
  if (overflow > 0) window.scrollBy(0, overflow);
}
function hideActions() {
  if (ui.actions) ui.actions.classList.remove('up-show');
}
function commentOnPaint() {
  var anchor = paint.anchor, r = paintedRange();
  if (!anchor || !r) return;
  var block = closestBlock(r.endContainer) || blockEls[anchor.endBlock];
  if (!block) return;
  hideActions();
  openComposer(anchor, topLevel(block));
  // Painted text goes to the top; focus stays inside this tap so iOS opens the keyboard.
  var first = ui.paintLayer.firstChild;
  var y = first ? parseFloat(first.style.top) : r.getBoundingClientRect().top + window.pageYOffset;
  window.scrollTo(0, Math.max(0, y - ui.bar.offsetHeight - 12));
  markNear();
  ui.composerText.focus({ preventScroll: true });
}
// The quote is noise right under the painted text, but helps when a tall table sits in between.
function markNear() {
  var last = ui.paintLayer.lastChild;
  var gap = last ? ui.composer.getBoundingClientRect().top + window.pageYOffset - parseFloat(last.style.top) - parseFloat(last.style.height) : Infinity;
  ui.composer.classList.toggle('up-near', gap < 120);
}

/* ---------- inline composer: the shared composer moved into the plan ---------- */
function topLevel(el) {
  while (el.parentNode && el.parentNode !== ui.doc) el = el.parentNode;
  return el;
}
function placeInline(after) {
  after.parentNode.insertBefore(ui.composer, after.nextSibling);
  ui.composer.classList.add('up-inline');
  inline.after = after;
}
function unplaceInline() {
  if (!inline.after) return;
  inline.after = null;
  ui.composer.classList.remove('up-inline', 'up-near');
  ui.side.insertBefore(ui.composer, ui.list);
  clearPaint();
}
// A re-render replaces the plan's nodes; keep the draft and put it back under its text.
function parkComposer() {
  hideBubble();
  if (!inline.after) { clearPaint(); return false; }
  ui.side.insertBefore(ui.composer, ui.list);
  paint.range = null;
  ui.paintLayer.textContent = '';
  return true;
}
function restoreComposer() {
  var block = draft && draft.anchor && blockEls[draft.anchor.endBlock];
  if (!block) {
    inline.after = null;
    ui.composer.classList.remove('up-inline', 'up-near');
    setSheet(true);
    return;
  }
  placeInline(topLevel(block));
  paint.range = rangeOfAnchor(draft.anchor);
  drawPaint();
  markNear();
}

/* ---------- comment bubbles ---------- */
function useBubbles() {
  return document.body.classList.contains('up-touch') || window.matchMedia('(max-width: 760px)').matches;
}
function commentById(id) {
  for (var i = 0; i < doc.comments.length; i++) if (doc.comments[i].id === id) return doc.comments[i];
  return null;
}
function showBubble(mark) {
  ui.bubble.textContent = '';
  // Overlapping comments nest their marks; show every comment on the tapped text.
  for (var el = mark; el && el !== ui.doc; el = el.parentNode) {
    var comment = el.tagName === 'MARK' ? commentById(el.getAttribute('data-c')) : null;
    if (!comment) continue;
    var item = h('div', 'up-bubble-item');
    var head = h('div', 'up-card-head');
    head.appendChild(h('span', 'up-author', comment.author));
    head.appendChild(h('span', 'up-time', timeLabel(comment)));
    item.appendChild(head);
    item.appendChild(h('p', 'up-text', comment.text));
    var tools = commentTools(comment, true);
    if (tools) item.appendChild(tools);
    ui.bubble.appendChild(item);
  }
  if (!ui.bubble.firstChild) return;
  ui.bubble.classList.add('up-show');
  var rects = mark.getClientRects();
  var rect = rects.length ? rects[rects.length - 1] : mark.getBoundingClientRect();
  var width = ui.bubble.offsetWidth, height = ui.bubble.offsetHeight;
  var below = rect.bottom + 6 + height <= window.innerHeight - ui.fab.offsetHeight - 8;
  var top = below ? rect.bottom + 6 : Math.max(ui.bar.offsetHeight + 4, rect.top - height - 6);
  ui.bubble.style.left = (Math.max(8, Math.min(rect.left, document.documentElement.clientWidth - width - 8)) + window.pageXOffset) + 'px';
  ui.bubble.style.top = (top + window.pageYOffset) + 'px';
}
function hideBubble() {
  if (!ui.bubble) return;
  ui.bubble.classList.remove('up-show');
  ui.bubble.textContent = '';
}
`
