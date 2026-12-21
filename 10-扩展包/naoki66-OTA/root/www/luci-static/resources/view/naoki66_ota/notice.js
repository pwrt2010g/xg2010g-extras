'require rpc';'require ui';'require baseclass';var NOTICE_STYLE=`
/* keep in sync with overview.js STYLE */
.ota-modal {
 display: flex;
 flex-direction: column;
 gap: .625rem;
 min-width: 0;
 max-width: 100%;
}
.ota-modal > * { min-width: 0; max-width: 100%; }
/* Inline glyphs: stroked 24x24 paths inheriting the container colour, same
 * language as the OTA page. Kept local so this module still loads without
 * pulling in the whole view (it runs on every admin page). */
.ota-modal .ota-ico {
 display: inline-flex;
 align-items: center;
 justify-content: center;
 flex: none;
 width: 1.1em;
 height: 1.1em;
 color: var(--primary, #5e72e4);
}
.ota-modal .ota-ico svg {
 width: 100%;
 height: 100%;
 display: block;
 fill: none;
 stroke: currentColor;
 stroke-width: 1.7;
 stroke-linecap: round;
 stroke-linejoin: round;
}
/* Version block: one row per fact, glyph + label + value, with a small
 * upgrade arrow between the current and the latest version. */
.ota-modal .ota-versions {
 display: grid;
 grid-template-columns: auto auto minmax(0, 1fr);
 align-items: center;
 gap: .375rem .5rem;
 min-width: 0;
 padding: .5rem .75rem;
 border-radius: var(--radius-control, .375rem);
 background-color: var(--surface-inset, #f4f5f7);
 color: var(--text-color, #525f7f);
 font-size: .8125rem;
 line-height: 1.45;
}
.ota-modal .ota-versions .ota-vlabel {
 color: var(--muted-text, #626f80);
 white-space: nowrap;
}
.ota-modal .ota-versions strong {
 color: var(--text-strong, #32325d);
 font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
 font-size: .8125rem;
 font-weight: 600;
 overflow-wrap: anywhere;
 word-break: break-all;
}
/* The arrow sits in its own narrow row between the two versions. */
.ota-modal .ota-vsep {
 grid-column: 1 / -1;
 display: flex;
 align-items: center;
 gap: .375rem;
 padding-inline-start: .1rem;
 color: var(--primary, #5e72e4);
 font-size: .75rem;
 font-weight: 600;
}
.ota-modal .ota-vsep .ota-ico { width: 1em; height: 1em; }
.ota-modal .ota-lede {
 margin: 0;
 color: var(--text-color, #525f7f);
 font-size: .8125rem;
 line-height: 1.5;
 overflow-wrap: anywhere;
 word-break: break-word;
}
/* The countdown rides at the start of the action row, away from the buttons,
 * so it reads as a hint rather than competing with them. */
.ota-modal .ota-autoclose {
 margin-inline-end: auto;
 color: var(--muted-text, #626f80);
 font-size: .75rem;
 font-variant-numeric: tabular-nums;
 white-space: nowrap;
}
.ota-modal .ota-modal-actions {
 display: flex;
 flex-wrap: wrap;
 align-items: center;
 justify-content: flex-end;
 gap: .5rem;
 padding-top: .25rem;
}
.ota-modal .ota-modal-actions .btn {
 display: inline-flex;
 align-items: center;
 justify-content: center;
 gap: .375rem;
 min-height: 2.25rem;
 padding-block: .25rem;
 max-width: 100%;
 white-space: normal;
 text-align: center;
 text-decoration: none;
 overflow-wrap: anywhere;
}
.ota-modal .ota-modal-actions .btn:not(.cbi-button) {
 color: var(--text-strong, #32325d);
 background-color: var(--surface-muted, #f6f9fc);
 border: 1px solid var(--border-color, #dee2e6);
}
/* Dismissing the reminder is the destructive choice of the pair, so it wears
 * danger styling to contrast with the primary "view details" action. */
.ota-modal .ota-modal-actions .btn.ota-btn-danger:not(.cbi-button) {
 color: #fff;
 background-color: var(--danger, #f5365c);
 border: 1px solid transparent;
}
.ota-modal .ota-modal-actions .btn.ota-btn-danger:not(.cbi-button):hover {
 background-color: color-mix(in srgb, var(--danger, #f5365c) 85%, #000);
}
.ota-callout {
 --callout-accent: var(--primary, #5e72e4);
 box-sizing: border-box;
 min-width: 0;
 max-width: 100%;
 padding: .5rem .75rem;
 border-radius: var(--radius-control, .375rem);
 color: var(--text-color, #525f7f);
 font-size: .8125rem;
 line-height: 1.5;
 overflow-wrap: anywhere;
 word-break: break-word;
}
.ota-callout > strong { display: block; margin-bottom: .25rem; color: var(--text-strong, #32325d); font-weight: 600; }
.ota-callout > p { margin: 0; }
.ota-callout > strong.ota-callout-title {
 display: flex;
 align-items: center;
 gap: .375rem;
}
.ota-callout-title .ota-ico { width: 1.05em; height: 1.05em; color: var(--callout-accent); }
.ota-callout--danger {
 --callout-accent: var(--danger, #f5365c);
 box-sizing: border-box;
 min-width: 0;
 max-width: 100%;
 padding: .75rem 1rem;
 border-left: .2rem solid var(--callout-accent);
 border-inline-start: .2rem solid var(--callout-accent);
 border-radius: var(--radius-control, .375rem);
 background-color: var(--surface-inset, #f4f5f7);
 background-color: color-mix(in srgb, var(--callout-accent) 9%, var(--surface-color, #fff));
 color: var(--text-color, #525f7f);
 font-size: .8125rem;
 line-height: 1.65;
 overflow-wrap: anywhere;
 word-break: break-word;
}
.ota-callout--danger > strong,
.ota-callout--danger > p { color: var(--callout-accent); }
.ota-callout--danger > strong { display: block; margin-bottom: .25rem; font-weight: 600; }
.ota-callout--danger > p { margin: 0; }
@media screen and (max-width: 600px) {
 .ota-modal .ota-modal-actions .btn { flex: 1 1 100%; }
 .ota-modal .ota-versions { grid-template-columns: auto minmax(0, 1fr); }
}
`;var ICONS={available:'<path d="M12 16V5M7.5 9.5 12 5l4.5 4.5"/><path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/>',chip:'<rect x="6" y="6" width="12" height="12" rx="2"/><rect x="9.5" y="9.5" width="5" height="5" rx="1"/><path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4"/>',arrow:'<path d="M12 4v14M6.5 12.5 12 18l5.5-5.5"/>',size:'<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/><path d="M9 9h6v6H9z"/>',clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',alert:'<path d="M12 4 2.8 19.2h18.4L12 4z"/><path d="M12 10v4M12 17h.01"/>',external:'<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>'};function ico(name){var el=E('span',{'class':'ota-ico','aria-hidden':'true'});el.innerHTML='<svg viewBox="0 0 24 24" focusable="false">'+
(ICONS[name]||ICONS.chip)+'</svg>';return el;}
function fmtSize(bytes){var n=Number(bytes)||0;if(!n)return'';if(n>=1048576)return(n/1048576).toFixed(1)+' MB';if(n>=1024)return(n/1024).toFixed(0)+' KB';return n+' B';}
function fmtDate(iso){if(!iso)return'';try{var d=new Date(iso);if(isNaN(d.getTime()))return'';var p=function(v){return(v<10?'0':'')+v;};return d.getFullYear()+'-'+p(d.getMonth()+1)+'-'+p(d.getDate());}
catch(e){return'';}}
var callNotice=rpc.declare({object:'luci.naoki66_ota',method:'notice'});var LOOK_AGAIN=[2500,3000,4000];function store(key,value){try{return value===undefined?window.sessionStorage.getItem(key):window.sessionStorage.setItem(key,value);}
catch(e){return null;}}
function showNotice(res){var cur=res.current||{};var latest=res.latest||{};var size=fmtSize(latest.size);var pubDate=fmtDate(latest.published_at);var versionRows=[ico('chip'),E('span',{'class':'ota-vlabel'},_('当前版本')),E('strong',{},cur.revision||'?'),E('div',{'class':'ota-vsep'},[ico('arrow'),_('可升级至')]),ico('available'),E('span',{'class':'ota-vlabel'},_('最新版本')),E('strong',{},latest.version||'?')];if(size)
versionRows.push(ico('size'),E('span',{'class':'ota-vlabel'},_('大小')),E('strong',{},size));if(pubDate)
versionRows.push(ico('clock'),E('span',{'class':'ota-vlabel'},_('发布时间')),E('strong',{},pubDate));var nodes=[E('div',{'class':'ota-versions'},versionRows)];nodes.push(E('p',{'class':'ota-lede'},_('可以前往“系统 → 在线升级”下载并升级，升级期间请不要断电。')));if(latest.wipe===true)
nodes.push(E('div',{'class':'ota-callout ota-callout--danger'},[E('strong',{'class':'ota-callout-title'},[ico('alert'),_('本次更新不能保留配置')]),E('p',{},_('升级后网络、Wi-Fi、密码等设置将恢复默认，请先备份。'))]));var AUTO_CLOSE_SECS=30;var remain=AUTO_CLOSE_SECS;var countdownEl=E('span',{'class':'ota-autoclose'},_('%d 秒后自动关闭').format(remain));var timer=null;var closed=false;var stop=function(){if(timer){window.clearInterval(timer);timer=null;}};var tick=function(){remain--;if(remain<=0){stop();if(!closed){closed=true;ui.hideModal();}
return;}
countdownEl.textContent=_('%d 秒后自动关闭').format(remain);};var start=function(){if(timer||closed)
return;timer=window.setInterval(tick,1000);};var modalBody=E('div',{'class':'ota-modal'},[E('style',{},NOTICE_STYLE)].concat(nodes,[E('div',{'class':'right ota-modal-actions'},[countdownEl,E('button',{'class':'btn ota-btn-danger','click':function(){closed=true;stop();ui.hideModal();}},_('忽略更新提醒')),E('a',{'class':'btn cbi-button cbi-button-positive','href':L.url('admin/system/ota'),'target':'_blank','rel':'noopener noreferrer','click':function(){closed=true;stop();ui.hideModal();}},[E('span',{},_('查看详情')),ico('external')])])]));modalBody.addEventListener('mouseenter',stop);modalBody.addEventListener('mouseleave',start);modalBody.addEventListener('focusin',stop);modalBody.addEventListener('focusout',function(){window.setTimeout(function(){if(!modalBody.contains(document.activeElement))
start();},50);});ui.showModal(_('发现新固件'),modalBody);start();}
function run(){if(location.href.indexOf('/admin/system/ota')!==-1)
return;var session=(L.env&&L.env.sessionid)||'';var key='naoki66-ota-notice:'+session;if(store(key))
return;var look=0;function query(){if(document.visibilityState==='hidden')
return;return callNotice().then(function(res){if(!res||!res.ok){store(key,'error');return;}
if(!res.enabled||res.auto_check===false){store(key,'disabled');return;}
if(res.update&&res.latest){showNotice(res);store(key,res.latest.version||'unknown');return;}
if(res.pending){if(look<LOOK_AGAIN.length)
setTimeout(query,LOOK_AGAIN[look++]);return;}
store(key,'none');}).catch(function(){});}
query();}
function schedule(){var go=function(){if(typeof window.requestIdleCallback==='function')
window.requestIdleCallback(function(){run();},{timeout:3000});else
setTimeout(run,1200);};if(document.readyState==='complete')
go();else
window.addEventListener('load',go,{once:true});}
schedule();return baseclass.extend({});