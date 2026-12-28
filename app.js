// Azul Comercial 360 · app do vendedor (fase 2: cartão, Prospecção e Mapa).
// Fase 3: ficha da obra (completar depois) e Validar e exportar.
// Fase 6: mapa novo do gerente (cartão com o mapa) e ⭐ prioridades.
// Mesmo jeito do Modo Rua do Comercial Azul: tudo fica no celular (IndexedDB) e anda por arquivo.
"use strict";

const VERSAO_APP = "0.23.5";
const BANCO = "prospeccao_azul";
const TIPO_CARTAO = "prospeccao_azul.cartao_do_vendedor";
// Versão para o computador (vendedor_web): o app manda uma cópia e recebe de volta o que mudou lá.
const TIPO_COPIA = "prospeccao_azul.copia_do_vendedor";
const TIPO_VOLTA = "prospeccao_azul.volta_do_computador";
const FORMATO_CARTAO = 1;
// Se o cartão não trouxer algum parâmetro, vale o mesmo padrão do programa do gerente.
const PARAM_PADRAO = {raio_duplicidade_m: 50, gps_precisao_m: 30, exportar_aviso_dias: 7,
  mapa_raios_m: [200, 500, 1000, 4000], mapa_raio_padrao_m: 500, local_ajuste_m: 150, local_ajuste_cidades: "",
  paradas_aviso_dias: 30, paradas_some_dias: 60, filial_alcance_km: 30};

// ═══════════════════════════════════════════════ Melhorias de 23/11/2026
// Visita x Telefone/Indicação: a localização só nasce do GPS, na obra. Obra por telefone
// (ou criada no computador do vendedor, com local colado) fica com "Falta visita" até o
// vendedor tocar "📍 Estou na obra" na ficha.
function faltaVisita(p) {
  if (!p || p.perdida) return false;
  return p.latitude == null || (p.origem === "computador" && !p.visitada_em);
}
// Recado do gerente que o vendedor ainda não marcou "✓ Feito".
function recadoPendente(p) { return !!(p && p.prioridade && !p.perdida && !p.recado_feito_em); }
const PRODUTOS = [["argamassa", "Argamassa"], ["concreto", "Concreto"], ["ambos", "Os dois"]];

// ═══════════════════════════════════════════════ Melhorias de 30/11/2026
// Obra PARADA: dias sem o VENDEDOR mexer (o que o gerente faz não conta). 30+ dias: "!" laranja;
// 60+ dias: sai do mapa (o chip 💤 mostra) e vai para o grupo 💤 Paradas da Lista.
// Perdida e fechada nunca ficam paradas. Mapa mestre: a dos outros segue as atualizações do dono.
function ultimaDoVendedor(p) {
  const minhas = pendente(p) || p.exportado_em ? (p.atualizado_em || "") : "";
  return [p.vendedor_em || "", minhas, p.criado_em || ""].reduce((a, b) => (b > a ? b : a), "");
}
function diasParada(p) {
  if (!p || p.perdida || p.fechada) return null;
  const t = ultimaDoVendedor(p).slice(0, 10);
  if (!t) return null;
  const dia = new Date(t + "T00:00:00"), hoje = new Date(agoraTexto().slice(0, 10) + "T00:00:00");
  return Math.max(0, Math.round((hoje - dia) / 86400000));
}
function parada(p) {
  const d = diasParada(p);
  if (d == null) return null;
  return d >= param("paradas_some_dias") ? "some" : d >= param("paradas_aviso_dias") ? "aviso" : null;
}
function textoParada(p) { const d = diasParada(p); return `! ${d} dias sem atualizar`; }
// Filiais da Azul (vêm no cartão): quadrado azul com "A" e a distância da mais perto.
function filiais() { return ((cartao && cartao.listas && cartao.listas.filiais) || []).filter(f => f.latitude != null); }
function filialMaisPerto(lat, lng) {
  if (lat == null) return null;
  let melhor = null;
  filiais().forEach(f => { const m = distancia(lat, lng, f.latitude, f.longitude); if (!melhor || m < melhor.m) melhor = {f, m}; });
  return melhor;
}
// Distância de carro (09/12): o servidor calcula uma vez e manda em p.rota {filial, km, ponto}.
// Vale só se a obra continua no mesmo ponto; senão (ou sem rota ainda) fica a linha reta, com "~".
function filialDaObra(p) {
  if (!p || p.latitude == null) return null;
  const r = p.rota, ponto = `${Number(p.latitude).toFixed(5)},${Number(p.longitude).toFixed(5)}`;
  const reta = filialMaisPerto(p.latitude, p.longitude);
  if (r && r.ponto === ponto && r.km != null) {
    const f = filiais().find(x => x.nome === r.filial);
    if (f) return {f, m: r.km * 1000, rota: true, reta: reta ? reta.m : null};
  }
  return reta ? {f: reta.f, m: reta.m, rota: false, reta: reta.m} : null;
}
function textoDist(fp) { return (fp.rota ? "" : "~") + fmtDist(fp.m); }

// prospeccoes = as que aparecem; locais = todas do celular (inclui as excluídas que ainda vão
// avisar o gerente no próximo envio).
let db = null, cartao = null, prospeccoes = [], locais = [];

// ═══════════════════════════════════════════════ Banco do celular
function abrirBanco() {
  return new Promise((ok, erro) => {
    // Versão 2 (01/12/2026): store "propostas" (as propostas feitas no celular, propostas.js).
    const r = indexedDB.open(BANCO, 2);
    r.onupgradeneeded = e => {
      const d = e.target.result;
      if (!d.objectStoreNames.contains("config")) d.createObjectStore("config");
      if (!d.objectStoreNames.contains("prospeccoes")) d.createObjectStore("prospeccoes", {keyPath: "codigo"});
      if (!d.objectStoreNames.contains("propostas")) d.createObjectStore("propostas", {keyPath: "codigo"});
    };
    r.onsuccess = e => ok(e.target.result);
    r.onerror = erro;
  });
}
function tx(store, modo, fn) {
  return new Promise((ok, erro) => {
    const t = db.transaction(store, modo); const s = t.objectStore(store); let res;
    const r = fn(s); if (r) r.onsuccess = e => { res = e.target.result; };
    t.oncomplete = () => ok(res); t.onerror = erro; t.onabort = erro;
  });
}
const guardar = p => tx("prospeccoes", "readwrite", s => s.put(p));
const todas = () => tx("prospeccoes", "readonly", s => s.getAll());
const lerConfig = chave => tx("config", "readonly", s => s.get(chave));
const gravarConfig = (chave, valor) => tx("config", "readwrite", s => s.put(valor, chave));

