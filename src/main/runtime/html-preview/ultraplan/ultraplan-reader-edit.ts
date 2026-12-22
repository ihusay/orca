// Ultraplan reader: Editing and deleting your own comments. The server decides what is yours from
// an HttpOnly session cookie and marks those comments with `mine`.
// Part of reader.js; see ultraplan-reader-script.ts. No backticks or dollar-brace sequences.
export const ULTRAPLAN_READER_EDIT = String.raw`
/* ---------- edit and delete ---------- */
var editing = null;
function commentTools(comment, inBubble) {
  if (!comment.mine || !isOpen() || (editing && editing.id === comment.id)) return null;
  var row = h('div', 'up-card-tools');
  row.appendChild(button('up-link', 'Edit', function (e) {
    e.stopPropagation();
    if (inBubble) { hideBubble(); setSheet(true); }
    startEdit(comment.id);
  }));
  row.appendChild(button('up-link up-link-danger', 'Delete', function (e) {
    e.stopPropagation();
    if (inBubble) hideBubble();
    deleteComment(comment.id);
  }));
  return row;
}
function startEdit(id) {
  var comment = commentById(id);
  if (!comment || !comment.mine || !isOpen()) return;
  editing = { id: id, text: comment.text, saving: false };
  renderComments();
  var input = ui.list.querySelector('.up-edit-input');
  if (!input) return;
  // Scroll only the list: the page must not move under the phone sheet.
  var list = ui.list.getBoundingClientRect(), box = input.closest('.up-card').getBoundingClientRect();
  if (box.top < list.top || box.bottom > list.bottom) ui.list.scrollTop += box.top - list.top - 8;
  input.focus({ preventScroll: true });
  input.setSelectionRange(input.value.length, input.value.length);
}
function editBox() {
  var form = h('form', 'up-edit');
  var input = h('textarea', 'up-input up-edit-input');
  input.value = editing.text;
  input.rows = 3;
  input.maxLength = 8000;
  input.addEventListener('input', function () { if (editing) editing.text = input.value; });
  form.appendChild(input);
  var row = h('div', 'up-row');
  row.appendChild(h('span', 'up-spacer'));
  row.appendChild(button('up-btn up-btn-quiet', 'Cancel', cancelEdit));
  var save = h('button', 'up-btn up-btn-primary', editing.saving ? 'Saving\u2026' : 'Save');
  save.type = 'submit';
  save.disabled = editing.saving;
  row.appendChild(save);
  form.appendChild(row);
  // Clicks and keys inside the editor belong to it, not to the card or the page shortcuts.
  form.addEventListener('click', function (e) { e.stopPropagation(); });
  form.addEventListener('keydown', function (e) {
    e.stopPropagation();
    if (e.key === 'Escape') cancelEdit();
    else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); saveEdit(); }
  });
  form.addEventListener('submit', function (e) { e.preventDefault(); saveEdit(); });
  return form;
}
function cancelEdit() {
  editing = null;
  renderComments();
}
function saveEdit() {
  if (!editing || editing.saving) return;
  var comment = commentById(editing.id);
  var text = editing.text.trim();
  if (!comment) { cancelEdit(); return; }
  if (!text) { toast('A comment cannot be empty. Use Delete to remove it.'); return; }
  if (text === comment.text) { cancelEdit(); return; }
  var id = editing.id;
  editing.saving = true;
  renderComments();
  post('comment-edit', { id: id, text: text }).then(function (data) {
    if (editing && editing.id === id) editing = null;
    applyEdit(data.revision, data.comment);
    renderComments();
  }, function (err) {
    if (editing && editing.id === id) editing.saving = false;
    toast('Edit not saved: ' + err.message);
    renderComments();
  });
}
function deleteComment(id) {
  if (!window.confirm('Delete this comment? This cannot be undone.')) return;
  post('comment-delete', { id: id }).then(function (data) {
    applyDelete(data.revision, id);
  }, function (err) {
    toast('Could not delete: ' + err.message);
  });
}
/** Rerender the list without dropping the caret from an open editor. */
function keepEditFocus() {
  var active = document.activeElement;
  if (!active || !active.classList || !active.classList.contains('up-edit-input')) return function () {};
  var start = active.selectionStart, end = active.selectionEnd;
  return function () {
    var input = ui.list.querySelector('.up-edit-input');
    if (!input) return;
    input.focus({ preventScroll: true });
    input.setSelectionRange(start, end);
  };
}

/* ---------- applying comment events ---------- */
function applyComment(rev, comment) {
  for (var i = 0; i < doc.comments.length; i++) {
    if (doc.comments[i].id === comment.id) {
      if (rev > revision) revision = rev;
      // The stream may deliver our own comment first, without the flag only our reply carries.
      if (comment.mine && !doc.comments[i].mine) { doc.comments[i].mine = true; renderComments(); }
      return;
    }
  }
  if (rev !== revision + 1) { resync(); return; }
  revision = rev;
  doc.comments.push(comment);
  highlightComment(comment);
  renderComments();
}
function applyEdit(rev, comment) {
  if (rev <= revision) return;
  var old = commentById(comment.id);
  if (rev !== revision + 1 || !old) { resync(); return; }
  revision = rev;
  old.text = comment.text;
  old.editedAt = comment.editedAt;
  if (comment.mine) old.mine = true;
  hideBubble();
  renderComments();
}
function applyDelete(rev, id) {
  if (rev <= revision) return;
  if (rev !== revision + 1) { resync(); return; }
  revision = rev;
  doc.comments = doc.comments.filter(function (c) { return c.id !== id; });
  delete anchored[id];
  if (editing && editing.id === id) editing = null;
  var marks = ui.doc.querySelectorAll('mark[data-c="' + id + '"]');
  for (var i = 0; i < marks.length; i++) {
    var mark = marks[i], parent = mark.parentNode;
    while (mark.firstChild) parent.insertBefore(mark.firstChild, mark);
    parent.removeChild(mark);
  }
  hideBubble();
  renderComments();
}
`
