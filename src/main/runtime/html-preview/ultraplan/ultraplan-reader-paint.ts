// Ultraplan reader: Touch painting. Touch and hold, then drag to mark text for a comment.
// Native selection is off on touch screens (its menu and handles cover table cells), so positions
// come from our own hit test, not caretRangeFromPoint, which Safari skips for user-select: none text.
// Part of reader.js; see ultraplan-reader-script.ts. No backticks or dollar-brace sequences.
export const ULTRAPLAN_READER_PAINT = String.raw`
/* ---------- touch painting ---------- */
var PAINT_HOLD_MS = 350;
var paint = { timer: null, active: false, moved: false, x0: 0, y0: 0, x: 0, y: 0, start: null, range: null, anchor: null, scroller: null };

function setupPaint() {
  ui.paintLayer = h('div', 'up-paint-layer');
  document.body.appendChild(ui.paintLayer);
  document.addEventListener('touchstart', onPaintStart, { passive: true });
  document.addEventListener('touchmove', onPaintMove, { passive: false });
  document.addEventListener('touchend', onPaintEnd, { passive: false });
  document.addEventListener('touchcancel', function () {
    clearTimeout(paint.timer);
    paint.timer = null;
    if (paint.active) finishPaint();
  });
  window.addEventListener('resize', function () {
    drawPaint();
    if (paint.anchor && !paint.active) showActions();
  });
}
function onPaintStart(e) {
  // Set before iOS's own long press (about 500 ms) can start a native selection.
  document.body.classList.add('up-touch');
  if (paint.active) return;
  clearTimeout(paint.timer);
  paint.timer = null;
  if (e.touches.length !== 1 || !isOpen() || !ui.doc.contains(e.target) || inline.after) return;
  paint.x0 = paint.x = e.touches[0].clientX;
  paint.y0 = paint.y = e.touches[0].clientY;
  paint.timer = setTimeout(beginPaint, PAINT_HOLD_MS);
}
function onPaintMove(e) {
  var t = e.touches[0];
  if (!t) return;
  if (paint.active) {
    // Chrome makes touches that begin during a fling passive; the page scrolls, so stop painting.
    if (!e.cancelable) { clearPaint(); return; }
    // Painting owns the finger: no scrolling until it lifts.
    e.preventDefault();
    paint.x = t.clientX;
    paint.y = t.clientY;
    extendPaint();
    edgeScroll();
  } else if (paint.timer && Math.abs(t.clientX - paint.x0) + Math.abs(t.clientY - paint.y0) > 10) {
    clearTimeout(paint.timer);
    paint.timer = null;
  }
}
function onPaintEnd(e) {
  if (paint.timer) {
    clearTimeout(paint.timer);
    paint.timer = null;
    // A quick tap on the plan drops an unsent highlight.
    if (paint.anchor && e.touches.length === 0) clearPaint();
    return;
  }
  if (paint.active) {
    if (e.cancelable) e.preventDefault();
    finishPaint();
  }
}
function beginPaint() {
  paint.timer = null;
  var p = pointFromXY(paint.x0, paint.y0);
  if (!p) return;
  clearPaint();
  hideBubble();
  window.getSelection().removeAllRanges();
  paint.active = true;
  paint.moved = false;
  paint.start = p;
  paint.range = seedRange(p);
  document.body.classList.add('up-painting');
  drawPaint();
  sendFrame();
}
function extendPaint() {
  if (!paint.moved) {
    if (Math.abs(paint.x - paint.x0) + Math.abs(paint.y - paint.y0) < 6) return;
    paint.moved = true;
  }
  var p = pointFromXY(paint.x, paint.y);
  if (!p) return;
  // Like a highlighter, both end characters are covered.
  var a = paint.start, r = document.createRange();
  r.setStart(a.node, a.offset);
  if (r.comparePoint(p.node, p.offset) < 0) {
    r.setStart(p.node, p.offset);
    r.setEnd(a.node, afterChar(a.node, a.offset));
  } else {
    r.setEnd(p.node, afterChar(p.node, p.offset));
  }
  paint.range = r;
  drawPaint();
  sendFrame();
}
function finishPaint() {
  paint.active = false;
  stopEdgeScroll();
  document.body.classList.remove('up-painting');
  var anchor = paint.range && !paint.range.collapsed ? anchorOfRange(paint.range, true) : null;
  if (!anchor) { clearPaint(); return; }
  paint.anchor = anchor;
  document.body.classList.add('up-painted');
  showActions();
}
function clearPaint() {
  paint.active = false;
  paint.start = paint.range = paint.anchor = null;
  stopEdgeScroll();
  if (ui.paintLayer) ui.paintLayer.textContent = '';
  hideActions();
  document.body.classList.remove('up-painting', 'up-painted');
  sendFrame();
}
function paintedRange() {
  return paint.range && !paint.range.collapsed ? paint.range : null;
}

/* A held finger picks a whole table cell, or the word under it elsewhere. */
function seedRange(p) {
  var r = document.createRange();
  var cell = p.node.parentElement && p.node.parentElement.closest('td, th');
  if (cell && ui.doc.contains(cell)) { r.selectNodeContents(cell); return r; }
  var text = p.node.data, s = p.offset, e = p.offset;
  if (window.Intl && Intl.Segmenter) {
    var seg = new Intl.Segmenter(undefined, { granularity: 'word' }).segment(text).containing(Math.min(s, text.length - 1));
    if (seg) { s = seg.index; e = seg.index + seg.segment.length; }
  } else {
    while (s > 0 && /\S/.test(text.charAt(s - 1))) s--;
    while (e < text.length && /\S/.test(text.charAt(e))) e++;
  }
  r.setStart(p.node, s);
  r.setEnd(p.node, e);
  return r;
}

/* ---------- hit testing: screen point to a text position inside the plan ---------- */
function pointFromXY(x, y) {
  var box = ui.doc.getBoundingClientRect();
  var top = Math.max(ui.bar.offsetHeight + 2, box.top + 1);
  x = Math.min(Math.max(x, box.left + 1), box.right - 1);
  y = Math.min(Math.max(y, top), Math.min(window.innerHeight - 1, box.bottom - 1));
  var el = document.elementFromPoint(x, y);
  if (!el || !ui.doc.contains(el)) return null;
  var block = closestBlock(el) || blockAtY(y);
  if (!block) return null;
  var scope = block.contains(el) ? el : block;
  var node = nearestText(scope, x, y) || (scope !== block ? nearestText(block, x, y) : null);
  return node ? { node: node, offset: offsetAtPoint(node, x, y) } : null;
}
function blockAtY(y) {
  var best = null, bestDist = Infinity;
  for (var i = 0; i < blockList.length && bestDist; i++) {
    var r = blockList[i].getBoundingClientRect();
    var d = y < r.top ? r.top - y : (y > r.bottom ? y - r.bottom : 0);
    if (d < bestDist) { best = blockList[i]; bestDist = d; }
  }
  return best;
}
function nearestText(scope, x, y) {
  var walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT);
  var r = document.createRange(), node, best = null, bestDist = Infinity;
  while (bestDist && (node = walker.nextNode())) {
    if (!node.data.length) continue;
    r.selectNodeContents(node);
    var rects = r.getClientRects();
    for (var i = 0; i < rects.length; i++) {
      var d = rectDistance(rects[i], x, y);
      if (d < bestDist) { best = node; bestDist = d; }
    }
  }
  return best;
}
function rectDistance(rect, x, y) {
  var dx = x < rect.left ? rect.left - x : (x > rect.right ? x - rect.right : 0);
  var dy = y < rect.top ? rect.top - y : (y > rect.bottom ? y - rect.bottom : 0);
  // Prefer text on the finger's line over closer text on the next line.
  return dy * 4 + dx;
}
function afterChar(node, offset) {
  if (offset >= node.data.length) return node.data.length;
  return offset + (/[\ud800-\udbff]/.test(node.data.charAt(offset)) ? 2 : 1);
}
// Index of the character under the point, or the text length past its end.
function offsetAtPoint(node, x, y) {
  var r = document.createRange(), lo = 0, hi = node.data.length;
  while (lo < hi) {
    var mid = (lo + hi) >> 1;
    r.setStart(node, mid);
    r.setEnd(node, mid + 1);
    var rect = r.getBoundingClientRect();
    if (rect.bottom <= y || (rect.top <= y && rect.right <= x)) lo = mid + 1;
    else hi = mid;
  }
  // Never split a surrogate pair: the plan text would not match the quote.
  if (lo > 0 && lo < node.data.length && /[\ud800-\udbff]/.test(node.data.charAt(lo - 1))) lo--;
  return lo;
}

/* ---------- drawing and edge scrolling ---------- */
function drawPaint() {
  if (!ui.paintLayer) return;
  ui.paintLayer.textContent = '';
  var r = paintedRange() && normalizedRange(paint.range);
  if (!r) return;
  var root = r.commonAncestorContainer;
  var walker = document.createTreeWalker(root.nodeType === 3 ? root.parentNode : root, NodeFilter.SHOW_TEXT);
  var sub = document.createRange(), sx = window.pageXOffset, sy = window.pageYOffset;
  var frag = document.createDocumentFragment(), node;
  while ((node = walker.nextNode())) {
    if (!r.intersectsNode(node) || !closestBlock(node)) continue;
    sub.selectNodeContents(node);
    if (sub.compareBoundaryPoints(Range.START_TO_START, r) < 0) sub.setStart(r.startContainer, r.startOffset);
    if (sub.compareBoundaryPoints(Range.END_TO_END, r) > 0) sub.setEnd(r.endContainer, r.endOffset);
    var rects = sub.getClientRects();
    for (var i = 0; i < rects.length; i++) {
      if (!rects[i].width) continue;
      var box = h('div', 'up-paint-box');
      box.style.left = (rects[i].left + sx) + 'px';
      box.style.top = (rects[i].top + sy) + 'px';
      box.style.width = rects[i].width + 'px';
      box.style.height = rects[i].height + 'px';
      frag.appendChild(box);
    }
  }
  ui.paintLayer.appendChild(frag);
}
// A finger held near the top or bottom edge keeps scrolling so long passages can be painted.
function edgeDirection() {
  if (paint.y < ui.bar.offsetHeight + 40) return -12;
  return paint.y > window.innerHeight - 56 ? 12 : 0;
}
function edgeScroll() {
  if (!edgeDirection()) { stopEdgeScroll(); return; }
  if (paint.scroller) return;
  paint.scroller = setInterval(function () {
    var dir = paint.active ? edgeDirection() : 0;
    if (!dir) { stopEdgeScroll(); return; }
    window.scrollBy(0, dir);
    extendPaint();
  }, 30);
}
function stopEdgeScroll() {
  clearInterval(paint.scroller);
  paint.scroller = null;
}
`
