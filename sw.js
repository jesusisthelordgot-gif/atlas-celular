// Guarda o app no aparelho para funcionar sem internet. A versão é trocada a cada publicação.
// O nome do cache NÃO começa com "atlas-": o app antigo (em antigo/) apaga os caches "atlas-*" que não são dele.
const VERSAO = "275fc1b796b9";
const PREFIXO = "aparelho-";
const CACHE = PREFIXO + VERSAO;

self.addEventListener("install", (e) => {
  e.waitUntil(
    (async () => {
      const lista = await (await fetch("precache.json", { cache: "no-store" })).json();
      const c = await caches.open(CACHE);
      await c.addAll(lista.map((f) => new Request(f, { cache: "reload" })));
    })(),
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    (async () => {
      for (const k of await caches.keys()) if (k !== CACHE && k.startsWith(PREFIXO)) await caches.delete(k);
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("message", (e) => {
  if (e.data === "ativar") self.skipWaiting();
});

self.addEventListener("fetch", (e) => {
  const r = e.request;
  if (r.method !== "GET") return;
  const u = new URL(r.url);
  if (u.origin !== self.location.origin) return;
  // O app antigo (antigo/) e os testes publicados ao lado (teste/) têm vida própria: não respondê-los com o app
  for (const d of ["antigo/", "teste/"]) if (u.pathname.startsWith(new URL(d, self.registration.scope).pathname)) return;
  e.respondWith(
    (async () => {
      const c = await caches.open(CACHE);
      const salvo = await c.match(r, { ignoreSearch: true, ignoreVary: true });
      if (salvo) return salvo;
      if (r.mode === "navigate") {
        const inicio = (await c.match("index.html", { ignoreVary: true })) || (await c.match("./", { ignoreVary: true }));
        if (inicio) return inicio;
      }
      try {
        return await fetch(r);
      } catch {
        return new Response("Sem conexão e este arquivo não está guardado no aparelho.", { status: 503, headers: { "content-type": "text/plain; charset=utf-8" } });
      }
    })(),
  );
});
