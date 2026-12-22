'use strict';
// Bovenplaatselijke publicaties. Geen gemeentegegevens in de lokale state opslaan.
const sharedBucket='tychikus-shared-files';
const sharedIdPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const sharedMimes={
 jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',webp:'image/webp',gif:'image/gif',
 pdf:'application/pdf',txt:'text/plain',doc:'application/msword',
 docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
 xls:'application/vnd.ms-excel',xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
 ppt:'application/vnd.ms-powerpoint',pptx:'application/vnd.openxmlformats-officedocument.presentationml.presentation'
};
const sharedTypeSet=new Set(Object.values(sharedMimes));
const sharedStatusLabels={pending:'Wacht op goedkeuring',published:'Gepubliceerd',rejected:'Afgewezen',withdrawn:'Ingetrokken'};
const sharedAudienceLabels={all:'Alle actieve gemeenten',selected:'Geselecteerde gemeenten',local_admins:'Alle plaatselijke beheerders'};
const sharedRouteParam='bovenplaatselijk';
let sharedPendingId=sharedValidId(new URLSearchParams(location.search).get(sharedRouteParam))||null;
let sharedWorking=false;
let sharedWorkingOwner='';
function sharedValidId(id){return typeof id==='string'&&sharedIdPattern.test(id)?id.toLowerCase():''}
function sharedOwner(){return ready&&accountId?accountId:''}
function sharedCurrent(owner,panel){return Boolean(owner&&ready&&accountId===owner&&(!panel||panel.isConnected))}
function sharedIsLocal(){return ready&&admin&&accountRole==='local'}
function sharedIsManager(){return ready&&admin&&(accountRole==='local'||isHead())}
function sharedCanStart(owner,panel){return sharedCurrent(owner,panel)&&!busy&&!sharedWorking}
function sharedBegin(owner){if(sharedWorking||!sharedCurrent(owner)||busy)return false;sharedWorking=true;sharedWorkingOwner=owner;return true}
function sharedEnd(owner){if(sharedWorkingOwner===owner){sharedWorking=false;sharedWorkingOwner=''}}
function sharedArray(data){if(!Array.isArray(data))throw Error('Ongeldig antwoord van de server.');return data}
async function sharedRpc(name,args){return check(await api.rpc(name,args||{}))}
function sharedText(value,max=16000){return String(value??'').slice(0,max)}
function sharedDate(s){const d=new Date(s);return s&&!Number.isNaN(+d)?d.toLocaleDateString('nl-BE',{day:'numeric',month:'long',year:'numeric'}):''}
function sharedLink(s){const u=safeURL(String(s??''));return u?'<p><a href="'+esc(u)+'" target="_blank" rel="noopener noreferrer">Meer informatie</a></p>':''}
function sharedBtn(label,action,id='',cls='small'){return '<button type="button" class="'+cls+'" data-shared-action="'+action+'"'+(id?' data-shared-id="'+esc(id)+'"':'')+'>'+esc(label)+'</button>'}
function sharedSource(p){return '<span class="tag shared-source">'+esc(sharedText(p.source,150)||'VPKB')+'</span>'}
function sharedNotice(text){return '<p class="muted" role="status">'+esc(text)+'</p>'}
function sharedError(panel,message){if(panel?.isConnected){panel.textContent='';const p=document.createElement('p');p.className='shared-error';p.setAttribute('role','alert');p.textContent=message;panel.append(p)}}
function sharedClearRoute(){
 sharedPendingId=null;
 try{const u=new URL(location.href);if(u.searchParams.has(sharedRouteParam)){u.searchParams.delete(sharedRouteParam);history.replaceState(history.state,'',u.pathname+u.search+u.hash)}}catch{}
}
function sharedInitialTab(){return sharedPendingId?'bovenplaatselijk':'start'}
function sharedPage(){
 return '<div class="pagehead"><div><h1>Bovenplaatselijk nieuws</h1><p>Mededelingen vanuit de VPKB en andere gemeenten.</p></div><div class="actions">'+
 (sharedIsManager()?sharedBtn('Beheer','manage','','small primary'):'')+sharedBtn('Vernieuwen','refresh-feed')+
 '</div></div><div class="card shared-filter"><label class="field">Berichten tonen<select data-shared-filter><option value="all">Alle berichten</option><option value="vpkb">Vanuit de VPKB</option><option value="church">Andere gemeenten</option></select></label>'+
 '<div data-shared-route></div></div><div data-shared-feed aria-live="polite">'+sharedNotice('Berichten laden…')+'</div>';
}
async function sharedMountFeed(auto=true){
 const panel=document.querySelector('[data-shared-feed]'), owner=sharedOwner();if(!panel||!owner)return;
 const seq=(Number(panel.dataset.seq)||0)+1;panel.dataset.seq=String(seq);
 const filter=document.querySelector('[data-shared-filter]');panel.innerHTML=sharedNotice('Berichten laden…');
 const current=()=>sharedCurrent(owner,panel)&&Number(panel.dataset.seq)===seq;
 try{
  const items=sharedArray(await sharedRpc('tychikus_shared_feed')).filter(p=>sharedValidId(p?.id));
  if(!current())return;
  const draw=()=>{
   if(!current())return;
   const mode=filter?.value||'all';
   const chosen=items.filter(p=>mode==='all'||mode===p.sourceKind);
   panel.innerHTML=chosen.length?chosen.map(p=>{
    const body=sharedText(p.body), short=body.length>260?body.slice(0,260).trimEnd()+'…':body;
    return '<article class="card shared-card">'+sharedSource(p)+' <span class="muted">'+esc(sharedDate(p.publishedAt))+'</span><h3>'+esc(sharedText(p.title,200))+'</h3><p class="shared-preview">'+esc(short)+'</p><div class="actions">'+sharedBtn('Lees meer','read',p.id,'small primary')+'</div></article>'
   }).join(''):'<div class="empty">Geen bovenplaatselijk nieuws.</div>';
  };
  if(filter)filter.onchange=draw;draw();
  const route=panel.parentElement?.querySelector('[data-shared-route]')||document.querySelector('[data-shared-route]');
  if(sharedPendingId){
   const target=items.find(p=>p.id===sharedPendingId);
   if(target){
    if(route)route.innerHTML=sharedBtn('Open het bericht uit uw melding','read',target.id,'primary');
    if(auto&&!$('#modal').innerHTML&&!prefsDirty()&&!busy&&!sharedWorking){await sharedRead(target.id);if(route?.isConnected)route.innerHTML=''}
   }else{
    sharedClearRoute();if(route)route.innerHTML=sharedNotice('Dit bericht is niet beschikbaar voor uw account of is verwijderd.');
   }
  }else if(route)route.innerHTML='';
 }catch(e){if(current())sharedError(panel,'Berichten konden niet worden geladen. Gebruik Vernieuwen.')}
}
async function sharedAttachments(id,owner,panel){
 const box=panel?.querySelector('[data-shared-attachments]');if(!box)return;
 try{
  const files=sharedArray(await sharedRpc('tychikus_shared_attachments',{p_publication:id}));
  if(!sharedCurrent(owner,panel))return;
  const valid=files.filter(f=>sharedValidId(f?.id)&&f.key===f.id&&sharedTypeSet.has(f.type));
  if(!valid.length){box.innerHTML='';return}
  box.innerHTML='<h3>Bijlagen</h3>'+valid.map(f=>{
   const name=sharedText(f.name,180), kb=Math.max(1,Math.round(Number(f.size)/1024));
   const img=String(f.type).startsWith('image/')?'<img class="shared-image" data-shared-image="'+esc(f.key)+'" alt="'+esc(name)+'" hidden loading="lazy">':'';
   return '<div class="shared-file">'+img+'<div class="shared-file-row"><span>'+esc(name)+' <small class="muted">('+esc(String(kb))+' kB)</small></span>'+sharedBtn('Download','download',f.id)+'</div></div>';
  }).join('');
  // Alleen toegelaten fototypes als blob; geen openbare of langlevende signed URL.
  for(const img of box.querySelectorAll('img[data-shared-image]')){
   if(!sharedCurrent(owner,panel)||!img.isConnected)break;
   try{
    const blob=check(await api.storage.from(sharedBucket).download(img.dataset.sharedImage));
    if(!sharedCurrent(owner,panel)||!img.isConnected)continue;
    if(blob&&['image/jpeg','image/png','image/webp','image/gif'].includes(blob.type)&&blob.size<=10485760){
      const url=URL.createObjectURL(blob);imageUrls.set(img,url);img.src=url;img.hidden=false;
    }
   }catch{/* downloadknop blijft beschikbaar */}
  }
 }catch(e){if(sharedCurrent(owner,panel))sharedError(box,'De bijlagen konden niet worden geladen. Open het bericht opnieuw.')}
}
function sharedFullPost(p,extra=''){
 const kind=p.sourceKind==='vpkb'?'VPKB':'Gemeente';
 return '<article class="shared-detail" data-shared-detail="'+esc(p.id)+'">'+sharedSource(p)+' <span class="muted">'+esc(kind+' · '+sharedDate(p.publishedAt||p.createdAt))+'</span><div class="shared-body">'+esc(sharedText(p.body))+'</div>'+sharedLink(p.url)+'<div data-shared-attachments aria-live="polite">'+sharedNotice('Bijlagen laden…')+'</div>'+extra+'</article>';
}
async function sharedRead(id){
 const owner=sharedOwner();if(!sharedCanStart(owner)||!sharedValidId(id))return;
 if(sharedPendingId===id)sharedClearRoute();
 modal('Bovenplaatselijk bericht','<div data-shared-loading>'+sharedNotice('Bericht laden…')+'</div>');
 const loading=$('#modal [data-shared-loading]');
 try{
  const rows=sharedArray(await sharedRpc('tychikus_shared_feed'));
  if(!sharedCurrent(owner,loading))return;
  const p=rows.find(p=>p.id===id);
  if(!p){sharedError(loading,'Dit bericht is niet beschikbaar voor uw account of is verwijderd.');return}
  modal(sharedText(p.title,200),sharedFullPost(p));
  const panel=$('#modal [data-shared-detail]');
  await sharedAttachments(p.id,owner,panel);
 }catch(e){if(sharedCurrent(owner,loading))sharedError(loading,'Het bericht kon niet worden geladen.')}
}
async function sharedDownload(id,button){
 const owner=sharedOwner(), panel=button.closest('[data-shared-detail]');
 if(!sharedCanStart(owner,panel)||!sharedValidId(id)||!sharedValidId(panel?.dataset.sharedDetail))return;
 button.disabled=true;
 try{
  const files=sharedArray(await sharedRpc('tychikus_shared_attachments',{p_publication:panel.dataset.sharedDetail}));
  if(!sharedCurrent(owner,panel))return;
  const f=files.find(x=>x.id===id&&x.key===id);
  if(!f)throw Error('Bijlage niet beschikbaar');
  const blob=check(await api.storage.from(sharedBucket).download(f.key));
  if(!sharedCurrent(owner,panel))return;
  const url=URL.createObjectURL(blob), a=document.createElement('a');
  a.href=url;a.download=sharedText(f.name,180).replace(/[\\/\u0000-\u001f]/g,'_')||'bijlage';document.body.appendChild(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),2000);
 }catch{if(sharedCurrent(owner,panel))notify('De bijlage kon niet worden gedownload.')}finally{if(button.isConnected)button.disabled=false}
}
function sharedAdminPage(kind='church'){
 const vpkb=isHead()&&kind==='vpkb', source=vpkb?'vpkb':'church';
 const title=vpkb?'VPKB-berichten':'Bovenplaatselijk nieuws';
 const intro=vpkb?'Publiceer officiële berichten vanuit de VPKB en beheer eerdere publicaties.':isHead()?'Behandel voorstellen van plaatselijke gemeenten en beheer goedgekeurde publicaties.':'Stel een bericht voor andere gemeenten voor en volg de goedkeuring.';
 const compose=vpkb?sharedBtn('Nieuw VPKB-bericht','compose','','primary'):!isHead()?sharedBtn('Nieuw voorstel','compose','','primary'):'';
 const statuses=vpkb?['published']:['pending','published','rejected'];
 return '<div class="card"><div class="pagehead"><div><h3>'+esc(title)+'</h3><p>'+esc(intro)+'</p></div><div class="actions">'+compose+sharedBtn('Vernieuwen','refresh-manage')+'</div></div><label class="field">Status<select data-shared-manage-filter><option value="all">Alle berichten</option>'+statuses.map(st=>'<option value="'+st+'">'+esc(sharedStatusLabels[st])+'</option>').join('')+'</select></label></div><div data-shared-manage="'+source+'" aria-live="polite">'+sharedNotice('Beheeroverzicht laden…')+'</div>';
}
function sharedPushSummary(h){
 if(!h)return '';
 if(!h.notifyRequested)return '<p class="muted">Geen pushmelding gevraagd.</p>';
 return '<div class="shared-history"><strong>Pushverzendgeschiedenis</strong><span>Opdrachten: '+esc(String(h.jobs??0))+' · In wachtrij: '+esc(String((Number(h.pending)||0)+(Number(h.working)||0)))+' · Verwerkt: '+esc(String(h.processed??0))+' · Verlopen: '+esc(String(h.expired??0))+'</span><small class="muted">Verwerkt betekent niet dat ontvangst op ieder apparaat is bevestigd.</small></div>';
}
async function sharedMountManage(){
 const panel=document.querySelector('[data-shared-manage]'),owner=sharedOwner();if(!panel||!owner||!sharedIsManager())return;
 const role=accountRole, source=panel.dataset.sharedManage==='vpkb'&&isHead()?'vpkb':'church', seq=(Number(panel.dataset.seq)||0)+1;panel.dataset.seq=String(seq);const filter=document.querySelector('[data-shared-manage-filter]');
 const current=()=>sharedCurrent(owner,panel)&&sharedIsManager()&&accountRole===role&&Number(panel.dataset.seq)===seq;
 panel.innerHTML=sharedNotice('Beheeroverzicht laden…');
 try{
  const posts=sharedArray(await sharedRpc('tychikus_shared_manage')).filter(p=>sharedValidId(p?.id)&&p.sourceKind===source);
  let histories=[];
  if(!current())return;
  if(isHead()){
   try{histories=sharedArray(await sharedRpc('tychikus_shared_push_history'))}catch{if(current())notify('Verzendgeschiedenis kon niet geladen worden.')}
  }
  if(!current())return;
  const history=new Map(histories.map(h=>[h.id,h]));
  const draw=()=>{
   if(!current())return;
   const mode=filter?.value||'all', chosen=posts.filter(p=>mode==='all'||p.status===mode);
   panel.innerHTML=chosen.length?chosen.map(p=>{
    let actions=sharedBtn('Open','manage-post',p.id,'small primary');
    if(isHead()&&p.status==='pending')actions+=sharedBtn('Goedkeuren','approve',p.id,'small')+sharedBtn('Afwijzen','reject',p.id,'small danger');
    if(isHead()&&p.status==='published')actions+=sharedBtn('Verwijderen','withdraw',p.id,'small danger');
    return '<article class="card shared-card">'+sharedSource(p)+' <span class="tag shared-status">'+esc(sharedStatusLabels[p.status]||p.status)+'</span><h3>'+esc(sharedText(p.title,200))+'</h3><p class="muted">'+esc(sharedDate(p.createdAt))+(p.audience?' · '+esc(sharedAudienceLabels[p.audience]||p.audience):'')+'</p>'+
      (p.decisionNote?'<p>'+esc(sharedText(p.decisionNote,1000))+'</p>':'')+(isHead()&&p.publishedAt?sharedPushSummary(history.get(p.id)):'')+'<div class="actions">'+actions+'</div></article>';
   }).join(''):'<div class="empty">'+(source==='vpkb'?'Geen VPKB-berichten in dit overzicht.':'Geen gemeentevoorstellen in dit overzicht.')+'</div>';
  };
  if(filter)filter.onchange=draw;draw();
 }catch{if(current())sharedError(panel,'Beheeroverzicht kon niet worden geladen.')}
}
async function sharedManagePost(id){
 const owner=sharedOwner(),role=accountRole;if(!sharedCanStart(owner)||!sharedIsManager()||!sharedValidId(id))return;
 modal('Bovenplaatselijk bericht','<div data-shared-loading>'+sharedNotice('Bericht laden…')+'</div>');
 const loading=$('#modal [data-shared-loading]');
 try{
  const p=sharedArray(await sharedRpc('tychikus_shared_manage')).find(p=>p.id===id);
  if(!sharedCurrent(owner,loading)||!sharedIsManager()||accountRole!==role)return;
  if(!p){sharedError(loading,'Bericht niet beschikbaar');return}
  let extra='<p><span class="tag">'+esc(sharedStatusLabels[p.status]||p.status)+'</span></p>';
  if(p.audience)extra+='<p>Doelgroep: '+esc(sharedAudienceLabels[p.audience]||p.audience)+'</p>';
  if(p.decisionNote)extra+='<p>'+esc(sharedText(p.decisionNote,1000))+'</p>';
  if(isHead()&&p.status==='pending')extra+='<div class="actions">'+sharedBtn('Goedkeuren','approve',p.id,'primary')+sharedBtn('Afwijzen','reject',p.id,'danger')+'</div>';
  if(isHead()&&p.status==='published')extra+='<div class="actions">'+sharedBtn('Verwijderen','withdraw',p.id,'danger')+'</div>';
  modal(sharedText(p.title,200),sharedFullPost(p,extra));
  await sharedAttachments(p.id,owner,$('#modal [data-shared-detail]'));
 }catch{if(sharedCurrent(owner,loading))sharedError(loading,'Het bericht kon niet worden geladen.')}
}
function sharedAudienceControls(churches){
 const active=churches.filter(c=>c.active===true&&Number.isSafeInteger(Number(c.id))&&Number(c.id)>0);
 return '<fieldset class="shared-audience"><legend>Doelgroep</legend><label class="checks"><input type="radio" name="audience" value="all" checked>Alle actieve gemeenten</label><label class="checks"><input type="radio" name="audience" value="selected">Geselecteerde gemeenten</label><div data-shared-churches hidden>'+
 active.map(c=>'<label class="checks"><input type="checkbox" name="church" value="'+esc(String(c.id))+'" disabled>'+esc(sharedText(c.name,150))+'</label>').join('')+
 (!active.length?'<p class="muted">Geen actieve gemeenten beschikbaar.</p>':'')+'</div><label class="checks"><input type="radio" name="audience" value="local_admins">Alle plaatselijke beheerders</label></fieldset>'+
 '<label class="checks"><input type="checkbox" name="notify">Ook een pushmelding versturen</label><p class="muted">De publicatie is ook leesbaar voor gebruikers die geen pushmeldingen ontvangen.</p>';
}
function sharedToggleAudience(form){
 const selected=form.elements.namedItem('audience')?.value==='selected', box=form.querySelector('[data-shared-churches]');
 if(box){box.hidden=!selected;for(const c of box.querySelectorAll('input'))c.disabled=!selected;}
}
function sharedAudienceData(form){
 const f=new FormData(form),a=String(f.get('audience')||'');if(!['all','selected','local_admins'].includes(a))throw Error('Selecteer een doelgroep.');
 const ids=a==='selected'?f.getAll('church').map(Number).filter(x=>Number.isSafeInteger(x)&&x>0):[];
 if(a==='selected'&&!ids.length)throw Error('Selecteer minstens één gemeente.');
 return {p_audience:a,p_churches:ids,p_notify:f.has('notify')};
}
function sharedFormError(form,text){const out=form.querySelector('[data-shared-form-status]');if(out){out.textContent=text;out.classList.add('shared-error');}}
function sharedFormStatus(form,text){const out=form.querySelector('[data-shared-form-status]');if(out){out.textContent=text;out.classList.remove('shared-error');}}
function sharedFileSpec(f){
 const ext=f.name.split('.').pop().toLowerCase(), type=(f.type||sharedMimes[ext]||'').toLowerCase();
 if(!sharedTypeSet.has(type))throw Error('Dit bestandstype is niet toegelaten: '+f.name);
 if(!f.size||f.size>10485760)throw Error('Maximaal 10 MB per bestand: '+f.name);
 if(f.name.length>180)throw Error('De bestandsnaam is te lang: '+f.name);
 return {file:f,name:f.name,type,size:f.size};
}
async function sharedCleanStaged(staged,owner){
 for(const f of staged){
  if(!sharedCurrent(owner))break;
  try{
   // Alleen verwijderen nadat de server de ongekoppelde reservering geannuleerd heeft.
   await sharedRpc('tychikus_shared_cancel_file',{p_id:f.id});
   if(!sharedCurrent(owner))break;
   check(await api.storage.from(sharedBucket).remove([f.key]));
  }catch{/* mogelijk al gekoppeld of verbinding weg: nooit blind verwijderen */}
 }
}
async function sharedUploadFiles(files,owner,form,staged){
 const specs=files.map(sharedFileSpec);if(specs.length>10)throw Error('Maximaal tien bijlagen per bericht.');
 for(let i=0;i<specs.length;i++){
  if(!sharedCurrent(owner,form)||!sharedIsManager())throw Error('Sessie gewijzigd. Open het beheer opnieuw.');
  const f=specs[i];sharedFormStatus(form,'Bijlage '+(i+1)+' van '+specs.length+' uploaden…');
  const r=await sharedRpc('tychikus_shared_reserve_file',{p_name:f.name,p_mime:f.type,p_size:f.size});
  if(!sharedValidId(r?.id)||r.key!==r.id)throw Error('Uploadreservering niet bevestigd.');
  staged.push(r);
  if(!sharedCurrent(owner,form)||!sharedIsManager())throw Error('Sessie gewijzigd.');
  check(await api.storage.from(sharedBucket).upload(r.key,f.file,{contentType:f.type,upsert:false}));
 }
 return staged.map(x=>x.id);
}
async function sharedCompose(initialBody=''){
 const owner=sharedOwner();if(!sharedCanStart(owner)||!sharedIsManager())return;
 const head=isHead();modal(head?'Nieuw VPKB-bericht':'Bovenplaatselijk bericht voorstellen','<div data-shared-loading>'+sharedNotice('Formulier laden…')+'</div>');
 const loading=$('#modal [data-shared-loading]');
 try{
  let churches=[];if(head)churches=sharedArray(await sharedRpc('tychikus_church_overview'));
  if(!sharedCurrent(owner,loading)||!sharedIsManager()||isHead()!==head)return;
  modal(head?'Nieuw VPKB-bericht':'Bovenplaatselijk bericht voorstellen',
    '<form data-shared-form="compose"><label class="field">Titel<input name="title" maxlength="200" required></label>'+
    '<label class="field">Bericht<textarea name="body" rows="8" maxlength="16000" required>'+esc(sharedText(initialBody))+'</textarea></label>'+
    '<label class="field">Externe link (https, optioneel)<input name="url" type="url" maxlength="2000" placeholder="https://"></label>'+
    '<label class="field">Foto’s en bijlagen<input name="files" type="file" multiple accept="'+esc(Object.keys(sharedMimes).map(x=>'.'+x).join(','))+'"></label><p class="muted">Maximaal 10 bestanden van 10 MB per bestand.</p>'+
    (head?sharedAudienceControls(churches):'<p class="notice">Uw voorstel, inclusief de gekozen bijlagen, wordt aan het hoofdbeheer bezorgd. Het is pas zichtbaar voor andere gemeenten na goedkeuring.</p>')+
    '<p role="status" data-shared-form-status></p><div class="modalfooter">'+b('cancel','close')+'<button type="submit" class="primary">'+(head?'Publiceren':'Voorstel indienen')+'</button></div></form>');
 }catch{if(sharedCurrent(owner,loading))sharedError(loading,'Het formulier kon niet worden geladen.')}
}
async function sharedApprove(id){
 const owner=sharedOwner();if(!sharedCanStart(owner)||!isHead()||!sharedValidId(id))return;
 modal('Voorstel goedkeuren','<div data-shared-loading>'+sharedNotice('Voorstel laden…')+'</div>');const loading=$('#modal [data-shared-loading]');
 try{
  const [posts,churches]=await Promise.all([sharedRpc('tychikus_shared_manage'),sharedRpc('tychikus_church_overview')]);
  if(!sharedCurrent(owner,loading)||!isHead())return;
  const p=sharedArray(posts).find(x=>x.id===id&&x.status==='pending');if(!p)throw Error('Voorstel niet beschikbaar');
  modal('Voorstel goedkeuren','<form data-shared-form="approve" data-id="'+esc(id)+'"><h3>'+esc(sharedText(p.title,200))+'</h3><p class="muted">Afkomstig van '+esc(sharedText(p.source,150))+'</p>'+sharedAudienceControls(sharedArray(churches))+'<p class="muted">Het voorstel wordt ongewijzigd gepubliceerd.</p><p role="status" data-shared-form-status></p><div class="modalfooter">'+b('cancel','close')+'<button type="submit" class="primary">Goedkeuren en publiceren</button></div></form>');
 }catch{if(sharedCurrent(owner,loading))sharedError(loading,'Voorstel kon niet worden geladen.')}
}
function sharedDecision(id,operation){
 const owner=sharedOwner();if(!sharedCanStart(owner)||!isHead()||!sharedValidId(id)||!['reject','withdraw'].includes(operation))return;
 const rejecting=operation==='reject',title=rejecting?'Voorstel afwijzen':'Bericht definitief verwijderen';
 const explanation=rejecting?'Het voorstel wordt niet gepubliceerd.':'Het bericht verdwijnt definitief uit de app en het beheeroverzicht. Gekoppelde bijlagen worden verwijderd. Nog wachtende pushmeldingen worden geannuleerd; meldingen die al zijn verzonden kunnen niet worden teruggenomen.';
 const note=rejecting?'<label class="field">Toelichting (optioneel)<textarea name="note" rows="4" maxlength="1000"></textarea></label>':'';
 modal(title,'<form data-shared-form="decision" data-id="'+esc(id)+'" data-operation="'+operation+'"><p>'+explanation+'</p>'+note+'<p role="status" data-shared-form-status></p><div class="modalfooter">'+b('cancel','close')+'<button type="submit" class="danger">'+(rejecting?'Voorstel afwijzen':'Verwijderen')+'</button></div></form>');
}
async function sharedSubmitForm(form){
 const owner=sharedOwner(), kind=form.dataset.sharedForm;
 if(!sharedIsManager()||!sharedCurrent(owner,form)||!sharedBegin(owner))return;
 const head=isHead(), submit=form.querySelector('button[type="submit"]'), staged=[];
 if(submit)submit.disabled=true;
 let attempted=false;
 try{
  let message='Opgeslagen.';
  if(kind==='compose'){
   const f=new FormData(form),title=String(f.get('title')||'').trim(),body=String(f.get('body')||'').trim(),raw=String(f.get('url')||'').trim(),url=raw?safeURL(raw):null;
   if(!title||!body)throw Error('Vul een titel en bericht in.');
   if(raw&&!url)throw Error('Gebruik een geldige https-link.');
   const targets=head?sharedAudienceData(form):null;
   const files=f.getAll('files').filter(z=>z instanceof File&&z.name);
   const p_files=await sharedUploadFiles(files,owner,form,staged);
   if(!sharedCurrent(owner,form)||!sharedIsManager()||isHead()!==head)throw Error('Sessie gewijzigd.');
   sharedFormStatus(form,head?'Publicatie opslaan…':'Voorstel opslaan…');
   attempted=true;
   const id=await sharedRpc(head?'tychikus_shared_vpkb_files':'tychikus_shared_submit_files',{p_title:title,p_body:body,p_url:url,p_files,...(targets||{})});
   if(!sharedValidId(id))throw Error('Opslaan niet bevestigd.');
   message=head?'Bericht gepubliceerd.':'Voorstel ingediend bij het hoofdbeheer.';
  }else if(kind==='approve'&&head){
   const targets=sharedAudienceData(form);attempted=true;await sharedRpc('tychikus_shared_approve',{p_id:form.dataset.id,...targets});message='Bericht goedgekeurd en gepubliceerd.';
  }else if(kind==='decision'&&head){
   const f=new FormData(form);
   attempted=true;await sharedRpc('tychikus_shared_decide',{p_id:form.dataset.id,p_operation:form.dataset.operation,p_note:String(f.get('note')||'').trim()||null});message=form.dataset.operation==='reject'?'Voorstel afgewezen.':'Bericht verwijderd.';
  }else throw Error('Geen beheerrechten.');
  if(!sharedCurrent(owner,form))return;
  close();adminTab=head&&(kind==='compose'||(kind==='decision'&&adminTab==='shared-vpkb'))?'shared-vpkb':'shared';go('beheer');notify(message);
 }catch(e){
  await sharedCleanStaged(staged,owner);
  if(sharedCurrent(owner,form))sharedFormError(form,(attempted?'Handeling niet bevestigd. Controleer het beheeroverzicht voordat u opnieuw probeert. ':'')+sharedText(e?.message||'Onbekende fout',500));
 }finally{sharedEnd(owner);if(submit?.isConnected)submit.disabled=false}
}
function sharedMountHomeNotice(){
 const panel=document.querySelector('[data-shared-home]'), owner=sharedOwner();
 if(!panel||!owner||!isHead())return;
 sharedRpc('tychikus_shared_manage').then(rows=>{
  if(!sharedCurrent(owner,panel)||!isHead()||!Array.isArray(rows))return;
  const count=rows.filter(p=>p.sourceKind==='church'&&p.status==='pending').length;
  panel.innerHTML=count?'<button type="button" class="moderation-banner" data-shared-action="manage"><span>🔔</span><span><strong>Bovenplaatselijke voorstellen ('+count+')</strong><small>Bekijk de voorstellen die nog op goedkeuring wachten.</small></span><span>→</span></button>':'';
 }).catch(()=>{});
}
function sharedOpenPending(id){
 const valid=sharedValidId(id);if(!valid)return;
 sharedPendingId=valid;
 if(!ready)return;
 if($('#modal').innerHTML||prefsDirty()||busy||sharedWorking){notify('Er is een bovenplaatselijk bericht. Sla uw wijzigingen op en open Bovenplaatselijk nieuws.');return}
 close();go('bovenplaatselijk');
}
document.addEventListener('change',e=>{
 const form=e.target.closest('form[data-shared-form]');if(form&&e.target.name==='audience')sharedToggleAudience(form);
});
document.addEventListener('submit',e=>{
 const form=e.target.closest('form[data-shared-form]');if(!form)return;
 e.preventDefault();e.stopPropagation();sharedSubmitForm(form);
},true);
document.addEventListener('click',e=>{
 const button=e.target.closest('[data-shared-action]');if(!button)return;
 e.preventDefault();e.stopPropagation();
 if(!ready||busy||sharedWorking)return;
 const action=button.dataset.sharedAction,id=sharedValidId(button.dataset.sharedId);
 switch(action){
  case 'manage':if(sharedIsManager())manage('shared');break;
  case 'refresh-feed':sharedMountFeed();break;
  case 'refresh-manage':sharedMountManage();break;
  case 'read':if(id)sharedRead(id);break;
  case 'manage-post':if(id)sharedManagePost(id);break;
  case 'download':if(id)sharedDownload(id,button);break;
  case 'compose':sharedCompose();break;
  case 'compose-from-chat':{
   if(!sharedIsManager())break;
   const chat=$('#modal form[data-form="chat"]');
   if(chat?.querySelector('input[type="file"]')?.files?.length&&!window.confirm('Selecteer uw bijlagen opnieuw in het bovenplaatselijke formulier. Wilt u verdergaan?'))break;
   sharedCompose(chat?.querySelector('textarea[name="body"]')?.value||'');break;
  }
  case 'approve':if(id)sharedApprove(id);break;
  case 'reject':case 'withdraw':if(id)sharedDecision(id,action);break;
 }
});
navigator.serviceWorker?.addEventListener('message',e=>{
 if(e.data?.type==='TYCH_OPEN_SHARED')sharedOpenPending(e.data.id);
});