// ═══════════════════════════════════════════════ Utilidades
function codigo() {
  if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, c => {
    const r = Math.random() * 16 | 0; return (c === "x" ? r : (r & 0x3 | 0x8)).toString(16);
  });
}
function agoraTexto() {
  const d = new Date(), z = n => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())} ${z(d.getHours())}:${z(d.getMinutes())}:${z(d.getSeconds())}`;
}
function fmtData(t) { return t ? `${t.slice(8, 10)}/${t.slice(5, 7)}/${t.slice(2, 4)} ${t.slice(11, 16)}` : "—"; }
function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c])); }
function normal(t) { return (t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim(); }
function param(nome) {
  const p = cartao && cartao.parametros;
  return (p && p[nome] != null) ? p[nome] : PARAM_PADRAO[nome];
}
function etapas() { return (cartao && cartao.listas && cartao.listas.etapas) || []; }
function corEtapa(nome) { const e = etapas().find(x => x.nome === nome); return e ? e.cor : "#FFFFFF"; }
function corVendedor(p) {
  // Mapa mestre: a obra de outro vendedor leva o anel da cor dele.
  const dono = deOutro(p) && (cartao.vendedores || []).find(x => x.codigo === p.vendedor_codigo);
  if (dono) return dono.cor;
  return (cartao && cartao.vendedor && cartao.vendedor.cor) || "#10233A";
}
// Obra de outro vendedor (veio no mapa mestre): só para ver, não muda nem exporta.
function deOutro(p) {
  return !!(p && cartao && p.vendedor_codigo && p.vendedor_codigo !== cartao.vendedor.codigo && !pendente(p));
}
function nomeDono(p) {
  const v = (cartao && cartao.vendedores || []).find(x => x.codigo === p.vendedor_codigo);
  return v ? v.nome : "outro vendedor";
}
function concorrentes(segmento) {
  // "Não tem" fica de fora: quem não tem fornecedor marca "Não" no "Já tem fornecedor?".
  const l = (cartao && cartao.listas && cartao.listas.concorrentes) || [];
  return l.filter(c => c[segmento] && normal(c.nome) !== "nao tem");
}
function pendente(p) { return p.situacao === "novo" || p.situacao === "alterado"; }

// ═══════════════════════════════════════════════ Avisos e janelas
let tempoAviso = null;
function aviso(texto, erro) {
  const a = document.getElementById("aviso");
  a.textContent = texto; a.className = "aviso ver" + (erro ? " erro" : "");
  clearTimeout(tempoAviso); tempoAviso = setTimeout(() => { a.className = "aviso"; }, 3000);
}
function fecharJanela(el) { (typeof el === "string" ? document.getElementById(el) : el).classList.remove("ver"); }
function perguntar(titulo, texto, botoes, extra) {
  document.getElementById("j-titulo").textContent = titulo;
  document.getElementById("j-texto").textContent = texto || "";
  document.getElementById("j-extra").innerHTML = extra || "";
  const caixa = document.getElementById("j-botoes"); caixa.innerHTML = "";
  botoes.forEach(b => {
    const el = document.createElement("button");
    el.className = "botao " + (b.classe || ""); el.textContent = b.texto;
    el.onclick = () => { fecharJanela("janela"); if (b.acao) b.acao(); };
    caixa.appendChild(el);
  });
  document.getElementById("janela").classList.add("ver");
}

// ═══════════════════════════════════════════════ Cartão do vendedor
function escolherCartao() { const i = document.getElementById("arquivo-cartao"); i.value = ""; i.click(); }
function validarCartao(c) {
  if (!c || c.tipo !== TIPO_CARTAO) return "Este arquivo não é um cartão do vendedor do Azul Comercial 360.";
  if ((c.formato || 0) > FORMATO_CARTAO) return "Este cartão é de uma versão mais nova do programa. Peça o app atualizado ao Leonardo.";
  if (!c.vendedor || !c.vendedor.codigo || !c.vendedor.nome) return "O cartão está incompleto (sem o vendedor). Peça um novo ao Leonardo.";
  if (!c.listas || !Array.isArray(c.listas.etapas)) return "O cartão está incompleto (sem as listas). Peça um novo ao Leonardo.";
  return null;
}
function lerCartao(ev) {
  const arq = ev.target.files && ev.target.files[0];
  if (!arq) return;
  const leitor = new FileReader();
  leitor.onload = () => abrirArquivo(leitor.result);
  leitor.onerror = () => aviso("Não consegui ler o arquivo.", true);
  leitor.readAsText(arq);
}
// Mesmo caminho para o arquivo escolhido no ⋮ e para o que chega de fora
// (tocar no arquivo no WhatsApp › "Abrir com" ou "Compartilhar" › Azul Comercial 360).
function abrirArquivo(texto) {
  let novo;
  try { novo = JSON.parse(texto); } catch (e) { novo = null; }
  if (novo && novo.tipo === TIPO_VOLTA) { abrirVolta(novo); return; }
  if (novo && novo.tipo === TIPO_COPIA) {
    perguntar("Este arquivo é para o computador", "Ele é a cópia que o app gerou para abrir na versão do computador. No celular, abra o arquivo que o computador gerou de volta (\"PARA O CELULAR\").", [{texto: "Entendi", classe: "principal"}]);
    return;
  }
  const erro = validarCartao(novo);
  if (erro) { perguntar("Não deu para abrir", erro, [{texto: "Entendi", classe: "principal"}]); return; }
  usarCartao(novo);
}
// Cartão novo (do arquivo ou do login). Se é de outra pessoa e o celular tem obras, pergunta antes.
function usarCartao(novo, opcoes) {
  if (cartao && cartao.vendedor.codigo !== novo.vendedor.codigo && prospeccoes.length) {
    // Trocar de vendedor com prospecções no celular: pergunta se apaga as do vendedor anterior
    // (mantidas, elas viram "obra de outro vendedor", só para ver).
    const naoExportadas = locais.filter(p => (p.vendedor_codigo || cartao.vendedor.codigo) === cartao.vendedor.codigo && pendente(p)).length;
    perguntar("Este cartão é de outra pessoa",
      `O celular está com o cartão de ${cartao.vendedor.nome} e tem ${prospeccoes.length} prospecção(ões) guardada(s).\n` +
      `O cartão novo é de ${novo.vendedor.nome}. Quer apagar do celular as prospecções de ${cartao.vendedor.nome}?` +
      (naoExportadas ? `\n⚠ ${naoExportadas} delas ainda não foram para o gerente.` : ""), [
        {texto: `Usar o cartão de ${novo.vendedor.nome} e apagar as de ${cartao.vendedor.nome}`, classe: "perigo",
         acao: async () => { await apagarDoVendedor(cartao.vendedor.codigo); aplicarCartao(novo, opcoes); }},
        {texto: `Usar o cartão de ${novo.vendedor.nome} e manter as de ${cartao.vendedor.nome}`,
         acao: async () => { await marcarDono(cartao.vendedor.codigo); aplicarCartao(novo, opcoes); }},
        {texto: "Cancelar", acao: () => opcoes && opcoes.cancelou && opcoes.cancelou()}]);
    return;
  }
  return aplicarCartao(novo, opcoes);
}
// Arquivo que outro app (WhatsApp, Arquivos…) mandou abrir no Azul Comercial 360.
// O lado Android (android_java/ArquivoRecebidoPlugin.java) guarda o arquivo até o app pedir.
async function receberArquivoDeFora() {
  const P = window.Capacitor && window.Capacitor.Plugins;
  if (!P || !P.ArquivoRecebido) return;
  let r;
  try { r = await P.ArquivoRecebido.pegar(); } catch (e) { r = {erro: String(e)}; }
  if (!r || (!r.texto && !r.erro)) return;
  if (r.erro) { perguntar("Não deu para abrir", "Não consegui ler o arquivo que veio do outro app. Tente pelo ⋮ › 📂 Abrir cartão, mapa ou arquivo do computador.", [{texto: "Entendi", classe: "principal"}]); return; }
  abrirArquivo(r.texto);
}
async function aplicarCartao(novo, opcoes) {
  // opcoes.silencioso (sincronização pela internet): não redesenha a tela nem mostra a janela.
  opcoes = opcoes || {};
  // Mapa do gerente: troca as aprovadas pelas do mapa, mas nunca mexe no que ainda não foi exportado (§2.5).
  const mapaNovo = novo.mapa && Array.isArray(novo.mapa.prospeccoes) ? novo.mapa : null;
  let resumo = null;
  if (mapaNovo) {
    const doMapa = new Map(mapaNovo.prospeccoes.filter(p => p && p.codigo).map(p => [p.codigo, p]));
    // Exportada depois do último envio que o gerente recebeu: ainda não chegou lá, fica.
    const naoChegou = p => p.exportado_em && (!mapaNovo.envios_ate || p.exportado_em > mapaNovo.envios_ate);
    let guardadas = 0;
    for (const p of locais) {
      if (pendente(p) || doMapa.has(p.codigo)) continue;
      if (naoChegou(p)) { guardadas++; continue; }
      await tx("prospeccoes", "readwrite", s => s.delete(p.codigo));
    }
    for (const [cod, m] of doMapa) {
      const local = locais.find(p => p.codigo === cod);
      if (local && (pendente(local) || (naoChegou(local) && (local.atualizado_em || "") > (m.atualizado_em || "")))) {
        // O que o vendedor mudou e o gerente ainda não viu fica; só a ⭐ e o recado do gerente entram.
        // Recado que ele já marcou feito aqui (mesmo recado) continua feito.
        const mesmo = m.recado_id && local.recado_id === m.recado_id;
        local.prioridade = !!m.prioridade; local.prioridade_recado = m.prioridade_recado || null;
        local.recado_id = m.recado_id || null; local.recado_em = m.recado_em || null;
        if (!mesmo) { local.recado_feito_em = null; local.recado_resposta = null; }
        await guardar(local);
      } else {
        await guardar(Object.assign({historico: []}, m, {situacao: "aprovado", exportado_em: local ? local.exportado_em : undefined}));
      }
    }
    const outros = [...doMapa.values()].filter(p => p.vendedor_codigo && p.vendedor_codigo !== novo.vendedor.codigo).length;
    resumo = {obras: doMapa.size - outros, outros, estrelas: [...doMapa.values()].filter(p => p.prioridade).length, guardadas};
  }
  const trocouVendedor = !cartao || cartao.vendedor.codigo !== novo.vendedor.codigo;
  await gravarConfig("cartao", novo);
  cartao = novo;
  await recarregar();
  if (opcoes.silencioso && !trocouVendedor) {
    // O login virou (ou deixou de ser) de Gestão: troca o jeito do app.
    if (modoGerente !== !!novo.gerencia) { abaAtual = novo.gerencia ? "painel" : "prospeccao"; mostrarApp(); }
    return resumo;
  }
  mostrarApp();
  if (opcoes.depois) { opcoes.depois(resumo, trocouVendedor); return resumo; }
  if (resumo && !trocouVendedor) {
    perguntar("Mapa novo do gerente ✓",
      `${resumo.obras} obra${resumo.obras === 1 ? "" : "s"} no seu mapa.` +
      (resumo.outros ? `\n🗺 Mapa mestre: mais ${resumo.outros} obra${resumo.outros === 1 ? "" : "s"} dos outros vendedores, só para ver.` : "") +
      (resumo.estrelas ? `\n⭐ ${resumo.estrelas} recado${resumo.estrelas === 1 ? "" : "s"} do gerente: estão no topo da Lista. Abra a obra e toque em “✓ Feito” quando resolver.` : "") +
      "\nO que você ainda não exportou continua aqui, do jeito que estava.", [
        resumo.estrelas ? {texto: "⭐ Ver os recados", classe: "principal", acao: () => mostrarAba("lista")} : {texto: "Entendi", classe: "principal"},
        ...(resumo.estrelas ? [{texto: "Fechar"}] : [])]);
  } else aviso(`Pronto! O app agora é de ${novo.vendedor.nome}.`);
}
// Apaga do celular as prospecções de um vendedor (troca de cartão).
// Ao manter as obras de outro vendedor (troca de cartão ou de login), cada uma fica com o código
// do dono: as que ainda não tinham ido não vão em nome do vendedor novo (28/12/2026).
async function marcarDono(codigoVend) {
  for (const p of locais.filter(x => !x.vendedor_codigo)) {
    p.vendedor_codigo = codigoVend;
    await guardar(p);
  }
}
async function apagarDoVendedor(codigoVend) {
  for (const p of locais.filter(x => (x.vendedor_codigo || codigoVend) === codigoVend))
    await tx("prospeccoes", "readwrite", s => s.delete(p.codigo));
  await recarregar();
}
// Obras que sobraram de um cartão antigo: não são de quem usa o app nem de ninguém do mapa mestre.
function sobrasCartaoAntigo() {
  const conhecidos = new Set([cartao.vendedor.codigo, ...(cartao.vendedores || []).map(x => x.codigo)]);
  return locais.filter(p => p.vendedor_codigo && !conhecidos.has(p.vendedor_codigo));
}
function limparSobras() {
  const sobras = sobrasCartaoAntigo();
  perguntar("Apagar as obras do cartão antigo?",
    `${sobras.length} obra(s) ficaram no celular de um cartão antigo (aparecem como "obra de outro vendedor").\n` +
    "Elas somem só deste celular; o que já foi para o gerente continua no programa dele.", [
      {texto: `🗑 Apagar ${sobras.length} obra(s)`, classe: "perigo", acao: async () => {
        for (const p of sobras) await tx("prospeccoes", "readwrite", s => s.delete(p.codigo));
        await recarregar(); mostrarApp(); aviso("Pronto! As obras do cartão antigo saíram do celular.");
      }},
      {texto: "Cancelar"}]);
}
function abrirMenu() {
  const v = cartao.vendedor, sobras = sobrasCartaoAntigo().length;
  perguntar("Azul Comercial 360", `Vendedor: ${v.nome} (${v.codigo})${cartao.mapa_mestre ? "\n🗺 Mapa mestre: vê as obras de todos" : ""}\n${textoDoLogin()}App versão ${VERSAO_APP}`, [
    ...(conectado() ? [{texto: "🔄 Sincronizar agora", classe: "principal", acao: () => sincronizar(true)}] : []),
    // Com login, o mapa vem pela internet e o computador é o próprio site: não precisa de arquivo (28/12/2026).
    ...(conectado() ? [] : [{texto: "📂 Abrir cartão, mapa ou arquivo do computador", classe: "principal", acao: escolherCartao},
                            {texto: "💻 Gerar arquivo para o computador", acao: gerarCopia}]),
    ...(sobras ? [{texto: `🧹 Apagar obras do cartão antigo (${sobras})`, acao: limparSobras}] : []),
    ...rvBotoesDoMenu(),
    ...botoesDoLogin(),
    {texto: "Fechar"}],
    `<div class="linha"><span class="bolinha" style="background:#FFF;--anel:${esc(corVendedor())}"></span><span class="suave">Sua cor no mapa do gerente</span></div>`);
}

// ═══════════════════════════════════════════════ Abas e topo
let abaAtual = "prospeccao";
function mostrarApp() {
  document.getElementById("boas-vindas").hidden = true;
  document.getElementById("app").hidden = false;
  aplicarModoGerente();
  document.getElementById("quem").textContent = cartao.vendedor.nome + (modoGerente ? " · Gerência" : "");
  montarProspeccao();
  if (mapa) desenharMapa(true);
  mostrarAba(abaAtual);
  verificarAvisos();
}
function mostrarAba(nome) {
  abaAtual = nome;
  document.querySelectorAll(".abas button").forEach(b => b.classList.toggle("ativa", b.dataset.aba === nome));
  document.querySelectorAll(".vista").forEach(v => v.classList.toggle("ativa", v.id === "vista-" + nome));
  if (nome === "prospeccao") ligarGPS(); else desligarGPS();
  if (nome === "mapa") prepararMapa();
  if (nome === "lista") montarLista();
  if (nome === "propostas") montarPropostas();
  if (nome === "painel") montarPainel();
  if (nome === "glista") montarListaGerente();
  if (nome === "carteira") montarCarteira();
}
function atualizarSelo() {
  const pend = locais.filter(pendente), props = propostasPendentes().length;
  const selo = document.getElementById("selo");
  if (!nuvem) {
    const copia = document.getElementById("btn-copia"); if (copia) copia.hidden = false;
    const exportar = document.getElementById("btn-exportar"); if (exportar) exportar.hidden = false;
  }
  if (nuvem) { seloDaNuvem(selo, pend.length + props + rvQuantosPendentes()); return; }
  selo.textContent = pend.length || props ? `${pend.length + props} para exportar` : "tudo exportado ✓";
  const dias = param("exportar_aviso_dias");
  const velha = pend.some(p => (Date.now() - new Date(p.atualizado_em.replace(" ", "T")).getTime()) / 86400000 >= dias);
  selo.className = "selo" + (velha ? " vermelho" : (pend.length ? " amarelo" : ""));
}
async function recarregar() {
  locais = (await todas()) || [];
  locais.sort((a, b) => (b.criado_em || "").localeCompare(a.criado_em || ""));
  prospeccoes = locais.filter(p => !p.excluida);
  await carregarPropostas();
  atualizarSelo();
  if (mapa) desenharMapa(false);
  if (abaAtual === "lista") montarLista();
  if (abaAtual === "propostas") montarPropostas();
  if (abaAtual === "painel") montarPainel();
  if (abaAtual === "glista") montarListaGerente();
  if (abaAtual === "carteira") montarCarteira();
  if (modoGerente && gAberta) montarFichaGerente();
  // Com login: o que mudou vai sozinho para o gerente alguns segundos depois.
  if (conectado() && !sincronizando && (pacote().length || propostasPendentes().length))
    agendarSincronizar(nuvem.erro ? 60000 : 4000);   // sem internet: tenta de novo a cada minuto
}

// ═══════════════════════════════════════════════ GPS ao vivo (±30 m para ficar verde)
let vigia = null, leitura = null, gpsSalvo = null, meuPonto = null;
const ERRO_GPS = {1: "Permissão de localização negada", 2: "GPS indisponível", 3: "O GPS demorou demais"};
function ligarGPS() {
  if (vigia !== null || !navigator.geolocation) { if (!navigator.geolocation) mostrarGPS(); return; }
  vigia = navigator.geolocation.watchPosition(p => {
    leitura = {lat: p.coords.latitude, lng: p.coords.longitude, precisao: Math.round(p.coords.accuracy)};
    meuPonto = leitura;
    mostrarGPS();
  }, e => { leitura = null; mostrarGPS(ERRO_GPS[e && e.code] || "Erro no GPS"); },
  {enableHighAccuracy: true, maximumAge: 0, timeout: 30000});
}
function desligarGPS() {
  if (vigia !== null && navigator.geolocation) navigator.geolocation.clearWatch(vigia);
  vigia = null;
}
function mostrarGPS(erro) {
  const limite = param("gps_precisao_m");
  const caixa = document.getElementById("gps"), texto = document.getElementById("gps-texto");
  const prec = document.getElementById("gps-precisao"), barra = document.getElementById("gps-barra");
  const dica = document.getElementById("gps-dica");
  const assim = document.getElementById("gps-assim"), salvar = document.getElementById("gps-salvar");
  if (gpsSalvo) {
    caixa.className = "gps salvo";
    texto.textContent = "✓ Localização salva";
    prec.textContent = `±${gpsSalvo.precisao} m`;
    barra.style.width = "100%";
    dica.textContent = `${gpsSalvo.lat.toFixed(5)}, ${gpsSalvo.lng.toFixed(5)} · se andou até a obra, salve de novo.`;
    assim.hidden = true; salvar.disabled = !leitura; salvar.className = "botao"; salvar.textContent = "📍 Salvar de novo";
    return;
  }
  assim.hidden = false; salvar.textContent = "📍 Salvar";
  if (!navigator.geolocation || erro) {
    caixa.className = "gps"; texto.textContent = "⚠ " + (erro || "Este aparelho não tem GPS");
    prec.textContent = ""; barra.style.width = "0";
    dica.textContent = "Ligue a localização do celular e permita para o app.";
    assim.disabled = true; salvar.disabled = true; salvar.className = "botao";
    return;
  }
  if (!leitura) {
    caixa.className = "gps"; texto.textContent = "📡 Ligando o GPS…"; prec.textContent = ""; barra.style.width = "0";
    dica.textContent = `Espere um pouco: o GPS vai melhorando. O ideal é salvar com até ±${limite} m.`;
    assim.disabled = true; salvar.disabled = true; salvar.className = "botao";
    return;
  }
  const bom = leitura.precisao <= limite;
  caixa.className = "gps" + (bom ? " bom" : "");
  texto.textContent = bom ? "✓ Precisão boa, pode salvar" : "📡 Melhorando a precisão…";
  prec.textContent = `±${leitura.precisao} m`;
  barra.style.width = Math.max(8, Math.min(100, limite / leitura.precisao * 100)) + "%";
  dica.textContent = bom ? "Fique perto da obra e toque em Salvar."
    : `Espere uns segundos parado perto da obra: o botão fica verde com até ±${limite} m.`;
  assim.disabled = false;
  salvar.disabled = !bom; salvar.className = "botao" + (bom ? " ok" : "");
}
function salvarLocalizacao(assimMesmo) {
  if (!leitura) { aviso("Aguardando o GPS…"); return; }
  if (!assimMesmo && !gpsSalvo && leitura.precisao > param("gps_precisao_m")) return;
  gpsSalvo = Object.assign({}, leitura);
  mostrarGPS();
  aviso(`Localização salva (±${gpsSalvo.precisao} m)`);
}

// ═══════════════════════════════════════════════ Ditado
let ditado = null;
function ditar(campoId, botao) {
  const Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
  const status = document.getElementById(campoId + "-status");
  if (!Rec) { aviso("Ditado não disponível aqui: use o microfone do teclado.", true); return; }
  if (ditado) { ditado.parar(); return; }
  const campo = document.getElementById(campoId);
  const r = new Rec(); r.lang = "pt-BR"; r.continuous = true; r.interimResults = true;
  let base = campo.value; if (base && !base.endsWith(" ")) base += " ";
  let ligado = true;
  ditado = {parar: () => { ligado = false; r.stop(); botao.classList.remove("ouvindo"); botao.textContent = "🎤"; if (status) status.textContent = ""; ditado = null; }};
  r.onstart = () => { botao.classList.add("ouvindo"); botao.textContent = "⏹️"; if (status) status.textContent = "🎤 Ouvindo… toque para parar"; };
  r.onresult = e => {
    let parcial = "";
    for (let i = e.resultIndex; i < e.results.length; i++) {
      if (e.results[i].isFinal) base += e.results[i][0].transcript; else parcial += e.results[i][0].transcript;
    }
    campo.value = base + parcial;
  };
  r.onerror = e => { if (status) status.textContent = e.error === "not-allowed" ? "Permissão de microfone negada" : "Erro no ditado"; if (ditado) ditado.parar(); };
  r.onend = () => { if (ligado) r.start(); };
  r.start();
}

// ═══════════════════════════════════════════════ Aba Prospecção
let etapaEscolhida = null, temFornecedor = null, origemEscolhida = null;
function escolherOrigem(valor, soDesenhar) {
  if (!soDesenhar) origemEscolhida = origemEscolhida === valor ? null : valor;
  document.querySelectorAll("#p-origem .grande-origem").forEach(b => b.classList.toggle("on", b.dataset.origem === origemEscolhida));
  document.getElementById("p-local").hidden = origemEscolhida !== "visita";
  document.getElementById("p-telefone").hidden = origemEscolhida !== "telefone";
}
function montarProspeccao() {
  const caixa = document.getElementById("p-etapas"); caixa.innerHTML = "";
  etapas().forEach(e => {
    const c = document.createElement("span");
    c.className = "chip" + (e.nome === etapaEscolhida ? " on" : "");
    c.innerHTML = `<span class="bola" style="background:${esc(e.cor)}"></span>${esc(e.nome)}`;
    c.onclick = () => { etapaEscolhida = etapaEscolhida === e.nome ? null : e.nome; montarProspeccao(); };
    caixa.appendChild(c);
  });
  preencherFornecedores("p-concreto", "concreto");
  preencherFornecedores("p-argamassa", "argamassa");
  escolherTem(temFornecedor, true);
  escolherOrigem(origemEscolhida, true);
  mostrarGPS();
}
function preencherFornecedores(id, segmento) {
  const sel = document.getElementById(id), atual = sel.value;
  const lista = concorrentes(segmento);
  // "Não identificado" primeiro e de padrão (§2.2), depois os outros em ordem.
  lista.sort((a, b) => (normal(b.nome) === "nao identificado") - (normal(a.nome) === "nao identificado"));
  sel.innerHTML = lista.map(c => `<option>${esc(c.nome)}</option>`).join("");
  if (atual && lista.some(c => c.nome === atual)) sel.value = atual;
}
function escolherTem(valor, soDesenhar) {
  if (!soDesenhar) temFornecedor = temFornecedor === valor ? null : valor;
  document.querySelectorAll("#p-tem .chip").forEach(c => c.classList.toggle("on", c.dataset.tem === temFornecedor));
  document.getElementById("p-fornecedores").hidden = temFornecedor !== "sim";
}
function sugerir(campo) {
  const caixa = document.getElementById("p-sugestoes");
  const t = normal(campo.value), partes = t.split(/\s+/);
  caixa.innerHTML = "";
  if (t.length < 2) { caixa.hidden = true; return; }
  // Nomes da Carteira (como estão no ERP) também (28/12/2026): o nome sai igual e casa com a Curva ABC.
  const daCarteira = new Set((typeof carteiraObras === "function" ? carteiraObras() : []).map(o => (o.cliente || "").trim()).filter(Boolean));
  const nomes = [...new Set([...daCarteira, ...prospeccoes.map(p => (p.construtora || "").trim()).filter(Boolean)])];
  const achados = nomes.filter(n => partes.every(p => normal(n).includes(p)))
    .sort((a, b) => normal(a).indexOf(partes[0]) - normal(b).indexOf(partes[0]) || daCarteira.has(b) - daCarteira.has(a)).slice(0, 8);
  achados.forEach(n => {
    const item = document.createElement("div");
    item.textContent = daCarteira.has(n) ? `${n} · 💼 carteira` : n;
    item.addEventListener("pointerdown", e => { e.preventDefault(); campo.value = n; caixa.hidden = true; });
    caixa.appendChild(item);
  });
  caixa.hidden = !achados.length;
}
function fecharSugestoes() { document.getElementById("p-sugestoes").hidden = true; }
function lerFormulario() {
  const v = id => document.getElementById(id).value.trim();
  const sim = temFornecedor === "sim";
  const gps = origemEscolhida === "visita" && gpsSalvo;
  return {
    construtora: v("p-construtora"), obra: v("p-obra"), etapa: etapaEscolhida,
    tem_fornecedor: temFornecedor,
    fornecedor_concreto: sim ? v("p-concreto") : null,
    fornecedor_argamassa: sim ? v("p-argamassa") : null,
    observacao: v("p-obs"),
    origem: origemEscolhida || "visita",
    latitude: gps ? gpsSalvo.lat : null, longitude: gps ? gpsSalvo.lng : null,
    precisao: gps ? gpsSalvo.precisao : null,
    gps_latitude: gps ? gpsSalvo.lat : null, gps_longitude: gps ? gpsSalvo.lng : null,
  };
}
function limparProspeccao() {
  ["p-construtora", "p-obra", "p-obs"].forEach(id => { document.getElementById(id).value = ""; });
  etapaEscolhida = null; temFornecedor = null; gpsSalvo = null; origemEscolhida = null;
  montarProspeccao();
  document.getElementById("vista-prospeccao").scrollTop = 0;
}
async function salvarProspeccao() {
  if (ditado) ditado.parar();
  const f = lerFormulario();
  if (!f.construtora && !f.obra && !f.etapa && !f.observacao && f.latitude == null) { aviso("Preencha pelo menos um campo.", true); return; }
  if (!origemEscolhida) {
    aviso("Escolha como foi: 📍 Visita ou 📞 Telefone/Indicação.", true);
    document.getElementById("p-origem").scrollIntoView({block: "center", behavior: "smooth"});
    return;
  }
  if (origemEscolhida === "visita" && f.latitude == null) {
    perguntar("Falta salvar a localização", "Você marcou Visita: salve o GPS da obra antes.\nSe não está na obra, troque para Telefone/Indicação (ela fica com \"Falta visita\").", [
      {texto: "Voltar e salvar o GPS", classe: "principal", acao: () => document.getElementById("p-local").scrollIntoView({block: "center", behavior: "smooth"})},
      {texto: "Trocar para Telefone/Indicação", acao: () => { escolherOrigem("telefone"); conferirPerto(lerFormulario()); }}]);
    return;
  }
  conferirPerto(f);
}
function distancia(a1, o1, a2, o2) {
  if ([a1, o1, a2, o2].some(v => v == null)) return Infinity;
  const R = 6371000, r = Math.PI / 180, dA = (a2 - a1) * r, dO = (o2 - o1) * r;
  const x = Math.sin(dA / 2) ** 2 + Math.cos(a1 * r) * Math.cos(a2 * r) * Math.sin(dO / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}
function fmtDist(m) { return m < 1000 ? Math.round(m) + " m" : (m / 1000).toFixed(1).replace(".", ",") + " km"; }
function perto(f) {
  const raio = param("raio_duplicidade_m");
  // Só as obras do próprio vendedor (Leonardo, 23/12/2026): a triagem do gerente mostra quando
  // dois vendedores andam na mesma obra.
  const pelaDistancia = f.latitude == null ? [] : prospeccoes.filter(p => !deOutro(p) && p.latitude != null)
    .map(p => ({p, d: distancia(f.latitude, f.longitude, p.latitude, p.longitude)}))
    .filter(x => x.d <= raio).sort((a, b) => a.d - b.d);
  if (pelaDistancia.length) return pelaDistancia;
  // Sem GPS (telefone/indicação) ou nada perto: compara pelo nome da obra (28/12/2026).
  return mesmoNome(f).map(p => ({p, d: null}));
}
function mesmoNome(f) {
  const obra = normal(f.obra), constr = normal(f.construtora);
  if (obra.length < 4) return [];
  return prospeccoes.filter(p => !deOutro(p) && p.codigo !== f.codigo && !p.perdida && parecido(p.obra, f.obra)
    && (!constr || !normal(p.construtora) || parecido(p.construtora, f.construtora)));
}
function ondeEsta(x) { return x.d == null ? "Com o mesmo nome" : `A ${fmtDist(x.d)}`; }
function conferirPerto(f) {
  const lista = perto(f);
  if (!lista.length) { gravarNova(f); return; }
  // Igual ao Modo Rua: "É a mesma — atualizar" ou "Não é a mesma — salvar como nova".
  const x = lista[0], p = x.p;
  if (deOutro(p)) {
    // Obra de outro vendedor: não dá para atualizar; o gerente vê a parecida na triagem.
    perguntar(`Já tem uma obra de ${nomeDono(p)} aqui perto`,
      `${ondeEsta(x)}: ${p.obra || p.construtora || "sem nome"}${p.obra && p.construtora ? " · " + p.construtora : ""}\n` +
      `${p.etapa || "sem etapa"} · lançada em ${fmtData(p.criado_em)}\nSe for a mesma obra, não precisa lançar de novo.`, [
        {texto: "Não é a mesma — salvar como nova", classe: "principal", acao: () => gravarNova(f)},
        {texto: "Cancelar"}]);
    return;
  }
  perguntar(x.d == null ? "Já tem uma prospecção com esse nome" : "Já tem uma prospecção aqui perto",
    `${ondeEsta(x)}: ${p.obra || p.construtora || "sem nome"}${p.obra && p.construtora ? " · " + p.construtora : ""}\n` +
    `${p.etapa || "sem etapa"} · lançada em ${fmtData(p.criado_em)}` + (lista.length > 1 ? `\n(e mais ${lista.length - 1} perto)` : ""), [
      {texto: "É a mesma — atualizar", classe: "principal", acao: () => atualizarExistente(p, f)},
      {texto: "Não é a mesma — salvar como nova", acao: () => gravarNova(f)},
      {texto: "Cancelar"}]);
}
async function gravarNova(f) {
  const agora = agoraTexto();
  const p = Object.assign({
    codigo: codigo(), vendedor_codigo: cartao.vendedor.codigo, criado_em: agora, atualizado_em: agora,
    // Campos que o vendedor completa depois, na Lista (fase 3).
    tipo_obra: null, volume_m3: null, contatos: [], proposta_ativa: null, perdida: false, motivo_perda: null, motivo_perda_texto: null,
    cidade: null, bairro: null, historico: [], situacao: "novo", visitada_em: null,
    fechada: false, fechada_em: null, fechada_produto: null, fechada_volume_m3: null, perdida_preco_m3: null,
    fechada_volume_argamassa_m3: null, fechada_volume_concreto_m3: null,
  }, f);
  await guardar(p);
  await recarregar();
  limparProspeccao();
  aviso(p.latitude == null ? "Prospecção salva ✓ Ficou com \"Falta visita\" na Lista." : "Prospecção salva ✓");
  if (p.latitude != null) bairroSozinho(p.codigo);
}
const NOMES_CAMPOS = {construtora: "Construtora", obra: "Obra", etapa: "Etapa", tem_fornecedor: "Já tem fornecedor?",
  fornecedor_concreto: "Concreto de", fornecedor_argamassa: "Argamassa de", observacao: "Observação", latitude: "Localização"};
async function atualizarExistente(p, f) {
  // Só troca o que foi preenchido agora; a observação nova entra embaixo da antiga.
  const mudou = [];
  const trocar = (campo, valor) => {
    if (valor == null || valor === "" || valor === p[campo]) return;
    mudou.push({campo: NOMES_CAMPOS[campo] || campo, antes: p[campo] == null ? "" : p[campo], depois: valor});
    p[campo] = valor;
  };
  ["construtora", "obra", "etapa", "tem_fornecedor", "fornecedor_concreto", "fornecedor_argamassa"].forEach(c => trocar(c, f[c]));
  if (f.observacao && !(p.observacao || "").includes(f.observacao)) trocar("observacao", p.observacao ? p.observacao + "\n" + f.observacao : f.observacao);
  if (f.latitude != null && (p.latitude == null || (f.precisao || 999) < (p.precisao || 999))) {
    mudou.push({campo: "Localização", antes: p.latitude == null ? "" : `±${p.precisao} m`, depois: `±${f.precisao} m`});
    p.latitude = f.latitude; p.longitude = f.longitude; p.precisao = f.precisao;
    p.gps_latitude = f.latitude; p.gps_longitude = f.longitude;
    if (p.origem && p.origem !== "visita") p.visitada_em = agoraTexto();
  }
  if (!mudou.length) { limparProspeccao(); aviso("Nada novo para atualizar."); return; }
  p.atualizado_em = agoraTexto();
  p.historico = (p.historico || []).concat([{em: p.atualizado_em, mudancas: mudou}]);
  if (p.situacao === "aprovado") p.situacao = "alterado";
  await guardar(p);
  await recarregar();
  limparProspeccao();
  aviso("Prospecção atualizada ✓");
}

// ═══════════════════════════════════════════════ Aba Mapa
let mapa = null, grupoObras = null, grupoEu = null, marcadores = [], filtroEtapas = new Set(), verPerdidas = true, verOutros = true;
let grupoFiliais = null, verParadas = false, verFiliais = true, verAlcance = false;
try { verFiliais = localStorage.getItem("ver_filiais") !== "0"; verAlcance = localStorage.getItem("ver_alcance") === "1"; } catch (e) {}
function navegar(lat, lng) { return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}&travelmode=driving`; }
function prepararMapa() {
  if (!mapa) {
    mapa = L.map("mapa", {zoomControl: true, center: [-27.6, -48.55], zoom: 12});
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {maxZoom: 19, attribution: "© OpenStreetMap"}).addTo(mapa);
    // Muitos pinos perto viram uma bolinha com o número; tocar aproxima. Bem de perto aparecem todos.
    grupoObras = L.markerClusterGroup({maxClusterRadius: 50, disableClusteringAtZoom: 17, spiderfyOnMaxZoom: false,
      showCoverageOnHover: false}).addTo(mapa);
    grupoEu = L.layerGroup().addTo(mapa);
    grupoFiliais = L.layerGroup().addTo(mapa);
    proxRaio = param("mapa_raio_padrao_m");
    setTimeout(() => { mapa.invalidateSize(); desenharMapa(true); }, 60);
  } else setTimeout(() => mapa.invalidateSize(), 60);
  seguirGPS();
}
function icone(p) {
  // Miolo = cor da etapa · anel = cor do vendedor · pontinho azul = ainda não exportada · X vermelho = perdida.
  if (p.perdida) return L.divIcon({html: '<span class="xis">✕</span>', className: "pino", iconSize: [18, 18], iconAnchor: [9, 9], popupAnchor: [0, -9]});
  // ♥ azul = obra fechada · círculo tracejado laranja = pendente de visita (local colado no computador).
  if (p.fechada) return L.divIcon({html: '<span class="coracao">♥</span>', className: "pino", iconSize: [20, 20], iconAnchor: [10, 10], popupAnchor: [0, -10]});
  if (faltaVisita(p)) return L.divIcon({html: '<span class="pino-tracejado"></span>', className: "pino", iconSize: [16, 16], iconAnchor: [8, 8], popupAnchor: [0, -9]});
  const html = `<span class="bolinha${pendente(p) ? " nova" : ""}" style="background:${esc(corEtapa(p.etapa))};--anel:${esc(corVendedor(p))}"></span>`;
  const exclama = parada(p) ? '<span class="exclama-pino">!</span>' : "";
  if (recadoPendente(p) || (modoGerente && deOutro(p) && gEsperando(p))) return L.divIcon({html: `<span class="estrela-pino">★</span>${html}${exclama}`, className: "pino prioridade", iconSize: [14, 14], iconAnchor: [7, 7], popupAnchor: [0, -14]});
  return L.divIcon({html: html + exclama, className: "pino" + (exclama ? " parada" : ""), iconSize: [14, 14], iconAnchor: [7, 7], popupAnchor: [0, -9]});
}
function distanciaTexto(lat, lng) { return meuPonto ? `<div class="suave">📏 a ${fmtDist(distancia(meuPonto.lat, meuPonto.lng, lat, lng))} de você</div>` : ""; }
function fornecedorTexto(p) {
  if (p.tem_fornecedor === "nao") return "<div>Ainda sem fornecedor</div>";
  if (p.tem_fornecedor !== "sim") return "";
  return (p.fornecedor_concreto ? `<div>Concreto: ${esc(p.fornecedor_concreto)}</div>` : "") +
    (p.fornecedor_argamassa ? `<div>Argamassa: ${esc(p.fornecedor_argamassa)}</div>` : "");
}
function popup(p) {
  let h = `<div class="pop"><div class="titulo">${recadoPendente(p) ? "⭐ " : ""}${esc(p.obra || p.construtora || "Prospecção")}</div>`;
  if (recadoPendente(p)) h += `<div class="recado">Recado do gerente${p.prioridade_recado ? ": " + esc(p.prioridade_recado) : ""}</div>`;
  if (faltaVisita(p)) h += '<div class="recado" style="background:#FFEDD5;color:#C2410C">📞 Pendente de visita · criada pelo computador</div>';
  if (parada(p)) h += `<div class="recado parada">${textoParada(p)}${parada(p) === "some" ? " · 💤 parada" : ""}</div>`;
  if (modoGerente) h += gPopupExtra(p);
  if (deOutro(p)) h += `<div class="dono"><span class="bolinha" style="background:#FFF;--anel:${esc(corVendedor(p))}"></span>Obra de ${esc(nomeDono(p))}</div>`;
  if (p.obra && p.construtora) h += `<div>${esc(p.construtora)}</div>`;
  h += `<div>${esc(p.etapa || "sem etapa")}${p.perdida ? " · <b style=\"color:#A52828\">Perdida</b>" : ""}${p.fechada ? " · <b style=\"color:#1D4ED8\">♥ Fechada</b>" : ""}</div>`;
  h += fornecedorTexto(p);
  if (p.observacao) h += `<div class="suave">${esc(p.observacao)}</div>`;
  h += `<div class="suave">Lançada em ${fmtData(p.criado_em)}</div>`;
  if (pendente(p)) h += '<div class="pendente">Ainda não exportada para o gerente</div>';
  h += distanciaTexto(p.latitude, p.longitude);
  h += `<div class="acoes"><button class="forte" onclick="abrirFicha('${p.codigo}')">${deOutro(p) ? "👁 Ver ficha" : "✏️ Completar"}</button>` +
    `<a href="${navegar(p.latitude, p.longitude)}" target="_blank" rel="noopener">🧭 Navegar</a>` +
    `<button onclick="marcarRoteiro('${p.codigo}'); this.textContent = roteiro.has('${p.codigo}') ? '✓ No roteiro' : '+ Roteiro'">${roteiro.has(p.codigo) ? "✓ No roteiro" : "+ Roteiro"}</button></div></div>`;
  return h;
}
function passa(p) {
  if (p.perdida && !verPerdidas) return false;
  if (parada(p) === "some" && !verParadas) return false;
  if (!verOutros && deOutro(p) && !modoGerente) return false;
  if (modoGerente && !gPassaMapa(p)) return false;
  return !filtroEtapas.size || filtroEtapas.has(p.etapa);
}
function montarFiltros() {
  const chips = [`<span class="chip${filtroEtapas.size ? "" : " on"}" onclick="filtrarEtapa(null)">Todas</span>`]
    .concat(etapas().map((e, i) => `<span class="chip${filtroEtapas.has(e.nome) ? " on" : ""}" onclick="filtrarEtapa(${i})">` +
      `<span class="bola" style="background:${esc(e.cor)}"></span>${esc(e.nome)}</span>`))
    .concat([`<span class="chip${verPerdidas ? " on" : ""}" onclick="verPerdidas=!verPerdidas; desenharMapa(false)">✕ Perdidas</span>`])
    .concat(prospeccoes.some(deOutro) && !modoGerente ? [`<span class="chip${verOutros ? " on" : ""}" onclick="verOutros=!verOutros; desenharMapa(false)">👥 Dos outros</span>`] : [])
    .concat(prospeccoes.some(p => parada(p) === "some") ? [`<span class="chip${verParadas ? " on" : ""}" onclick="verParadas=!verParadas; desenharMapa(false)">💤 Paradas (${prospeccoes.filter(p => parada(p) === "some").length})</span>`] : [])
    .concat(filiais().length ? [`<span class="chip${verFiliais ? " on" : ""}" onclick="ligarFiliais('filiais')"><span class="filial-a mini">A</span>Filiais</span>`,
      `<span class="chip${verAlcance ? " on" : ""}" onclick="ligarFiliais('alcance')">◌ Alcance ${param("filial_alcance_km")} km</span>`] : [])
    .concat(chipCarteira() ? [chipCarteira()] : []);
  document.getElementById("filtros").innerHTML = (modoGerente ? gChipsMapa() + '<span class="g-sep"></span>' : "") + chips.join("");
}
function filtrarEtapa(i) {
  if (i === null) filtroEtapas.clear();
  else { const n = etapas()[i].nome; if (filtroEtapas.has(n)) filtroEtapas.delete(n); else filtroEtapas.add(n); }
  desenharMapa(false);
}
function ligarFiliais(qual) {
  if (qual === "filiais") verFiliais = !verFiliais; else verAlcance = !verAlcance;
  try { localStorage.setItem("ver_filiais", verFiliais ? "1" : "0"); localStorage.setItem("ver_alcance", verAlcance ? "1" : "0"); } catch (e) {}
  desenharMapa(false);
}
function desenharFiliais() {
  grupoFiliais.clearLayers();
  const km = param("filial_alcance_km");
  filiais().forEach(f => {
    if (verAlcance) L.circle([f.latitude, f.longitude], {radius: km * 1000, color: "#1E4FA8", weight: 1.5, dashArray: "6 6", fillOpacity: .04, interactive: false}).addTo(grupoFiliais);
    if (verFiliais) L.marker([f.latitude, f.longitude], {icon: L.divIcon({html: '<span class="filial-a">A</span>', className: "pino", iconSize: [24, 24], iconAnchor: [12, 12], popupAnchor: [0, -12]}), zIndexOffset: -500})
      .bindPopup(`<div class="pop"><div class="titulo">Filial ${esc(f.nome)}</div>${f.cidade && f.cidade !== f.nome ? `<div>${esc(f.cidade)}</div>` : ""}` +
        distanciaTexto(f.latitude, f.longitude) + `<div class="acoes"><a href="${navegar(f.latitude, f.longitude)}" target="_blank" rel="noopener">🧭 Navegar</a></div></div>`)
      .addTo(grupoFiliais);
  });
}
function desenharMapa(reenquadrar) {
  if (!mapa || !cartao) return;
  montarFiltros();
  desenharFiliais();
  desenharCarteira(mapa);
  grupoObras.clearLayers(); marcadores = [];
  const comGPS = prospeccoes.filter(p => p.latitude != null);
  comGPS.filter(passa).forEach(p => {
    const m = L.marker([p.latitude, p.longitude], {icon: icone(p)}).bindPopup(() => popup(p), {maxWidth: 290});
    grupoObras.addLayer(m); marcadores.push({p, m});
  });
  document.getElementById("mapa-vazio").hidden = comGPS.length > 0 || (verCarteira && pinosCarteira().length > 0);
  const semGPS = prospeccoes.length - comGPS.length;
  const outras = prospeccoes.filter(deOutro).length;
  if (modoGerente) document.getElementById("contagem").textContent = `${marcadores.length} no mapa · ${prospeccoes.length} obras de todos` +
    (semGPS ? ` · ${semGPS} sem local (só na Lista)` : "") + " · ★ = recado esperando";
  else document.getElementById("contagem").textContent = `${marcadores.length} no mapa · ${prospeccoes.length - outras} ${prospeccoes.length - outras === 1 ? "prospecção sua" : "prospecções suas"}` +
    (outras ? ` · ${outras} dos outros` : "") +
    (semGPS ? ` · ${semGPS} sem local (só na Lista)` : "") +
    (!verParadas && prospeccoes.some(p => parada(p) === "some") ? ` · ${prospeccoes.filter(p => p.latitude != null && parada(p) === "some").length} 💤 paradas fora do mapa` : "");
  if (reenquadrar && marcadores.length) mapa.fitBounds(L.featureGroup(marcadores.map(x => x.m)).getBounds(), {padding: [24, 24], maxZoom: 16});
  if (proxAtivo) aplicarProximo(false);
}

