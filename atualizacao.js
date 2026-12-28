// Atualização do app pelo servidor, sem APK novo (28/12/2026).
//
// Android: o plugin @capgo/capacitor-updater baixa a pasta do app (ZIP) do nosso servidor
// (/api/app/atualizacao), confere o SHA-256 e guarda. Aparece a faixa "Nova versão pronta ·
// toque para atualizar". Se o vendedor não tocar, a versão nova entra sozinha na próxima vez
// que o app abrir (nunca no meio do uso). Se a versão nova não abrir direito em 10 s, o plugin
// volta sozinho para a anterior e ela não é baixada de novo.
// iPhone: o app já vem do GitHub Pages; quando chega versão nova com o app aberto, a mesma faixa
// pede para tocar e recarregar.
// Quem recebe: Configuração › Parâmetros › App do vendedor (todos, ou só os logins de teste).

// Número da montagem do APK (o N de "0.6.N") que esta versão precisa. Só sobe quando a versão
// usa algo novo do Android (permissão, plugin): aí ela só vai para quem já tem esse APK.
const ATUALIZACAO_NATIVO_MINIMO = 0;
const ATUALIZACAO_PROCURAR_A_CADA = 60 * 60 * 1000;   // com o app aberto, de hora em hora

let atualizacaoPronta = null;   // {id, version} baixada e esperando
let atualizacaoProcurando = false, atualizacaoUltima = 0;

function versaoMaior(a, b) {
  const pa = String(a || "0").split(".").map(Number), pb = String(b || "0").split(".").map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = pa[i] || 0, y = pb[i] || 0;
    if (x !== y) return x > y;
  }
  return false;
}

function atualizacaoPlugin() {
  const P = window.Capacitor && window.Capacitor.Plugins;
  return P && P.CapacitorUpdater;
}

function faixaAtualizacao(texto, acao) {
  let f = document.getElementById("faixa-atualizacao");
  if (!f) {
    f = document.createElement("button");
    f.id = "faixa-atualizacao"; f.type = "button"; f.className = "faixa-atualizacao";
    document.body.appendChild(f);
  }
  f.textContent = texto;
  f.onclick = acao;
  f.hidden = false;
}

// Alguma tela de preencher aberta (ficha, proposta, Estou na obra)? Atualizar recarrega o app.
function telaDePreencherAberta() {
  return ["ficha", "proposta", "corrigir", "cart-ficha", "g-ficha"].some(id => {
    const el = document.getElementById(id);
    return el && el.classList.contains("ver");
  });
}

function aplicarAtualizacao() {
  const U = atualizacaoPlugin();
  const vai = () => {
    if (U && atualizacaoPronta) U.set({id: atualizacaoPronta.id}).catch(() => aviso("Não consegui atualizar. Tente de novo.", true));
    else location.reload();
  };
  if (telaDePreencherAberta()) {
    perguntar("Atualizar agora?", "O app vai fechar a tela aberta e abrir de novo (leva 2 segundos). " +
      "Salve antes o que estiver preenchendo: o que não foi salvo se perde.", [
        {texto: "Atualizar agora", classe: "principal", acao: vai},
        {texto: "Depois"}]);
  } else vai();
}

async function procurarAtualizacao(forcar) {
  const U = atualizacaoPlugin();
  if (!U || atualizacaoProcurando || atualizacaoPronta) return;
  if (!forcar && Date.now() - atualizacaoUltima < 5 * 60 * 1000) return;
  atualizacaoProcurando = true; atualizacaoUltima = Date.now();
  try {
    const token = typeof nuvem !== "undefined" && nuvem && nuvem.token;
    const r = await fetch(`${servidor()}/api/app/atualizacao`, {
      headers: token ? {Authorization: `Bearer ${token}`} : {}, cache: "no-store"});
    const d = await r.json();
    if (!d || !d.versao || !versaoMaior(d.versao, VERSAO_APP)) return;
    const nativo = await U.getBuiltinVersion().catch(() => ({version: ""}));
    const montagem = parseInt(String(nativo.version || "").split(".").pop(), 10) || 0;
    if (d.nativo_minimo && montagem < d.nativo_minimo) {
      faixaAtualizacao(`Versão ${d.versao} precisa do APK novo · peça ao gerente`, () => fecharFaixaAtualizacao());
      return;
    }
    const {bundles} = await U.list();
    // Já baixada (esperando) ou já deu erro (voltou sozinho): não baixa de novo.
    const mesma = (bundles || []).find(b => b.version === d.versao && b.status !== "deleted");
    if (mesma && mesma.status === "error") return;
    const b = mesma && (mesma.status === "pending" || mesma.status === "success") ? mesma
      : await U.download({url: d.url, version: d.versao, checksum: d.checksum});
    atualizacaoPronta = {id: b.id, version: d.versao};
    faixaAtualizacao(`⬆ Nova versão ${d.versao} pronta · toque para atualizar`, aplicarAtualizacao);
  } catch (e) {
    // Sem internet ou servidor dormindo: tenta de novo mais tarde, sem avisar.
  } finally { atualizacaoProcurando = false; }
}

function fecharFaixaAtualizacao() {
  const f = document.getElementById("faixa-atualizacao");
  if (f) f.hidden = true;
}

// Abriu o app: se uma versão nova já estava baixada, entra agora (antes de o vendedor começar).
async function iniciarAtualizacao() {
  const U = atualizacaoPlugin();
  if (!U) { iniciarAtualizacaoIphone(); return; }
  try { await U.notifyAppReady(); } catch (e) { /* APK sem o plugin */ return; }
  try {
    const {bundles} = await U.list();
    const espera = (bundles || []).filter(b => b.status === "pending" && versaoMaior(b.version, VERSAO_APP))
      .sort((a, b) => versaoMaior(a.version, b.version) ? -1 : 1)[0];
    if (espera) { await U.set({id: espera.id}); return; }
  } catch (e) { /* segue com a versão de agora */ }
  setTimeout(() => procurarAtualizacao(true), 8000);
  setInterval(() => { if (document.visibilityState === "visible") procurarAtualizacao(true); }, ATUALIZACAO_PROCURAR_A_CADA);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") procurarAtualizacao(false); });
}

// iPhone (PWA): o service worker novo assume sozinho; com o app aberto, a faixa pede para recarregar.
function iniciarAtualizacaoIphone() {
  if (!("serviceWorker" in navigator) || location.protocol !== "https:") return;
  let tinha = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!tinha) { tinha = true; return; }   // primeira instalação: nada mudou para o vendedor
    faixaAtualizacao("⬆ Nova versão do app · toque para atualizar", aplicarAtualizacao);
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") return;
    navigator.serviceWorker.getRegistration().then(r => r && r.update()).catch(() => {});
  });
}

iniciarAtualizacao();
