// App do Windows (PWA): guarda a "casca" do programa para abrir rápido.
// Os dados do estoque sempre vêm on-line do banco (nunca ficam velhos aqui).
const VERSAO = "almox-v8";
const CASCA = ["./", "index.html", "config.js", "supa-adapter.js", "supabase.js", "xlsx.full.min.js", "manifest.webmanifest", "icon-192.png", "icon-512.png"];
self.addEventListener("install", (e) => { e.waitUntil(caches.open(VERSAO).then((c) => c.addAll(CASCA)).then(() => self.skipWaiting())); });
self.addEventListener("activate", (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSAO).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin) return; // banco e login: sempre direto na internet
  // rede primeiro (pega a versão nova logo após publicar); sem internet, usa a cópia guardada
  e.respondWith(fetch(e.request).then((r) => { const cp = r.clone(); caches.open(VERSAO).then((c) => c.put(e.request, cp)); return r; }).catch(() => caches.match(e.request)));
});
