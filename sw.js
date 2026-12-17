// No private member data cached on a shared device.
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('fetch',()=>{});
self.addEventListener('push',e=>e.waitUntil(self.registration.showNotification('Tychikus',{body:'Er is nieuwe informatie in de app.',tag:'tychikus',icon:'./icon.png'})));
self.addEventListener('notificationclick',e=>{e.notification.close();e.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(clients=>{for(const c of clients){if(c.url.startsWith(self.registration.scope)&&!c.url.includes('/reset.html')){c.postMessage({type:'TYCH_OPEN_START'});return c.focus()}}return self.clients.openWindow('./')}))});
