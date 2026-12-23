/* Bagarre xlndr : cache hors ligne. Changer VERSION à chaque mise en ligne. */
const VERSION='bagarre-0.1.0';
const FILES=['./','index.html','legal.html','manifest.webmanifest','icon-192.png','icon-512.png','apple-touch-icon.png','xlndr-compte.js','peerjs.min.js','game.js','config.js',
 'kit/xlndr-kit.js','kit/modules/saison.js','kit/modules/xlndr-labo.js','kit/modules/xlndr-consent.js','kit/modules/xlndr-install.js','kit/collecte.json','kit/themes/themes.json'];
const themesCss=()=>fetch('kit/themes/themes.json',{cache:'no-cache'}).then(r=>r.ok?r.json():{themes:[]})
 .then(j=>(j.themes||[]).map(t=>'kit/themes/'+t.id+'/theme.css')).catch(()=>[]);
self.addEventListener('install',e=>{e.waitUntil(caches.open(VERSION).then(c=>c.addAll(FILES).then(themesCss).then(l=>Promise.allSettled(l.map(u=>c.add(u))))).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(n=>n!==VERSION).map(n=>caches.delete(n)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{if(e.request.method!=='GET'||new URL(e.request.url).origin!==location.origin)return;
 if(e.request.mode==='navigate'||e.request.destination==='document'){
  e.respondWith(fetch(e.request).then(r=>{if(r.ok&&r.type==='basic'){const c=r.clone();e.waitUntil(caches.open(VERSION).then(k=>k.put(e.request,c)))}return r})
   .catch(()=>caches.match(e.request,{ignoreSearch:true}).then(r=>r||caches.match('index.html'))));return}
 e.respondWith(caches.match(e.request,{ignoreSearch:true}).then(r=>r||fetch(e.request)))});
