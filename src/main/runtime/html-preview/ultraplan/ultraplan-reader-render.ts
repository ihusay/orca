// Ultraplan reader: Plan rendering and text coordinates: UTF-16 offsets into each block's rendered text.
// Part of reader.js; see ultraplan-reader-script.ts. No backticks or dollar-brace sequences.
export const ULTRAPLAN_READER_RENDER = String.raw`
/* ---------- plan rendering ---------- */
function renderSpans(parent, spans) {
  for (var i = 0; i < spans.length; i++) {
    var s = spans[i];
    var el = document.createTextNode(s.text);
    var wrap;
    if (s.code) { wrap = h('code'); wrap.appendChild(el); el = wrap; }
    if (s.b) { wrap = h('strong'); wrap.appendChild(el); el = wrap; }
    if (s.i) { wrap = h('em'); wrap.appendChild(el); el = wrap; }
    if (s.s) { wrap = h('s'); wrap.appendChild(el); el = wrap; }
    if (s.href && /^https?:/i.test(s.href)) {
      wrap = h('a');
      wrap.href = s.href;
      wrap.target = '_blank';
      wrap.rel = 'noopener noreferrer';
      wrap.appendChild(el);
      el = wrap;
    }
    parent.appendChild(el);
  }
}

function renderBlock(block) {
  var el, outer;
  switch (block.type) {
    case 'heading':
      el = h('h' + Math.min(6, Math.max(1, block.level + 1)), 'up-heading');
      renderSpans(el, block.spans);
      outer = el;
      break;
    case 'paragraph':
      el = h('p', 'up-p');
      renderSpans(el, block.spans);
      outer = el;
      break;
    case 'quote':
      el = h('blockquote', 'up-bq');
      renderSpans(el, block.spans);
      outer = el;
      break;
    case 'item':
      outer = h('div', 'up-item');
      outer.style.paddingLeft = (block.depth * 1.5) + 'em';
      outer.appendChild(h('span', 'up-marker', block.ordered ? block.marker : (block.depth % 2 ? '\u25e6' : '\u2022')));
      el = h('div', 'up-item-body');
      renderSpans(el, block.spans);
      outer.appendChild(el);
      break;
    case 'code':
      outer = h('div', 'up-code');
      if (block.lang) outer.appendChild(h('span', 'up-lang', block.lang));
      el = h('pre');
      el.appendChild(h('code', null, block.text));
      outer.appendChild(el);
      break;
    case 'table':
      outer = h('div', 'up-table');
      el = h('table');
      for (var r = 0; r < block.rows.length; r++) {
        var tr = h('tr');
        for (var c = 0; c < block.rows[r].length; c++) {
          var cell = h(r === 0 ? 'th' : 'td');
          renderSpans(cell, block.rows[r][c]);
          tr.appendChild(cell);
        }
        el.appendChild(tr);
      }
      outer.appendChild(el);
      break;
    default:
      el = h('hr');
      outer = el;
  }
  el.setAttribute('data-block', block.id);
  blockEls[block.id] = el;
  blockList.push(el);
  return outer;
}

function renderDoc() {
  if (compare) { renderCompare(); return; }
  var parked = parkComposer();
  blockEls = {};
  blockList = [];
  ui.doc.textContent = '';
  ui.toc.textContent = '';
  document.title = doc.title + ' \u00b7 Ultraplan';
  ui.title.textContent = doc.title;
  var h1 = h('h1', 'up-doc-title', doc.title);
  ui.doc.appendChild(h1);
  var tocList = h('ol');
  for (var i = 0; i < doc.blocks.length; i++) {
    var block = doc.blocks[i];
    ui.doc.appendChild(renderBlock(block));
    if (block.type === 'heading' && block.level <= 3) {
      var target = blockEls[block.id];
      var link = button('up-toc-link up-toc-' + block.level, blockText(block), scrollToBlock(target));
      var li = h('li');
      li.appendChild(link);
      tocList.appendChild(li);
    }
  }
  if (tocList.childNodes.length) {
    ui.toc.appendChild(h('div', 'up-toc-head', 'Contents'));
    ui.toc.appendChild(tocList);
  }
  anchored = {};
  for (var j = 0; j < doc.comments.length; j++) highlightComment(doc.comments[j]);
  if (liveFrame) showLiveSelection(liveFrame.selection);
  if (parked) restoreComposer();
}
function scrollToBlock(el) {
  return function () {
    pauseFollow();
    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
}
function blockText(block) {
  if (block.type === 'code') return block.text;
  var out = '';
  var add = function (spans) { for (var i = 0; i < spans.length; i++) out += spans[i].text; };
  if (block.rows) block.rows.forEach(function (row) { row.forEach(add); });
  else if (block.spans) add(block.spans);
  return out;
}

/* ---------- text coordinates: UTF-16 offsets into each block's text ---------- */
function closestBlock(node) {
  var el = node && (node.nodeType === 1 ? node : node.parentElement);
  var block = el && el.closest ? el.closest('[data-block]') : null;
  return block && ui.doc.contains(block) ? block : null;
}
function offsetIn(block, container, offset) {
  var r = document.createRange();
  r.setStart(block, 0);
  r.setEnd(container, offset);
  return r.toString().length;
}
function pointAt(block, offset, preferNext) {
  var walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
  var node, rest = offset, last = null;
  while ((node = walker.nextNode())) {
    last = node;
    if (rest < node.data.length || (rest === node.data.length && !preferNext)) return { node: node, offset: rest };
    rest -= node.data.length;
  }
  return last ? { node: last, offset: last.data.length } : { node: block, offset: 0 };
}
// Clamp a selection to the blocks it actually covers, so edge-touching blocks never anchor it.
function normalizedRange(range) {
  var hits = [];
  for (var i = 0; i < blockList.length; i++) {
    var block = blockList[i];
    if (range.intersectsNode(block) && blockSlice(block, range)) hits.push(block);
  }
  if (!hits.length) return null;
  var r = range.cloneRange();
  var first = hits[0], last = hits[hits.length - 1];
  if (!first.contains(r.startContainer)) r.setStart(first, 0);
  if (!last.contains(r.endContainer)) r.setEnd(last, last.childNodes.length);
  return r;
}
function blockSlice(block, range) {
  var sub = document.createRange();
  sub.selectNodeContents(block);
  if (sub.compareBoundaryPoints(Range.START_TO_START, range) < 0) sub.setStart(range.startContainer, range.startOffset);
  if (sub.compareBoundaryPoints(Range.END_TO_END, range) > 0) sub.setEnd(range.endContainer, range.endOffset);
  return sub.toString();
}
function anchorOfRange(range, withQuote) {
  var r = normalizedRange(range);
  if (!r) return null;
  var sb = closestBlock(r.startContainer), eb = closestBlock(r.endContainer);
  if (!sb || !eb) return null;
  var anchor = {
    startBlock: sb.getAttribute('data-block'),
    startOffset: offsetIn(sb, r.startContainer, r.startOffset),
    endBlock: eb.getAttribute('data-block'),
    endOffset: offsetIn(eb, r.endContainer, r.endOffset)
  };
  if (withQuote) {
    var quote = rangeQuote(r);
    if (!quote.trim()) return null;
    // Never cut a surrogate pair in half: the server would store a replacement character.
    anchor.quote = quote.slice(0, QUOTE_MAX).replace(/[\ud800-\udbff]$/, '');
  }
  return anchor;
}
function rangeOfAnchor(anchor) {
  var sb = blockEls[anchor.startBlock], eb = blockEls[anchor.endBlock];
  if (!sb || !eb) return null;
  var s = pointAt(sb, anchor.startOffset, true), e = pointAt(eb, anchor.endOffset, false);
  var r = document.createRange();
  try { r.setStart(s.node, s.offset); r.setEnd(e.node, e.offset); } catch (err) { return null; }
  return r.collapsed ? null : r;
}
// Quoted text joins blocks with a newline so multi-paragraph quotes stay readable.
function rangeQuote(range) {
  var parts = [];
  for (var i = 0; i < blockList.length; i++) {
    var block = blockList[i];
    var text = range.intersectsNode(block) ? blockSlice(block, range) : '';
    if (text) parts.push(text);
  }
  return parts.join('\n');
}
function quoteMatches(range, quote) {
  var text = rangeQuote(range);
  return text === quote || (quote.length >= QUOTE_MAX - 1 && text.indexOf(quote) === 0);
}
function wrapRange(range, cls, id) {
  var root = range.commonAncestorContainer;
  var nodes = [];
  if (root.nodeType === 3) nodes.push(root);
  else {
    var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    var n;
    while ((n = walker.nextNode())) if (range.intersectsNode(n)) nodes.push(n);
  }
  var parts = [];
  for (var i = 0; i < nodes.length; i++) {
    var node = nodes[i];
    var s = node === range.startContainer ? range.startOffset : 0;
    var e = node === range.endContainer ? range.endOffset : node.data.length;
    if (e > s && closestBlock(node)) parts.push([node, s, e]);
  }
  var marks = [];
  for (var j = 0; j < parts.length; j++) {
    var target = parts[j][0], start = parts[j][1], end = parts[j][2];
    if (start > 0) { target = target.splitText(start); end -= start; }
    if (end < target.data.length) target.splitText(end);
    var mark = h('mark', cls);
    if (id) mark.setAttribute('data-c', id);
    target.parentNode.insertBefore(mark, target);
    mark.appendChild(target);
    marks.push(mark);
  }
  return marks;
}
function unwrap(selector) {
  var marks = ui.doc.querySelectorAll(selector);
  for (var i = 0; i < marks.length; i++) {
    var mark = marks[i], parent = mark.parentNode;
    while (mark.firstChild) parent.insertBefore(mark.firstChild, mark);
    parent.removeChild(mark);
    parent.normalize();
  }
}
function highlightComment(comment) {
  if (!comment.anchor) return;
  var r = rangeOfAnchor(comment.anchor);
  if (r && quoteMatches(r, comment.anchor.quote)) {
    anchored[comment.id] = true;
    var marks = wrapRange(r, 'up-hl', comment.id);
    for (var i = 0; i < marks.length; i++) marks[i].addEventListener('click', onMarkClick);
  }
}
function onMarkClick(e) {
  var id = e.currentTarget.getAttribute('data-c');
  if (!id || hasSelection()) return;
  e.stopPropagation();
  if (useBubbles()) showBubble(e.currentTarget);
  else focusComment(id, false);
}
`
