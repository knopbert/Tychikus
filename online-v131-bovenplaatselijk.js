'use strict';
let api, signal, refreshTimer, refreshPending=false, pendingTimer, pendingCheckBusy=false, pushChanging=false, pushStatusSeq=0;
let registrationInfo=null;
const registrationParams=new URLSearchParams(location.search);
const registrationSlug=registrationParams.has('gemeente')?registrationParams.get('gemeente'):null;
function paintRegistration(){
 const label=$('#registrationNotice'), formLabel=$('#registrationChurch');
 const specific=registrationSlug!==null;
 const enabled=Boolean(specific&&window.TYCHIKUS_CONFIG?.allowApplications&&registrationInfo);
 $('#requestOpen').hidden=!enabled||$('#loginForm').hidden;
 label.hidden=!specific||$('#loginForm').hidden||!window.TYCHIKUS_CONFIG?.allowApplications;
 label.textContent=!specific?'':registrationInfo?'Gemeente: '+registrationInfo.name:'Deze aanmeldlink is niet beschikbaar. U kunt wel inloggen met een bestaand account.';
 formLabel.textContent=registrationInfo?'Gemeente: '+registrationInfo.name:'';
}
async function lookupRegistration(){
 registrationInfo=null;
 try{
  if(registrationParams.getAll('gemeente').length>1||registrationSlug!==null&&!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(registrationSlug))return null;
  const info=check(await api.rpc('tychikus_registration_info',{requested_slug:registrationSlug}));
  if(info&&typeof info.name==='string'&&typeof info.slug==='string'&&(registrationSlug===null||info.slug===registrationSlug))registrationInfo=info;
  return registrationInfo;
 }catch(e){return null;}
 finally{paintRegistration();}
}
const personalDefaults={enabled:false,national:true,local_news:true,events:false,changes:true,messages:true,roster:true,reminders:true,manager_notice:true,central_vpkb:true,shared_church:true,reminder_hours:24};
function membershipForm(id){const m=state.members.find(x=>x.id===id);if(!admin||!m)return;modal('Groepen van '+m.name,`<form data-form="membership" data-id="${esc(id)}">${state.groups.map(g=>`<label class="checks"><input type="checkbox" name="groups" value="${esc(g.id)}" ${(m.groupIds||[]).includes(g.id)?'checked':''}> ${esc(g.name)}</label>`).join('')||empty()}${formEnd()}`)}
function check(r){if(r.error)throw Error(r.error.message);return r.data}
function accept(data){revision=data.revision;accountRole=data.role;admin=accountRole==='head'||accountRole==='local';state=data.state;state.prefs={...personalDefaults,...state.prefs};baseline=copy(state)}
const equal=(x,y)=>JSON.stringify(x)===JSON.stringify(y);
function actionsForChanges(){let ops=[];const before=baseline, after=state;
 const own=after.members.find(m=>m.id===accountId), prev=before.members.find(m=>m.id===accountId);
 if(own&&prev&&(own.name!==prev.name||own.fullName!==prev.fullName||own.username!==prev.username||own.photoKey!==prev.photoKey))ops.push({op:'profile',value:{name:own.name,fullName:own.fullName||own.name,username:own.username||'',photoKey:own.photoKey||null}});
 if(admin){const diff={};for(const k of ['church','texts','menu','commentMode','photoMode','messageMode','groups','posts','events','rosters','magazines','downloads','training','photos','meditations','chats','registrations'])if(!equal(before[k],after[k]))diff[k]=after[k];if(Object.keys(diff).length)ops.push({op:'admin',value:diff});for(const m of after.members){const old=before.members.find(x=>x.id===m.id);if(old&&!equal(old.groupIds,m.groupIds))ops.push({op:'membership',id:m.id,value:m.groupIds||[]})}}
 else{
  for(const p of after.posts){const old=before.posts.find(x=>x.id===p.id);if(old)for(const c of p.comments||[])if(!(old.comments||[]).some(x=>x.id===c.id))ops.push({op:'comment',id:p.id,value:{text:c.text}})}
  for(const p of after.photos)if(!before.photos.some(x=>x.id===p.id))ops.push({op:'photo',value:p});
  for(const [ch,rows] of Object.entries(after.chats))for(const m of rows)if(!(before.chats[ch]||[]).some(x=>x.id===m.id))ops.push({op:'message',channel:ch,value:m});
  for(const r of after.registrations){const old=before.registrations.find(x=>x.eventId===r.eventId);if(!old||!equal(old.guests,r.guests))ops.push({op:'register',id:r.eventId,value:r.guests})}
  for(const r of before.registrations)if(!after.registrations.some(x=>x.id===r.id))ops.push({op:'cancel',id:r.id});
 }
 return ops;
}
async function save(){if(!ready||busy)throw Error('Even geen verbinding met de app.');busy=true;try{const actions=actionsForChanges();if(!actions.length&&equal(state.read,baseline.read)&&equal(state.prefs,baseline.prefs))return true;const data=check(await api.rpc('tychikus_commit',{expected:revision,candidate:{read:state.read,prefs:state.prefs},actions}));accept(data);return true}catch(e){state=copy(baseline);refreshPending=true;render();throw e}finally{busy=false}}
async function refresh(){if(!ready||busy||pushChanging||prefsDirty()||$('#modal').innerHTML||document.activeElement?.matches('input,textarea,select')){refreshPending=true;return}busy=true;try{const data=check(await api.rpc('tychikus_load'));if(data.revision!==revision||data.role!==accountRole||!equal(data.state.reminders||[],state.reminders||[])||refreshPending){accept(data);render()}refreshPending=false}catch(e){if(/Geen toegang|JWT expired|not authorized/i.test(e.message))showLogin('U hebt geen toegang meer.');else notify('Verbinding: '+e.message)}finally{busy=false}}
async function filePut(key,file){check(await api.storage.from('tychikus-files').upload(key,file,{contentType:file.type||'application/octet-stream',upsert:false}))}
async function fileGet(key){return check(await api.storage.from('tychikus-files').download(key))}
async function fileDelete(key){/* Shared files cannot be deleted from the browser; administrator cleans orphaned objects. */}
function showLogin(msg){clearInterval(pendingTimer);resetLoginPanels();ready=false;state=null;baseline=null;accountId='';admin=false;accountRole='member';clearInterval(refreshTimer);if(signal){api.removeChannel(signal);signal=null}$('.app').hidden=true;$('#loginPanel').hidden=false;$('#screen').innerHTML='';close();$('#loginStatus').textContent=msg||'Log in met uw e-mailadres en wachtwoord.'}
async function logout(){try{await setDevice(false,true)}catch{}await api.auth.signOut();showLogin('U bent uitgelogd.');}
function paintPushStatus(panel,status){
 if(!panel?.isConnected)return;
 const texts={checking:['Meldingsstatus controleren…','Even controleren…','enable-push',true],changing:['Meldingsinstelling wordt aangepast…','Even geduld…','enable-push',true],on:['✓ Meldingen zijn geactiveerd op dit apparaat','Meldingen uitschakelen','disable-push',false],off:['Meldingen zijn uitgeschakeld op dit apparaat','Meldingen activeren','enable-push',false],blocked:['Meldingen zijn geblokkeerd in uw browser of apparaat','Meldingen activeren','enable-push',false],unavailable:['Pushmeldingen zijn hier niet beschikbaar','Meldingen activeren','enable-push',false],error:['Meldingsstatus kon niet worden gecontroleerd','Opnieuw controleren','check-push',false]};
 const [label,action,act,disabled]=texts[status];panel.dataset.pushState=status;panel.querySelector('.push-state').textContent=label;const b=panel.querySelector('.push-toggle');b.textContent=action;b.dataset.act=act;b.disabled=disabled;
}
async function refreshPushStatus(){
 const panel=document.querySelector('[data-push-panel]');if(!panel||!ready)return;
 const seq=++pushStatusSeq,owner=accountId;const show=status=>{if(seq===pushStatusSeq&&ready&&owner===accountId)paintPushStatus(panel,status)};
 if(pushChanging){show('changing');return}
 try{
  if(!('serviceWorker' in navigator)||!('PushManager' in window)||!('Notification' in window)){show('unavailable');return}
  if(Notification.permission==='denied'){show('blocked');return}
  const reg=await navigator.serviceWorker.getRegistration();
  if(!reg||!reg.active){show('off');return}
  const sub=await reg.pushManager.getSubscription();
  if(!sub||Notification.permission!=='granted'){show('off');return}
  const active=check(await api.rpc('tychikus_device_status',{endpoint_url:sub.endpoint}));
  show(active===true?'on':'off');
 }catch(e){show('error')}
}
async function changePushDevice(on){
 if(pushChanging)return;pushChanging=true;++pushStatusSeq;paintPushStatus(document.querySelector('[data-push-panel]'),'changing');
 try{await setDevice(on)}finally{pushChanging=false;await refreshPushStatus()}
}
async function setDevice(on,silent=false){
 if(!('serviceWorker' in navigator)||!('PushManager' in window))throw Error('Pushmeldingen zijn op dit apparaat niet beschikbaar. Installeer op iPhone de app eerst op het beginscherm.');
 const reg=await navigator.serviceWorker.getRegistration();
 if(!reg||!reg.active)throw Error('Open de app opnieuw via HTTPS: de meldingsdienst is nog niet actief.');
 let sub=await reg.pushManager.getSubscription();
 if(!on){if(sub){check(await api.rpc('tychikus_undev',{endpoint_url:sub.endpoint}));await sub.unsubscribe()}if(!silent)notify('Meldingen op dit apparaat uitgeschakeld.');return}
 const raw=String(window.TYCHIKUS_CONFIG?.vapidPublicKey||'').trim();
 if(!raw)throw Error('Pushverzending nog niet geconfigureerd (push v3).');
 const label=raw.slice(0,6)+'…'+raw.slice(-6);
 let key;
 try{if(!/^[A-Za-z0-9_-]{87}$/.test(raw))throw Error('formaat');let b=raw.replace(/-/g,'+').replace(/_/g,'/');b=b.padEnd(Math.ceil(b.length/4)*4,'=');key=Uint8Array.from(atob(b),c=>c.charCodeAt(0));if(key.length!==65||key[0]!==4)throw Error('lengte');await crypto.subtle.importKey('raw',key,{name:'ECDSA',namedCurve:'P-256'},false,['verify']);}catch(e){throw Error('Push v3: ongeldige publieke sleutel ('+label+'). Vernieuw de app.');}
 if(await Notification.requestPermission()!=='granted')throw Error('Geen toestemming voor meldingen.');
 if(sub&&sub.options?.applicationServerKey){const old=new Uint8Array(sub.options.applicationServerKey);if(old.length!==key.length||old.some((v,i)=>v!==key[i])){check(await api.rpc('tychikus_undev',{endpoint_url:sub.endpoint}));if(!await sub.unsubscribe())throw Error('Push v3: oude registratie kon niet worden verwijderd.');sub=null;}}
 if(!sub){try{sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key});}catch(e){throw Error('Push v3: sleutel gecontroleerd ('+label+'), Chrome-registratie: '+e.message);}}
 const j=sub.toJSON();check(await api.rpc('tychikus_device',{endpoint_url:j.endpoint,public_key:j.keys.p256dh,auth_secret:j.keys.auth}));state.prefs.enabled=true;await save();render();notify('Meldingen op dit apparaat geactiveerd.');
}
// Stap 120: staged TOTP onboarding. Database enforcement is a separate step.
const mfaTrialLabel='Tychikus - authenticator';
async function mfaState(){
 const factors=check(await api.auth.mfa.listFactors());
 const level=check(await api.auth.mfa.getAuthenticatorAssuranceLevel());
 const verified=(factors.totp||[]).filter(f=>f.status==='verified');
 return {verified,all:factors.all||[],current:level.currentLevel,next:level.nextLevel};
}
function mfaPanel(title,intro){
 showLogin();
 $('#loginStatus').textContent='';
 for(const id of ['loginForm','registrationNotice','forgot','requestOpen','publicPrivacy'])$('#'+id).hidden=true;
 showResend(false);
 const panel=document.createElement('section');panel.id='mfaPanel';panel.className='mfa-panel';
 const h=document.createElement('h2');h.textContent=title;panel.append(h);
 const p=document.createElement('p');p.textContent=intro;panel.append(p);
 $('#loginPanel').append(panel);return panel;
}
function mfaButton(panel,label,fn,primary=false){
 const b=document.createElement('button');b.type='button';b.textContent=label;if(primary)b.className='primary';panel.append(b);b.onclick=fn;return b;
}
function mfaStatus(panel){const p=document.createElement('p');p.setAttribute('role','status');p.className='muted';panel.append(p);return p;}
function mfaDisable(panel,disabled){for(const b of panel.querySelectorAll('button,input,select'))b.disabled=disabled;}
async function mfaSignOut(panel,status,factorId){
 mfaDisable(panel,true);
 try{
  if(factorId){try{const current=await mfaState();if(current.all.some(f=>f.id===factorId&&f.status==='unverified'))await api.auth.mfa.unenroll({factorId});}catch{}}
  check(await api.auth.signOut({scope:'local'}));showLogin('U bent uitgelogd.');
 }catch{status.textContent='Uitloggen is niet gelukt. Probeer opnieuw.';mfaDisable(panel,false);}
}
function mfaCodeForm(panel,factors,trialFactor=null){
 const form=document.createElement('form');
 let selectFactor=null;
 if(factors.length>1){
  const label=document.createElement('label');label.className='field';label.textContent='Authenticator';selectFactor=document.createElement('select');
  factors.forEach((f,i)=>{const o=document.createElement('option');o.value=f.id;o.textContent=f.friendly_name||'Authenticator '+(i+1);selectFactor.append(o)});label.append(selectFactor);form.append(label);
 }
 const label=document.createElement('label');label.className='field';label.textContent='Code uit uw authenticator-app';
 const input=document.createElement('input');input.type='text';input.inputMode='numeric';input.autocomplete='one-time-code';input.pattern='[0-9]{6}';input.maxLength=6;input.required=true;label.append(input);form.append(label);
 const submit=document.createElement('button');submit.className='primary';submit.type='submit';submit.textContent='Code bevestigen';form.append(submit);panel.append(form);
 const status=mfaStatus(panel);mfaButton(panel,'Afbreken en uitloggen',()=>mfaSignOut(panel,status,trialFactor));
 form.onsubmit=async e=>{
  e.preventDefault();const code=input.value.trim();if(!/^[0-9]{6}$/.test(code))return;
  mfaDisable(panel,true);status.textContent='Code controleren…';
  try{
   check(await api.auth.mfa.challengeAndVerify({factorId:selectFactor?selectFactor.value:factors[0].id,code}));
   input.value='';const session=check(await api.auth.getSession()).session;
   const fresh=await mfaState();if(!session||fresh.current!=='aal2'||!fresh.verified.length)throw Error('Verificatie kon niet worden bevestigd.');
   panel.remove();await enter(session);
  }catch{if(panel.isConnected){status.textContent='De code kon niet worden bevestigd. Gebruik de actuele code en probeer opnieuw.';input.value='';mfaDisable(panel,false);input.focus();}}
 };
 input.focus();
}
function mfaChallenge(factors){
 const panel=mfaPanel('Tweestapsverificatie','Open uw authenticator-app en voer de huidige zescijferige code in.');
 mfaCodeForm(panel,factors);
}
function mfaOffer(session){
 const panel=mfaPanel('Beveilig uw hoofdbeheerdersaccount','Voeg een authenticator toe aan uw Tychikus-account. Tweestapsverificatie is vereist voor uw hoofdbeheerdersaccount.');
 const status=mfaStatus(panel);
 mfaButton(panel,'Authenticator instellen',async()=>{
  mfaDisable(panel,true);status.textContent='Authenticator voorbereiden…';
  try{
   const current=await mfaState();
   if(current.verified.length){await enter(check(await api.auth.getSession()).session);return;}
   for(const f of current.all){if(f.factor_type==='totp'&&f.status==='unverified'&&f.friendly_name===mfaTrialLabel)check(await api.auth.mfa.unenroll({factorId:f.id}));}
   const factor=check(await api.auth.mfa.enroll({factorType:'totp',friendlyName:mfaTrialLabel,issuer:'Tychikus'}));
   if(!factor?.id||!factor.totp?.secret)throw Error('Onvolledige authenticatorregistratie.');
   panel.replaceChildren();
   const h=document.createElement('h2');h.textContent='Authenticator koppelen';panel.append(h);
   const p=document.createElement('p');p.textContent='Scan de QR-code met uw authenticator-app, of voer de instelsleutel handmatig in. Deel deze sleutel niet.';panel.append(p);
   const qr=factor.totp.qr_code;
   if(typeof qr==='string'&&/^data:image\/svg\+xml[;,]/i.test(qr)){const img=document.createElement('img');img.src=qr;img.alt='QR-code voor uw authenticator';img.className='mfa-qr';panel.append(img);}
   const details=document.createElement('details');const sum=document.createElement('summary');sum.textContent='Instelsleutel handmatig invoeren';details.append(sum);const secret=document.createElement('code');secret.textContent=factor.totp.secret;secret.className='mfa-secret';details.append(secret);panel.append(details);
   mfaCodeForm(panel,[{id:factor.id}],factor.id);
  }catch{if(panel.isConnected){status.textContent='Instellen is niet gelukt. Probeer opnieuw of log uit.';mfaDisable(panel,false);}}
 },true);
 mfaButton(panel,'Uitloggen',()=>mfaSignOut(panel,status));
}