// 🎯 e 📍 "Estou próximo?": igual ao Modo Rua.
let seguindo = null;
function seguirGPS() {
  if (!navigator.geolocation || seguindo !== null) return;
  seguindo = navigator.geolocation.watchPosition(p => {
    meuPonto = {lat: p.coords.latitude, lng: p.coords.longitude, precisao: p.coords.accuracy};
    if (!grupoEu) return;
    grupoEu.clearLayers();
    L.circle([meuPonto.lat, meuPonto.lng], {radius: meuPonto.precisao, color: "#2563EB", weight: 1, fillOpacity: .12, interactive: false}).addTo(grupoEu);
    L.marker([meuPonto.lat, meuPonto.lng], {icon: L.divIcon({className: "", html: '<div class="eu"></div>', iconSize: [16, 16], iconAnchor: [8, 8]}), interactive: false, zIndexOffset: 1000}).addTo(grupoEu);
  }, () => {}, {enableHighAccuracy: true, maximumAge: 10000, timeout: 20000});
}
function centralizar() {
  if (!meuPonto) { aviso("Aguardando o GPS…"); seguirGPS(); return; }
  mapa.setView([meuPonto.lat, meuPonto.lng], Math.max(mapa.getZoom(), 16));
}
function posicao(timeout) {
  return new Promise((ok, erro) => {
    if (!navigator.geolocation) return erro({code: 2});
    navigator.geolocation.getCurrentPosition(
      p => ok({lat: p.coords.latitude, lng: p.coords.longitude, precisao: Math.round(p.coords.accuracy)}),
      erro, {enableHighAccuracy: true, timeout: timeout || 12000, maximumAge: 0});
  });
}
let proxAtivo = false, proxCentro = null, proxRaio = 500, proxCirculo = null, proxLista = [];
async function estouProximo() {
  const b = document.getElementById("btn-prox"); b.textContent = "⏳ Buscando GPS…";
  let p;
  try { p = await posicao(15000); }
  catch (e) {
    p = meuPonto;
    if (!p) { b.textContent = "📍 Estou próximo?"; aviso(ERRO_GPS[e && e.code] || "Não consegui sua posição", true); return; }
    aviso("Usando a última posição conhecida");
  }
  b.textContent = "📍 Estou próximo?";
  meuPonto = proxCentro = p; proxAtivo = true;
  b.hidden = true;
  document.getElementById("painel-prox").classList.add("ver");
  document.getElementById("btn-centro").classList.add("alto");
  aplicarProximo(true);
}
function montarRaios() {
  document.getElementById("prox-raios").innerHTML = param("mapa_raios_m").map(r =>
    `<span class="chip${r === proxRaio ? " on" : ""}" onclick="proxRaio=${Number(r)}; aplicarProximo(true)">${fmtDist(r)}</span>`).join("");
}
function aplicarProximo(enquadrar) {
  if (!proxAtivo || !proxCentro) return;
  if (proxCirculo) mapa.removeLayer(proxCirculo);
  proxCirculo = L.circle([proxCentro.lat, proxCentro.lng], {radius: proxRaio, color: "#0F4C81", weight: 2, fillOpacity: .07, interactive: false}).addTo(mapa);
  proxLista = [];
  marcadores.forEach(x => {
    const d = distancia(proxCentro.lat, proxCentro.lng, x.p.latitude, x.p.longitude), dentro = d <= proxRaio;
    x.m.setOpacity(dentro ? 1 : .2); x.m.setZIndexOffset(dentro ? 500 : 0);
    if (dentro) proxLista.push({x, d});
  });
  proxLista.sort((a, b) => a.d - b.d);
  montarRaios();
  const n = proxLista.length;
  document.getElementById("prox-cont").textContent = n ? `${n} obra${n > 1 ? "s" : ""} em ${fmtDist(proxRaio)}` : `Nenhuma em ${fmtDist(proxRaio)}`;
  const prec = Math.round(proxCentro.precisao || 0), g = document.getElementById("prox-gps");
  g.textContent = `GPS ±${prec} m` + (prec > proxRaio ? " ⚠ impreciso" : ""); g.className = prec > proxRaio ? "gps-ruim" : "dica";
  if (enquadrar) mapa.fitBounds(proxCirculo.getBounds(), {padding: [20, 20], maxZoom: 18});
  if (document.getElementById("lista-prox").classList.contains("ver")) abrirListaProx();
}
function sairProximo() {
  proxAtivo = false;
  if (proxCirculo) { mapa.removeLayer(proxCirculo); proxCirculo = null; }
  marcadores.forEach(x => { x.m.setOpacity(1); x.m.setZIndexOffset(0); });
  fecharListaProx();
  document.getElementById("painel-prox").classList.remove("ver");
  document.getElementById("btn-centro").classList.remove("alto");
  document.getElementById("btn-prox").hidden = false;
}
function abrirListaProx() {
  document.getElementById("lista-titulo").textContent = `📋 Próximas — ${proxLista.length} em ${fmtDist(proxRaio)}`;
  document.getElementById("lista-corpo").innerHTML = proxLista.length ? proxLista.map((x, i) => {
    const p = x.x.p;
    return `<div class="item"><div class="titulo">${esc(p.obra || p.construtora || "Prospecção")}</div>` +
      `<div class="suave">${fmtDist(x.d)} · ${esc(p.etapa || "sem etapa")}${p.perdida ? " · Perdida" : ""}</div>` +
      (p.obra && p.construtora ? `<div>${esc(p.construtora)}</div>` : "") + fornecedorTexto(p) +
      `<div class="linha"><button class="botao pequeno principal" onclick="abrirFicha('${p.codigo}')">${deOutro(p) ? "👁 Ver ficha" : "✏️ Completar"}</button>` +
      `<button class="botao pequeno" onclick="irPara(${i})">Ver no mapa</button>` +
      `<a class="botao pequeno" href="${navegar(p.latitude, p.longitude)}" target="_blank" rel="noopener">🧭 Navegar</a></div></div>`;
  }).join("") : '<div class="suave">Nenhuma obra neste raio.</div>';
  document.getElementById("lista-prox").classList.add("ver");
}
function fecharListaProx() { document.getElementById("lista-prox").classList.remove("ver"); }
function irPara(i) { const x = proxLista[i].x; fecharListaProx(); mapa.setView(x.m.getLatLng(), 18); setTimeout(() => x.m.openPopup(), 350); }

// ═══════════════════════════════════════════════ Aba Lista (A4)
function faltando(p) {
  const f = [];
  if (!p.tipo_obra) f.push("tipo de obra");
  if (p.volume_m3 == null || p.volume_m3 === "") f.push("volume");
  if (!p.contatos || !p.contatos.length) f.push("contato");
  if (p.proposta_ativa == null) f.push("proposta");
  return f;
}
// Filtro "O que falta": marca um ou mais itens; aparecem as obras que faltam qualquer um deles.
const FALTA_ITENS = [
  ["visita", "📍 Visita", p => faltaVisita(p)],
  ["construtora", "Construtora", p => !p.construtora],
  ["obra", "Nome da obra", p => !p.obra],
  ["etapa", "Etapa", p => !p.etapa],
  ["bairro", "Bairro", p => !p.bairro],
  ["tem_fornecedor", "Já tem fornecedor?", p => !p.tem_fornecedor],
  ["tipo_obra", "Tipo de obra", p => !p.tipo_obra],
  ["volume", "Volume", p => p.volume_m3 == null || p.volume_m3 === ""],
  ["contato", "Contato", p => !p.contatos || !p.contatos.length],
  ["proposta", "Proposta ativa?", p => p.proposta_ativa == null],
  ["recado", "★ Recado do gerente sem resposta", p => recadoPendente(p)],
  ["parada", "! Parada (sem atualizar)", p => !!parada(p)]];
