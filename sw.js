// Tychikus 131. No private member data cached on a shared device.
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('fetch',()=>{});
const sharedUUID=id=>typeof id==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
self.addEventListener('push',e=>{
 let p=null;try{p=e.data?.json()}catch{}
 if(p?.type==='shared'&&sharedUUID(p.postId)){
  const id=p.postId.toLowerCase(),title=typeof p.title==='string'&&p.title?p.title.slice(0,100):'Tychikus · Bovenplaatselijk';
  const body=typeof p.body==='string'&&p.body?p.body.slice(0,180):'Er is een nieuw bovenplaatselijk bericht.';
  e.waitUntil(self.registration.showNotification(title,{body,tag:'tychikus-shared-'+id,icon:'./icon.png',data:{type:'shared',id}}));
 }else{
  e.waitUntil(self.registration.showNotification('Tychikus',{body:'Er is nieuwe informatie in de app.',tag:'tychikus',icon:'./icon.png'}));
 }
});
self.addEventListener('notificationclick',e=>{
 e.notification.close();
 const p=e.notification.data,id=p?.type==='shared'&&sharedUUID(p.id)?p.id.toLowerCase():null;
 e.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(clients=>{
  for(const c of clients){if(c.url.startsWith(self.registration.scope)&&!c.url.includes('/reset.html')){
   c.postMessage(id?{type:'TYCH_OPEN_SHARED',id}:{type:'TYCH_OPEN_START'});return c.focus()
  }}
  if(id){const url=new URL('./',self.registration.scope);url.searchParams.set('bovenplaatselijk',id);return self.clients.openWindow(url.href)}
  return self.clients.openWindow('./')
 }));
});
