// Runs inside the sandboxed preview page. Plain ES2018 with no dependencies, injected as one inline script.
export const CITE_CLIENT_SCRIPT = String.raw`(function(){
var cfg=window.__ORCA_CITE__;if(!cfg||window.__ORCA_CITE_LOADED__)return;window.__ORCA_CITE_LOADED__=true;
var items=[],active=null,pending=null,CTX=24;
var host=document.createElement('div');host.setAttribute('data-orca-cite','');host.style.cssText='all:initial';
var root=host.attachShadow({mode:'open'});
root.innerHTML='<style>:host{all:initial}*{box-sizing:border-box;font:13px/1.4 system-ui,sans-serif}'+
'.btn{position:fixed;z-index:2147483646;display:none;padding:4px 10px;border:1px solid #8884;border-radius:6px;background:#fff;color:#111;box-shadow:0 2px 8px #0003;cursor:pointer}'+
'.panel{position:fixed;z-index:2147483647;display:none;width:min(320px,calc(100vw - 16px));padding:10px;border:1px solid #8886;border-radius:8px;background:#fff;color:#111;box-shadow:0 6px 24px #0004}'+
'.quote{max-height:96px;overflow:auto;margin:0 0 8px;padding-left:8px;border-left:2px solid #8886;color:#555;white-space:pre-wrap;overflow-wrap:anywhere}'+
'textarea{width:100%;height:72px;resize:vertical;padding:6px;border:1px solid #8886;border-radius:6px;background:#fff;color:#111}'+
'.row{display:flex;gap:6px;justify-content:flex-end;margin-top:8px}.row button{padding:3px 10px;border:1px solid #8886;border-radius:6px;background:#f4f4f4;color:#111;cursor:pointer}'+
'.row .primary{background:#2563eb;border-color:#2563eb;color:#fff}.err{margin-top:6px;color:#b91c1c}'+
'.badge{position:fixed;right:12px;bottom:12px;z-index:2147483645;padding:5px 10px;border:1px solid #8884;border-radius:999px;background:#fff;color:#111;box-shadow:0 2px 8px #0003;cursor:pointer}'+
'.list{max-height:50vh;overflow:auto}.item{padding:6px 0;border-top:1px solid #8883;cursor:pointer}.item:first-child{border-top:0}.item small{display:block;color:#666;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}'+
'@media(prefers-color-scheme:dark){.btn,.panel,.badge{background:#1f1f1f;color:#eee;border-color:#8886}textarea{background:#2a2a2a;color:#eee}.row button{background:#333;color:#eee}.quote,.item small{color:#aaa}}</style>'+
'<button class="btn" type="button">Cite</button><div class="panel"></div><button class="badge" type="button" hidden=""></button>';
var btn=root.querySelector('.btn'),panel=root.querySelector('.panel'),badge=root.querySelector('.badge');
var st=document.createElement('style');st.textContent='::highlight(orca-cite){background:rgba(250,204,21,.35);text-decoration:underline}::highlight(orca-cite-active){background:rgba(250,204,21,.7)}';
function mount(){(document.head||document.documentElement).appendChild(st);(document.body||document.documentElement).appendChild(host)}
function uid(){return(crypto&&crypto.randomUUID)?crypto.randomUUID():'c'+Date.now().toString(36)+Math.random().toString(36).slice(2,10)}
function texts(){var w=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT,{acceptNode:function(n){return host.contains(n)||(n.parentElement&&/^(SCRIPT|STYLE|NOSCRIPT)$/i.test(n.parentElement.tagName))?NodeFilter.FILTER_REJECT:NodeFilter.FILTER_ACCEPT}}),a=[],n;while((n=w.nextNode()))a.push(n);return a}
function offsetOf(nodes,node,off){var t=0;for(var i=0;i<nodes.length;i++){if(nodes[i]===node)return t+off;t+=nodes[i].data.length}return -1}
function anchorFor(range){var nodes=texts(),content=nodes.map(function(n){return n.data}).join('');var raw=range.toString(),exact=raw.trim();if(!exact)return null;
var s=offsetOf(nodes,range.startContainer,range.startOffset);if(s<0&&range.startContainer.nodeType===1)return null;if(s<0)return null;s+=raw.length-raw.trimStart().length;
return{text:exact,anchor:{start:s,exact:exact,before:content.slice(Math.max(0,s-CTX),s),after:content.slice(s+exact.length,s+exact.length+CTX)}}}
function locate(content,a){var ctx=a.before+a.exact+a.after;if(content.startsWith(ctx,a.start-a.before.length))return a.start;var i=content.indexOf(ctx);if(i!==-1&&content.indexOf(ctx,i+1)===-1&&(a.before||a.after))return i+a.before.length;var f=content.indexOf(a.exact);return f!==-1&&content.indexOf(a.exact,f+1)===-1?f:-1}
function rangeFor(nodes,content,a){var s=locate(content,a);if(s<0)return null;var e=s+a.exact.length,t=0,r=document.createRange(),set=false;
for(var i=0;i<nodes.length;i++){var len=nodes[i].data.length,nx=t+len;if(!set&&s>=t&&s<nx){r.setStart(nodes[i],s-t);set=true}if(set&&e<=nx){r.setEnd(nodes[i],e-t);return r}t=nx}return null}
function paint(){if(!window.CSS||!CSS.highlights||typeof Highlight==='undefined')return;var nodes=texts(),content=nodes.map(function(n){return n.data}).join('');var all=[],act=[];
items.forEach(function(it){var r=rangeFor(nodes,content,it.anchor);it._range=r;if(r){(active&&active.id===it.id?act:all).push(r)}});
CSS.highlights.set('orca-cite',new Highlight(...all));CSS.highlights.set('orca-cite-active',new Highlight(...act))}
function badgeUpdate(){badge.hidden=!items.length;badge.textContent='Comments ('+items.length+')'}
function send(body){body.page=cfg.page;return fetch(cfg.endpoint,{method:'POST',headers:{'Content-Type':'text/plain;charset=UTF-8'},body:JSON.stringify(body)}).then(function(r){return r.json().then(function(j){if(!r.ok)throw new Error(j.error||'Request failed');return j})})}
function apply(file){items=(file.comments||[]);badgeUpdate();paint()}
function place(el,rect){var w=el.offsetWidth||320,x=Math.min(Math.max(8,rect.left),window.innerWidth-w-8),y=rect.bottom+8;if(y+el.offsetHeight>window.innerHeight-8)y=Math.max(8,rect.top-el.offsetHeight-8);el.style.left=x+'px';el.style.top=y+'px'}
function esc(t){var d=document.createElement('div');d.textContent=t;return d.innerHTML}
function closePanel(){panel.style.display='none';active=null;pending=null;paint()}
function edit(it,rect,isNew){active=it;pending=it;paint();
panel.innerHTML='<div class="quote">'+esc(it.text)+'</div><textarea placeholder="Add a comment (optional)"></textarea><div class="err" hidden=""></div><div class="row">'+(isNew?'':'<button data-a="del" type="button">Delete</button>')+'<button data-a="cancel" type="button">Cancel</button><button class="primary" data-a="save" type="button">Save</button></div>';
var ta=panel.querySelector('textarea'),err=panel.querySelector('.err');ta.value=it.comment||'';panel.style.display='block';place(panel,rect);ta.focus();
function save(){var c={id:it.id,text:it.text,comment:ta.value.trim(),anchor:it.anchor};send({op:'save',comment:c}).then(function(f){apply(f);closePanel()},function(e){err.hidden=false;err.textContent=e.message})}
ta.addEventListener('keydown',function(e){e.stopPropagation();if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&e.keyCode!==229){e.preventDefault();save()}else if(e.key==='Escape')closePanel()});
panel.onclick=function(e){var a=e.target.getAttribute&&e.target.getAttribute('data-a');if(a==='save')save();else if(a==='cancel')closePanel();else if(a==='del')send({op:'delete',id:it.id}).then(function(f){apply(f);closePanel()},function(x){err.hidden=false;err.textContent=x.message})}}
function showList(){active=null;paint();panel.innerHTML='<div class="list">'+items.map(function(it,i){return'<div class="item" data-i="'+i+'"><b>'+esc(it.comment||'(no comment)')+'</b><small>'+esc(it.text)+'</small></div>'}).join('')+'</div><div class="row"><button data-a="cancel" type="button">Close</button></div>';
panel.style.display='block';var r=badge.getBoundingClientRect();place(panel,{left:window.innerWidth,bottom:r.top-panel.offsetHeight-16,top:r.top});
panel.onclick=function(e){var el=e.target.closest&&e.target.closest('.item');if(el){var it=items[+el.getAttribute('data-i')];if(it._range){it._range.startContainer.parentElement.scrollIntoView({block:'center'});edit(it,it._range.getBoundingClientRect(),false)}else{edit(it,{left:12,bottom:80,top:80},false)}}else closePanel()}}
badge.addEventListener('click',showList);
function selectionInfo(){var sel=window.getSelection();if(!sel||sel.isCollapsed||!sel.rangeCount)return null;var r=sel.getRangeAt(0);if(host.contains(r.commonAncestorContainer)||!document.body.contains(r.commonAncestorContainer))return null;return r}
function maybeButton(){if(pending)return;var r=selectionInfo();if(!r){btn.style.display='none';return}var rect=r.getBoundingClientRect();btn.style.display='block';btn.style.left=Math.min(Math.max(8,rect.right-30),window.innerWidth-70)+'px';btn.style.top=Math.max(8,rect.top-34)+'px'}
document.addEventListener('mouseup',function(){setTimeout(maybeButton,0)});document.addEventListener('keyup',function(e){if(e.key==='Shift'||e.key.indexOf('Arrow')===0)maybeButton()});
btn.addEventListener('mousedown',function(e){e.preventDefault()});
btn.addEventListener('click',function(){var r=selectionInfo();if(!r)return;var a=anchorFor(r);if(!a){btn.textContent='Cannot cite this selection';setTimeout(function(){btn.textContent='Cite'},1500);return}
var rect=r.getBoundingClientRect();btn.style.display='none';edit({id:uid(),text:a.text,comment:'',anchor:a.anchor},rect,true)});
document.addEventListener('click',function(e){if(host.contains(e.target)||panel.style.display==='block')return;var sel=window.getSelection();if(sel&&!sel.isCollapsed)return;
var pt=document.caretRangeFromPoint?document.caretRangeFromPoint(e.clientX,e.clientY):null;if(!pt)return;for(var i=0;i<items.length;i++){var r=items[i]._range;if(r&&r.isPointInRange(pt.startContainer,pt.startOffset)){edit(items[i],r.getBoundingClientRect(),false);return}}});
mount();
fetch(cfg.endpoint+'?page='+encodeURIComponent(cfg.page)).then(function(r){return r.json()}).then(apply).catch(function(){});
})();`