let filtroFalta = new Set();
try { filtroFalta = new Set(JSON.parse(localStorage.getItem("filtro_falta") || "[]")); } catch (e) { filtroFalta = new Set(); }
function entraNoFiltro(p) { return !deOutro(p) && !p.perdida && !p.fechada; }
function abrirFiltroFalta() {
  const caixa = document.getElementById("l-falta");
  caixa.hidden = !caixa.hidden;
  if (!caixa.hidden) montarFiltroFalta();
}
function montarFiltroFalta() {
  const caixa = document.getElementById("l-falta"), base = prospeccoes.filter(entraNoFiltro);
  caixa.innerHTML = "<b style=\"margin-bottom:4px\">Mostrar obras que faltam:</b>" + FALTA_ITENS.map(([k, nome, teste]) =>
    `<label><span><input type="checkbox" ${filtroFalta.has(k) ? "checked" : ""} onchange="marcarFalta('${k}', this.checked)">${esc(nome)}</span>` +
    `<span class="suave">${base.filter(teste).length}</span></label>`).join("") +
    '<div class="entre" style="margin-top:4px"><span class="dica">obra que falta qualquer um dos marcados</span>' +
    '<span class="linha"><button class="botao pequeno" onclick="limparFiltroFalta()">Limpar</button>' +
    '<button class="botao pequeno principal" onclick="document.getElementById(\'l-falta\').hidden=true">OK</button></span></div>';
}
function marcarFalta(k, sim) {
  if (sim) filtroFalta.add(k); else filtroFalta.delete(k);
  try { localStorage.setItem("filtro_falta", JSON.stringify([...filtroFalta])); } catch (e) {}
  montarLista();
}
function limparFiltroFalta() { filtroFalta.clear(); try { localStorage.removeItem("filtro_falta"); } catch (e) {} montarFiltroFalta(); montarLista(); }
function passaFiltroFalta(p) {
  if (!filtroFalta.size) return true;
  return entraNoFiltro(p) && FALTA_ITENS.some(([k, , teste]) => filtroFalta.has(k) && teste(p));
}
function montarLista() {
  const sel = document.getElementById("l-ordem"); if (sel && sel.value !== ordemLista) sel.value = ordemLista;
  const t = normal(document.getElementById("l-busca").value), partes = t.split(/\s+/).filter(Boolean);
  const botaoFalta = document.getElementById("l-falta-botao");
  botaoFalta.textContent = filtroFalta.size ? `⚙ O que falta (${filtroFalta.size})` : "⚙ O que falta";
  botaoFalta.classList.toggle("filtrando", filtroFalta.size > 0);
  if (!document.getElementById("l-falta").hidden) montarFiltroFalta();
  // Busca ampla (28/12/2026): obra, construtora, bairro, cidade, contatos e observação, sem acento.
  const texto = p => normal([p.obra, p.construtora, p.bairro, p.cidade, p.observacao, p.etapa,
    ...(p.contatos || []).map(c => `${c.nome || ""} ${c.cargo || ""} ${c.telefone || ""} ${(c.telefone || "").replace(/\D/g, "")}`)].join(" "));
  const ord = ORDENS_LISTA[ordemLista] || ORDENS_LISTA.novas;
  const lista = prospeccoes.filter(p => partes.every(x => texto(p).includes(x)) && passaFiltroFalta(p))
    .sort((a, b) => (deOutro(a) - deOutro(b)) || ord(a, b));
  const n = locais.filter(pendente).length;
  document.getElementById("btn-exportar").textContent = n ? `📤 Validar e exportar (${n})` : "📤 Validar e exportar";
  const item = p => {
    const outro = deOutro(p), falta = outro ? [] : faltando(p);
    const marca = outro ? `<span class="etiqueta">de ${esc(nomeDono(p))}</span>` : p.perdida ? '<span class="etiqueta vermelho">Perdida</span>'
      : p.fechada ? '<span class="etiqueta fechada">♥ Fechada</span>'
      : faltaVisita(p) ? '<span class="etiqueta laranja">📞 Falta visita</span>'
      : (p.situacao === "novo" ? '<span class="etiqueta novo">Nova</span>'
        : (p.situacao === "alterado" ? '<span class="etiqueta novo">Alterada</span>' : '<span class="etiqueta">Aprovada</span>'));
    const estrela = recadoPendente(p);
    const marcando = escolhendoRota, naRota = roteiro.has(p.codigo), semLocal = p.latitude == null;
    const clique = marcando ? `marcarRoteiro('${p.codigo}')` : `abrirFicha('${p.codigo}')`;
    const caixa = marcando ? `<span class="caixa-rota">${semLocal ? "·" : (naRota ? "☑" : "☐")}</span> ` : "";
    return `<div class="item toque${p.perdida ? " perdida" : ""}${estrela ? " prioridade" : ""}${naRota ? " na-rota" : ""}" id="item-${p.codigo}" onclick="${clique}"><div class="titulo"><span>${caixa}${estrela ? "⭐ " : ""}${esc(p.obra || p.construtora || "Sem nome")}</span>${marcando && semLocal ? '<span class="etiqueta">sem local</span>' : marca}</div>` +
      (estrela ? `<div class="recado">Recado do gerente${p.prioridade_recado ? ": " + esc(p.prioridade_recado) : ""}</div>` : "") +
      (p.obra && p.construtora ? `<div>${esc(p.construtora)}</div>` : "") +
      `<div class="linha"><span class="bolinha" style="background:${esc(corEtapa(p.etapa))};--anel:${esc(corVendedor(p))}"></span>` +
      `<span>${esc(p.etapa || "sem etapa")}</span>${p.bairro ? `<span class="suave">· ${esc(p.bairro)}</span>` : ""}<span class="suave">· ${fmtData(p.criado_em)}</span>` +
      "</div>" +
      (p.volume_m3 != null ? `<div class="suave">${p.tipo_obra ? esc(p.tipo_obra) + " · " : ""}${fmtVolume(p.volume_m3)} m³</div>` : (p.tipo_obra ? `<div class="suave">${esc(p.tipo_obra)}</div>` : "")) +
      (parada(p) ? `<div class="parada-linha">${textoParada(p)}</div>` : "") +
      (falta.length ? `<div class="falta">Incompleta: falta ${falta.join(", ")}</div>` : "") + "</div>";
  };
  // 💤 Paradas há muito tempo: num grupo fechado no fim (a não ser que esteja filtrando por elas).
  const filtrandoParadas = filtroFalta.has("parada");
  const normais = lista.filter(p => filtrandoParadas || parada(p) !== "some"), dormindo = lista.filter(p => !filtrandoParadas && parada(p) === "some");
  // Dois blocos que abrem e fecham (28/12/2026): ★ com recado do gerente no topo, e as demais.
  const comRecado = normais.filter(p => recadoPendente(p)), demais = normais.filter(p => !recadoPendente(p));
  const bloco = (chave, titulo, itens) => `<details class="grupo-lista"${blocosLista[chave] !== false ? " open" : ""} ontoggle="blocosLista['${chave}']=this.open; guardarBlocosLista()">` +
    `<summary>${titulo} (${itens.length})</summary><div class="itens">${itens.map(item).join("")}</div></details>`;
  document.getElementById("lista").innerHTML = lista.length ?
    (comRecado.length ? bloco("recado", "⭐ Com recado do gerente", comRecado) + (demais.length ? bloco("demais", "Demais obras", demais) : "")
      : demais.map(item).join("")) +
    (dormindo.length ? `<details class="grupo-paradas"${listaParadasAberta ? " open" : ""} ontoggle="listaParadasAberta=this.open"><summary>💤 Paradas (${dormindo.length}) <span class="suave">· ${param("paradas_some_dias")}+ dias sem atualizar, saíram do mapa</span></summary>` +
      `<div class="itens">${dormindo.map(item).join("")}</div></details>` : "")
    : `<div class="suave" style="text-align:center;padding:24px">${prospeccoes.length ? (filtroFalta.size ? "Nenhuma obra faltando isso 👍" : "Nada encontrado.") : "Nenhuma prospecção ainda. Lance a primeira na aba Prospecção."}</div>`;
}
let listaParadasAberta = false;
// B7 (parte 8b, 28/12/2026): roteiro de visitas. Marca as obras (Lista ou balão do mapa) e o Google Maps
// abre a rota saindo de onde o vendedor está, na ordem da mais perto para a seguinte.
const MAX_ROTEIRO = 10;   // o Google Maps aceita o destino + 9 paradas
let roteiro = new Set(), escolhendoRota = false;
function alternarRoteiro() {
  escolhendoRota = !escolhendoRota;
  if (escolhendoRota && !roteiro.size) aviso("Toque nas obras para pôr no roteiro (até 10). Depois, 🧭 Abrir rota.");
  montarLista(); atualizarBarraRoteiro();
}
function marcarRoteiro(codigo) {
  const p = prospeccoes.find(x => x.codigo === codigo);
  if (!p) return;
  if (p.latitude == null) { aviso("Esta obra não tem localização: não dá para pôr na rota.", true); return; }
  if (roteiro.has(codigo)) roteiro.delete(codigo);
  else if (roteiro.size >= MAX_ROTEIRO) { aviso(`O Google Maps aceita até ${MAX_ROTEIRO} obras numa rota.`, true); return; }
  else roteiro.add(codigo);
  if (escolhendoRota) montarLista();
  atualizarBarraRoteiro();
}
function limparRoteiro() { roteiro.clear(); escolhendoRota = false; montarLista(); atualizarBarraRoteiro(); }
function atualizarBarraRoteiro() {
  const barra = document.getElementById("barra-roteiro"), botao = document.getElementById("l-rota-botao");
  if (botao) { botao.classList.toggle("principal", escolhendoRota); botao.textContent = roteiro.size ? `🧭 Roteiro (${roteiro.size})` : "🧭 Roteiro"; }
  if (!barra) return;
  barra.hidden = !roteiro.size && !escolhendoRota;
  document.getElementById("roteiro-texto").textContent = roteiro.size ? `${roteiro.size} obra${roteiro.size === 1 ? "" : "s"} no roteiro` : "Toque nas obras";
}
function ordemDoRoteiro(pontos, inicio) {
  // Vizinho mais perto: sai de onde está e vai sempre para a obra mais perto que falta.
  const falta = pontos.slice(), saida = [];
  let atual = inicio || (falta.length ? {lat: falta[0].latitude, lng: falta[0].longitude} : null);
  while (falta.length) {
    let melhor = 0;
    falta.forEach((p, i) => {
      if (distancia(atual.lat, atual.lng, p.latitude, p.longitude) < distancia(atual.lat, atual.lng, falta[melhor].latitude, falta[melhor].longitude)) melhor = i;
    });
    const p = falta.splice(melhor, 1)[0];
    saida.push(p); atual = {lat: p.latitude, lng: p.longitude};
  }
  return saida;
}
function linkDoRoteiro(pontos) {
  const c = p => `${Number(p.latitude).toFixed(6)},${Number(p.longitude).toFixed(6)}`;
  const fim = pontos[pontos.length - 1], meio = pontos.slice(0, -1);
  return `https://www.google.com/maps/dir/?api=1&destination=${c(fim)}` +
    (meio.length ? `&waypoints=${encodeURIComponent(meio.map(c).join("|"))}` : "") + "&travelmode=driving";
}
function abrirRoteiro() {
  const pontos = prospeccoes.filter(p => roteiro.has(p.codigo) && p.latitude != null);
  if (!pontos.length) { aviso("Marque pelo menos uma obra.", true); return; }
  const eu = meuLugar || meuPonto;
  window.open(linkDoRoteiro(ordemDoRoteiro(pontos, eu ? {lat: eu.lat, lng: eu.lng} : null)), "_blank");
}
// Ordem da Lista (28/12/2026): as mesmas do gerente + "Mais perto de mim" (GPS na hora de escolher).
let ordemLista = "novas", meuLugar = null;
try { ordemLista = localStorage.getItem("ordem_lista") || "novas"; } catch (e) {}
let blocosLista = {};
try { blocosLista = JSON.parse(localStorage.getItem("blocos_lista") || "{}"); } catch (e) { blocosLista = {}; }
function guardarBlocosLista() { try { localStorage.setItem("blocos_lista", JSON.stringify(blocosLista)); } catch (e) {} }
const ORDENS_LISTA = {
  novas: (a, b) => (b.criado_em || "").localeCompare(a.criado_em || ""),
  volume: (a, b) => (Number(b.volume_m3) || 0) - (Number(a.volume_m3) || 0),
  paradas: (a, b) => (a.atualizado_em || a.criado_em || "").localeCompare(b.atualizado_em || b.criado_em || ""),
  nome: (a, b) => (a.obra || a.construtora || "").localeCompare(b.obra || b.construtora || "", "pt-BR"),
  perto: (a, b) => {
    const eu = meuLugar || meuPonto;
    if (!eu) return 0;
    const d = p => p.latitude == null ? Infinity : distancia(eu.lat, eu.lng, p.latitude, p.longitude);
    return d(a) - d(b);
  },
};
function trocarOrdemLista(v) {
  ordemLista = ORDENS_LISTA[v] ? v : "novas";
  try { localStorage.setItem("ordem_lista", ordemLista); } catch (e) {}
  if (ordemLista === "perto" && navigator.geolocation) {
    aviso("📍 Pegando sua localização…");
    navigator.geolocation.getCurrentPosition(pos => {
      meuLugar = {lat: pos.coords.latitude, lng: pos.coords.longitude}; montarLista();
    }, () => aviso("Não deu para pegar sua localização. Ligue o GPS e escolha de novo."), {enableHighAccuracy: false, timeout: 15000, maximumAge: 120000});
  }
  montarLista();
}

