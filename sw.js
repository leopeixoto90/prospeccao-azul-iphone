// Azul Comercial 360 no iPhone (PWA): guarda o app no aparelho para abrir sem internet.
// Primeiro tenta a internet (para pegar a versão nova); sem internet, usa a cópia guardada.
// O mapa (imagens das ruas) não é guardado aqui: sem internet ele fica cinza, como no Android.
const CACHE = "prospeccao-azul-v18";
const ARQUIVOS = ["./", "./index.html", "./app.css", "./app.js", "./logo.png", "./icone-180.png", "./manifest.webmanifest",
  "./leaflet/leaflet.css", "./leaflet/leaflet.js", "./leaflet/MarkerCluster.css", "./leaflet/MarkerCluster.Default.css",
  "./leaflet/leaflet.markercluster.js",
  // Proposta (01/12/2026): o desenho do PDF, o logo e as fontes.
  "./proposta_pdf.js", "./propostas.js", "./gerente.js", "./carteira.js", "./recados.js", "./atualizacao.js", "./voltar.js", "./proposta/logo.png",
  "./fontes/LiberationSans-Regular.ttf", "./fontes/LiberationSans-Bold.ttf", "./fontes/LiberationSans-Italic.ttf", "./fontes/LiberationSans-BoldItalic.ttf",
  // PDF da proposta no iPhone (08/12/2026): o app monta o PDF sozinho.
  "./pdf/html2canvas.min.js", "./pdf/jspdf.umd.min.js"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ARQUIVOS)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
// Sinal fraco (28/12/2026): se a internet não responde em 3 s, abre pela cópia guardada e a
// resposta da internet, quando chegar, atualiza a cópia para a próxima vez.
self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  const daRede = fetch(e.request).then(r => {
    if (r.ok) { const copia = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copia)); }
    return r;
  });
  const guardada = () => caches.match(e.request, {ignoreSearch: true});
  e.respondWith(new Promise(ok => {
    let respondeu = false;
    const responder = r => { if (!respondeu && r) { respondeu = true; ok(r); } };
    const espera = setTimeout(() => guardada().then(responder), 3000);
    daRede.then(r => { clearTimeout(espera); responder(r); })
      .catch(() => { clearTimeout(espera); guardada().then(r => responder(r || caches.match("./index.html"))); });
  }));
  e.waitUntil(daRede.catch(() => {}));
});
