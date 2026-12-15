// Guarda o app no aparelho para funcionar sem internet. A versão é trocada a cada publicação.
// O nome do cache NÃO começa com "atlas-": o app antigo (em antigo/) apaga os caches "atlas-*" que não são dele.
const VERSAO = "da3ca1403e93";
const PREFIXO = "preview-aparelho-";
const CACHE = PREFIXO + VERSAO;
// Leitor de fotos (OCR): guardado no primeiro uso e mantido entre versões (troque o número se os arquivos mudarem)
const CACHE_OCR = "preview-ocr-1";

self.addEventListener("install", (e) => {
  e.waitUntil(
    (async () => {
      const lista = await (await fetch("precache.json", { cache: "no-store" })).json();
      const c = await caches.open(CACHE);
      // Arquivos com hash já baixados pela tela inicial podem vir do cache HTTP.
      // Para o SQLite, guarde o binário a partir da cópia compactada, sem baixá-lo duas vezes.
      const motor = lista.find((f) => /^assets\/sqlite3-.*\.wasm$/.test(f));
      const compactado = motor && lista.includes(motor + ".gz") && typeof DecompressionStream !== "undefined";
      const arquivos = lista.filter((f) => !compactado || f !== motor);
      await c.addAll(arquivos.map((f) => new Request(f, { cache: f.startsWith("assets/") ? "default" : "reload" })));
      if (compactado) {
        try {
          const gz = await c.match(motor + ".gz", { ignoreVary: true });
          const dados = await new Response(gz.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
          if (!WebAssembly.validate(dados)) throw new Error("Motor inválido");
          await c.put(motor, new Response(dados, { headers: { "content-type": "application/wasm" } }));
        } catch {
          await c.add(motor);
        }
      }
    })(),
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    (async () => {
      for (const k of await caches.keys()) if ((k !== CACHE && k.startsWith(PREFIXO)) || (k !== CACHE_OCR && k.startsWith("preview-ocr-"))) await caches.delete(k);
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
      if (u.pathname.includes("/vendor/ocr/")) {
        const o = await caches.open(CACHE_OCR);
        const guardado = await o.match(r, { ignoreSearch: true, ignoreVary: true });
        if (guardado) return guardado;
        try {
          const resp = await fetch(r);
          if (resp.ok) await o.put(r, resp.clone());
          return resp;
        } catch {
          return new Response("Sem conexão: o leitor de fotos ainda não foi guardado neste aparelho.", { status: 503 });
        }
      }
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
