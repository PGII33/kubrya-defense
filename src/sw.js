// Service worker : le jeu marche hors ligne et se met à jour seul. vite.config.ts y écrit la liste des fichiers et la version.
const FILES = __FILES__;
const CACHE = "kubrya-__VERSION__";

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES.map((file) => new Request(file, { cache: "reload" })))));
});
self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((key) => key.startsWith("kubrya-") && key !== CACHE).map((key) => caches.delete(key))))
    .then(() => self.clients.claim()));
});

/** La page vient du réseau, donc à jour ; sans réseau, ou s'il traîne, la copie locale prend le relais. */
async function page() {
  const saved = await caches.match("./");
  const network = fetch("./", { cache: "no-cache" }).then((response) => (response.ok || !saved ? response : saved));
  if (!saved) return network;
  const late = new Promise((resolve) => setTimeout(() => resolve(saved), 4000));
  return Promise.race([network, late]).catch(() => saved);
}
self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET" || !request.url.startsWith(self.registration.scope)) return;
  if (request.mode === "navigate") event.respondWith(page());
  // Le nom des autres fichiers change avec leur contenu : la copie locale est toujours la bonne.
  else event.respondWith(caches.match(request).then((saved) => saved ?? fetch(request)));
});