// ═══════════════════════════════════════════════ Cidade e bairro pela localização
// 1º pergunta ao mapa do OpenStreetMap (precisa de internet) e procura na lista
// de bairros do cartão; 2º sem internet, usa o bairro da obra mais perto (até 1 km).
function bairrosDoCartao() { return lista("bairros"); }
function cidadesDoCartao() { return [...new Set(bairrosDoCartao().map(b => b.cidade))]; }
function parecido(a, b) {
  a = normal(a); b = normal(b);
  if (a === b) return true;
  if (Math.min(a.length, b.length) < 5) return false;
  // Diferença pequena de escrita ("Jardim Eldorado" × "Jd. Eldorado" não; "Kobrasol" × "Kobrazol" sim).
  const m = Array.from({length: a.length + 1}, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) m[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
    m[i][j] = Math.min(m[i - 1][j] + 1, m[i][j - 1] + 1, m[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return m[a.length][b.length] <= Math.max(1, Math.floor(Math.max(a.length, b.length) * 0.12));
}
function casarLugar(cidade, bairro) {
  const c = cidadesDoCartao().find(x => normal(x) === normal(cidade));
  if (!c) return null;
  const doc = bairrosDoCartao().filter(b => b.cidade === c);
  const b = bairro && (doc.find(x => normal(x.nome) === normal(bairro)) || doc.find(x => parecido(x.nome, bairro)));
  return {cidade: c, bairro: b ? b.nome : null};
}
async function enderecoNoMapa(lat, lng) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 8000);
  try {
    const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat.toFixed(6)}&lon=${lng.toFixed(6)}&zoom=17&addressdetails=1&accept-language=pt-BR`, {signal: ctl.signal});
    return r.ok ? ((await r.json()) || {}).address || null : null;
  } catch (e) { return null; } finally { clearTimeout(t); }
}
async function acharLugar(p) {
  // Devolve {cidade, bairro, texto} ou null.
  const end = await enderecoNoMapa(p.latitude, p.longitude);
  let soCidade = null;
  if (end) {
    for (const cc of ["city", "town", "municipality", "village"]) {
      if (!end[cc]) continue;
      for (const cb of ["suburb", "neighbourhood", "quarter", "city_district", "residential", "hamlet", "village"]) {
        if (!end[cb] || cb === cc) continue;
        const r = casarLugar(end[cc], end[cb]);
        if (r && r.bairro) return Object.assign(r, {texto: `Pelo mapa: ${r.bairro} (${r.cidade}). Confira.`});
      }
      soCidade = soCidade || casarLugar(end[cc], null);
    }
  }
  const viz = prospeccoes.filter(o => o.codigo !== p.codigo && o.bairro && o.latitude != null)
    .map(o => ({o, d: distancia(p.latitude, p.longitude, o.latitude, o.longitude)}))
    .filter(x => x.d <= 1000 && (!soCidade || x.o.cidade === soCidade.cidade)).sort((a, b) => a.d - b.d)[0];
  if (viz) return {cidade: viz.o.cidade, bairro: viz.o.bairro, texto: `A obra "${viz.o.obra || viz.o.construtora || "sem nome"}", a ${fmtDist(viz.d)}, fica em ${viz.o.bairro}. Confira.`};
  if (soCidade) return Object.assign(soCidade, {texto: `Achei a cidade (${soCidade.cidade}), mas não o bairro. Escolha o bairro.`});
  return {cidade: null, bairro: null, texto: end ? "Esta localização não bate com nenhuma cidade da lista. Escolha à mão." : "Sem internet agora e sem obra com bairro perto. Escolha à mão ou tente de novo depois."};
}
async function bairroSozinho(cod) {
  // Logo depois de salvar uma nova com GPS: tenta preencher sem o vendedor fazer nada.
  const p = prospeccoes.find(x => x.codigo === cod);
  if (!p || p.latitude == null || p.bairro || !bairrosDoCartao().length) return;
  const r = await acharLugar(p);
  const atual = prospeccoes.find(x => x.codigo === cod);
  if (!r || !r.bairro || !atual || atual.bairro) return;
  atual.cidade = r.cidade; atual.bairro = r.bairro;
  await guardar(atual);
  if (ficha && ficha.codigo === cod && !ficha.bairro) { ficha.cidade = r.cidade; ficha.bairro = r.bairro; montarLugar(); }
  await recarregar();
}
function montarLugar() {
  const f = ficha, caixa = document.getElementById("f-lugar");
  caixa.hidden = !bairrosDoCartao().length;
  if (caixa.hidden) return;
  const cidades = cidadesDoCartao().concat(f.cidade && !cidadesDoCartao().includes(f.cidade) ? [f.cidade] : []);
  document.getElementById("f-cidade").innerHTML = '<option value="">—</option>' +
    cidades.map(c => `<option${c === f.cidade ? " selected" : ""}>${esc(c)}</option>`).join("");
  const bairros = bairrosDoCartao().filter(b => b.cidade === f.cidade).map(b => b.nome);
  if (f.bairro && !bairros.includes(f.bairro)) bairros.push(f.bairro);
  document.getElementById("f-bairro").innerHTML = '<option value="">—</option>' +
    bairros.map(b => `<option${b === f.bairro ? " selected" : ""}>${esc(b)}</option>`).join("");
  document.getElementById("f-lugar-botao").hidden = f.latitude == null;
}
function escolherCidade() {
  ficha.cidade = document.getElementById("f-cidade").value || null;
  ficha.bairro = null;
  montarLugar();
}
async function lugarDaFicha() {
  const botao = document.getElementById("f-lugar-botao"), dica = document.getElementById("f-lugar-dica");
  botao.disabled = true; dica.textContent = "Procurando…";
  const cod = ficha.codigo, r = await acharLugar(ficha);
  botao.disabled = false;
  if (!ficha || ficha.codigo !== cod) return;
  if (r.cidade) { ficha.cidade = r.cidade; ficha.bairro = r.bairro; montarLugar(); }
  dica.textContent = r.texto;
}

// ═══════════════════════════════════════════════ Ficha da obra (completar depois, §2.4)
let ficha = null;   // cópia da prospecção sendo editada
function fecharTela(id) { document.getElementById(id).classList.remove("ver"); }
function fmtVolume(n) { return n == null ? "" : Number(n).toLocaleString("pt-BR", {maximumFractionDigits: 2}); }
function lerVolume(t) {
  // Aceita 37 · 250 · 1.800 · 1800 · 37,5 (vírgula é decimal, ponto é milhar).
  t = String(t || "").replace(/\s/g, "").replace(/m³|m3/gi, "");
  if (!t) return null;
  if (t.includes(",")) t = t.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, "");
  const n = Number(t);
  // De 0,5 em 0,5 m³ (Leonardo, 23/12/2026): 37,3 não passa.
  return Number.isFinite(n) && n >= 0 && Math.abs(n * 2 - Math.round(n * 2)) < 1e-9 ? n : NaN;
}
function chips(id, opcoes, atual, aoEscolher, classe) {
  // opcoes: [[valor, rótulo, corDaBolinha?]]; tocar de novo desmarca.
  const caixa = document.getElementById(id); caixa.innerHTML = "";
  opcoes.forEach(([valor, rotulo, cor]) => {
    const c = document.createElement("span");
    c.className = "chip" + (classe ? " " + classe : "") + (valor === atual ? " on" : "");
    c.innerHTML = (cor ? `<span class="bola" style="background:${esc(cor)}"></span>` : "") + esc(rotulo);
    c.onclick = () => aoEscolher(valor === atual ? null : valor);
    caixa.appendChild(c);
  });
}
function lista(nome) { return (cartao && cartao.listas && cartao.listas[nome]) || []; }
function verDeOutro(p) {
  // Mapa mestre: a ficha da obra de outro vendedor só para ler.
  const linhas = [];
  if (p.obra && p.construtora) linhas.push(p.construtora);
  linhas.push(`Etapa: ${p.etapa || "sem etapa"}` + (p.perdida ? " · PERDIDA" : "") + (p.fechada ? " · ♥ FECHADA" : ""));
  if (p.tem_fornecedor === "nao") linhas.push("Ainda sem fornecedor");
  if (p.fornecedor_concreto) linhas.push(`Concreto: ${p.fornecedor_concreto}`);
  if (p.fornecedor_argamassa) linhas.push(`Argamassa: ${p.fornecedor_argamassa}`);
  if (p.tipo_obra || p.volume_m3 != null) linhas.push([p.tipo_obra, p.volume_m3 != null ? fmtVolume(p.volume_m3) + " m³" : ""].filter(Boolean).join(" · "));
  if (p.proposta_ativa != null) linhas.push(`Proposta ativa: ${p.proposta_ativa ? "Sim" : "Não"}`);
  if (p.bairro) linhas.push([p.bairro, p.cidade].filter(Boolean).join(", "));
  (p.contatos || []).forEach(c => linhas.push(`👤 ${[c.nome, c.cargo, c.telefone].filter(Boolean).join(" · ")}`));
  if (p.observacao) linhas.push(`Obs.: ${p.observacao}`);
  linhas.push(`Lançada em ${fmtData(p.criado_em)}`);
  const botoes = p.latitude != null ? [{texto: "🧭 Navegar", classe: "principal", acao: () => window.open(navegar(p.latitude, p.longitude), "_blank")}] : [];
  perguntar(p.obra || p.construtora || "Obra", linhas.join("\n"), botoes.concat([{texto: "Fechar"}]),
    `<div class="dono-aviso"><span class="bolinha" style="background:#FFF;--anel:${esc(corVendedor(p))}"></span>` +
    `<span>Obra de <b>${esc(nomeDono(p))}</b>. Só ${esc(nomeDono(p))} ou o gerente mudam esta obra.</span></div>`);
}
function abrirFicha(cod) {
  const p = prospeccoes.find(x => x.codigo === cod);
  if (!p) return;
  if (deOutro(p)) { if (mapa) mapa.closePopup(); fecharListaProx(); if (modoGerente) abrirFichaGerente(p); else verDeOutro(p); return; }
  if (mapa) mapa.closePopup();
  fecharListaProx();
  lugarDaLista = {cod, topo: document.getElementById("vista-lista").scrollTop};
  ficha = JSON.parse(JSON.stringify(p));
  ficha.contatos = ficha.contatos || [];
  document.getElementById("f-titulo").textContent = p.obra || p.construtora || "Ficha da obra";
  document.getElementById("f-construtora").value = p.construtora || "";
  document.getElementById("f-obra").value = p.obra || "";
  document.getElementById("f-volume").value = p.volume_m3 == null ? "" : fmtVolume(p.volume_m3);
  document.getElementById("f-volume-dica").textContent = "";
  document.getElementById("f-volume").classList.remove("erro-campo");
  document.getElementById("f-obs").value = p.observacao || "";
  document.getElementById("f-motivo-texto").value = p.motivo_perda_texto || "";
  document.getElementById("f-lugar-dica").textContent = "";
  ficha.cidade = ficha.cidade || null; ficha.bairro = ficha.bairro || null;
  montarLugar();
  preencherFornecedores("f-concreto", "concreto");
  preencherFornecedores("f-argamassa", "argamassa");
  if (p.fornecedor_concreto) garantirOpcao("f-concreto", p.fornecedor_concreto);
  if (p.fornecedor_argamassa) garantirOpcao("f-argamassa", p.fornecedor_argamassa);
  preencherFornecedores("f-perdida-concreto", "concreto");
  preencherFornecedores("f-perdida-argamassa", "argamassa");
  if (p.perdida) prepararPerdida();
  document.getElementById("f-perdida-preco").value = p.perdida_preco_m3 ? fmtPreco(p.perdida_preco_m3) : "";
  document.getElementById("f-perdida-preco").classList.remove("erro-campo");
  document.getElementById("f-fechada-em").value = p.fechada_em || "";
  document.getElementById("f-fechada-volume").value = p.fechada_volume_m3 == null ? "" : fmtVolume(p.fechada_volume_m3);
  document.getElementById("f-fechada-vol-arg").value = p.fechada_volume_argamassa_m3 == null ? "" : fmtVolume(p.fechada_volume_argamassa_m3);
  document.getElementById("f-fechada-vol-con").value = p.fechada_volume_concreto_m3 == null ? "" : fmtVolume(p.fechada_volume_concreto_m3);
  montarFicha();
  document.querySelector("#ficha .rolar").scrollTop = 0;
  document.getElementById("ficha").classList.add("ver");
  guardarRetrato("ficha", fichaParaRetrato);
}
function garantirOpcao(id, nome) {
  // Fornecedor que saiu da lista continua aparecendo na obra que já o tinha.
  const sel = document.getElementById(id);
  if (![...sel.options].some(o => o.value === nome)) sel.insertAdjacentHTML("beforeend", `<option>${esc(nome)}</option>`);
  sel.value = nome;
}
function montarFicha() {
  const f = ficha;
  chips("f-etapas", etapas().map(e => [e.nome, e.nome, e.cor]), f.etapa, v => { f.etapa = v; montarFicha(); });
  chips("f-tipos", lista("tipos_obra").map(t => [t, t]), f.tipo_obra, v => { f.tipo_obra = v; montarFicha(); });
  chips("f-tem", [["sim", "Sim"], ["nao", "Não"], ["nao_sei", "Não sei"]], f.tem_fornecedor, v => { f.tem_fornecedor = v; montarFicha(); });
  document.getElementById("f-fornecedores").hidden = f.tem_fornecedor !== "sim";
  chips("f-proposta", [[true, "Sim"], [false, "Não"]], f.proposta_ativa, v => { f.proposta_ativa = v; montarFicha(); });
  chips("f-perdida", [["perdida", "✕ Perdida"], ["fechada", "♥ Fechada"]], f.perdida ? "perdida" : (f.fechada ? "fechada" : null), v => {
    f.perdida = v === "perdida"; f.fechada = v === "fechada";
    if (f.perdida) prepararPerdida();
    if (f.fechada) prepararFechada();
    montarFicha();
  });
  document.querySelectorAll("#f-perdida .chip").forEach((c, i) => c.classList.add(i ? "azul" : "vermelho"));
  document.getElementById("f-perda").hidden = !f.perdida;
  document.getElementById("f-fecha").hidden = !f.fechada;
  chips("f-fechada-produto", PRODUTOS, f.fechada_produto, v => { f.fechada_produto = v; montarFicha(); });
  // Fechou "Os dois": um volume para cada produto, e cada um vai para a Carteira certa (28/12/2026).
  const dois = f.fechada && f.fechada_produto === "ambos";
  document.getElementById("f-fechada-dois").hidden = !dois;
  document.getElementById("f-fechada-um").hidden = dois;
  montarRecado();
  chips("f-motivos", lista("motivos_perda").map(m => [m, m]), f.motivo_perda, v => { f.motivo_perda = v; montarFicha(); });
  document.getElementById("f-motivo-texto").hidden = !(f.perdida && normal(f.motivo_perda) === "outro");
  montarContatos();
  const origem = {telefone: "📞 Telefone/Indicação", computador: "💻 Criada no computador"}[f.origem] || "📍 Visita";
  const info = [`<div class="rotulo">Registro</div>`,
    `<div class="suave">Lançada em ${fmtData(f.criado_em)} · ${origem}${f.atualizado_em !== f.criado_em ? ` · alterada em ${fmtData(f.atualizado_em)}` : ""}</div>`,
    f.latitude != null ? `<div class="linha"><span class="suave">📍 ${f.precisao != null ? `GPS ±${Math.round(f.precisao)} m` : (f.origem === "computador" ? "colada no computador" : "colada do Google Maps")}${f.visitada_em ? ` · visitada em ${fmtData(f.visitada_em)}` : ""}${f.localizacao_mudou ? " · <b>nova (falta salvar)</b>" : ""}</span><a class="botao pequeno" href="${navegar(f.latitude, f.longitude)}" target="_blank" rel="noopener">🧭 Navegar</a></div>`
      : '<div class="suave">Sem localização.</div>'];
  if (faltaVisita(f)) info.push('<div class="etiqueta laranja" style="align-self:flex-start">📞 Falta visita: quando estiver na obra, toque em “📍 Estou na obra” aqui embaixo.</div>');
  const estou = document.getElementById("f-estou");
  estou.textContent = faltaVisita(f) || f.latitude == null ? "📍 Estou na obra" : "📍 Estou na obra (corrigir a localização)";
  estou.className = "botao" + (faltaVisita(f) ? " principal" : "");
  const fp = filialDaObra(f);
  if (fp) {
    const fora = fp.reta > param("filial_alcance_km") * 1000;   // o alcance continua em linha reta
    info.push(`<div class="linha"><span class="filial-a mini">A</span><span>${textoDist(fp)} da filial <b>${esc(fp.f.nome)}</b> <span class="suave">· ${fp.rota ? "de carro" : "em linha reta"}</span>${fora ? ` <b style="color:#B91C1C">· fora do alcance de ${param("filial_alcance_km")} km</b>` : ""}</span></div>`);
  }
  if ((f.historico || []).length) info.push(`<div class="suave">${f.historico.length} alteração(ões) registrada(s)</div>`);
  const dp = diasParada(f), btn = document.getElementById("f-igual");
  if (dp != null && parada(f)) info.push(`<div class="parada-linha">${textoParada(f)}${parada(f) === "some" ? " · 💤 saiu do mapa" : ""}. Se nada mudou, toque em “✓ Continua igual”.</div>`);
  btn.hidden = dp == null || f.situacao === "novo";   // obra recém-lançada não está "parada"
  btn.className = "botao" + (parada(f) ? " ok" : "");
  document.getElementById("f-info").innerHTML = info.join("");
  montarPropostasDaFicha();
}
function prepararFechada() {
  const f = ficha;
  if (!f.fechada_em) { f.fechada_em = agoraTexto().slice(0, 10); document.getElementById("f-fechada-em").value = f.fechada_em; }
  const vol = document.getElementById("f-fechada-volume");
  if (!vol.value && f.volume_m3 != null) vol.value = fmtVolume(f.volume_m3);
}
// Recado do gerente: quadro amarelo com "✓ Feito" (resposta opcional); depois fica verde.
function montarRecado() {
  const f = ficha, caixa = document.getElementById("f-recado");
  if (!f.prioridade && !f.recado_feito_em) { caixa.hidden = true; caixa.innerHTML = ""; return; }
  caixa.hidden = false;
  const quando = f.recado_em ? ` · ${fmtData(f.recado_em).slice(0, 8)}` : "";
  if (f.recado_feito_em) {
    caixa.innerHTML = `<div class="recado-gerente feito"><b>★ Recado do gerente${quando}</b><span class="texto">${esc(f.prioridade_recado || "")}</span>` +
      `<span>✓ Feito em ${fmtData(f.recado_feito_em)}${f.recado_resposta ? `: “${esc(f.recado_resposta)}”` : ""}</span></div>`;
    return;
  }
  caixa.innerHTML = `<div class="recado-gerente pendente"><b>★ Recado do gerente${quando}</b>` +
    `<span class="texto">${esc(f.prioridade_recado || "Prioridade: dê atenção a esta obra.")}</span>` +
    (f.recado_id ? `<input class="campo" id="f-recado-resposta" maxlength="280" placeholder="Resposta (opcional): ex.: liguei, volta semana que vem" autocomplete="off">` +
      `<button class="botao ok" onclick="marcarRecadoFeito()">✓ Feito</button>` : "") + "</div>";
}
// "✓ Continua igual": o vendedor conferiu a obra e nada mudou. Zera o relógio da parada
// e vai para o gerente no próximo envio (como uma atualização sem mudança).
async function continuaIgual() {
  const f = ficha, antes = locais.find(x => x.codigo === (f && f.codigo));
  if (!antes) return;
  // Mudou alguma coisa na tela? Então não "continua igual": o certo é salvar (28/12/2026).
  if (mudouTela("ficha", fichaParaRetrato())) {
    perguntar("Você mudou coisas nesta obra", "“Continua igual” jogaria fora o que você mudou. Toque em SALVAR para gravar as mudanças.", [{texto: "Entendi", classe: "principal"}]);
    return;
  }
  esquecerRetrato("ficha");
  const agora = agoraTexto();
  antes.atualizado_em = agora; antes.vendedor_em = agora;
  antes.historico = (antes.historico || []).concat([{em: agora, mudancas: [{campo: "Conferida", antes: "", depois: "continua igual (nada mudou)"}]}]);
  if (antes.situacao === "aprovado") antes.situacao = "alterado";
  await guardar(antes);
  fecharTela("ficha"); ficha = null;
  await recarregar();
  voltarAoLugar();
  aviso("Anotado ✓ A obra não está mais parada. Vai para o gerente no próximo envio.");
}
async function marcarRecadoFeito() {
  const f = ficha, antes = locais.find(x => x.codigo === f.codigo);
  if (!f || !antes) return;
  const agora = agoraTexto(), resposta = (document.getElementById("f-recado-resposta").value || "").trim() || null;
  for (const o of [f, antes]) { o.recado_feito_em = agora; o.recado_resposta = resposta; }
  antes.atualizado_em = agora;
  antes.historico = (antes.historico || []).concat([{em: agora, mudancas: [{campo: "Recado do gerente", antes: "", depois: "✓ Feito" + (resposta ? `: ${resposta}` : "")}]}]);
  if (antes.situacao === "aprovado") antes.situacao = "alterado";
  f.atualizado_em = antes.atualizado_em; f.historico = antes.historico; f.situacao = antes.situacao;
  await guardar(antes);
  await recarregar();
  montarRecado();
  aviso("Recado marcado como feito ✓ Vai para o gerente no próximo envio.");
}
// 📞 Ligar e 💬 WhatsApp direto do telefone do contato (28/12/2026).
function digitosFone(tel) { return String(tel || "").replace(/\D/g, ""); }
function linkWhatsApp(tel) {
  let d = digitosFone(tel);
  if (d.length === 10 || d.length === 11) d = "55" + d;   // DDD + número, sem o 55 do Brasil
  return `https://wa.me/${d}`;
}
function botoesFone(tel) {
  const d = digitosFone(tel);
  if (d.length < 8) return "";
  return `<span class="linha fone-botoes"><a class="botao pequeno" href="tel:${esc(d)}" onclick="event.stopPropagation()">📞 Ligar</a>` +
    `<a class="botao pequeno" href="${esc(linkWhatsApp(tel))}" target="_blank" rel="noopener" onclick="event.stopPropagation()">💬 WhatsApp</a></span>`;
}
function montarContatos() {
  const caixa = document.getElementById("f-contatos");
  const cargos = lista("cargos");
  caixa.innerHTML = ficha.contatos.length ? ficha.contatos.map((c, i) => `<div class="contato">
      <div class="entre"><b>Contato ${i + 1}</b><button class="botao pequeno perigo" onclick="tirarContato(${i})">Tirar</button></div>
      <input class="campo" placeholder="Nome" value="${esc(c.nome)}" oninput="ficha.contatos[${i}].nome=this.value" autocomplete="off">
      <select class="campo" onchange="ficha.contatos[${i}].cargo=this.value"><option value="">Cargo…</option>${
        [...new Set(cargos.concat(c.cargo ? [c.cargo] : []))].map(x => `<option${x === c.cargo ? " selected" : ""}>${esc(x)}</option>`).join("")}</select>
      <input class="campo" placeholder="Telefone" type="tel" inputmode="tel" value="${esc(c.telefone)}" oninput="ficha.contatos[${i}].telefone=this.value" autocomplete="off">
      ${botoesFone(c.telefone)}
    </div>`).join("") : '<div class="suave">Nenhum contato ainda.</div>';
}
function novoContato() { ficha.contatos.push({nome: "", cargo: "", telefone: ""}); montarContatos(); }
function tirarContato(i) { ficha.contatos.splice(i, 1); montarContatos(); }
let lugarDaLista = null;
// O bairro e a cidade podem chegar sozinhos (busca pela localização) depois de abrir: não contam.
function fichaParaRetrato() { return ficha && Object.assign({}, ficha, {bairro: null, cidade: null}); }
function fecharFicha(semPerguntar) {
  if (!semPerguntar && ficha && !deOutro(ficha))
    return sairSemSalvar("ficha", fichaParaRetrato(), () => fecharFicha(true), "O que você mudou nesta obra (inclusive a localização do “Estou na obra”) vai ser perdido. Para guardar, toque em SALVAR.");
  esquecerRetrato("ficha");
  if (ditado) ditado.parar();
  fecharTela("ficha"); ficha = null;
  voltarAoLugar();
}
// Ao voltar da ficha, a Lista fica no mesmo lugar e a obra pisca amarela ("você estava aqui").
function voltarAoLugar() {
  const l = lugarDaLista;
  if (!l || abaAtual !== "lista") return;
  requestAnimationFrame(() => {
    const vista = document.getElementById("vista-lista"), el = document.getElementById("item-" + l.cod);
    vista.scrollTop = l.topo;
    if (!el) return;
    const r = el.getBoundingClientRect(), v = vista.getBoundingClientRect();
    if (r.top < v.top || r.bottom > v.bottom) el.scrollIntoView({block: "center"});
    el.classList.add("voce-estava");
    setTimeout(() => el.classList.remove("voce-estava"), 2500);
  });
}
const CAMPOS_FICHA = {construtora: "Construtora", obra: "Obra", cidade: "Cidade", bairro: "Bairro", etapa: "Etapa", tipo_obra: "Tipo de obra", volume_m3: "Volume (m³)",
  tem_fornecedor: "Já tem fornecedor?", fornecedor_concreto: "Concreto de", fornecedor_argamassa: "Argamassa de",
  contatos: "Contatos", proposta_ativa: "Proposta ativa", perdida: "Perdida", motivo_perda: "Motivo da perda",
  motivo_perda_texto: "Motivo (texto)", perdida_para_concreto: "Concreto perdido para",
  perdida_para_argamassa: "Argamassa perdida para", observacao: "Observação",
  fechada: "Fechada", fechada_em: "Data do fechamento", fechada_produto: "Produto fechado", fechada_volume_m3: "Volume fechado (m³)",
  perdida_preco_m3: "Preço do concorrente (R$/m³)", fechada_volume_argamassa_m3: "Argamassa fechada (m³)",
  fechada_volume_concreto_m3: "Concreto fechado (m³)"};
function textoDoValor(campo, v) {
  if (v == null || v === "") return "";
  if (campo === "contatos") return v.map(c => [c.nome, c.cargo, c.telefone].filter(Boolean).join(" · ")).join(" | ");
  if (typeof v === "boolean") return v ? "Sim" : "Não";
  if (campo === "tem_fornecedor") return {sim: "Sim", nao: "Não", nao_sei: "Não sei"}[v] || v;
  if (campo === "fechada_produto") return (PRODUTOS.find(x => x[0] === v) || [v, v])[1];
  if (campo === "perdida_preco_m3") return `R$ ${fmtPreco(v)}/m³`;
  return String(v);
}
// Preço do concorrente na perdida (parte 8a, 28/12/2026): vazio = null; inválido = NaN.
function fmtPreco(n) { return Number(n).toLocaleString("pt-BR", {minimumFractionDigits: 2, maximumFractionDigits: 2}); }
// Fechou "Os dois": lê os dois volumes (vazio = null; inválido = NaN, com o campo marcado).
function lerVolumesDosDois() {
  const out = {};
  for (const [campo, id] of [["fechada_volume_argamassa_m3", "f-fechada-vol-arg"], ["fechada_volume_concreto_m3", "f-fechada-vol-con"]]) {
    const el = document.getElementById(id), n = lerVolume(el.value.trim());
    el.classList.toggle("erro-campo", Number.isNaN(n));
    if (Number.isNaN(n)) { el.scrollIntoView({block: "center"}); aviso("Volume fechado: só o número, de 0,5 em 0,5 m³ (ex.: 250 ou 12,5)", true); return null; }
    out[campo] = n;
  }
  return out;
}
function lerPreco(t) {
  if (!String(t || "").trim()) return null;
  const n = PropostaPDF.numero(t);
  return n !== null && n > 0 && n < 100000 && PropostaPDF.duasCasas(n) ? Math.round(n * 100) / 100 : NaN;
}
async function salvarFicha() {
  if (ditado) ditado.parar();
  const f = ficha, v = id => document.getElementById(id).value.trim();
  const volume = lerVolume(v("f-volume"));
  if (Number.isNaN(volume)) {
    document.getElementById("f-volume").classList.add("erro-campo");
    document.getElementById("f-volume-dica").textContent = "Digite só o número, de 0,5 em 0,5 m³ (ex.: 250 ou 37,5)";
    document.getElementById("f-volume").scrollIntoView({block: "center"});
    return;
  }
  f.construtora = v("f-construtora"); f.obra = v("f-obra"); f.volume_m3 = volume; f.observacao = v("f-obs");
  f.fornecedor_concreto = f.tem_fornecedor === "sim" ? v("f-concreto") : null;
  f.fornecedor_argamassa = f.tem_fornecedor === "sim" ? v("f-argamassa") : null;
  f.contatos = f.contatos.map(c => ({nome: (c.nome || "").trim(), cargo: c.cargo || "", telefone: (c.telefone || "").trim()}))
    .filter(c => c.nome || c.telefone);
  if (f.fechada && f.fechada_produto === "ambos") {
    const dois = lerVolumesDosDois();
    if (!dois) return;
    Object.assign(f, dois);
    const soma = (dois.fechada_volume_argamassa_m3 || 0) + (dois.fechada_volume_concreto_m3 || 0);
    f.fechada_volume_m3 = dois.fechada_volume_argamassa_m3 == null && dois.fechada_volume_concreto_m3 == null ? null : soma;
    f.fechada_em = v("f-fechada-em") || agoraTexto().slice(0, 10);
  } else if (f.fechada) {
    f.fechada_volume_argamassa_m3 = null; f.fechada_volume_concreto_m3 = null;
    const volF = lerVolume(v("f-fechada-volume"));
    if (Number.isNaN(volF)) {
      document.getElementById("f-fechada-volume").classList.add("erro-campo");
      document.getElementById("f-fechada-volume").scrollIntoView({block: "center"});
      aviso("Volume fechado: só o número, de 0,5 em 0,5 m³ (ex.: 350 ou 12,5)", true);
      return;
    }
    f.fechada_volume_m3 = volF; f.fechada_em = v("f-fechada-em") || agoraTexto().slice(0, 10);
  } else { f.fechada = false; f.fechada_em = null; f.fechada_produto = null; f.fechada_volume_m3 = null; f.fechada_volume_argamassa_m3 = null; f.fechada_volume_concreto_m3 = null; }
  if (!f.perdida) { f.motivo_perda = null; f.motivo_perda_texto = null; f.perdida_para_concreto = null; f.perdida_para_argamassa = null; f.perdida_preco_m3 = null; }
  else {
    const preco = lerPreco(v("f-perdida-preco"));
    if (Number.isNaN(preco)) {
      document.getElementById("f-perdida-preco").classList.add("erro-campo");
      document.getElementById("f-perdida-preco").scrollIntoView({block: "center"});
      aviso("Preço do concorrente: só o número em R$, com até 2 casas (ex.: 512,50)", true);
      return;
    }
    f.perdida_preco_m3 = preco;
    f.motivo_perda_texto = normal(f.motivo_perda) === "outro" ? v("f-motivo-texto") || null : null;
    f.perdida_para_concreto = v("f-perdida-concreto") || null;
    f.perdida_para_argamassa = v("f-perdida-argamassa") || null;
  }
  const antes = prospeccoes.find(x => x.codigo === f.codigo);
  const mudou = Object.keys(CAMPOS_FICHA).filter(c => JSON.stringify(antes[c] ?? null) !== JSON.stringify(f[c] ?? null))
    .map(c => ({campo: CAMPOS_FICHA[c], antes: textoDoValor(c, antes[c]), depois: textoDoValor(c, f[c])}));
  if (antes.latitude !== f.latitude || antes.longitude !== f.longitude) {
    const t = p => p.latitude == null ? "" : `${p.latitude.toFixed(5)}, ${p.longitude.toFixed(5)}` + (p.precisao != null ? ` (±${Math.round(p.precisao)} m)` : " (Google Maps)");
    mudou.push({campo: "Localização", antes: t(antes), depois: t(f) + " · Estou na obra"});
  }
  delete f.localizacao_mudou;
  if (!mudou.length) { fecharFicha(true); return; }
  f.atualizado_em = agoraTexto();
  f.historico = (f.historico || []).concat([{em: f.atualizado_em, mudancas: mudou}]);
  // Editar depois de exportada vale: vai como atualização no próximo arquivo (§2.4, A1).
  if (f.situacao === "aprovado") f.situacao = "alterado";
  await guardar(f);
  fecharTela("ficha"); ficha = null;
  await recarregar();
  voltarAoLugar();
  if (document.getElementById("exportar").classList.contains("ver")) abrirExportar();
  aviso("Ficha salva ✓");
}

// ═══════════════════════════════════════════════ Validar e exportar (§2.5)
function pacote() { return locais.filter(p => pendente(p) && (p.vendedor_codigo || cartao.vendedor.codigo) === cartao.vendedor.codigo).sort((a, b) => (a.atualizado_em || "").localeCompare(b.atualizado_em || "")); }
function abrirExportar() {
  // Com login, "exportar" é sincronizar: o arquivo marcava as obras como enviadas sem elas irem ao servidor.
  if (conectado()) { fecharJanela("exportar"); sincronizar(true); return; }
  const itens = pacote(), props = propostasPendentes();
  const resumo = document.getElementById("e-resumo"), botao = document.getElementById("e-botao");
  const linhaProps = props.length ? `<div class="aviso-fase">📄 ${props.length} proposta${props.length > 1 ? "s" : ""} vai junto: ${props.map(p => esc(p.numero)).join(", ")}</div>` : "";
  if (!itens.length && props.length) {
    resumo.innerHTML = `<div class="resumo-num">${props.length}</div><b>proposta${props.length > 1 ? "s" : ""} para mandar ao gerente</b>` + linhaProps;
    document.getElementById("e-lista").innerHTML = "";
    botao.hidden = false;
    botao.textContent = `EXPORTAR ${props.length} ${props.length > 1 ? "PROPOSTAS" : "PROPOSTA"}`;
    document.getElementById("exportar").classList.add("ver");
    return;
  }
  if (!itens.length) {
    resumo.innerHTML = '<div class="resumo-num">✓</div><b>Tudo exportado.</b><span class="suave">Não há prospecção nova ou alterada para mandar ao gerente.</span>';
    document.getElementById("e-lista").innerHTML = "";
    botao.hidden = true;
    document.getElementById("exportar").classList.add("ver");
    return;
  }
  // Quantas estão sem cada campo ("3 sem tipo de obra, 5 sem volume").
  const contagem = {};
  itens.filter(p => !p.excluida).forEach(p => faltando(p).forEach(f => { contagem[f] = (contagem[f] || 0) + 1; }));
  const faltas = Object.entries(contagem).map(([f, n]) => `${n} sem ${f}`);
  const excluidas = itens.filter(p => p.excluida).length;
  const novas = itens.filter(p => p.situacao === "novo" && !p.excluida).length, alteradas = itens.length - novas - excluidas;
  resumo.innerHTML = `<div class="resumo-num">${itens.length}</div>` +
    `<b>${[novas ? `${novas} nova${novas > 1 ? "s" : ""}` : "", alteradas ? `${alteradas} alterada${alteradas > 1 ? "s" : ""}` : "",
      excluidas ? `${excluidas} excluída${excluidas > 1 ? "s" : ""}` : ""].filter(Boolean).join(" e ")} para mandar ao gerente</b>` +
    (faltas.length ? `<div class="falta">${esc(faltas.join(", "))}</div><span class="dica">Toque numa obra para completar, ou siga assim mesmo: nada é obrigatório.</span>`
      : '<span class="dica">Todas completas 👍</span>') + linhaProps + avisoCopia();
  document.getElementById("e-lista").innerHTML = itens.map(p => {
    if (p.excluida) return `<div class="item toque" onclick="desfazerExclusao('${p.codigo}')">` +
      `<div class="titulo"><span style="text-decoration: line-through">${esc(p.obra || p.construtora || "Sem nome")}</span><span class="etiqueta excluir-tag">🗑 Excluir</span></div>` +
      `<div class="suave">O gerente vai confirmar a exclusão · toque para desfazer</div></div>`;
    const falta = faltando(p);
    return `<div class="item toque${falta.length ? " incompleta" : ""}" onclick="abrirFicha('${p.codigo}')">` +
      `<div class="titulo"><span>${esc(p.obra || p.construtora || "Sem nome")}</span><span class="etiqueta novo">${p.situacao === "novo" ? "Nova" : "Alterada"}</span></div>` +
      `<div class="suave">${esc(p.etapa || "sem etapa")} · ${fmtData(p.atualizado_em)}${p.perdida ? " · <b>Perdida</b>" : ""}</div>` +
      (falta.length ? `<div class="falta">Falta ${falta.join(", ")}</div>` : "") + "</div>";
  }).join("");
  botao.hidden = false;
  botao.textContent = `EXPORTAR ${itens.length} ${itens.length > 1 ? "PROSPECÇÕES" : "PROSPECÇÃO"}`;
  document.getElementById("exportar").classList.add("ver");
}
function avisoCopia() {
  // Mandou uma cópia para o computador e ainda não voltou nada de lá: lembra antes de exportar.
  if (!copiaAberta) return "";
  return `<div class="aviso-fase">💻 Você gerou um arquivo para o computador em ${fmtData(copiaAberta.em)}. ` +
    `Se mudou alguma coisa lá, abra primeiro no celular o arquivo que o computador gerou "PARA O CELULAR" (menu ⋮).` +
    `<div style="margin-top:6px"><button class="botao pequeno" onclick="esquecerCopia()">Não mudei nada no computador</button></div></div>`;
}
async function esquecerCopia() { copiaAberta = null; await gravarConfig("copia_aberta", null); abrirExportar(); }
function nomeDoArquivo(itens) {
  // CAMILA - MODO RUA 01-10-26 - 15-10-26.json (do primeiro ao último dia do pacote; o Windows não aceita "/").
  const nome = normal(cartao.vendedor.nome).toUpperCase().replace(/[^A-Z0-9 \-]/g, "").trim() || "VENDEDOR";
  const dia = t => `${t.slice(8, 10)}-${t.slice(5, 7)}-${t.slice(2, 4)}`;
  const datas = itens.map(p => p.atualizado_em || p.criado_em).concat(itens.length ? [] : propostasPendentes().map(p => p.criado_em)).sort();
  if (!datas.length) datas.push(agoraTexto());
  return `${nome} - MODO RUA ${dia(datas[0])} - ${dia(datas[datas.length - 1])}.json`;
}
function confirmarExportar() {
  const itens = pacote(), props = propostasPendentes().length;
  if (!itens.length && !props) return;
  perguntar(itens.length ? `Exportar ${itens.length} prospecç${itens.length > 1 ? "ões" : "ão"} para o gerente?` + (props ? ` (e ${props} proposta${props > 1 ? "s" : ""})` : "")
    : `Exportar ${props} proposta${props > 1 ? "s" : ""} para o gerente?`,
    "Vai abrir o compartilhar do celular: escolha o WhatsApp e mande para o Leonardo.\nO que for exportado vale como aprovado por você.", [
      {texto: "📤 Exportar", classe: "principal", acao: () => exportar(itens)},
      {texto: "Cancelar"}]);
}
function arquivoDeEnvio(itens) {
  return {
    tipo: "prospeccao_azul.envio_do_vendedor", formato: 1, envio_id: codigo(), gerado_em: agoraTexto(),
    app: `Azul Comercial 360 ${VERSAO_APP}`, cartao_gerado_em: cartao.gerado_em || null,
    vendedor: {codigo: cartao.vendedor.codigo, nome: cartao.vendedor.nome},
    // situacao "novo" = prospecção nova; "alterado" = atualização de uma já enviada.
    prospeccoes: itens,
    // Propostas feitas no celular desde o último envio (o PDF abre igual no programa do gerente).
    propostas: propostasPendentes(),
  };
}
async function compartilhar(nome, json, texto, titulo) {
  const P = window.Capacitor && window.Capacitor.Plugins;
  if (P && P.Filesystem && P.Share) {
    const r = await P.Filesystem.writeFile({path: nome, data: json, directory: "CACHE", encoding: "utf8"});
    await P.Share.share({title: "Azul Comercial 360", text: texto, url: r.uri, dialogTitle: titulo});
  } else if (navigator.canShare && navigator.share) {
    // iPhone (PWA): a folha de compartilhar do iOS (WhatsApp, Salvar em Arquivos…).
    const arq = new File([json], nome, {type: "application/json"});
    if (navigator.canShare({files: [arq]})) { await navigator.share({files: [arq], title: "Azul Comercial 360", text: texto}); return; }
    baixarArquivo(nome, json);
  } else baixarArquivo(nome, json);
}
function baixarArquivo(nome, json) {
  {
    // No navegador (teste): baixa o arquivo.
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([json], {type: "application/json"})); a.download = nome;
    document.body.appendChild(a); a.click(); a.remove();
  }
}
async function exportar(itens) {
  const envio = arquivoDeEnvio(itens), json = JSON.stringify(envio, null, 1);
  const marcar = () => marcarExportados(itens, envio.propostas);
  try {
    await compartilhar(nomeDoArquivo(itens), json, `${itens.length} prospecção(ões)${envio.propostas.length ? ` e ${envio.propostas.length} proposta(s)` : ""} de ${cartao.vendedor.nome}`, "Mandar para o gerente");
  } catch (e) {
    // Alguns Androids dizem "cancelado" mesmo com o arquivo enviado pelo WhatsApp: pergunta.
    if (e && /cancel/i.test(String(e.message || e))) {
      perguntar("O arquivo foi enviado?", "O Android avisou que o envio foi cancelado, mas às vezes ele avisa isso mesmo quando o arquivo foi enviado.", [
        {texto: "Sim, foi enviado", classe: "principal", acao: marcar},
        {texto: "Não foi", acao: () => aviso("Envio cancelado. Nada mudou.")}]);
      return;
    }
    aviso("Erro ao exportar. Tente de novo.", true); return;
  }
  await marcar();
}
async function marcarExportados(itens, props, opcoes) {
  // Exportada = APROVADA pelo vendedor: some a marca de nova (§2.5, passo 4).
  // Pela internet (opcoes.quando) vale a hora do envio: o servidor já recebeu, então
  // o mapa que volta junto já tem estas obras (envios_ate = esta hora).
  opcoes = opcoes || {};
  const agora = opcoes.quando || agoraTexto();
  for (const p of itens) {
    const atual = locais.find(x => x.codigo === p.codigo);
    // Se mexeu nela durante o compartilhar, continua pendente para o próximo envio.
    if (atual && atual.atualizado_em === p.atualizado_em) { atual.situacao = "aprovado"; atual.exportado_em = agora; await guardar(atual); }
  }
  for (const p of props || []) { p.exportado_em = agora; await guardarProposta(p); }
  await gravarConfig("ultima_exportacao", agora);
  if (opcoes.quieto) return;
  await recarregar();
  fecharTela("exportar");
  aviso(itens.length ? `${itens.length} prospecção(ões) exportada(s) ✓` : `${(props || []).length} proposta(s) exportada(s) ✓`);
}
function verificarAvisos() {
  // Lembra de exportar quando há prospecção há X dias ou mais sem exportar (parâmetro, padrão 7).
  // Com login, o app manda sozinho: não precisa lembrar.
  if (conectado()) return;
  const dias = param("exportar_aviso_dias"), itens = pacote();
  const velhas = itens.filter(p => (Date.now() - new Date(p.atualizado_em.replace(" ", "T")).getTime()) / 86400000 >= dias);
  if (!velhas.length) return;
  perguntar("Hora de exportar", `${itens.length} prospecção(ões) ainda não foram para o gerente, ${velhas.length} delas há ${dias} dias ou mais.`, [
    {texto: "📤 Validar e exportar", classe: "principal", acao: () => { mostrarAba("lista"); abrirExportar(); }},
    {texto: "Depois"}]);
}

