// Service worker de la variante collab : rouvre la page hors ligne. Aucun import (fichier servi tel quel).
// Au build collab, scripts/build.js remplace le jeton de version par l'empreinte du HTML construit.
// Il ne répond qu'aux navigations vers la page elle-même ; tout le reste (Supabase, Are.na, images) passe sans lui.
const VERSION = '9a9d000eda84';
const PREFIX = 'shootprep-';
const CACHE = PREFIX + VERSION;
const NETWORK_DELAY = 3000; // au-delà, la copie gardée répond

// navigation GET vers une page de notre scope (même origine)
function isOurNavigation(request, scope) {
  if (!request || request.mode !== 'navigate' || request.method !== 'GET') return false;
  return typeof request.url === 'string' && request.url.startsWith(scope);
}

// réponse réseau qu'on accepte de garder
function cacheable(res) {
  // une réponse redirigée ne peut pas être resservie à une navigation : on ne la garde pas
  return !!res && res.status === 200 && !res.redirected && res.type !== 'opaque' && res.type !== 'opaqueredirect';
}

// réseau d'abord (3 s), puis la copie ; une réponse 200 remplace la copie
async function answer(request, scope) {
  const cache = await caches.open(CACHE);
  const net = fetch(request).then(async (res) => {
    if (cacheable(res)) await cache.put(scope, res.clone());
    return res;
  });
  net.catch(() => {}); // évite une alerte si la copie répond avant
  let timer;
  const late = new Promise((resolve) => { timer = setTimeout(() => resolve(null), NETWORK_DELAY); });
  try {
    const res = await Promise.race([net, late]);
    if (res) return res;
  } catch (e) { /* réseau en erreur : la copie */ } finally { clearTimeout(timer); }
  const copy = await cache.match(scope);
  if (copy) return copy;
  return net; // pas de copie : on attend le réseau, son erreur reste celle du navigateur
}

async function install() {
  const cache = await caches.open(CACHE);
  await cache.add(new Request(self.registration.scope, { cache: 'reload' }));
}

async function cleanOldCaches() {
  const names = await caches.keys();
  await Promise.all(names.filter((n) => n.startsWith(PREFIX) && n !== CACHE).map((n) => caches.delete(n)));
  await self.clients.claim();
}

self.addEventListener('install', (e) => { e.waitUntil(install().then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(cleanOldCaches()); });
self.addEventListener('fetch', (e) => {
  if (!isOurNavigation(e.request, self.registration.scope)) return; // rien d'intercepté
  e.respondWith(answer(e.request, self.registration.scope));
});