async function enter(session){clearInterval(pendingTimer);if(!session){showLogin();return}
 try{const mfa=await mfaState();if(mfa.current!=='aal2'&&(mfa.verified.length||mfa.next==='aal2')){if(!mfa.verified.length)throw Error('Geen geschikte authenticator gevonden.');mfaChallenge(mfa.verified);return}const required=check(await api.rpc('tychikus_my_mfa_required'));if(typeof required!=='boolean')throw Error('Ongeldige beveiligingsstatus.');if(required&&mfa.current!=='aal2'){mfaOffer(session);return}}
 catch(e){showLogin('Uw beveiligingsstatus kon niet worden gecontroleerd. Log opnieuw in.');return}
 accountId=session.user.id;try{const loaded=check(await api.rpc('tychikus_load'));$('#mfaPanel')?.remove();accept(loaded);ready=true;$('#loginPanel').hidden=true;$('.app').hidden=false;tab=sharedInitialTab();history.replaceState({tychikus:true,tab},'',location.pathname+location.search);render();showWelcome();if(session.user.user_metadata?.membership_request){const key='tychikus-approved-'+session.user.id;try{if(!localStorage.getItem(key)){notify('Uw lidmaatschapsaanvraag is goedgekeurd. Welkom bij Tychikus!');localStorage.setItem(key,'1')}}catch{}}if(signal)api.removeChannel(signal);signal=api.channel('tychikus-revision').on('postgres_changes',{event:'UPDATE',schema:'public',table:'tychikus_signal'},()=>{refreshPending=true;refresh()}).subscribe();clearInterval(refreshTimer);refreshTimer=setInterval(()=>{if(document.visibilityState==='visible')refresh()},15000)}catch(e){showLogin(e.message);if(/Geen toegang/i.test(e.message))await showPending(session)}}
