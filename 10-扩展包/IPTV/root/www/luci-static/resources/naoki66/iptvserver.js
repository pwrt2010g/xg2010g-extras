'use strict';'require baseclass';'require form';'require poll';'require request';'require rpc';'require uci';'require ui';const INSTANCE='rtp2httpd';const getStatus=rpc.declare({object:'luci.naoki66-iptvserver',method:'status'});const applyService=rpc.declare({object:'luci.naoki66-iptvserver',method:'apply',expect:{result:''}});const restartService=rpc.declare({object:'luci.naoki66-iptvserver',method:'restart',expect:{result:''}});const applyKey='naoki66.iptv.apply';let applyListener;const serviceErrors={busy:_('An IPTV service operation is already in progress.'),start_failed:_('rtp2httpd failed to start. Check the system log.'),stop_failed:_('rtp2httpd could not be stopped.'),epg_sync_failed:_('The EPG header or the daily refresh entry could not be updated.'),request_failed:_('The IPTV service request failed.')};function rememberApply(result){window.sessionStorage.setItem(applyKey,JSON.stringify(result));}
function appliedOperation(){return JSON.parse(window.sessionStorage.getItem(applyKey)||'null');}
async function queueApply(){try{rememberApply(await applyService());}catch(_){rememberApply('request_failed');}}
const playlistUrl='file:///etc/naoki66-iptvserver/iptv.m3u';const playlistStage='/var/run/naoki66-iptvserver-upload/iptv.m3u';const playlistLimit=2*1024*1024;const panelStyle=`
 body:has(.naoki66-iptv-panel) #tabmenu { display: none !important; }
 .naoki66-iptv-body {
  box-sizing: border-box;
  min-inline-size: 0;
  padding: .625rem var(--section-inset, 1rem);
  overflow-wrap: anywhere;
 }
 .naoki66-iptv-wrap {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: .375rem .625rem;
  min-inline-size: 0;
 }
 .naoki66-iptv-wrap > * {
  box-sizing: border-box;
  min-inline-size: 0;
  max-inline-size: 100%;
  white-space: normal;
 }
 .naoki66-iptv-wrap:empty, .naoki66-iptv-selection > small:empty { display: none; }
 .naoki66-iptv-pill {
  display: inline-flex;
  align-items: center;
  gap: .375rem;
  padding: .125rem .5rem;
  border: 1px solid transparent;
  border-radius: 999px;
  font-size: .8125rem;
  font-weight: 600;
  line-height: 1.5;
  white-space: nowrap;
 }
 .naoki66-iptv-pill::before {
  content: '';
  inline-size: .4375rem;
  block-size: .4375rem;
  border-radius: 50%;
  background: currentColor;
  flex: 0 0 auto;
 }
 .naoki66-iptv-pill.up {
  background: #2f9e5f;
  border-color: #2f9e5f;
  color: #fff;
 }
 .naoki66-iptv-pill.up::before { background: #d9fbe6; }
 .naoki66-iptv-pill.down {
  background: #bf8a12;
  border-color: #bf8a12;
  color: #fff;
 }
 .naoki66-iptv-pill.down::before { background: #fdf0cf; }
 .naoki66-iptv-pill.off, .naoki66-iptv-pill.unknown {
  background: rgba(127, 127, 127, .22);
  border-color: rgba(127, 127, 127, .42);
 }
 .naoki66-iptv-service { opacity: .7; }
 .naoki66-iptv-url-field { flex: 1 1 14rem; }
 .naoki66-iptv-playlist {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: .375rem;
  margin-block-start: .375rem;
  min-inline-size: 0;
  overflow-wrap: anywhere;
 }
`;function playlistMethod(method,params){return rpc.declare({object:'luci.naoki66-iptvserver',method,params,expect:{result:''}});}
const preparePlaylist=playlistMethod('playlist_prepare',[]);const installPlaylist=playlistMethod('playlist_install',['sha256']);const deletePlaylist=playlistMethod('playlist_delete',[]);const instanceDefaults={listen:['0.0.0.0:7088','[::]:7088'],verbose:'3',maxclients:'20',noudpxy:'0',workers:'1',mcast_rejoin_interval:'0',buffer_pool_max_size:'16384',zerocopy_on_send:'1',player_page_path:'/player',status_page_path:'/status',external_m3u:playlistUrl};function playlistControl(readonly,fillLocalUrl){const errors={busy:_('An IPTV service operation is already in progress.'),playlist_io_error:_('The router could not save or delete the channel playlist.'),playlist_retry:_('The temporary upload changed. Please upload the file again.'),playlist_too_large:_('The playlist must be 2 MiB or smaller.'),playlist_invalid:_('Select a text M3U playlist starting with #EXTM3U.'),playlist_refresh_failed:_('The file was changed, but rtp2httpd did not restart. Check the service status.')};let busy=false;let size;const info=E('small',{role:'status'});const useLocal=E('button',{'class':'btn cbi-button',type:'button',click:()=>fillLocalUrl(playlistUrl)},_('Use local playlist'));const file=E('input',{type:'file',accept:'.m3u,.m3u8','aria-label':_('Channel playlist file'),change:update});const upload=E('button',{'class':'btn cbi-button cbi-button-action',type:'button',click:()=>mutate(async()=>{const selected=file.files[0];if(!selected||!selected.size)
throw new Error(errors.playlist_invalid);if(selected.size>playlistLimit)
throw new Error(errors.playlist_too_large);checkResult(await preparePlaylist());const body=new FormData();body.append('sessionid',rpc.getSessionID());body.append('filename',playlistStage);body.append('filedata',selected);const response=await request.post(`${L.env.cgi_base}/cgi-upload`,body,{timeout:0});const reply=response.ok?response.json():null;if(!reply||!/^[0-9a-f]{64}$/.test(reply.sha256sum))
throw new Error(_('Upload failed. Select the file and try again.'));checkResult(await installPlaylist(reply.sha256sum));file.value='';},_('Channel playlist uploaded.'))},_('Upload or replace'));const remove=E('button',{'class':'btn cbi-button cbi-button-negative',type:'button',click:()=>ui.showModal(_('Delete channel playlist'),[E('p',{},_('Delete the uploaded iptv.m3u from the router?')),E('button',{'class':'btn',type:'button',click:()=>ui.hideModal()},_('Cancel')),' ',E('button',{'class':'btn cbi-button cbi-button-negative',type:'button',click:()=>{ui.hideModal();return mutate(async()=>checkResult(await deletePlaylist()),_('Channel playlist deleted.'));}},_('Delete'))])},_('Delete'));function checkResult(result){if(result!=='ok')
throw new Error(errors[result]||errors.playlist_io_error);}
function update(){const available=Number.isInteger(size);file.disabled=readonly||busy||!available;upload.disabled=file.disabled||!file.files.length;remove.disabled=file.disabled||size<0;useLocal.disabled=remove.disabled;info.textContent=busy?_('Changing channel playlist…'):!available?_('Channel playlist status is unavailable.'):size<0?_('No channel playlist has been uploaded.'):_('iptv.m3u is uploaded (%s bytes).').format(size);}
async function mutate(action,done){if(busy)
return;busy=true;update();try{await action();ui.addNotification(null,E('p',{},done));}catch(err){ui.addNotification(null,E('p',{},err.message),'danger');}finally{const state=await getStatus().catch(()=>({}));size=state.playlist_size;busy=false;update();}}
const node=E('div',{'class':'naoki66-iptv-playlist'},[info,E('div',{'class':'naoki66-iptv-wrap'},[file,upload,remove])]);return{node,useLocal,update(state){size=state.playlist_size;update();}};}
function playerUrls(instance,routerHost){const urls=new Map();for(const address of new Set(instance.listen||['5140'])){const match=/^(?:(\[[\da-f:.]+\]|[\da-z.*-]+):)?(\d{1,5})$/i.exec(address);if(!match||Number(match[2])<1||Number(match[2])>65535)
continue;const bind=match[1];if(/^(127\.|\[::1\]$|localhost$)/i.test(bind||'')&&bind!==routerHost)
continue;const host=instance.hostname||(!bind||['*','[::]','0.0.0.0'].includes(bind)?routerHost:bind);if(!/^(?:\[[\da-f:.]+\]|[\da-z.-]+)$/i.test(host||''))
continue;try{const base=new URL(`http://${host}:${match[2]}/`);const clean=part=>part.replace(/^\/+|\/+$/g,'');const prefix=clean(instance.prefix||'');function url(path){const result=new URL(base.href);result.pathname='/'+[prefix,clean(path)].filter(Boolean).join('/');return result.href;}
urls.set(base.origin,{label:`${host}:${match[2]}`,player:url(instance.player||'/player'),status:url(instance.status||'/status')});}catch(_){}}
return Array.from(urls.values());}
function openProtected(url,title){const token=E('input',{type:'password','class':'cbi-input-password','aria-label':_('R2H token')});const formNode=E('form',{submit:ev=>{ev.preventDefault();if(!token.value)
return;const target=new URL(url);target.searchParams.set('r2h-token',token.value);window.open(target.href,'_blank','noopener,noreferrer');ui.hideModal();}},[E('p',{},_('Enter the R2H token for this instance.')),token,' ',E('button',{'class':'btn',type:'submit'},title),' ',E('button',{'class':'btn',type:'button',click:()=>ui.hideModal()},_('Cancel'))]);ui.showModal(title,[formNode]);token.focus();}
function shortcut(instance,url,title){const css='btn cbi-button cbi-button-action';return instance.protected?E('button',{'class':css,type:'button',click:()=>openProtected(url,title)},title):E('a',{'class':css,href:url,target:'_blank',rel:'noopener noreferrer'},title);}
function runningShortcuts(state){const links=(state.instances?.[INSTANCE]||[]).filter(instance=>instance.running).flatMap(instance=>playerUrls(instance,window.location.hostname).map(entry=>({instance,entry})));return links.map(({instance,entry})=>E('span',{'class':'naoki66-iptv-wrap'},[links.length>1?E('span',{},entry.label):'',shortcut(instance,entry.player,_('Open Web Player')),shortcut(instance,entry.status,_('Open Status Page'))]));}
return baseclass.extend({playlistControl,saveApply:async function(view,checked){applyListener?.abort();await view.handleSave();const changes=await uci.changes();window.sessionStorage.removeItem(applyKey);if(!Object.values(changes).some(entries=>entries.length))
return queueApply();const listener=applyListener=new AbortController();const timeout=window.setTimeout(()=>listener.abort(),300000);listener.signal.addEventListener('abort',()=>window.clearTimeout(timeout),{once:true});document.addEventListener('uci-reverted',()=>listener.abort(),{signal:listener.signal});document.addEventListener('uci-applied',()=>{listener.abort();void queueApply();},{signal:listener.signal});ui.changes.apply(checked);},status:function(){return getStatus().catch(()=>({}));},form:function(description){const map=new form.Map(INSTANCE,null,description);const section=map.section(form.TypedSection,'instance');section.anonymous=true;section.addremove=true;section.addbtntitle=_('Add instance');section.handleAdd=function(ev,name){const id=map.data.add(INSTANCE,this.sectiontype,name);for(const[key,value]of Object.entries(instanceDefaults))
map.data.set(INSTANCE,id,key,Array.isArray(value)?value.slice():value);return map.save(null,true);};return{map,section};},render:function(map,initial,onStatus){const summary=E('span',{'class':'naoki66-iptv-pill unknown',role:'status'});const serviceName=E('span',{'class':'naoki66-iptv-service'},INSTANCE);const notice=E('small',{role:'status'});const shortcuts=E('span',{'class':'naoki66-iptv-wrap'});let shortcutsKey,enabled=false;const restart=E('button',{'class':'btn cbi-button cbi-button-action',type:'button',click:restartNow},_('Restart service'));async function restartNow(){if(restart.disabled)
return;restart.disabled=true;restart.textContent=_('Restarting service…');let result='request_failed';try{result=await restartService();}catch(_){}
if(result==='ok')
ui.addNotification(null,E('p',{},_('rtp2httpd restarted.')));else
ui.addNotification(null,E('p',{},serviceErrors[result]||serviceErrors.request_failed),'danger');restart.textContent=_('Restart service');update(await getStatus().catch(()=>({})));}
function update(state){state=state||{};onStatus?.(state);const known=typeof state.running==='boolean';enabled=known&&state.enabled===true;const requested=appliedOperation();const pill=!known?'unknown':state.running?'up':state.enabled?'down':'off';summary.className='naoki66-iptv-pill '+pill;summary.textContent=!known?_('Status unavailable'):state.running?_('Running'):state.enabled?_('Stopped'):_('Not enabled');notice.textContent=!known?'':!state.enabled?_('Enable the instance below to start rtp2httpd.'):requested?serviceErrors[requested]||'':'';restart.disabled=!enabled;const key=JSON.stringify(state.instances?.[INSTANCE]);if(shortcutsKey!==key){shortcutsKey=key;shortcuts.replaceChildren(...runningShortcuts(state));}}
return Promise.resolve(map?.render()).then(node=>{update(initial);const panel=E('div',{'class':'cbi-section naoki66-iptv-panel'},[E('h2',{},_('IPTV Forwarding')),E('div',{'class':'naoki66-iptv-body'},[E('div',{'class':'naoki66-iptv-wrap naoki66-iptv-selection'},[summary,serviceName,notice,restart,shortcuts])])]);poll.add(()=>getStatus().then(update).catch(()=>update({})),2);const styles=E('style',{},panelStyle);return node?[styles,panel,node]:[styles,panel];});}});