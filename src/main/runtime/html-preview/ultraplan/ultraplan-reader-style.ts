// Stylesheet for the Ultraplan reader, served as reader.css under style-src 'self'.
export const ULTRAPLAN_READER_STYLE = String.raw`
@font-face { font-family: 'Geist'; src: url('font.woff2') format('woff2'); font-weight: 100 900; font-style: normal; font-display: swap; }
:root {
  --sans: 'Geist', -apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', 'Noto Sans CJK SC', sans-serif;
  --mono: 'SF Mono', SFMono-Regular, 'Cascadia Mono', 'Cascadia Code', Menlo, Consolas, 'Liberation Mono', ui-monospace, 'Microsoft YaHei', 'Meiryo', 'Malgun Gothic', monospace;
  --bg: #fff; --fg: #1f2328; --muted: #59636e; --line: #e5e7eb; --panel: #f8f9fb;
  --accent: #2563eb; --accent-fg: #fff; --hl: rgba(37, 99, 235, 0.09); --hl-active: rgba(37, 99, 235, 0.22); --hl-line: rgba(37, 99, 235, 0.65); --paint: rgba(37, 99, 235, 0.25);
  --live: rgba(236, 72, 153, 0.28); --code: #f6f8fa; --code-line: rgba(0, 0, 0, 0.08); --code-inline: rgba(0, 0, 0, 0.07); --shadow: 0 6px 24px rgba(0, 0, 0, 0.12);
  color-scheme: light dark;
}
@media (prefers-color-scheme: dark) {
  :root {
    --bg: #0f1115; --fg: #e6e7ea; --muted: #9aa1ab; --line: #262a31; --panel: #15181d;
    --accent: #60a5fa; --accent-fg: #0b1220; --hl: rgba(96, 165, 250, 0.12); --hl-active: rgba(96, 165, 250, 0.3); --hl-line: rgba(96, 165, 250, 0.75); --paint: rgba(96, 165, 250, 0.3);
    --live: rgba(236, 72, 153, 0.3); --code: rgba(255, 255, 255, 0.06); --code-line: rgba(255, 255, 255, 0.06); --code-inline: rgba(255, 255, 255, 0.1); --shadow: 0 6px 24px rgba(0, 0, 0, 0.5);
  }
}
* { box-sizing: border-box; }
html, body { margin: 0; background: var(--bg); color: var(--fg); }
body { font: 15px/1.7 var(--sans); letter-spacing: 0.01em; -webkit-font-smoothing: antialiased; -moz-osx-font-smoothing: grayscale; -webkit-text-size-adjust: 100%; }
button, input, textarea { font: inherit; color: inherit; }
.up-loading { padding: 2rem; color: var(--muted); }
.up-spacer { flex: 1; }

.up-bar {
  position: sticky; top: 0; z-index: 20; display: flex; align-items: center; gap: 0.6rem; max-width: 100vw; overflow: hidden;
  height: 52px; padding: 0 1rem; padding-top: env(safe-area-inset-top);
  background: var(--bg); border-bottom: 1px solid var(--line);
}
.up-brand { font-weight: 700; letter-spacing: 0.02em; color: var(--accent); }
.up-title { margin: 0; font-size: 15px; font-weight: 600; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; min-width: 0; }
.up-state { flex: none; padding: 2px 8px; border-radius: 999px; font-size: 12px; white-space: nowrap; }
.up-state-open { background: rgba(34, 197, 94, 0.15); color: #16a34a; }
.up-state-closed { background: var(--panel); color: var(--muted); border: 1px solid var(--line); }
.up-offline .up-state-open::after { content: " \00b7  reconnecting"; }
.up-live { display: flex; align-items: center; gap: 0.4rem; font-size: 13px; white-space: nowrap; }
.up-live-text::before { content: ""; display: inline-block; width: 8px; height: 8px; margin-right: 6px; border-radius: 50%; background: #ec4899; vertical-align: 1px; }
.up-name { flex: none; max-width: 160px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; padding: 4px 10px; border: 1px solid var(--line); border-radius: 999px; background: var(--panel); cursor: pointer; font-size: 13px; }

.up-btn { padding: 4px 12px; border: 1px solid var(--line); border-radius: 6px; background: var(--panel); cursor: pointer; font-size: 13px; white-space: nowrap; }
.up-btn:hover:not(:disabled) { border-color: var(--muted); }
.up-btn:disabled { opacity: 0.5; cursor: default; }
.up-btn-quiet { background: transparent; }
.up-btn-primary { background: var(--accent); border-color: var(--accent); color: var(--accent-fg); }
.up-btn-live { background: #ec4899; border-color: #ec4899; color: #fff; }
.up-btn-sharing { display: inline-flex; align-items: center; min-width: 0; }
.up-sharing-name { max-width: 14em; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.up-btn-sharing::before { content: ""; display: inline-block; width: 8px; height: 8px; margin-right: 6px; border-radius: 50%; background: #ec4899; vertical-align: 1px; }
[hidden] { display: none !important; }

.up-main { overflow-x: clip; display: grid; grid-template-columns: 220px minmax(0, 1fr) 340px; gap: 0; max-width: 1440px; margin: 0 auto; }
.up-toc { position: sticky; top: 52px; align-self: start; max-height: calc(100vh - 52px); overflow: auto; padding: 1.5rem 0.75rem 2rem 1rem; font-size: 13px; }
.up-toc-head { margin-bottom: 0.4rem; color: var(--muted); font-weight: 600; text-transform: uppercase; font-size: 11px; letter-spacing: 0.06em; }
.up-toc ol { list-style: none; margin: 0; padding: 0; }
.up-toc-link { display: block; width: 100%; padding: 3px 6px; border: 0; border-radius: 4px; background: none; text-align: left; color: var(--muted); cursor: pointer; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.up-toc-link:hover { background: var(--panel); color: var(--fg); }
.up-toc-2 { padding-left: 16px; }
.up-toc-3 { padding-left: 28px; }

.up-doc { min-width: 0; padding: 1.5rem 2.5rem 40vh; overflow-wrap: anywhere; }
.up-doc-title { margin: 0 0 1em; font-size: 1.85em; font-weight: 700; line-height: 1.3; letter-spacing: -0.02em; }
.up-doc h2, .up-doc h3, .up-doc h4, .up-doc h5, .up-doc h6 { margin: 1.5em 0 0.5em; font-weight: 600; line-height: 1.3; scroll-margin-top: 64px; }
.up-doc h2 { font-size: 1.4em; }
.up-doc h3 { font-size: 1.15em; }
.up-doc h4 { font-size: 1em; }
.up-doc h5, .up-doc h6 { font-size: 0.92em; color: var(--muted); }
.up-p, .up-bq, .up-item-body { white-space: pre-wrap; overflow-wrap: anywhere; }
.up-p { margin: 0.75em 0; }
.up-bq { margin: 0.8em 0; padding: 0.1em 0 0.1em 1em; border-left: 3px solid var(--line); color: var(--muted); }
.up-item { display: flex; gap: 0.5em; margin: 0.25em 0; }
.up-marker { flex: none; min-width: 1.2em; color: var(--muted); text-align: right; user-select: none; -webkit-user-select: none; }
.up-item-body { flex: 1; min-width: 0; }
.up-doc code { font-family: var(--mono); font-size: 0.88em; letter-spacing: 0; padding: 0.2em 0.4em; border-radius: 5px; background: var(--code-inline); }
.up-code { position: relative; margin: 1em 0; }
.up-code pre { margin: 0; padding: 14px 18px; overflow: auto; border: 1px solid var(--code-line); border-radius: 8px; background: var(--code); font-size: 0.88em; line-height: 1.55; }
.up-code pre code { padding: 0; background: none; font-size: inherit; }
.up-lang { position: absolute; top: 4px; right: 8px; font-size: 11px; color: var(--muted); user-select: none; -webkit-user-select: none; }
.up-table { margin: 0.9em 0; overflow-x: auto; }
.up-table table { border-collapse: collapse; font-size: 0.93em; }
.up-table th, .up-table td { padding: 6px 10px; border: 1px solid var(--line); text-align: left; vertical-align: top; }
.up-table th { background: var(--panel); white-space: nowrap; }
.up-table td { min-width: 5em; overflow-wrap: normal; }
.up-doc hr { border: 0; border-top: 1px solid var(--line); margin: 1.5em 0; }
.up-doc a { color: var(--accent); }

mark.up-hl { background: var(--hl); color: inherit; border-bottom: 2px dotted var(--hl-line); cursor: pointer; }
mark.up-hl.up-active { background: var(--hl-active); }
mark.up-live { background: var(--live); color: inherit; }
::highlight(up-live) { background-color: var(--live); }
.up-following .up-doc { outline: 2px solid rgba(236, 72, 153, 0.35); outline-offset: -2px; }

.up-side { position: sticky; top: 52px; align-self: start; display: flex; flex-direction: column; height: calc(100vh - 52px); border-left: 1px solid var(--line); background: var(--panel); }
.up-side-head { display: flex; align-items: center; gap: 0.4rem; padding: 0.75rem 1rem; border-bottom: 1px solid var(--line); font-weight: 600; font-size: 14px; }
.up-sheet-close { display: none; }
.up-list { flex: 1; overflow: auto; padding: 0.75rem; }
.up-empty { color: var(--muted); font-size: 13px; padding: 0 0.25rem; }
.up-card { margin-bottom: 0.6rem; padding: 0.6rem 0.75rem; border: 1px solid var(--line); border-radius: 8px; background: var(--bg); cursor: pointer; font-size: 14px; }
.up-card:hover { border-color: var(--muted); }
.up-card-head { display: flex; justify-content: space-between; gap: 0.5rem; margin-bottom: 0.25rem; }
.up-author { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.up-time { flex: none; color: var(--muted); font-size: 12px; }
.up-card-tools { display: flex; gap: 0.9rem; margin-top: 0.35rem; }
.up-link { padding: 2px 0; border: 0; background: none; color: var(--muted); font: inherit; font-size: 12px; cursor: pointer; }
.up-link:hover { color: var(--accent); text-decoration: underline; }
.up-link-danger:hover { color: #dc2626; }
.up-edit { cursor: default; }
.up-edit .up-input { width: 100%; box-sizing: border-box; resize: vertical; min-height: 4.5em; margin: 0.2rem 0 0.4rem; }
.up-quote { margin: 0 0 0.35rem; padding-left: 0.6rem; border-left: 3px solid var(--hl-line); color: var(--muted); font-size: 13px; max-height: 6.5em; overflow: hidden; white-space: pre-wrap; overflow-wrap: anywhere; }
.up-quote.up-general { border-left-color: var(--line); font-style: italic; }
.up-unmatched .up-quote { border-left-color: var(--line); text-decoration: line-through dotted; }
.up-text { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; }
.up-error { color: #dc2626; font-size: 12px; }
.up-flash { animation: up-flash 1.2s ease; }
@keyframes up-flash { 0% { box-shadow: 0 0 0 3px var(--hl-active); } 100% { box-shadow: 0 0 0 0 transparent; } }

.up-composer { display: none; padding: 0.75rem; border-bottom: 1px solid var(--line); background: var(--bg); }
.up-composer.up-show { display: block; }
.up-input { width: 100%; padding: 8px 10px; border: 1px solid var(--line); border-radius: 6px; background: var(--bg); resize: vertical; }
.up-input:focus { outline: 2px solid var(--accent); outline-offset: -1px; }
.up-row { display: flex; align-items: center; gap: 0.4rem; margin-top: 0.5rem; }
.up-hint { color: var(--muted); font-size: 12px; }
.up-readonly .up-composer:not(.up-unsent), .up-readonly .up-cite { display: none !important; }

.up-cite { position: fixed; z-index: 30; display: none; padding: 6px 12px; border: 0; border-radius: 999px; background: var(--accent); color: var(--accent-fg); box-shadow: var(--shadow); cursor: pointer; font-size: 13px; font-weight: 600; }
.up-cite.up-show { display: block; }
.up-fab { display: none; }

.up-ver { flex: none; padding: 4px 10px; border: 1px solid var(--line); border-radius: 6px; background: var(--panel); cursor: pointer; font-size: 13px; font-weight: 600; white-space: nowrap; }
.up-ver-menu { position: fixed; z-index: 45; display: none; width: min(300px, calc(100vw - 16px)); max-height: 60vh; overflow: auto; padding: 6px; border: 1px solid var(--line); border-radius: 10px; background: var(--bg); box-shadow: var(--shadow); }
.up-ver-menu.up-show { display: block; }
.up-ver-item { display: flex; align-items: center; gap: 6px; padding: 8px 10px; border-radius: 8px; }
.up-ver-open { flex: 1; min-width: 0; color: inherit; text-decoration: none; }
.up-ver-diff { flex: none; padding: 3px 8px; border: 1px solid var(--line); border-radius: 6px; background: var(--bg); color: var(--accent); cursor: pointer; font-size: 12px; font-weight: 600; }
.up-ver-diff:hover { border-color: var(--accent); }
.up-ver-item:hover { background: var(--panel); }
.up-ver-item.up-current { background: var(--hl); }
.up-ver-head { display: flex; justify-content: space-between; gap: 0.5rem; font-size: 14px; font-weight: 600; }
.up-ver-state { color: var(--muted); font-size: 12px; font-weight: 400; }
.up-ver-meta { color: var(--muted); font-size: 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.up-banner { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 0.6rem; padding: 8px 12px; border-bottom: 1px solid var(--line); background: var(--hl); font-size: 13px; }
.up-banner-link { padding: 0; border: 0; background: none; color: var(--accent); cursor: pointer; font-size: inherit; font-weight: 600; text-decoration: none; }
.up-banner-link:hover { text-decoration: underline; }

.up-diff-head { display: flex; flex-wrap: wrap; align-items: center; gap: 0.6rem; margin: -0.4rem 0 1.2rem; color: var(--muted); font-size: 13px; font-weight: 600; }
.up-diff-stat { padding: 1px 8px; border-radius: 999px; font-variant-numeric: tabular-nums; }
.up-diff-stat-add { background: rgba(34, 197, 94, 0.15); color: #16a34a; }
.up-diff-stat-del { background: rgba(239, 68, 68, 0.14); color: #dc2626; }
.up-diff { position: relative; display: flex; margin: 0 -0.75rem; padding: 0 0.75rem 0 0; border-left: 3px solid transparent; }
.up-diff-sign { flex: none; width: 1.6em; text-align: center; color: var(--muted); font-family: var(--mono); font-weight: 700; user-select: none; -webkit-user-select: none; }
.up-diff-body { flex: 1; min-width: 0; }
.up-diff-add { background: rgba(34, 197, 94, 0.11); border-left-color: #22c55e; }
.up-diff-add > .up-diff-sign { color: #16a34a; }
.up-diff-del { background: rgba(239, 68, 68, 0.1); border-left-color: #ef4444; }
.up-diff-del > .up-diff-sign { color: #dc2626; }
.up-diff-del > .up-diff-body { color: var(--muted); text-decoration: line-through; text-decoration-color: rgba(239, 68, 68, 0.55); }
.up-code pre.up-diff-pre { padding: 0.6rem 0; }
.up-diff-code { display: flex; margin: 0; padding-right: 0.8rem; border-left: 3px solid transparent; white-space: pre; }
.up-diff-code > code { flex: 1; }
.up-diff-code.up-diff-del > code { text-decoration: none; }
.up-diff-fold { display: block; width: 100%; margin: 0.4rem 0; padding: 4px 0; border: 1px dashed var(--line); border-radius: 6px; background: var(--panel); color: var(--muted); cursor: pointer; font-size: 12px; }
.up-diff-fold:hover { color: var(--accent); border-color: var(--accent); }
.up-diff-none { color: var(--muted); }

.up-touch .up-doc { -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; }
.up-paint-layer { position: absolute; top: 0; left: 0; width: 0; height: 0; z-index: 5; pointer-events: none; }
.up-paint-box { position: absolute; border-radius: 2px; background: var(--paint); }
.up-actions { position: absolute; z-index: 32; display: none; gap: 6px; padding: 6px; border: 1px solid var(--line); border-radius: 12px; background: var(--bg); box-shadow: var(--shadow); white-space: nowrap; }
.up-actions.up-show { display: flex; }
.up-actions .up-btn { padding: 8px 12px; font-size: 14px; }
.up-bubble { position: absolute; z-index: 33; display: none; width: max-content; max-width: min(340px, calc(100vw - 16px)); max-height: 40vh; overflow: auto; padding: 10px 12px; border: 1px solid var(--line); border-radius: 10px; background: var(--bg); box-shadow: var(--shadow); font-size: 14px; }
.up-bubble.up-show { display: block; }
.up-bubble-item + .up-bubble-item { margin-top: 8px; padding-top: 8px; border-top: 1px solid var(--line); }
.up-composer.up-inline { margin: 0.5em 0 1em; padding: 0.6rem; border: 1px solid var(--accent); border-radius: 10px; background: var(--panel); }
.up-composer.up-inline.up-near .up-quote { display: none; }
.up-touch .up-doc .up-composer { -webkit-user-select: text; user-select: text; -webkit-touch-callout: default; }
.up-painting .up-fab, .up-composing .up-fab, .up-readonly .up-actions { display: none; }

.up-shade { position: fixed; inset: 0; z-index: 50; display: flex; align-items: center; justify-content: center; padding: 1rem; background: rgba(0, 0, 0, 0.35); }
.up-dialog { width: min(360px, 100%); padding: 1.1rem; border-radius: 12px; background: var(--bg); box-shadow: var(--shadow); }
.up-dialog h2 { margin: 0 0 0.25rem; font-size: 17px; }
.up-dialog .up-hint { margin: 0 0 0.75rem; }

.up-toast { position: fixed; left: 50%; bottom: 24px; z-index: 60; max-width: calc(100vw - 32px); padding: 8px 14px; border-radius: 8px; background: #111827; color: #f9fafb; font-size: 13px; opacity: 0; pointer-events: none; transform: translate(-50%, 8px); transition: opacity 0.2s, transform 0.2s; }
.up-toast.up-show { opacity: 1; transform: translate(-50%, 0); }
.up-gone { max-width: 32rem; margin: 20vh auto; padding: 0 1rem; text-align: center; color: var(--muted); }

@media (max-width: 1100px) {
  .up-main { grid-template-columns: minmax(0, 1fr) 320px; }
  .up-toc { display: none; }
}
@media (max-width: 760px) {
  body { font-size: 16px; }
  /* No sideways scrolling on phones: clip at the viewport and make wide content fit. */
  html { overflow-x: hidden; overscroll-behavior-x: none; }
  .up-table { overflow-x: visible; }
  .up-table table { width: 100%; table-layout: fixed; font-size: 13px; }
  .up-table th, .up-table td { min-width: 0; padding: 5px 6px; white-space: normal; overflow-wrap: anywhere; }
  .up-code pre { white-space: pre-wrap; overflow-wrap: anywhere; }
  .up-bar { gap: 0.4rem; padding: 0 0.6rem; }
  .up-brand, .up-state { display: none; }
  .up-title { display: none; }
  .up-live { min-width: 0; flex: 0 1 auto; }
  .up-live-text { min-width: 0; max-width: 8em; overflow: hidden; text-overflow: ellipsis; }
  .up-btn { padding: 4px 8px; }
  .up-name { max-width: 7em; padding: 4px 8px; }
  .up-sharing-name { max-width: 5.5em; }
  .up-other-presenting .up-live-text { display: none; }
  .up-main { display: block; }
  .up-doc { padding: 1rem 1rem 40vh; }
  .up-doc-title { font-size: 1.6em; }
  .up-side { position: fixed; left: 0; right: 0; bottom: 0; top: auto; z-index: 40; height: 70vh; border-left: 0; border-top: 1px solid var(--line); border-radius: 14px 14px 0 0; box-shadow: var(--shadow); transform: translateY(105%); transition: transform 0.2s ease; padding-bottom: env(safe-area-inset-bottom); }
  .up-sheet-open .up-side { transform: none; }
  .up-side { height: auto; max-height: 70vh; }
  .up-list { min-height: 0; }
  .up-composing .up-list, .up-composing .up-side-head .up-btn:not(.up-sheet-close) { display: none; }
  .up-composer .up-quote { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; max-height: none; }
  .up-composer .up-input { height: 5.2em; resize: none; }
  .up-sheet-close { display: inline-block; }
  .up-fab { position: fixed; left: 0; right: 0; bottom: 0; z-index: 35; display: block; padding: 12px 16px calc(12px + env(safe-area-inset-bottom)); border: 0; border-top: 1px solid var(--line); background: var(--panel); color: var(--fg); text-align: left; font-size: 14px; font-weight: 600; }
  .up-sheet-open .up-fab { display: none; }
  .up-comparing.up-readonly .up-fab, .up-comparing.up-readonly .up-side { display: none; }
}
@media (pointer: coarse) {
  .up-input { font-size: 16px; }
  .up-composer .up-hint { display: none; }
  .up-card-tools { gap: 1.4rem; }
  .up-link { padding: 6px 0; font-size: 13px; }
}
`