// ═══════════════════════════════════════════════ Login e sincronização pela internet (04/12/2026)
// Com login de Vendas, o app manda sozinho para o gerente o que seria o "Validar e exportar"
// (mesmo conteúdo do arquivo de envio, mesma triagem) e recebe o cartão com o mapa novo
// (⭐ e recados). Sem internet, tudo fica guardado e vai na próxima vez. Os arquivos continuam valendo.
const SERVIDOR_PADRAO = "https://prospeccao-azul-bgasfpf3ecg8babx.westus3-01.azurewebsites.net";
const SINCRONIZAR_A_CADA = 15 * 60 * 1000;   // com o app aberto, para as ⭐ do gerente chegarem
let nuvem = null;   // {servidor, token, login, nome, manter, ultima, erro}
let sincronizando = false, tempoSincronizar = null;
function conectado() { return !!(nuvem && nuvem.token); }
function servidor() { return (nuvem && nuvem.servidor) || SERVIDOR_PADRAO; }
const gravarNuvem = () => gravarConfig("nuvem", nuvem);

async function chamarServidor(caminho, corpo, token) {
  // Espera até 30 s e tenta mais uma vez (até 45 s), em vez de ficar 100 s parado (28/12/2026):
  // sinal fraco na rua costuma voltar na segunda tentativa. O servidor grava um envio por vez,
  // então mandar de novo não duplica nada.
  let r;
  for (const espera of [30000, 45000]) {
    const ctrl = new AbortController(), limite = setTimeout(() => ctrl.abort(), espera);
    try {
      r = await fetch(`${servidor()}/api/app/${caminho}`, {
        method: "POST", signal: ctrl.signal,
        headers: Object.assign({"Content-Type": "application/json"}, token ? {Authorization: `Bearer ${token}`} : {}),
        body: JSON.stringify(corpo || {})});
      break;
    } catch (e) {
      r = null;
    } finally { clearTimeout(limite); }
  }
  if (!r) { const x = new Error("Sem internet (ou o servidor não respondeu)."); x.semRede = true; throw x; }
  let d = null;
  try { d = await r.json(); } catch (e) { /* sem JSON */ }
  if (!r.ok || !d || !d.ok) {
    const x = new Error((d && d.erro) || `O servidor deu erro (${r.status}). Tente de novo daqui a pouco.`);
    x.status = r.status; x.motivo = d && d.motivo; throw x;
  }
  return d;
}