function showResend(on){const b=$('#resendConfirmation');if(b)b.hidden=!on;}
function resetLoginPanels(){$('#mfaPanel')?.remove();$('#publicPrivacy').hidden=false;document.querySelectorAll('[data-show-password]').forEach(b=>{b.parentElement.querySelector('input').type='password';b.textContent='Toon';b.setAttribute('aria-pressed','false')});showResend(false);document.querySelector('#passwordSetup')?.remove();$('#requestForm').hidden=true;$('#pendingPanel').hidden=true;$('#pendingPanel').innerHTML='';$('#loginForm').hidden=false;$('#forgot').hidden=false;paintRegistration();}
function showPasswordSetup(){showLogin('Kies een nieuw wachtwoord.');$('#loginForm').hidden=true;$('#forgot').hidden=true;$('#requestOpen').hidden=true;showResend(false);const f=document.createElement('form');f.id='passwordSetup';f.innerHTML='<label class="field">Nieuw wachtwoord<input type="password" minlength="12" autocomplete="new-password" required></label><button class="primary">Opslaan</button>';$('#loginPanel').append(f);f.onsubmit=async e=>{e.preventDefault();const button=f.querySelector('button');button.disabled=true;try{check(await api.auth.updateUser({password:f.querySelector('input').value}));f.remove();resetLoginPanels();await enter(check(await api.auth.getSession()).session)}catch(e){$('#loginStatus').textContent=e.message;button.disabled=false}};}
function pendingMessage(status){
 const el=$('#requestState');if(!el)return;
 const messages={pending:'<div class="pending-check" aria-hidden="true">✓</div><h2 class="pending-title">Uw aanvraag is goed ontvangen</h2><p>Uw <span class="nowrap">e-mailadres</span> is bevestigd.</p><p>Uw aanvraag wordt nu beoordeeld door de plaatselijke beheerder.</p><p>Zodra uw aanvraag is goedgekeurd, ontvangt u per <span class="nowrap">e-mail</span> een bevestiging en kunt u inloggen.</p><p class="muted">U hoeft verder niets te doen. Sluit dit venster. Gebruik de link in de goedkeuringsmail zodra uw aanvraag is goedgekeurd.</p>',rejected:'<h2>Uw aanvraag is geweigerd</h2><p>Neem voor meer informatie contact op met de beheerder.</p>',inactive:'<h2>Uw account is niet actief</h2><p>Neem contact op met de beheerder.</p>',unconfirmed:'<h2>Bevestig uw e-mailadres</h2><p>Open uw bevestigingsmail.</p>',missing:'<h2>Lidmaatschap aanvragen</h2><p>Uw account heeft nog geen lidmaatschapsaanvraag.</p>',closed:'<h2>Aanvragen tijdelijk gesloten</h2><p>Neem contact op met de beheerder.</p>',error:'<h2>De status kon niet worden opgehaald</h2><p>Probeer later opnieuw in te loggen.</p>'};el.innerHTML=messages[status]||messages.error;const back=$('#pendingLogout');if(back)back.hidden=status==='pending';
}
async function finishPendingSession(status){
 clearInterval(pendingTimer);
 try{check(await api.auth.signOut({scope:'local'}));}
 catch(e){pendingMessage('error');const el=$('#requestState');if(el)el.textContent='Uw aanvraag is geregistreerd, maar de tijdelijke sessie kon niet worden afgesloten. Kies Terug naar inloggen om opnieuw te proberen.';return false;}
 showLogin();$('#registrationNotice').hidden=true;$('#loginForm').hidden=true;$('#forgot').hidden=true;$('#requestOpen').hidden=true;$('#publicPrivacy').hidden=true;$('#loginStatus').textContent='';
 const panel=$('#pendingPanel');panel.hidden=false;panel.innerHTML='<div id="requestState" role="status"></div>';
 if(status==='approved')panel.innerHTML='<div class="pending-check" aria-hidden="true">✓</div><h2 class="pending-title">Uw aanvraag is goedgekeurd</h2><p>U kunt nu gebruikmaken van Tychikus.</p><p class="muted">Sluit dit venster en gebruik de link in uw goedkeuringsmail om in te loggen.</p>';
 else pendingMessage(status);
 return true;
}
async function checkPending(session){if(pendingCheckBusy||ready||$('#pendingPanel').hidden)return;pendingCheckBusy=true;try{const result=check(await api.rpc('tychikus_my_membership_status'));if(result==='approved'||result==='existing')await finishPendingSession('approved');else if(result==='pending')await finishPendingSession('pending');else pendingMessage(result);}catch(e){if($('#requestState'))pendingMessage('error');}finally{pendingCheckBusy=false;}}
async function showPending(session){if(!session)return;$('#registrationNotice').hidden=true;$('#loginForm').hidden=true;$('#forgot').hidden=true;$('#requestOpen').hidden=true;$('#publicPrivacy').hidden=true;$('#loginStatus').textContent='';showResend(false);const el=$('#pendingPanel');el.hidden=false;el.innerHTML='<div id="requestState" role="status">Uw aanvraag wordt gecontroleerd…</div><div id="pendingRequestForm"></div><button id="pendingLogout" class="primary pending-back" type="button">Terug naar inloggen</button>';$('#pendingLogout').onclick=async()=>{try{check(await api.auth.signOut({scope:'local'}));showLogin()}catch(e){$('#requestState').textContent='Afsluiten van de sessie is niet gelukt. Probeer opnieuw.'}};
 const submit=async n=>{try{const result=check(await api.rpc('tychikus_request_membership',{request_name:n}));$('#pendingRequestForm').innerHTML='';if(result==='existing'||result==='approved'){await finishPendingSession('approved');return}if(result==='pending'){await finishPendingSession('pending');return}pendingMessage(result)}catch(e){$('#requestState').textContent=e.message}};
 try{const status=check(await api.rpc('tychikus_my_membership_status'));if(status==='missing'){if(!window.TYCHIKUS_CONFIG.allowApplications){pendingMessage('closed');return}const name=String(session.user.user_metadata?.name||'').trim();if(session.user.user_metadata?.membership_request&&name){await submit(name)}else{pendingMessage('missing');$('#pendingRequestForm').innerHTML='<form id="pendingName"><label class="field">Voornaam en achternaam<input name="name" required maxlength="120"></label><button type="submit">Aanvraag indienen</button></form>';$('#pendingName').querySelector('input').value=name;$('#pendingName').onsubmit=e=>{e.preventDefault();submit(String(new FormData(e.target).get('name')).trim())}}}else if(status==='approved'||status==='existing'){await finishPendingSession('approved')}else if(status==='pending'){await finishPendingSession('pending')}else pendingMessage(status);}catch(e){pendingMessage('error')}
 clearInterval(pendingTimer);
}
async function start(){const c=window.TYCHIKUS_CONFIG;if(!c?.url||!c?.publishableKey){$('#loginStatus').textContent='De app is nog niet aangesloten op de database. Neem contact op met de beheerder.';$('#loginForm').hidden=true;$('#forgot').hidden=true;return}if(!window.supabase){$('#loginStatus').textContent='De verbinding kon niet worden geladen. Vernieuw de pagina.';return}const linkType=new URLSearchParams(location.hash.slice(1)).get('type');let passwordFlow=linkType==='recovery';api=window.supabase.createClient(c.url,c.publishableKey);resetLoginPanels();await lookupRegistration();const resend=document.createElement('button');resend.id='resendConfirmation';resend.type='button';resend.textContent='Bevestigingsmail opnieuw versturen';resend.hidden=true;$('#forgot').after(resend);resend.onclick=async()=>{const email=$('#email').value.trim();if(!email){$('#loginStatus').textContent='Vul eerst uw e-mailadres in.';return}resend.disabled=true;try{check(await api.auth.resend({type:'signup',email,options:{emailRedirectTo:location.origin+location.pathname}}));$('#loginStatus').textContent='Als bevestiging nog nodig is, ontvangt u een nieuwe e-mail. Controleer ook uw spammap.'}catch(e){$('#loginStatus').textContent='Bevestigingsmail niet verstuurd: '+e.message}finally{resend.disabled=false}};$('#publicPrivacy').hidden=false;$('#publicPrivacy').onclick=async()=>{try{const d=check(await api.rpc('tychikus_public_privacy'));modal(d.privacyTitle||defaultText.privacyTitle, ['privacyDraft','privacyPurpose','privacyAccess','privacyPhotos','privacyGuests','privacyRetention','privacyRights'].map(k=>'<p>'+esc(d[k]??defaultText[k])+'</p>').join('')+'<p>'+esc(d.footerEmail||defaultText.footerEmail)+'</p>');const btn=$('#modal [data-act=close]');if(btn)btn.onclick=close}catch(e){$('#loginStatus').textContent=e.message}};$('#loginForm').addEventListener('submit',async e=>{e.preventDefault();const button=e.target.querySelector('button[type=submit]');button.disabled=true;$('#loginStatus').textContent='Bezig met aanmelden…';try{const d=check(await api.auth.signInWithPassword({email:$('#email').value.trim(),password:$('#password').value}));$('#password').value='';await enter(d.session)}catch(err){const unconfirmed=/email not confirmed/i.test(err.message);$('#loginStatus').textContent=unconfirmed?'Uw e-mailadres is nog niet bevestigd. Open de bevestigingsmail of vraag hieronder een nieuwe aan.':err.message;showResend(unconfirmed)}finally{button.disabled=false}});$('#forgot').onclick=async()=>{const email=$('#email').value.trim();if(!email){$('#loginStatus').textContent='Vul eerst uw e-mailadres in.';return}try{check(await api.auth.resetPasswordForEmail(email,{redirectTo:location.origin+location.pathname}));$('#loginStatus').textContent='Als uw account bestaat, ontvangt u een e-mail.'}catch(e){$('#loginStatus').textContent=e.message}};
$('#requestPrivacy').onclick=()=>$('#publicPrivacy').click();$('#requestOpen').onclick=async()=>{if(!await lookupRegistration())return;$('#registrationNotice').hidden=true;$('#requestStatus').textContent='';$('#requestForm').hidden=false;$('#publicPrivacy').hidden=true;$('#loginForm').hidden=true;$('#forgot').hidden=true;$('#requestOpen').hidden=true;showResend(false);$('#loginStatus').textContent='';};$('#requestBack').onclick=()=>showLogin();$('#requestForm').onsubmit=async e=>{e.preventDefault();if(!c.allowApplications)return;const expectedSlug=registrationInfo?.slug;const f=new FormData(e.target),button=e.target.querySelector('button[type=submit]');button.disabled=true;$('#requestStatus').textContent='Aanvraag wordt verwerkt…';try{const info=await lookupRegistration();if(!info||info.slug!==expectedSlug)throw Error('Deze aanmeldlink is niet meer beschikbaar. Gebruik de aanmeldlink van uw gemeente.');const d=check(await api.auth.signUp({email:String(f.get('email')).trim(),password:String(f.get('password')),options:{emailRedirectTo:location.origin+location.pathname,data:{name:String(f.get('name')).trim(),username:String(f.get('username')||'').trim()||String(f.get('name')).trim(),membership_request:true,church_slug:info.slug}}}));e.target.reset();if(d.session){await showPending(d.session)}else {showLogin();$('#registrationNotice').hidden=true;$('#email').value=String(f.get('email')).trim();$('#loginForm').hidden=true;$('#forgot').hidden=true;$('#requestOpen').hidden=true;$('#publicPrivacy').hidden=true;$('#loginStatus').textContent='';$('#pendingPanel').hidden=false;$('#pendingPanel').innerHTML='<h2>Bevestig uw e-mailadres</h2><p>Bedankt voor uw lidmaatschapsaanvraag.</p><p>U ontvangt een e-mail met een link om uw e-mailadres te bevestigen.</p><p>Na deze bevestiging wordt uw aanvraag beoordeeld door de plaatselijke beheerder.</p><p>Geen e-mail ontvangen? Controleer ook uw spamfolder.</p><button id="signupResend" type="button">Bevestigingsmail opnieuw versturen</button><p id="signupStatus" role="status"></p><button class="primary pending-back" id="signupBack" type="button">Terug naar inloggen</button>';$('#signupBack').onclick=()=>showLogin();$('#signupResend').onclick=async()=>{const btn=$('#signupResend');btn.disabled=true;try{check(await api.auth.resend({type:'signup',email:$('#email').value.trim(),options:{emailRedirectTo:location.origin+location.pathname}}));$('#signupStatus').textContent='Indien bevestiging nog nodig is, ontvangt u een nieuwe e-mail.'}catch(e){$('#signupStatus').textContent=e.message}finally{btn.disabled=false}};}}catch(err){$('#loginStatus').textContent=err.message;$('#requestStatus').textContent=err.message}finally{button.disabled=false}};
api.auth.onAuthStateChange((event,session)=>{if(event==='SIGNED_OUT')showLogin();if(event==='PASSWORD_RECOVERY'){passwordFlow=true;setTimeout(()=>{if(!$('#passwordSetup'))showPasswordSetup()},0)}});const d=check(await api.auth.getSession());if(passwordFlow&&d.session)showPasswordSetup();else if(linkType==='signup'&&d.session)await showPending(d.session);else await enter(d.session);if('serviceWorker'in navigator&&location.protocol==='https:')navigator.serviceWorker.register('./sw.js?v=131').then(()=>refreshPushStatus()).catch(console.warn)}
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&ready){refresh();refreshPushStatus()}});
document.addEventListener('click',e=>{const b=e.target.closest('[data-show-password]');if(!b)return;const input=b.parentElement.querySelector('input');const visible=input.type==='password';input.type=visible?'text':'password';b.textContent=visible?'Verberg':'Toon';b.setAttribute('aria-pressed',String(visible))});
$('#requestForm').addEventListener('invalid',e=>{$('#requestStatus').textContent=e.target.name==='password'?'Kies een wachtwoord van minimaal 12 tekens.':'Controleer de ingevulde velden.'},true);
navigator.serviceWorker?.addEventListener('message',e=>{if(e.data?.type==='TYCH_OPEN_START'&&ready){if(prefsDirty()||$('#modal').innerHTML){notify('Er is nieuwe informatie. Sla uw wijzigingen op en open Start.');refreshPending=true;return}close();go('start');refreshPending=true;refresh()}});
start().catch(e=>{showLogin(e.message)});
