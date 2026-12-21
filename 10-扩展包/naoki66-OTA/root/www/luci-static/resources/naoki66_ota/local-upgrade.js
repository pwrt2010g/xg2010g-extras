'use strict';'require baseclass';'require fs';'require rpc';'require ui';'require naoki66_ota.reboot-countdown as rebootCountdown';const validateImage=rpc.declare({object:'system',method:'validate_firmware_image',params:['path'],reject:true,expect:{'':{}}});const launchUpgrade=rpc.declare({object:'luci.naoki66_ota',method:'local_upgrade',params:['path','keep_config'],reject:true,expect:{'':{}}});const upgradeStatus=rpc.declare({object:'luci.naoki66_ota',method:'local_upgrade_status',params:['path'],reject:true,expect:{'':{}}});const PROBE_INTERVAL=5000;const PROBE_TIMEOUT=4000;const MIN_OFFLINE=15000;const DEFAULT_LAN_ADDR={'gemtek_xr1710g':'192.168.50.1'};const FALLBACK_LAN_ADDR='192.168.1.1';const cachedStatus=rpc.declare({object:'luci.naoki66_ota',method:'cached_status'});let _defaultAddrPromise=null;function getDefaultLanAddr(){if(_defaultAddrPromise)
return _defaultAddrPromise;_defaultAddrPromise=cachedStatus().then(res=>{const token=res?.current?.token;return(token&&DEFAULT_LAN_ADDR[token])||FALLBACK_LAN_ADDR;}).catch(()=>FALLBACK_LAN_ADDR);return _defaultAddrPromise;}
const OPTIONS_STYLE=`
.ota-local-options { min-inline-size: 0;
 margin: 1.25rem 0;
 padding: 0;
 border: 0;
}
.ota-local-options > legend {
 margin-block-end: .625rem;
 padding: 0;
 color: var(--text-strong, inherit);
 font-size: .875rem;
 font-weight: 600;
}
.ota-local-choices {
 display: grid;
 grid-template-columns: repeat(auto-fit, minmax(min(100%, 12rem), 1fr));
 gap: var(--control-gap, .625rem);
}
.ota-local-choice {
 display: flex;
 align-items: center;
 gap: .625rem;
 min-inline-size: 0;
 min-height: 2.75rem;
 margin: 0;
 padding: .625rem .875rem;
 border: 1px solid var(--border-color, currentColor);
 border-radius: var(--radius-control, .5rem);
 background-color: var(--surface-inset, transparent);
 color: var(--text-color, inherit);
 cursor: pointer;
}
.ota-local-choice input[type="radio"] {
 flex: none;
 margin: 0;
 accent-color: var(--primary, #5e72e4);
}
.ota-local-choice:has(input:checked) {
 border-color: var(--primary, #5e72e4);
 background-color: color-mix(in srgb, var(--primary, #5e72e4) 14%, var(--surface-inset, transparent));
}
.ota-local-choice:has(input:focus-visible) {
 outline: 2px solid var(--primary, #5e72e4);
 outline-offset: 2px;
}
.ota-local-choice:has(input:disabled) {
 opacity: .6;
 cursor: not-allowed;
}
.ota-local-checksums { overflow-wrap: anywhere; }
/* Local dialog glyph: same stroked 24x24 language as the overview page, kept
 * inline here so this module stays free of a circular require back into the
 * view (the view already requires this file). */
.ota-modal-head {
 display: flex;
 align-items: center;
 gap: .5rem;
 margin: 0;
 color: var(--text-strong, #32325d);
 font-size: 1rem;
 font-weight: 600;
 line-height: 1.4;
}
.ota-modal-head .ota-icon {
 display: inline-flex;
 flex: none;
 width: 1.35em;
 height: 1.35em;
 color: var(--primary, #5e72e4);
}
.ota-modal-head .ota-icon svg {
 width: 100%;
 height: 100%;
 display: block;
 fill: none;
 stroke: currentColor;
 stroke-width: 1.7;
 stroke-linecap: round;
 stroke-linejoin: round;
}
`;const LOCAL_ICONS={local:'<path d="M6 3h9l4 4v14H6z"/><path d="M14.5 3v4.5H19"/><path d="M12 11v6M9.5 14.5 12 17l2.5-2.5"/>',verify:'<circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.6 2.6L16 9.6"/>',alert:'<path d="M12 4 2.8 19.2h18.4L12 4z"/><path d="M12 10v4M12 17h.01"/>',flash:'<path d="M13 2 4 14h7l-1 8 9-12h-7l1-8z"/>'};function localIcon(name){const el=E('span',{'class':'ota-icon','aria-hidden':'true'});el.innerHTML='<svg viewBox="0 0 24 24" focusable="false">'+
(LOCAL_ICONS[name]||LOCAL_ICONS.local)+'</svg>';return el;}
function modalHead(name,text){return E('div',{'class':'ota-modal-head'},[localIcon(name),text]);}
function waitForManagement(url,status,onReachable,onFinish){let offlineSince=null;let seenOffline=false;let recoveries=0;let stopped=false;let deadline,controller;function stop(){stopped=true;clearInterval(timer);clearTimeout(deadline);controller?.abort();}
async function probe(){if(stopped||controller)
return;controller=new AbortController();deadline=setTimeout(()=>controller.abort(),PROBE_TIMEOUT);try{const response=await fetch(url,{cache:'no-store',signal:controller.signal});if(stopped)
return;offlineSince=null;recoveries=seenOffline&&response.ok?recoveries+1:0;if(recoveries>=2){stop();onFinish();return;}
if(response.ok)
onReachable();}catch(err){if(stopped)
return;recoveries=0;if(err?.name==='AbortError'){offlineSince=null;}else{offlineSince??=performance.now();if(!seenOffline&&performance.now()-offlineSince>=MIN_OFFLINE){seenOffline=true;status.textContent=_('设备暂时无法访问，正在等待管理页面恢复…');}}}finally{clearTimeout(deadline);controller=null;}}
const timer=setInterval(probe,PROBE_INTERVAL);return stop;}
return baseclass.extend({renderButton(){return E('button',{'type':'button','class':'btn cbi-button-action ota-btn-ico ota-btn-ico--upload','click':ui.createHandlerFn(this,'upload')},_('上传固件…'));},async upload(ev){const btn=ev.currentTarget;const id=crypto.getRandomValues(new Uint32Array(1))[0].toString(16).padStart(8,'0');const path=`/tmp/naoki66-ota-manual-${id}.bin`;let file;try{file=await ui.uploadFile(path,btn.firstChild);}catch(err){return;}finally{btn.firstChild.data=_('上传固件…');}
ui.showModal(_('正在检查固件文件…'),[E('style',{},OPTIONS_STYLE),E('div',{'class':'ota-modal'},[modalHead('verify',_('正在检查固件文件…')),E('p',{'class':'spinning'},_('正在检查固件是否兼容当前设备。'))])]);const removeImage=()=>fs.remove(path).catch(()=>{});let result;try{result=await validateImage(path);}catch(err){this.showFailure(_('未能完成固件校验，请检查设备连接后重试。'),null,removeImage);return;}
let error;if(result?.tests?.fwtool_device_match===false)
error=_('固件型号与当前设备不匹配，请选择适用于本机的固件。');else if(result?.valid===false)
error=_('固件未通过校验，请确认文件完整并适用于当前设备。');else if(result?.valid!==true||typeof result.allow_backup!=='boolean')
error=_('设备未返回有效的固件校验结果，请重试。');if(error){this.showFailure(error,null,removeImage);return;}
this.confirm(path,file,result.allow_backup);},confirm(path,file,allowBackup){const keep=E('input',{type:'radio',name:'manual-upgrade-config',checked:allowBackup?'':null,disabled:allowBackup?null:''});const wipe=E('input',{type:'radio',name:'manual-upgrade-config',checked:allowBackup?null:''});let submitted=false;const proceed=E('button',{'class':'btn cbi-button-action important','click':()=>{if(submitted)
return;submitted=true;return this.flash(path,allowBackup&&keep.checked);}},_('Continue'));ui.showModal(_('刷写固件？'),[E('style',{},OPTIONS_STYLE),E('div',{'class':'ota-modal'},[modalHead('local',_('刷写固件？')),E('p',{},[_('固件文件已上传。下面是固件文件的校验和及大小，将它们与原始文件进行比较以确保数据完整性。'),E('br'),_('确认无误后，点击「继续」开始刷入新固件。')]),E('ul',{'class':'ota-local-checksums'},[E('li',{},'%s: %1024.2mB'.format(_('Size'),file.size)),file.checksum?E('li',{},['MD5: ',file.checksum]):'',file.sha256sum?E('li',{},['SHA256: ',file.sha256sum]):'']),E('fieldset',{'class':'ota-local-options'},[E('legend',{},_('升级选项')),E('div',{'class':'ota-local-choices'},[E('label',{'class':'ota-local-choice'},[keep,E('span',{},_('保留当前配置'))]),E('label',{'class':'ota-local-choice'},[wipe,E('span',{},_('不保留当前配置'))])])]),allowBackup?'':E('p',{'class':'alert-message warning'},_('此固件不支持保留配置。刷写后将使用默认设置。')),E('div',{'class':'right'},[E('button',{'class':'btn','click':ui.createHandlerFn(this,()=>{if(submitted)
return;submitted=true;proceed.disabled=true;return fs.remove(path).catch(()=>{}).finally(ui.hideModal);})},_('Cancel')),' ',proceed])])]);},async flash(path,keep){const poll=L.Poll??L.Request?.poll;const wasPolling=poll?.stop?.();const home=L.url('admin');const status=E('p',{'class':'ota-wait',role:'status'},_('正在启动后台刷写任务…'));const countdown=E('p',{'class':'ota-countdown'});const defaultAddr=await getDefaultLanAddr();ui.showModal(_('Flashing…'),E('div',{'class':'ota-modal ota-local-flashing'},[E('style',{},OPTIONS_STYLE),modalHead('flash',_('正在刷写固件')),E('div',{'class':'ota-flash-summary'},[status,countdown]),E('div',{'class':'ota-callout ota-callout--warning'},_('刷写过程中请勿断电或重复提交。')),E('div',{'class':'ota-flash-footer'},[E('p',{'class':'ota-lede'},_('设备恢复后将自动打开管理页。')),E('div',{'class':'ota-flash-links'},[E('a',{href:home,target:'_blank',rel:'noopener'},_('手动打开管理页')),keep?'':E('a',{href:'http://'+defaultAddr+'/',target:'_blank',rel:'noopener'},_('默认地址：%s').format(defaultAddr))])])]));let done=false,checking=false,launching=true;const stopCountdown=rebootCountdown.start(countdown,seconds=>seconds>0?_('预计等待时间：%s 秒').format(seconds):_('等待已超过 3 分钟，仍在探测管理页面。'));const stopProbes=waitForManagement(home,status,checkStatus,()=>{stop();window.location.assign(home);});function stop(){done=true;stopCountdown();stopProbes();}
const fail=(message,removeImage)=>{stop();if(wasPolling)
poll.start?.();this.showFailure(message,null,()=>removeImage?fs.remove(path).catch(()=>{}):Promise.resolve());};async function checkStatus(){if(done||checking||launching)
return;checking=true;try{const result=await upgradeStatus(path);if(!done&&Number.isInteger(result?.code)&&result.code!==0)
fail(_('The sysupgrade command failed with code %d').format(result.code),true);}catch(err){}finally{checking=false;}}
try{const result=await launchUpgrade(path,keep);if(done)
return;if(result?.ok===false)
fail(result.error||_('升级启动失败'),false);else if(result?.ok===true)
status.textContent=_('后台已开始刷写，正在等待设备重启…');else
throw new Error('No launch acknowledgement');}catch(err){if(!done)
status.textContent=_('没有收到刷写确认，设备可能仍在刷写。请继续等待。');}finally{launching=false;}},showFailure(message,details,cleanup){ui.showModal(_('本地升级'),[E('style',{},OPTIONS_STYLE),E('div',{'class':'ota-modal'},[modalHead('alert',_('本地升级失败')),E('p',{'class':'alert-message danger'},message),details?E('pre',{},details):'',E('div',{'class':'right'},E('button',{'class':'btn','click':ui.createHandlerFn(this,()=>cleanup().finally(ui.hideModal))},_('Dismiss')))])]);}});