function nomeDoAparelho() {
  const ua = navigator.userAgent;
  const m = ua.match(/Android [\d.]+; ([^;)]+)/);
  return (/iPhone|iPad/.test(ua) ? "iPhone" : m ? `Android ${m[1].trim()}` : "Navegador") + ` · app ${VERSAO_APP}`;
}
function abrirLogin(texto) {
  document.getElementById("login-erro").hidden = true;
  if (texto) document.getElementById("login-texto").textContent = texto;
  if (nuvem && nuvem.login) document.getElementById("login-usuario").value = nuvem.login;
  document.getElementById("login-senha").value = "";
  document.getElementById("tela-login").classList.add("ver");
  setTimeout(() => document.getElementById(nuvem && nuvem.login ? "login-senha" : "login-usuario").focus(), 100);
}
async function entrarComLogin() {
  const login = document.getElementById("login-usuario").value.trim(), senha = document.getElementById("login-senha").value;
  const manter = document.getElementById("login-manter").checked;
  const erro = document.getElementById("login-erro"), botao = document.getElementById("login-botao");
  if (!login || !senha) return;
  erro.hidden = true; botao.disabled = true; botao.textContent = "Entrando…";
  let d;
  try { d = await chamarServidor("entrar", {login, senha, manter, aparelho: nomeDoAparelho()}); }
  catch (e) { erro.textContent = e.message; erro.hidden = false; return; }
  finally { botao.disabled = false; botao.textContent = "Entrar"; }
  const novo = d.cartao, validacao = validarCartao(novo);
  if (validacao) { erro.textContent = validacao; erro.hidden = false; return; }
  nuvem = {servidor: servidor(), token: d.token, login, nome: d.usuario.nome, manter: d.manter, ultima: null, erro: null};
  if (novo.gerencia) abaAtual = "painel";
  await gravarNuvem();
  fecharTela("tela-login");
  const mesmo = cartao && cartao.vendedor.codigo === novo.vendedor.codigo;
  if (mesmo) {
    // Mesmo vendedor: o que estava esperando no celular já vai agora.
    await sincronizar(true);
    return;
  }
  usarCartao(novo, {
    depois: async () => {
      rvReceber(d.recados_gerente);
      await juntarPropostas(d.propostas, d.propostas_lixeira); await recarregar();
      nuvem.ultima = agoraTexto(); gravarNuvem(); atualizarSelo();
      if (novo.gerencia) perguntar("Pronto, você entrou ✓", `Olá, ${novo.vendedor.nome}! Este é o modo gerente: no 📊 Painel e na 📋 Lista você acompanha as obras de todos os vendedores, ` +
        "na hora em que eles lançam, e manda ★ recado pela ficha da obra.\nNo ➕ Lançar você lança as suas obras, igual aos vendedores.", [{texto: "Começar", classe: "principal"}]);
      else perguntar("Pronto, você entrou ✓", `Olá, ${novo.vendedor.nome}! O que você lançar vai sozinho para o gerente pela internet.\n` +
        "Sem internet, fica guardado no celular e vai quando a internet voltar.", [{texto: "Começar", classe: "principal"}]);
      if (pacote().length || propostasPendentes().length) agendarSincronizar(1000);
    },
    cancelou: async () => { nuvem = null; await gravarNuvem(); atualizarSelo(); },
  });
}
// Propostas que o gerente já tem (feitas aqui ou na versão do computador no site): as que faltam
// aqui entram, para a lista e a numeração ficarem iguais nos dois lugares.
// Também a decisão do gerente (aprovada / desaprovada) e as que ele jogou na lixeira (saem daqui).
async function juntarPropostas(lista, lixeira) {
  const r = propostasDoServidor(propostas, lista, lixeira);
  for (const p of r.novas) await guardarProposta(Object.assign({}, p, {exportado_em: p.exportado_em || agoraTexto()}));
  for (const p of r.mudadas) await guardarProposta(p);
  for (const cod of r.tirar) await tx("propostas", "readwrite", s => s.delete(cod));
  const n = r.novas.length + r.mudadas.length + r.tirar.length;
  if (n) { await carregarPropostas(); if (abaAtual === "propostas") montarPropostas(); }
  return n;
}
function agendarSincronizar(ms) {
  clearTimeout(tempoSincronizar);
  tempoSincronizar = setTimeout(() => sincronizar(false), ms);
}
async function sincronizar(manual) {
  if (!conectado() || !cartao) return;
  if (sincronizando) { if (manual) aviso("Já está sincronizando…"); return; }
  clearTimeout(tempoSincronizar);
  sincronizando = true; atualizarSelo();
  let msg = null;
  try {
    const itens = pacote(), props = propostasPendentes();
    const envio = itens.length || props.length ? arquivoDeEnvio(itens) : null;
    const extras = modoGerente ? {} : rvExtras();
    // Parte 7 (28/12/2026): manda o carimbo do cartão que já tem; se nada mudou, o servidor não manda
    // o cartão de novo (a parte pesada da sincronização) e o app segue com o que já tem.
    const d = await chamarServidor("sincronizar", Object.assign({envio, app: VERSAO_APP,
      cartao_hash: (cartao && cartao.hash_servidor) || null}, extras), nuvem.token);
    if (envio) await marcarExportados(itens, envio.propostas, {quando: envio.gerado_em, quieto: true});
    const igual = !!d.cartao_igual && !d.cartao;
    const novo = igual ? cartao : d.cartao;
    if (!igual && novo && d.cartao_hash) novo.hash_servidor = d.cartao_hash;
    if (!igual && (validarCartao(novo) || novo.vendedor.codigo !== cartao.vendedor.codigo)) {
      // O login é de outro vendedor (o administrador mudou): pergunta como na troca de cartão.
      sincronizando = false;
      usarCartao(novo, {depois: () => { nuvem.ultima = agoraTexto(); gravarNuvem(); atualizarSelo(); }});
      return;
    }
    const antes = new Map(locais.map(p => [p.codigo, p.recado_id || null]));
    const respostas = rvDepoisDoEnvio(extras, d.recados_gerente);
    await juntarPropostas(d.propostas, d.propostas_lixeira);
    if (!igual) await aplicarCartao(novo, {silencioso: true});
    rvAtualizarFicha();
    nuvem.ultima = agoraTexto(); nuvem.erro = null; nuvem.erro_servidor = false;
    await gravarNuvem();
    if (typeof enviarLocaisCarteira === "function") enviarLocaisCarteira();   // as que esperavam internet
    const recadosNovos = (novo.mapa.prospeccoes || []).filter(p => p.prioridade && p.recado_id &&
      p.vendedor_codigo === cartao.vendedor.codigo && antes.get(p.codigo) !== p.recado_id).length;
    if (recadosNovos) {
      msg = () => perguntar("⭐ Recado novo do gerente", `${recadosNovos} obra${recadosNovos === 1 ? "" : "s"} com recado do gerente: estão no topo da Lista. Abra a obra e toque em “✓ Feito” quando resolver.`, [
        {texto: "⭐ Ver os recados", classe: "principal", acao: () => mostrarAba("lista")}, {texto: "Depois"}]);
    } else if (respostas) {
      msg = () => rvAvisarRespostas(respostas);
    } else if (manual) {
      const n = envio ? itens.length : 0, np = envio ? envio.propostas.length : 0;
      msg = () => aviso(envio ? `${n ? `${n} prospecç${n === 1 ? "ão" : "ões"}` : ""}${n && np ? " e " : ""}${np ? `${np} proposta${np === 1 ? "" : "s"}` : ""} no gerente ✓`
        : "Tudo em dia com o gerente ✓");
    }
  } catch (e) {
    if (nuvem) { nuvem.erro = e.message; nuvem.erro_servidor = !e.semRede; }
    if (e.status === 401) {
      nuvem.token = null;
      await gravarNuvem();
      msg = () => perguntar("Entre de novo", `${e.message}\nO que você lançou continua guardado no celular e vai quando você entrar.`, [
        {texto: "🔑 Entrar", classe: "principal", acao: () => abrirLogin()}, {texto: "Depois"}]);
    } else {
      await gravarNuvem();
      if (manual) msg = () => perguntar("Não deu para sincronizar", `${e.message}\nO que você lançou fica guardado no celular e vai na próxima vez.`, [{texto: "Entendi", classe: "principal"}]);
    }
  } finally {
    sincronizando = false;
    await recarregar();
  }
  if (msg) msg();
}
function seloDaNuvem(selo, pendentes) {
  const copia = document.getElementById("btn-copia");
  if (copia) copia.hidden = conectado();
  // Com login o app manda sozinho: exportar por arquivo tirava as obras da sincronização (28/12/2026).
  const exportar = document.getElementById("btn-exportar");
  if (exportar) exportar.hidden = conectado();
  if (sincronizando) { selo.textContent = "🔄 enviando…"; selo.className = "selo nuvem"; return; }
  if (!conectado()) { selo.textContent = "🔑 entrar de novo"; selo.className = "selo vermelho"; return; }
  if (pendentes) {
    // Erro do servidor (não é falta de internet): selo vermelho, tocando mostra o motivo (28/12/2026).
    if (nuvem.erro && nuvem.erro_servidor) {
      selo.textContent = `⚠️ ${pendentes} não foi · toque`; selo.className = "selo vermelho"; return;
    }
    selo.textContent = nuvem.erro ? `⏳ ${pendentes} esperando internet` : `⏳ ${pendentes} para enviar`;
    selo.className = "selo amarelo";
    return;
  }
  selo.textContent = nuvem.ultima ? `☁ em dia ${nuvem.ultima.slice(11, 16)}` : "☁ sincronizar";
  selo.className = "selo";
}
function tocarSelo() {
  if (!nuvem) { mostrarAba("lista"); return; }
  if (!conectado()) { abrirLogin(); return; }
  sincronizar(true);
}
function textoDoLogin() {
  if (!nuvem) return `Cartão de ${fmtData((cartao.gerado_em || "").replace("T", " "))}\n`;
  if (!conectado()) return `🔑 Login ${nuvem.login}: precisa entrar de novo\n`;
  return `☁ Conectado como ${nuvem.login}${nuvem.manter ? "" : " (sem manter conectado)"}\n` +
    `Última sincronização: ${nuvem.ultima ? fmtData(nuvem.ultima) : "ainda não"}\n` +
    (nuvem.erro ? `⚠ ${nuvem.erro}\n` : "");
}
function botoesDoLogin() {
  if (!nuvem) return [{texto: "🔑 Entrar com login e senha", acao: () => abrirLogin()}];
  if (!conectado()) return [{texto: "🔑 Entrar de novo", classe: "principal", acao: () => abrirLogin()}];
  return [{texto: "🚪 Sair do login", acao: sairDoLogin}];
}
function sairDoLogin() {
  const pend = pacote().length + propostasPendentes().length;
  perguntar("Sair do login?", "O app para de mandar sozinho para o gerente. As obras continuam no celular." +
    (pend ? `\n⚠ ${pend} ainda não foram para o gerente: com internet, sincronize antes de sair.` : ""), [
      {texto: "🚪 Sair", classe: "perigo", acao: async () => {
        const token = nuvem && nuvem.token;
        nuvem = null; await gravarNuvem(); atualizarSelo();
        if (token) chamarServidor("sair", {}, token).catch(() => {});
        aviso("Você saiu do login.");
      }},
      {texto: "Cancelar"}]);
}
// Sincroniza ao voltar para o app, quando a internet volta e de tempos em tempos com o app aberto.
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState !== "visible" || !conectado() || !cartao) return;
  const ha = nuvem.ultima ? Date.now() - new Date(nuvem.ultima.replace(" ", "T")).getTime() : Infinity;
  if (ha > 2 * 60 * 1000 || pacote().length || propostasPendentes().length) agendarSincronizar(500);
});
window.addEventListener("online", () => { if (conectado() && cartao) agendarSincronizar(2000); });
setInterval(() => { if (document.visibilityState === "visible" && conectado() && cartao) sincronizar(false); }, SINCRONIZAR_A_CADA);
// Modo gerente: a cada 3 minutos com o app aberto, para ver o que os vendedores lançam.
setInterval(() => { if (modoGerente && document.visibilityState === "visible" && conectado() && cartao && !sincronizando) sincronizar(false); }, 3 * 60 * 1000);

// ═══════════════════════════════════════════════ Início
// iPhone (PWA): guarda o app para abrir sem internet e pede para o iOS não apagar os dados.
const NO_IPHONE = !(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
if (NO_IPHONE && "serviceWorker" in navigator && location.protocol === "https:") {
  navigator.serviceWorker.register("sw.js").catch(() => {});
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) {}
}
(async function () {
  // Espera a página inteira (os outros scripts, como propostas.js) antes de começar: pela internet
  // a página chega aos pedaços e o banco do navegador podia responder antes deles existirem.
  if (document.readyState === "loading") await new Promise(ok => document.addEventListener("DOMContentLoaded", ok));
  try { db = await abrirBanco(); } catch (e) { aviso("Não consegui abrir os dados do celular.", true); return; }
  cartao = (await lerConfig("cartao")) || null;
  copiaAberta = (await lerConfig("copia_aberta")) || null;
  nuvem = (await lerConfig("nuvem")) || null;
  const P = window.Capacitor && window.Capacitor.Plugins;
  try { if (P && P.ArquivoRecebido) P.ArquivoRecebido.addListener("arquivo", receberArquivoDeFora); } catch (e) { /* sem o aviso, vale o da abertura */ }
  if (!cartao) {
    document.getElementById("boas-vindas").hidden = false;
    if (/iPhone|iPad|iPod/.test(navigator.userAgent)) {
      document.getElementById("dica-iphone").hidden = false;
      const instalado = navigator.standalone || (window.matchMedia && matchMedia("(display-mode: standalone)").matches);
      document.getElementById("dica-instalar").hidden = !!instalado;
    }
    receberArquivoDeFora(); return;
  }
  if (typeof rvRestaurar === "function") await rvRestaurar();
  await recarregar();
  mostrarApp();
  receberArquivoDeFora();
  if (conectado()) sincronizar(false);
})();

// ═══════════════════════════════════════════════ Perdida para (um concorrente para cada segmento)
function prepararPerdida() {
  // Já vem o fornecedor que a obra tinha; se não sabia, "Não identificado".
  for (const seg of ["concreto", "argamassa"]) {
    const sel = document.getElementById(`f-perdida-${seg}`), campo = `perdida_para_${seg}`;
    const ni = [...sel.options].find(o => normal(o.value) === "nao identificado");
    const valor = ficha[campo] || (ficha.tem_fornecedor === "sim" && ficha[`fornecedor_${seg}`]) || (ni ? ni.value : "");
    if (valor) garantirOpcao(sel.id, valor);
  }
}

// ═══════════════════════════════════════════════ Excluir (marcou errado)
function excluirDaFicha() {
  const p = locais.find(x => x.codigo === ficha.codigo);
  if (!p) return;
  const nome = p.obra || p.construtora || "esta prospecção";
  const nuncaFoi = p.situacao === "novo" && !p.exportado_em;
  perguntar("Excluir a prospecção?", nuncaFoi
    ? `"${nome}" ainda não foi para o gerente: ela some do celular agora e não tem volta.`
    : conectado()
      ? `"${nome}" já foi para o gerente. Ela some do seu celular e o pedido de exclusão vai sozinho na próxima sincronização: o gerente confirma no site.`
      : `"${nome}" já foi para o gerente. Ela some do seu celular e, no próximo "Validar e exportar", vai o pedido de exclusão: o gerente confirma no programa.`, [
      {texto: "🗑 Excluir", classe: "perigo", acao: async () => {
        if (nuncaFoi) await tx("prospeccoes", "readwrite", s => s.delete(p.codigo));
        else {
          p.excluida = true; p.atualizado_em = agoraTexto(); p.situacao = "alterado";
          p.historico = (p.historico || []).concat([{em: p.atualizado_em, mudancas: [{campo: "Excluída", antes: "", depois: "Sim (marcou errado)"}]}]);
          await guardar(p);
        }
        fecharFicha(true);
        await recarregar();
        aviso(nuncaFoi ? "Prospecção excluída ✓" : "Excluída ✓ O pedido vai no próximo envio.");
        if (!nuncaFoi && conectado()) agendarSincronizar(2000);
      }},
      {texto: "Cancelar"}]);
}
function desfazerExclusao(cod) {
  const p = locais.find(x => x.codigo === cod);
  if (!p) return;
  perguntar("Desfazer a exclusão?", `"${p.obra || p.construtora || "Sem nome"}" volta para o mapa e a lista.`, [
    {texto: "↩ Desfazer", classe: "principal", acao: async () => {
      p.excluida = false; p.atualizado_em = agoraTexto(); p.situacao = "alterado";
      p.historico = (p.historico || []).concat([{em: p.atualizado_em, mudancas: [{campo: "Excluída", antes: "Sim", depois: "Não (desfeito)"}]}]);
      await guardar(p);
      await recarregar();
      abrirExportar();
      aviso("Exclusão desfeita ✓");
    }},
    {texto: "Cancelar"}]);
}

// ═══════════════════════════════════════════════ Estou na obra (localização só pelo GPS, 23/11/2026)
let cMapa = null, cAntigo = null, cNovo = null, cEscolha = null, cVigia = null, cLeitura = null;
// cAlvo: de quem é a localização. Sem nada = a ficha aberta (prospecção). A Carteira (28/12/2026)
// usa a mesma tela, com a barra até a precisão do parâmetro e o "Usar assim mesmo".
let cAlvo = null;
function abrirCorrigir(alvo) {
  cAlvo = alvo || {latitude: ficha.latitude, longitude: ficha.longitude, usar: usarNaFicha};
  cEscolha = null; cLeitura = null;
  document.getElementById("corrigir").classList.add("ver");
  setTimeout(() => {
    if (!cMapa) {
      cMapa = L.map("c-mapa", {zoomControl: true});
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {maxZoom: 19, attribution: "© OpenStreetMap"}).addTo(cMapa);
    }
    cMapa.invalidateSize();
    if (cAntigo) { cMapa.removeLayer(cAntigo); cAntigo = null; }
    if (cNovo) { cMapa.removeLayer(cNovo); cNovo = null; }
    if (cAlvo.latitude != null) {
      cAntigo = L.marker([cAlvo.latitude, cAlvo.longitude], {icon: L.divIcon({className: "", html: '<div class="pino-antigo"></div>', iconSize: [14, 14], iconAnchor: [7, 7]}), interactive: false}).addTo(cMapa);
      cMapa.setView([cAlvo.latitude, cAlvo.longitude], 17);
    } else cMapa.setView(meuPonto ? [meuPonto.lat, meuPonto.lng] : [-27.6, -48.55], meuPonto ? 16 : 11);
    mostrarEscolha();
  }, 60);
  if (navigator.geolocation) {
    cVigia = navigator.geolocation.watchPosition(p => {
      cLeitura = {lat: p.coords.latitude, lng: p.coords.longitude, precisao: Math.round(p.coords.accuracy)};
      mostrarGpsCorrigir();
    }, e => { cLeitura = null; mostrarGpsCorrigir(ERRO_GPS[e && e.code] || "Erro no GPS"); },
    {enableHighAccuracy: true, maximumAge: 0, timeout: 30000});
  } else mostrarGpsCorrigir("Este aparelho não tem GPS");
}
function fecharCorrigir() {
  if (cVigia !== null && navigator.geolocation) navigator.geolocation.clearWatch(cVigia);
  cVigia = null;
  fecharTela("corrigir");
}
function mostrarGpsCorrigir(erro) {
  const limite = param("gps_precisao_m"), caixa = document.getElementById("c-gps");
  const texto = document.getElementById("c-gps-texto"), prec = document.getElementById("c-gps-precisao");
  const botao = document.getElementById("c-gps-usar");
  if (erro || !cLeitura) {
    caixa.className = "gps"; texto.textContent = erro ? "⚠ " + erro : "📡 Ligando o GPS…"; prec.textContent = "";
    botao.disabled = true; botao.className = "botao"; return;
  }
  const bom = cLeitura.precisao <= limite;
  caixa.className = "gps" + (bom ? " bom" : "");
  texto.textContent = bom ? "✓ Precisão boa" : "📡 Melhorando a precisão…";
  prec.textContent = `±${cLeitura.precisao} m`;
  botao.disabled = false; botao.className = "botao" + (bom ? " ok" : "");
  botao.textContent = bom ? "📍 Usar minha posição agora" : `📍 Usar assim mesmo (±${cLeitura.precisao} m)`;
}
function usarGpsCorrigir() {
  if (!cLeitura) return;
  cEscolha = {lat: cLeitura.lat, lng: cLeitura.lng, precisao: cLeitura.precisao, origem: "GPS agora"};
  mostrarEscolha();
}
function mostrarEscolha() {
  const leg = document.getElementById("c-legenda"), botao = document.getElementById("c-salvar");
  if (cNovo && cMapa) { cMapa.removeLayer(cNovo); cNovo = null; }
  if (!cEscolha) {
    leg.textContent = cAlvo.latitude != null ? "⚪ Onde está hoje. Escolha a nova localização abaixo." : "Esta obra ainda não tem localização.";
    botao.disabled = true; return;
  }
  cNovo = L.marker([cEscolha.lat, cEscolha.lng], {icon: L.divIcon({className: "", html: '<div class="pino-novo"></div>', iconSize: [18, 18], iconAnchor: [9, 9]}), interactive: false}).addTo(cMapa);
  if (cAntigo) cMapa.fitBounds(L.latLngBounds([cAntigo.getLatLng(), cNovo.getLatLng()]), {padding: [30, 30], maxZoom: 17});
  else cMapa.setView(cNovo.getLatLng(), 17);
  const longe = cAlvo.latitude != null ? ` · ${fmtDist(distancia(cAlvo.latitude, cAlvo.longitude, cEscolha.lat, cEscolha.lng))} da antiga` : "";
  leg.innerHTML = `🟢 Nova (${esc(cEscolha.origem)}${cEscolha.precisao != null ? ` ±${cEscolha.precisao} m` : ""})${longe}` + (cAlvo.latitude != null ? " · ⚪ antiga" : "");
  botao.disabled = false;
}
function confirmarCorrigir() {
  if (!cEscolha || !cAlvo) return;
  const escolha = cEscolha, usar = cAlvo.usar;
  fecharCorrigir();
  usar(escolha);
}
function usarNaFicha(cEscolha) {
  if (!ficha) return;
  // Só GPS, na obra: vira também o "ponto do GPS" (base do ajuste no computador) e marca a visita.
  ficha.latitude = cEscolha.lat; ficha.longitude = cEscolha.lng; ficha.precisao = cEscolha.precisao;
  ficha.gps_latitude = cEscolha.lat; ficha.gps_longitude = cEscolha.lng; ficha.visitada_em = agoraTexto();
  ficha.localizacao_mudou = true;
  montarFicha();
  aviso("Localização pelo GPS ✓ Toque em SALVAR para gravar.");
}

// ═══════════════════════════════════════════════ Versão do computador (vendedor_web)
// 1) "Gerar arquivo para o computador": cópia de tudo, sem marcar nada como exportado.
// 2) O computador devolve "PARA O CELULAR" só com o que mudou lá; aqui junta campo por campo.
let copiaAberta = null;   // {id, em}: a última cópia mandada para o computador
function nomeDaCopia() {
  const nome = normal(cartao.vendedor.nome).toUpperCase().replace(/[^A-Z0-9 \-]/g, "").trim() || "VENDEDOR";
  const t = agoraTexto();
  return `${nome} - PARA O COMPUTADOR ${t.slice(8, 10)}-${t.slice(5, 7)}-${t.slice(2, 4)} ${t.slice(11, 13)}h${t.slice(14, 16)}.json`;
}
async function gerarCopia() {
  const c = Object.assign({}, cartao); delete c.mapa;
  const copia = {tipo: TIPO_COPIA, formato: 1, copia_id: codigo(), gerado_em: agoraTexto(), app: `Azul Comercial 360 ${VERSAO_APP}`,
    vendedor: {codigo: cartao.vendedor.codigo, nome: cartao.vendedor.nome}, cartao: c, prospeccoes: locais,
    // Propostas do celular: aparecem na aba Propostas do computador (e a numeração continua de lá).
    propostas: propostas.filter(p => p.vendedor_codigo === cartao.vendedor.codigo)};
  try {
    await compartilhar(nomeDaCopia(), JSON.stringify(copia), `Prospecções de ${cartao.vendedor.nome} para o computador`, "Mandar para o computador");
  } catch (e) {
    if (!(e && /cancel/i.test(String(e.message || e)))) { aviso("Erro ao gerar o arquivo. Tente de novo.", true); return; }
  }
  copiaAberta = {id: copia.copia_id, em: copia.gerado_em};
  await gravarConfig("copia_aberta", copiaAberta);
  perguntar("Arquivo para o computador ✓",
    "Abra este arquivo na versão do computador (Azul Comercial 360 do vendedor).\n" +
    "Nada foi marcado como exportado: o gerente só recebe pelo \"Validar e exportar\" ou pelo computador.\n" +
    "Se mudar alguma coisa no computador, gere lá o arquivo \"PARA O CELULAR\" e abra aqui pelo menu ⋮.", [{texto: "Entendi", classe: "principal"}]);
}
// Campos que se juntam; a localização vai junta (latitude, longitude e precisão).
const GRUPOS_JUNTAR = [["construtora"], ["obra"], ["etapa"], ["tem_fornecedor", "fornecedor_concreto", "fornecedor_argamassa"],
  ["observacao"], ["latitude", "longitude", "precisao", "gps_latitude", "gps_longitude", "visitada_em", "origem"], ["tipo_obra"], ["volume_m3"], ["contatos"], ["proposta_ativa"],
  ["perdida", "motivo_perda", "motivo_perda_texto", "perdida_para_concreto", "perdida_para_argamassa", "perdida_preco_m3"], ["cidade", "bairro"], ["excluida"],
  ["fechada", "fechada_em", "fechada_produto", "fechada_volume_m3", "fechada_volume_argamassa_m3", "fechada_volume_concreto_m3"], ["recado_feito_em", "recado_resposta"]];
const NOME_GRUPO = {construtora: "Construtora", obra: "Obra", etapa: "Etapa", tem_fornecedor: "Fornecedor", observacao: "Observação",
  latitude: "Localização", tipo_obra: "Tipo de obra", volume_m3: "Volume", contatos: "Contatos", proposta_ativa: "Proposta ativa",
  perdida: "Perdida", cidade: "Cidade e bairro", excluida: "Exclusão", fechada: "Fechada", recado_feito_em: "Recado do gerente"};
function igualNo(a, b, grupo) {
  const v = (o, c) => { const x = o ? o[c] : null; return JSON.stringify(x === undefined || x === "" ? null : (c === "excluida" || c === "perdida" || c === "fechada" ? !!x : x)); };
  return grupo.every(c => v(a, c) === v(b, c));
}
function juntarHistorico(a, b) {
  const vistos = new Set(), todos = [];
  (a || []).concat(b || []).forEach(h => { const k = JSON.stringify(h); if (!vistos.has(k)) { vistos.add(k); todos.push(h); } });
  return todos.sort((x, y) => (x.em || "").localeCompare(y.em || ""));
}
function juntarObra(local, base, pc, enviadaEm, conflitos) {
  // 3 versões: base (como foi para o computador), local (celular hoje) e pc (computador).
  base = base || local;   // criada no computador e já trazida antes
  const m = JSON.parse(JSON.stringify(local)), nome = local.obra || local.construtora || "Sem nome";
  let doPc = 0;
  GRUPOS_JUNTAR.forEach(g => {
    const pcMudou = !igualNo(base, pc, g), celMudou = !igualNo(base, local, g);
    if (!pcMudou || igualNo(pc, local, g)) return;
    if (!celMudou || (pc.atualizado_em || "") > (local.atualizado_em || "")) {
      g.forEach(c => { m[c] = pc[c] === undefined ? null : pc[c]; }); doPc++;
      if (celMudou) conflitos.push(`${nome}: ${NOME_GRUPO[g[0]]} — ficou o do computador (mais novo)`);
    } else conflitos.push(`${nome}: ${NOME_GRUPO[g[0]]} — ficou o do celular (mais novo)`);
  });
  m.historico = juntarHistorico(local.historico, pc.historico);
  // O celular mexeu desde a cópia (fora o que veio do gerente)?
  const celNovidade = pendente(local) && local.atualizado_em !== base.atualizado_em;
  const pcEnviou = enviadaEm && (!local.exportado_em || enviadaEm > local.exportado_em);
  if (pcEnviou) {
    m.exportado_em = enviadaEm;
    if (celNovidade) { m.situacao = "alterado"; m.atualizado_em = agoraTexto(); }
    else { m.situacao = "aprovado"; m.atualizado_em = pc.atualizado_em > local.atualizado_em ? pc.atualizado_em : local.atualizado_em; }
  } else if (doPc) {
    m.situacao = (local.situacao === "novo" || (pc.situacao === "novo" && !local.exportado_em)) ? "novo" : "alterado";
    m.atualizado_em = celNovidade ? agoraTexto() : (pc.atualizado_em > local.atualizado_em ? pc.atualizado_em : local.atualizado_em);
  }
  if (doPc || pcEnviou) m.historico = m.historico.concat([{em: agoraTexto(), mudancas: [{campo: "Computador", antes: "", depois: `juntou ${doPc} campo(s) do computador`}]}]);
  return m;
}
function abrirVolta(v) {
  if (!cartao) { perguntar("Abra o cartão primeiro", "Este arquivo veio do computador. Primeiro abra o seu cartão do vendedor.", [{texto: "Entendi", classe: "principal"}]); return; }
  if (!v.vendedor || v.vendedor.codigo !== cartao.vendedor.codigo) {
    perguntar("Este arquivo é de outra pessoa", `O arquivo do computador é de ${(v.vendedor && v.vendedor.nome) || "outro vendedor"} e o app é de ${cartao.vendedor.nome}. Nada mudou.`, [{texto: "Entendi", classe: "principal"}]);
    return;
  }
  if ((v.formato || 0) > 1) { perguntar("Não deu para abrir", "Este arquivo é de uma versão mais nova. Peça o app atualizado ao Leonardo.", [{texto: "Entendi", classe: "principal"}]); return; }
  const n = (v.obras || []).length;
  perguntar("Trazer o que mudou no computador?", `${n} obra${n === 1 ? "" : "s"} mudaram no computador (gerado em ${fmtData(v.gerado_em)}).\n` +
    "Se você também mexeu numa delas aqui no celular, o app junta: em cada campo fica a alteração mais nova.", [
      {texto: "📲 Trazer para o celular", classe: "principal", acao: () => aplicarVolta(v)},
      {texto: "Cancelar"}]);
}
async function aplicarVolta(v) {
  const r = {novas: 0, atualizadas: 0, apagadas: 0, enviadas: 0, sumiram: 0}, conflitos = [];
  for (const it of v.obras || []) {
    const pc = it.obra, base = it.base || null;
    if (!pc || !pc.codigo) continue;
    if (pc.vendedor_codigo && pc.vendedor_codigo !== cartao.vendedor.codigo) continue;
    const local = locais.find(x => x.codigo === pc.codigo);
    if (it.apagada) {
      // Apagada no computador (nunca foi para o gerente): sai daqui se o celular não mexeu nela depois.
      if (local && (!base || local.atualizado_em === base.atualizado_em) && !local.exportado_em) {
        await tx("prospeccoes", "readwrite", s => s.delete(local.codigo)); r.apagadas++;
      } else if (local) conflitos.push(`${local.obra || local.construtora || "Sem nome"}: apagada no computador, mas mudou no celular depois — ficou no celular`);
      continue;
    }
    if (!local) {
      if (!base) { await guardar(Object.assign({historico: []}, pc, it.enviada_em ? {situacao: "aprovado", exportado_em: it.enviada_em} : {})); r.novas++; if (it.enviada_em) r.enviadas++; }
      else r.sumiram++;
      continue;
    }
    const m = juntarObra(local, base, pc, it.enviada_em, conflitos);
    if (JSON.stringify(m) !== JSON.stringify(local)) { await guardar(m); r.atualizadas++; if (it.enviada_em) r.enviadas++; }
  }
  // Propostas feitas (ou mandadas ao gerente) no computador.
  const rp = {novas: 0, enviadas: 0}, repetidas = [];
  for (const it of v.propostas || []) {
    const pc = it.proposta;
    if (!pc || !pc.codigo || (pc.vendedor_codigo && pc.vendedor_codigo !== cartao.vendedor.codigo)) continue;
    const local = propostas.find(x => x.codigo === pc.codigo);
    if (!local) {
      const mesmo = propostas.find(x => x.numero === pc.numero);
      if (mesmo) repetidas.push(pc.numero);
      await guardarProposta(Object.assign({}, pc, {exportado_em: it.enviada_em || pc.exportado_em || null}));
      rp.novas++;
    } else if (it.enviada_em && !local.exportado_em) { local.exportado_em = it.enviada_em; await guardarProposta(local); rp.enviadas++; }
  }
  copiaAberta = null;
  await gravarConfig("copia_aberta", null);
  await recarregar();
  mostrarApp();
  const linhas = [];
  if (rp.novas) linhas.push(`📄 ${rp.novas} proposta${rp.novas === 1 ? "" : "s"} feita${rp.novas === 1 ? "" : "s"} no computador`);
  if (rp.enviadas) linhas.push(`📤 ${rp.enviadas} proposta${rp.enviadas === 1 ? "" : "s"} já foi para o gerente pelo computador`);
  if (repetidas.length) linhas.push(`⚠ Número repetido: ${repetidas.join(", ")} foi usado no celular e no computador. Avise o gerente; na próxima proposta o número segue do maior.`);
  if (r.novas) linhas.push(`➕ ${r.novas} obra${r.novas === 1 ? "" : "s"} nova${r.novas === 1 ? "" : "s"} do computador`);
  if (r.atualizadas) linhas.push(`✏️ ${r.atualizadas} atualizada${r.atualizadas === 1 ? "" : "s"}`);
  if (r.apagadas) linhas.push(`🗑 ${r.apagadas} apagada${r.apagadas === 1 ? "" : "s"}`);
  if (r.enviadas) linhas.push(`📤 ${r.enviadas} já foram para o gerente pelo computador`);
  if (r.sumiram) linhas.push(`${r.sumiram} não estão mais no celular (o gerente tirou ou você apagou) e ficaram de fora`);
  if (conflitos.length) linhas.push(`\nMudou nos dois lugares:\n• ${conflitos.join("\n• ")}`);
  perguntar("Computador → celular ✓", linhas.join("\n") || "Nada novo: o celular já estava igual.", [{texto: "Entendi", classe: "principal"}]);
}

// ═══════════════════════════════════════════════ Proposta: o que é só do celular (propostas.js usa o PH)
const FONTES_ARIAL = "<style>"
  + "@font-face{font-family:Arial;src:url(fontes/LiberationSans-Regular.ttf)}"
  + "@font-face{font-family:Arial;font-weight:bold;src:url(fontes/LiberationSans-Bold.ttf)}"
  + "@font-face{font-family:Arial;font-style:italic;src:url(fontes/LiberationSans-Italic.ttf)}"
  + "@font-face{font-family:Arial;font-weight:bold;font-style:italic;src:url(fontes/LiberationSans-BoldItalic.ttf)}"
  + "</style>";
async function carregarPropostas() {
  propostas = (await tx("propostas", "readonly", s => s.getAll())) || [];
  propostas.sort((a, b) => (b.criado_em || "").localeCompare(a.criado_em || ""));
}
const guardarProposta = p => tx("propostas", "readwrite", s => s.put(p));
function propostasPendentes() { return propostas.filter(p => !p.exportado_em && p.vendedor_codigo === cartao.vendedor.codigo); }
const PH = {
  logo: "proposta/logo.png", cabeca: FONTES_ARIAL, imprimePrevia: NO_IPHONE,
  rotuloEnviar: "📤 Enviar de novo",
  textoEnviar: NO_IPHONE ? "Depois toque em \"Mandar o PDF\": escolha o WhatsApp do cliente." : "Depois abre o compartilhar: escolha o WhatsApp do cliente.",
  novoCodigo: () => codigo(),
  obras: () => prospeccoes,
  podeNaFicha: () => !!(ficha && !deOutro(ficha)),
  // ✉ Recado ao gerente e 🗑 proposta (recados.js): só com login, e não no modo gerente.
  podeRecado: () => !!nuvem && !modoGerente,
  agendar() { atualizarSelo(); if (conectado()) agendarSincronizar(800); },
  async tirarProposta(cod) { await tx("propostas", "readwrite", s => s.delete(cod)); await carregarPropostas(); if (abaAtual === "propostas") montarPropostas(); },
  gravarProposta: guardarProposta,
  async depois() { await recarregar(); },
  async obraDaProposta(form, p, agora, mud) {
    let o = form.obra_codigo && locais.find(x => x.codigo === form.obra_codigo);
    if (o) { marcarPropostaNaObra(o, agora, mud); await guardar(o); return o.codigo; }
    o = obraPorTelefone(p, agora, mud);
    await guardar(o);
    return o.codigo;
  },
  // Android (APK): o plugin PdfDocumento grava o PDF. iPhone: o próprio app monta o PDF (pdfNoIphone).
  async prepararPdf(p) {
    const P = window.Capacitor && window.Capacitor.Plugins;
    if (NO_IPHONE && (!P || !P.PdfDocumento)) return pdfNoIphone(p);
    if (!P || !P.PdfDocumento) throw new Error("este APK não tem o gerador de PDF. Instale o APK novo.");
    try {
      return (await P.PdfDocumento.gerar({html: htmlDaProposta(p), nome: nomeDoPdf(p), limite_ms: 30000})).uri;
    } catch (e) {
      if (!/sem_janela/.test(String(e && e.message || e))) throw e;
      await P.PdfDocumento.imprimir({html: htmlDaProposta(p), nome: nomeDoPdf(p).replace(/\.pdf$/, "")});
      aviso("Este Android pede a tela de impressão: escolha \"Salvar como PDF\".");
      return null;
    }
  },
  async entregar(p, uri) {
    const P = window.Capacitor && window.Capacitor.Plugins;
    if (uri instanceof Blob) { mandarPdfNoIphone(p, uri); return; }
    if (uri && P && P.Share) {
      try { await P.Share.share({title: `Proposta ${p.numero}`, files: [uri], dialogTitle: "Mandar a proposta"}); }
      catch (e) { if (!/cancel/i.test(String(e && e.message || e))) throw e; }
    }
  },
  carregarDesenho: () => carregarScript("pdf/html2canvas.min.js"),
  // Proposta como imagem. Android: grava as imagens e abre o compartilhar. iPhone: botão "Mandar" (precisa do toque).
  async entregarImagens(p, arquivos) {
    const P = window.Capacitor && window.Capacitor.Plugins;
    if (P && P.Filesystem && P.Share) {
      const uris = [];
      for (const a of arquivos) {
        const dados = await new Promise((ok, erro) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(",")[1]); r.onerror = erro; r.readAsDataURL(a); });
        uris.push((await P.Filesystem.writeFile({path: a.name, data: dados, directory: "CACHE"})).uri);
      }
      try { await P.Share.share({title: `Proposta ${p.numero}`, files: uris, dialogTitle: "Mandar a proposta"}); }
      catch (e) { if (!/cancel/i.test(String(e && e.message || e))) throw e; }
      return;
    }
    const varias = arquivos.length > 1;
    perguntar(`🖼️ ${varias ? arquivos.length + " imagens prontas" : "Imagem pronta"} · ${p.numero}`,
      `Toque em "Mandar" e escolha o WhatsApp do cliente: ${varias ? "as imagens vão" : "vai"} como foto.` + (varias ? `\nA proposta tem ${arquivos.length} páginas: uma imagem para cada.` : ""), [
        {texto: varias ? "📤 Mandar as imagens" : "📤 Mandar a imagem", classe: "principal", acao: () => compartilharArquivos(arquivos)},
        {texto: "Fechar"}]);
  },
  // Só no iPhone: o 🖨️ PDF da prévia monta o PDF e oferece o botão de mandar.
  imprimir: NO_IPHONE ? async p => {
    aviso("Gerando o PDF…");
    try { await PH.entregar(p, await PH.prepararPdf(p)); }
    catch (e) { perguntar("Não deu para gerar o PDF", String(e && e.message || e), [{texto: "Entendi", classe: "principal"}]); }
  } : null,
};
// ═══ iPhone: o app instalado na tela de início não abre a tela de imprimir (o iOS não deixa).
// Então o próprio app desenha a proposta numa imagem (html2canvas) e monta o PDF (jsPDF), em folha A4.
// Depois um botão abre o "Compartilhar" do iPhone com o arquivo (WhatsApp, Salvar em Arquivos…).
const scriptsCarregados = {};
function carregarScript(src) {
  if (!scriptsCarregados[src]) scriptsCarregados[src] = new Promise((ok, erro) => {
    const s = document.createElement("script"); s.src = src; s.onload = ok;
    s.onerror = () => { delete scriptsCarregados[src]; erro(new Error("não carregou " + src + ". Abra o app com internet uma vez e tente de novo.")); };
    document.head.appendChild(s);
  });
  return scriptsCarregados[src];
}
async function pdfNoIphone(p) {
  await carregarScript("pdf/jspdf.umd.min.js");
  // A4 = 210 x 297 mm; margens da proposta 11/12/6/12 mm → área 186 x 280 mm = 703 x 1058 px (96 por polegada).
  // O desenho e o corte das folhas são os mesmos da proposta como imagem (propostas.js).
  const MM = 25.4 / 96, E = FOLHA.ESCALA;
  const tela = await desenharProposta(p);
  const pdf = new jspdf.jsPDF({unit: "mm", format: "a4", compress: true});
  folhasDoDesenho(tela).forEach((f, n) => {
    if (n > 0) pdf.addPage();
    pdf.addImage(pedacoDoDesenho(tela, f).toDataURL("image/jpeg", 0.92), "JPEG", 12, 11, FOLHA.LARG * MM, f.h / E * MM);
  });
  pdf.setProperties({title: `Proposta ${p.numero}`});
  return new File([pdf.output("blob")], nomeDoPdf(p), {type: "application/pdf"});
}
// O "Compartilhar" do iPhone só abre direto de um toque: por isso o botão.
function mandarPdfNoIphone(p, arquivo) {
  perguntar(`📄 PDF pronto · ${p.numero}`,
    "Toque em \"Mandar o PDF\" e escolha o WhatsApp do cliente (ou \"Salvar em Arquivos\").", [
      {texto: "📤 Mandar o PDF", classe: "principal", acao: () => compartilharPdf(arquivo)},
      {texto: "Fechar"}]);
}
function compartilharPdf(arquivo) { compartilharArquivos([arquivo]); }
function compartilharArquivos(arquivos) {
  if (navigator.canShare && navigator.canShare({files: arquivos})) {
    navigator.share({files: arquivos}).catch(e => {
      if (e && e.name !== "AbortError") aviso("Não deu para compartilhar: " + (e.message || e), true);
    });
    return;
  }
  // Sem o Compartilhar com arquivo: abre/baixa o arquivo (o iPhone mostra com o botão de compartilhar).
  arquivos.forEach((arquivo, i) => setTimeout(() => {
    const url = URL.createObjectURL(arquivo), a = document.createElement("a");
    a.href = url; a.download = arquivo.name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }, i * 400));
}
