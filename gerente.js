// ═══════════════════════════════════════════════ Modo gerente (07/12/2026)
// O login de Gestão (ligado ao vendedor do gerente) abre o app no "modo gerente":
// 📊 Painel · 📋 Lista de todos · 🗺️ Mapa de todos · ➕ Lançar (a mesma tela dos vendedores).
// Nas obras dos vendedores o gerente só lê e manda ★ recado; mudar dados continua no computador.
// O servidor manda no cartão o bloco "gerencia": {recados: {código: {estrela, itens}}, propostas}.

let modoGerente = false;
const gFiltroVend = new Set();             // vendedores escolhidos (Lista e Mapa juntos)
let gPeriodo = "semana", gRapido = null, gEtapa = "", gOrdem = "novas", gMostrarEncerradas = false, gAberta = null;


function gerencia() { return (cartao && cartao.gerencia) || {recados: {}, propostas: []}; }
function gRecado(p) { return (gerencia().recados || {})[p.codigo] || null; }
function gUltimo(p) { const r = gRecado(p); return r && r.itens && r.itens[0] || null; }
// ★ esperando: com a estrela e o último recado ainda não feito.
function gEsperando(p) { const r = gRecado(p), u = gUltimo(p); return !!(r && r.estrela && u && !u.feito_em && !p.perdida && !p.fechada); }
// ✓ feito nos últimos 7 dias (fica verde no topo por uma semana).
function gFeito(p) {
  const r = gRecado(p), u = gUltimo(p);
  if (!u || !u.feito_em || (r && r.estrela && !u.feito_em)) return false;
  return (Date.now() - new Date(u.feito_em.replace(" ", "T")).getTime()) < 7 * 86400000;
}
function gComRecado(p) { return gEsperando(p) || gFeito(p); }
function gDono(p) { return p.vendedor_codigo || cartao.vendedor.codigo; }
function gNomeDono(p) { return gDono(p) === cartao.vendedor.codigo ? `${cartao.vendedor.nome} (você)` : nomeDono(p); }
function gCorDono(codigo) {
  const v = (cartao.vendedores || []).find(x => x.codigo === codigo);
  return v ? v.cor : (cartao.vendedor.codigo === codigo ? cartao.vendedor.cor : "#10233A");
}
function haQuanto(t) {
  if (!t) return "";
  const min = Math.round((Date.now() - new Date(t.replace(" ", "T")).getTime()) / 60000);
  if (min < 1) return "agora";
  if (min < 60) return `há ${min} min`;
  if (min < 24 * 60) return `há ${Math.round(min / 60)} h`;
  const d = Math.round(min / 1440);
  return d === 1 ? "ontem" : `há ${d} dias`;
}
function inicioDoPeriodo(qual) {
  const d = new Date(); d.setHours(0, 0, 0, 0);
  if (qual === "semana") d.setDate(d.getDate() - ((d.getDay() + 6) % 7));   // desde segunda
  if (qual === "mes") d.setDate(1);
  const z = n => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())} 00:00:00`;
}

// Liga/desliga o modo conforme o cartão (chamado ao mostrar o app).
function aplicarModoGerente() {
  modoGerente = !!(cartao && cartao.gerencia);
  document.body.classList.toggle("gerente", modoGerente);
  const lancar = document.querySelector('.abas button[data-aba="prospeccao"]');
  if (lancar) lancar.textContent = modoGerente ? "➕ Lançar" : "🔍 Prospecção";
  const faixa = document.getElementById("g-lancando");
  if (faixa) faixa.innerHTML = modoGerente ? `<span class="bolinha" style="background:#FFF;--anel:${esc(cartao.vendedor.cor)}"></span>` +
    `<b>Lançando como ${esc(cartao.vendedor.nome)}</b><span class="suave">a obra fica sua</span>` : "";
  if (modoGerente && (abaAtual === "lista" || abaAtual === "propostas")) abaAtual = "painel";
  if (!modoGerente && (abaAtual === "painel" || abaAtual === "glista")) abaAtual = "prospeccao";
}

// ─────────────────────────────────────────────── 📊 Painel
function montarPainel() {
  if (!modoGerente) return;
  const desde = inicioDoPeriodo(gPeriodo), todas = prospeccoes;
  const doFiltro = p => !gFiltroVend.size || gFiltroVend.has(gDono(p));
  const novas = todas.filter(p => (p.criado_em || "") >= desde && doFiltro(p));
  const hoje = inicioDoPeriodo("hoje");
  const volume = novas.reduce((s, p) => s + (Number(p.volume_m3) || 0), 0);
  const esperando = todas.filter(p => doFiltro(p) && gEsperando(p)).length, feitos = todas.filter(p => doFiltro(p) && gFeito(p)).length;
  const paradas = todas.filter(p => doFiltro(p) && parada(p)).length;
  const nomePeriodo = {hoje: "hoje", semana: "na semana", mes: "no mês"}[gPeriodo];
  // Por vendedor: quem tem obra, mais lançou no período primeiro.
  const porVend = new Map();
  for (const p of todas) {
    const c = gDono(p);
    const x = porVend.get(c) || {codigo: c, hoje: 0, periodo: 0, ultima: "", total: 0};
    x.total++;
    if ((p.criado_em || "") >= hoje) x.hoje++;
    if ((p.criado_em || "") >= desde) x.periodo++;
    if ((p.criado_em || "") > x.ultima) x.ultima = p.criado_em;
    porVend.set(c, x);
  }
  if (!porVend.has(cartao.vendedor.codigo)) porVend.set(cartao.vendedor.codigo, {codigo: cartao.vendedor.codigo, hoje: 0, periodo: 0, ultima: "", total: 0});
  const linhas = [...porVend.values()].sort((a, b) => b.periodo - a.periodo || b.ultima.localeCompare(a.ultima)).map(x => {
    const eu = x.codigo === cartao.vendedor.codigo;
    const nome = eu ? `${cartao.vendedor.nome} (você)` : ((cartao.vendedores || []).find(v => v.codigo === x.codigo) || {}).nome || "?";
    return `<div class="g-vend toque" onclick="gVerVendedor('${esc(x.codigo)}')"><span class="bolinha" style="background:#FFF;--anel:${esc(gCorDono(x.codigo))}"></span>` +
      `<div class="g-vend-nome"><b>${esc(nome)}</b><span class="suave">${x.ultima ? `última obra ${haQuanto(x.ultima)}` : "nenhuma obra ainda"}</span></div>` +
      `<span class="g-vend-num"><b>${x.hoje}</b> hoje${gPeriodo !== "hoje" ? ` · <b>${x.periodo}</b> ${nomePeriodo}` : ""}</span></div>`;
  }).join("");
  const props = (gerencia().propostas || []).filter(p => !gFiltroVend.size || gFiltroVend.has(p.vendedor_codigo));
  const em7 = new Date(Date.now() + 7 * 86400000), z2 = n => String(n).padStart(2, "0");
  const limite7 = `${em7.getFullYear()}-${z2(em7.getMonth() + 1)}-${z2(em7.getDate())}`;
  const vencem = props.filter(p => p.valida_ate && p.valida_ate <= limite7).length;
  const filtroTxt = gFiltroVend.size ? `<div class="g-aviso-filtro">Só ${[...gFiltroVend].map(c => esc(((cartao.vendedores || []).find(v => v.codigo === c) || {}).nome || "?")).join(", ")} · <a onclick="gFiltroVend.clear(); montarPainel()">ver todos</a></div>` : "";
  document.getElementById("g-painel").innerHTML =
    `<div class="chips g-rolar">${[["hoje", "Hoje"], ["semana", "Esta semana"], ["mes", "Este mês"]].map(([k, t]) =>
      `<span class="chip${gPeriodo === k ? " on" : ""}" onclick="gPeriodo='${k}'; montarPainel()">${t}</span>`).join("")}</div>` + filtroTxt +
    `<div class="g-grade">` +
    `<div class="g-tile toque" onclick="gAbrirLista('novas')"><span class="rotulo">Obras novas</span><span class="g-num">${novas.length}</span><span class="suave">${nomePeriodo}</span></div>` +
    `<div class="g-tile toque" onclick="gAbrirLista('novas')"><span class="rotulo">Volume novo</span><span class="g-num">${fmtVolume(Math.round(volume))}</span><span class="suave">m³ ${nomePeriodo}</span></div>` +
    `<div class="g-tile toque amarelo" onclick="gAbrirLista('recados')"><span class="rotulo">★ Recados</span><span class="g-num">${esperando + feitos}</span>` +
      `<span><b class="g-esperando">${esperando} esperando</b> · <b class="g-feito">${feitos} feito${feitos === 1 ? "" : "s"} ✓</b></span></div>` +
    `<div class="g-tile toque" onclick="gAbrirLista('paradas')"><span class="rotulo">! Paradas</span><span class="g-num">${paradas}</span><span class="suave">${param("paradas_aviso_dias")}+ dias sem atualizar</span></div>` +
    `</div>` + gTileRecadosV() +
    `<div class="cartao"><div class="rotulo">Por vendedor</div>${linhas}</div>` +
    `<div class="cartao toque" onclick="gVerPropostas()"><div class="rotulo">📄 Propostas valendo</div>` +
      `<div class="linha"><b style="font-size:20px">${props.length}</b><span class="suave">${vencem ? `· ${vencem} vence${vencem === 1 ? "" : "m"} em até 7 dias` : ""}</span><span style="margin-left:auto;color:var(--azul);font-weight:700">ver ›</span></div></div>` +
    `<div class="cartao" id="g-propostas" hidden></div>` +
    `<button class="botao" onclick="mostrarAba('propostas')">📄 Minhas propostas · ＋ criar proposta</button>` +
    `<div class="dica" style="text-align:center">${nuvem && nuvem.ultima ? `Atualizado ${haQuanto(nuvem.ultima)}. ` : ""}Toque no selo lá em cima para atualizar agora.</div>`;
}
function gVerVendedor(cod) { gFiltroVend.clear(); gFiltroVend.add(cod); gRapido = null; mostrarAba("glista"); }
function gAbrirLista(rapido) { gRapido = rapido; mostrarAba("glista"); }
// 📄 Propostas valendo (28/12/2026): o básico de cada uma sem abrir o PDF (cliente, local, traços e
// preços, bombas e preços). Toque numa proposta para abrir o resumo.
function gVerPropostas() {
  const props = (gerencia().propostas || []).filter(p => !gFiltroVend.size || gFiltroVend.has(p.vendedor_codigo));
  const caixa = document.getElementById("g-propostas");
  if (!caixa) return;
  if (!caixa.hidden) { caixa.hidden = true; return; }
  const n = v => v == null || v === "" ? "—" : fmtVolume(Number(v));
  const r$ = v => v == null || v === "" ? "—" : Number(v).toLocaleString("pt-BR", {style: "currency", currency: "BRL"});
  caixa.innerHTML = props.length ? props.slice(0, 60).map(p => {
    const r = p.resumo || {}, vend = ((cartao.vendedores || []).find(v => v.codigo === p.vendedor_codigo) || {nome: "?"}).nome;
    const local = [r.endereco, r.bairro, r.cidade].filter(Boolean).join(" · ");
    const itens = (r.itens || []).map(i => `<div class="entre"><span>${esc(i.traco || "—")}</span><span>${n(i.volume)} m³ · <b>${r$(i.preco)}</b>/m³</span></div>`).join("");
    const bombas = (r.bombas || []).map(b => `<div class="entre"><span>🚚 ${esc(b.tipo)}${b.obs ? ` <span class="suave">(${esc(b.obs)})</span>` : ""}</span>` +
      `<span>${b.preco_m3 ? `<b>${r$(b.preco_m3)}</b>/m³` : ""}${b.taxa_min ? ` · mín. ${r$(b.taxa_min)}${b.vol_min ? ` até ${n(b.vol_min)} m³` : ""}` : ""}</span></div>`).join("");
    return `<details class="g-prop"><summary><b>${esc(p.numero)}</b> · ${p.tipo === "concreto" ? "Concreto" : "Argamassa"} · ${esc(r.cliente || p.destinatario || "sem cliente")}` +
      `<div class="suave">${esc(vend)} · vale até ${esc((p.valida_ate || "").split("-").reverse().join("/"))}${p.valor_total ? ` · ${r$(p.valor_total)}` : ""}</div></summary>` +
      `<div class="g-prop-corpo">${r.obra || p.obra_nome ? `<div>🏗 <b>${esc(r.obra || p.obra_nome)}</b></div>` : ""}${local ? `<div class="suave">📍 ${esc(local)}</div>` : ""}` +
      (itens ? `<div class="rotulo" style="margin-top:6px">Traços</div>${itens}` : "") +
      (bombas ? `<div class="rotulo" style="margin-top:6px">Bombas</div>${bombas}` : "") + "</div></details>";
  }).join("") + (props.length > 60 ? `<div class="suave">… e mais ${props.length - 60}</div>` : "")
    : '<div class="suave">Nenhuma proposta valendo agora.</div>';
  caixa.hidden = false;
}

// ─────────────────────────────────────────────── 📋 Lista de todos
function gVendChips(depois) {
  const vend = new Map();
  prospeccoes.forEach(p => vend.set(gDono(p), true));
  vend.set(cartao.vendedor.codigo, true);
  const nomes = [...vend.keys()].map(c => ({c, nome: c === cartao.vendedor.codigo ? "Eu" : ((cartao.vendedores || []).find(v => v.codigo === c) || {}).nome || "?"}))
    .sort((a, b) => (a.c === cartao.vendedor.codigo) - (b.c === cartao.vendedor.codigo) || a.nome.localeCompare(b.nome));
  return `<span class="chip${gFiltroVend.size ? "" : " on"}" onclick="gFiltroVend.clear(); ${depois}">Todos</span>` +
    nomes.map(x => `<span class="chip${gFiltroVend.has(x.c) ? " on" : ""}" onclick="gTrocarVend('${esc(x.c)}'); ${depois}">` +
      `<span class="bolinha mini" style="background:#FFF;--anel:${esc(gCorDono(x.c))}"></span>${esc(x.nome)}</span>`).join("");
}
function gTrocarVend(c) { if (gFiltroVend.has(c)) gFiltroVend.delete(c); else gFiltroVend.add(c); }
function montarListaGerente() {
  if (!modoGerente) return;
  const caixa = document.getElementById("g-filtros");
  const busca = document.getElementById("g-busca");
  const etapasOpc = etapas().map(e => `<option${gEtapa === e.nome ? " selected" : ""}>${esc(e.nome)}</option>`).join("");
  caixa.innerHTML =
    `<div class="chips g-rolar">${gVendChips("montarListaGerente()")}</div>` +
    `<div class="chips g-rolar">${[["recados", "★ Só recados"], ["paradas", "! Paradas"], ["novas", "Novas " + {hoje: "hoje", semana: "na semana", mes: "no mês"}[gPeriodo]], ["falta", "📞 Falta visita"]].map(([k, t]) =>
      `<span class="chip${gRapido === k ? " on" : ""}" onclick="gRapido = gRapido === '${k}' ? null : '${k}'; montarListaGerente()">${t}</span>`).join("")}` +
      `<span class="chip${gMostrarEncerradas ? " on" : ""}" onclick="gMostrarEncerradas=!gMostrarEncerradas; montarListaGerente()">✕♥ Perdidas e fechadas</span></div>` +
    `<div class="linha" style="flex-wrap:nowrap"><select class="campo g-sel" onchange="gEtapa=this.value; montarListaGerente()"><option value="">Etapa: todas</option>${etapasOpc}</select>` +
    `<select class="campo g-sel" onchange="gOrdem=this.value; montarListaGerente()">${[["novas", "↕ Mais novas"], ["volume", "↕ Maior volume"], ["paradas", "↕ Mais paradas"], ["nome", "↕ Nome A-Z"]].map(([k, t]) =>
      `<option value="${k}"${gOrdem === k ? " selected" : ""}>${t}</option>`).join("")}</select></div>`;
  const partes = normal(busca.value).split(/\s+/).filter(Boolean);
  let lista = prospeccoes.filter(p =>
    (!gFiltroVend.size || gFiltroVend.has(gDono(p))) &&
    (gMostrarEncerradas || gRapido === "recados" || !(p.perdida || p.fechada)) &&
    (!gEtapa || p.etapa === gEtapa) &&
    (gRapido !== "recados" || gComRecado(p)) &&
    (gRapido !== "paradas" || parada(p)) &&
    // "Novas" = o mesmo período escolhido no Painel (hoje / semana / mês): o número do quadro bate com a lista.
    (gRapido !== "novas" || (p.criado_em || "") >= inicioDoPeriodo(gPeriodo)) &&
    (gRapido !== "falta" || faltaVisita(p)) &&
    partes.every(x => normal(`${p.obra} ${p.construtora} ${p.bairro} ${p.cidade} ${gNomeDono(p)}`).includes(x)));
  const ordem = {
    novas: (a, b) => (b.criado_em || "").localeCompare(a.criado_em || ""),
    volume: (a, b) => (Number(b.volume_m3) || 0) - (Number(a.volume_m3) || 0),
    paradas: (a, b) => (diasParada(b) || -1) - (diasParada(a) || -1),
    nome: (a, b) => (a.obra || a.construtora || "").localeCompare(b.obra || b.construtora || ""),
  }[gOrdem];
  lista.sort(ordem);
  const topo = lista.filter(gComRecado).sort((a, b) => gEsperando(b) - gEsperando(a) || ordem(a, b)), resto = lista.filter(p => !gComRecado(p));
  const LIMITE = 250;
  document.getElementById("g-lista").innerHTML = !lista.length ? '<div class="suave" style="text-align:center;padding:24px">Nada encontrado com esses filtros.</div>' :
    (topo.length ? `<div class="g-grupo">★ Com recado (${topo.length})<span>sempre no topo</span></div>` + topo.map(gItem).join("") : "") +
    (resto.length ? `<div class="g-grupo">${topo.length ? "Demais obras" : "Obras"} (${resto.length})<span>${{novas: "mais novas primeiro", volume: "maior volume primeiro", paradas: "mais paradas primeiro", nome: "por nome"}[gOrdem]}</span></div>` +
      resto.slice(0, LIMITE).map(gItem).join("") + (resto.length > LIMITE ? `<div class="suave" style="text-align:center;padding:12px">Mostrando ${LIMITE} de ${resto.length}. Use a busca ou os filtros.</div>` : "") : "");
}
function gItem(p) {
  const u = gUltimo(p), esp = gEsperando(p), feito = gFeito(p);
  const extra = [];
  if (feito) extra.push(`<div class="g-ok">✓ Feito ${haQuanto(u.feito_em)}${u.resposta ? ` · “${esc(u.resposta)}”` : ""}</div>`);
  else if (esp) extra.push(`<div class="g-espera">★ “${esc(u.texto)}” · ${u.enviado_em ? "esperando" : "ainda não chegou no celular"}</div>`);
  if (parada(p)) extra.push(`<div class="parada-linha">${textoParada(p)}</div>`);
  if (faltaVisita(p)) extra.push('<div class="g-espera" style="color:#C2410C">📞 Falta visita</div>');
  const marca = p.perdida ? '<span class="etiqueta vermelho">✕ Perdida</span>' : p.fechada ? '<span class="etiqueta fechada">♥ Fechada</span>'
    : `<span class="suave g-etapa">${esc(p.etapa || "sem etapa")}</span>`;
  const info = [gNomeDono(p), p.bairro, p.volume_m3 != null ? `${fmtVolume(p.volume_m3)} m³` : "", `lançada ${haQuanto(p.criado_em)}`].filter(Boolean).map(esc).join(" · ");
  return `<div class="item toque${esp ? " g-amarelo" : feito ? " g-verde" : ""}" id="g-item-${p.codigo}" onclick="abrirFicha('${p.codigo}')">` +
    `<div class="titulo"><span class="linha" style="flex-wrap:nowrap"><span class="bolinha" style="flex:none;background:${esc(corEtapa(p.etapa))};--anel:${esc(gCorDono(gDono(p)))}"></span>${esc(p.obra || p.construtora || "Sem nome")}</span>${marca}</div>` +
    `<div class="suave g-info">${info}</div>${extra.join("")}</div>`;
}

// ─────────────────────────────────────────────── 🗺️ Mapa: chips de vendedor e ★ dos recados
function gPassaMapa(p) { return !gFiltroVend.size || gFiltroVend.has(gDono(p)); }
function gChipsMapa() { return gVendChips("desenharMapa(false)"); }
function gPopupExtra(p) {
  if (!deOutro(p)) return "";
  const u = gUltimo(p);
  if (gEsperando(p)) return `<div class="recado">★ Seu recado: ${esc(u.texto)}${u.enviado_em ? "" : " (ainda não chegou no celular)"}</div>`;
  if (gFeito(p)) return `<div class="recado" style="background:#DCFCE7;color:#15803D">✓ Recado feito ${haQuanto(u.feito_em)}${u.resposta ? `: “${esc(u.resposta)}”` : ""}</div>`;
  return "";
}

// ─────────────────────────────────────────────── Ficha da obra de um vendedor: ler + ★ recado
function abrirFichaGerente(p) {
  gAberta = p.codigo;
  montarFichaGerente();
  document.querySelector("#g-ficha .rolar").scrollTop = 0;
  document.getElementById("g-ficha").classList.add("ver");
}
function fecharFichaGerente() { fecharTela("g-ficha"); gAberta = null; }
function montarFichaGerente() {
  const p = prospeccoes.find(x => x.codigo === gAberta);
  if (!p) { fecharFichaGerente(); return; }
  const dono = nomeDono(p), r = gRecado(p), u = gUltimo(p), esp = gEsperando(p);
  document.getElementById("g-f-titulo").textContent = p.obra || p.construtora || "Obra";
  const dados = [];
  if (p.obra && p.construtora) dados.push(esc(p.construtora));
  dados.push(`Etapa: <b>${esc(p.etapa || "sem etapa")}</b>` + (p.perdida ? ' · <b style="color:#A52828">✕ PERDIDA</b>' : "") + (p.fechada ? ' · <b style="color:#1D4ED8">♥ FECHADA</b>' : ""));
  if (p.tipo_obra || p.volume_m3 != null) dados.push(esc([p.tipo_obra, p.volume_m3 != null ? fmtVolume(p.volume_m3) + " m³" : ""].filter(Boolean).join(" · ")));
  if (p.bairro) dados.push(esc([p.bairro, p.cidade].filter(Boolean).join(", ")));
  if (p.tem_fornecedor === "nao") dados.push("Ainda sem fornecedor");
  else if (p.tem_fornecedor === "nao_sei") dados.push("Fornecedor: não sabe");
  if (p.fornecedor_concreto) dados.push(`Concreto: ${esc(p.fornecedor_concreto)}`);
  if (p.fornecedor_argamassa) dados.push(`Argamassa: ${esc(p.fornecedor_argamassa)}`);
  if (p.perdida && (p.perdida_para_concreto || p.perdida_para_argamassa)) dados.push(`Perdida para: ${esc([p.perdida_para_concreto, p.perdida_para_argamassa].filter(Boolean).join(" / "))}`);
  if (p.proposta_ativa != null) dados.push(`Proposta: ${p.proposta_ativa ? "Sim" : "Não"}`);
  if (p.observacao) dados.push(`<span class="suave">Obs.: ${esc(p.observacao)}</span>`);
  const fp = filialDaObra(p);
  if (fp) dados.push(`<span class="suave">${textoDist(fp)} da filial ${esc(fp.f.nome)} (${fp.rota ? "de carro" : "linha reta"})</span>`);
  const contatos = (p.contatos || []).map(c => `<div class="linha">👤 <span>${esc([c.nome, c.cargo].filter(Boolean).join(" · "))}</span>` +
    (c.telefone ? `<a class="botao pequeno" style="margin-left:auto" href="tel:${esc(String(c.telefone).replace(/[^\d+]/g, ""))}">📞 ${esc(c.telefone)}</a>` +
      `<a class="botao pequeno" href="${esc(linkWhatsApp(c.telefone))}" target="_blank" rel="noopener">💬</a>` : "") + "</div>").join("");
  const historico = (r && r.itens || []).slice(esp ? 1 : 0).map(i => `<div class="g-hist"><span>${fmtData(i.criado_em).slice(0, 8)} · “${esc(i.texto)}”</span>` +
    (i.feito_em ? `<span class="g-ok">✓ Feito ${fmtData(i.feito_em).slice(0, 8)}${i.resposta ? ` · “${esc(i.resposta)}”` : ""}</span>` :
      `<span class="suave">${i.enviado_em ? `chegou no celular ${fmtData(i.enviado_em).slice(0, 8)}` : "ainda não chegou no celular"}</span>`) + "</div>").join("");
  const encerrada = p.perdida || p.fechada;
  document.getElementById("g-f-corpo").innerHTML =
    `<div class="cartao"><div class="linha" style="flex-wrap:nowrap"><span class="bolinha" style="flex:none;background:${esc(corEtapa(p.etapa))};--anel:${esc(corVendedor(p))}"></span>` +
      `<span>Obra de <b>${esc(dono)}</b> · lançada ${fmtData(p.criado_em).slice(0, 8)}${p.vendedor_em ? ` · atualizada ${haQuanto(p.vendedor_em)}` : ""}</span></div>` +
      (parada(p) ? `<div class="parada-linha">${textoParada(p)}</div>` : "") +
      `<div class="g-dados">${dados.map(d => `<div>${d}</div>`).join("")}</div>` + contatos +
      (p.latitude != null ? `<a class="botao" href="${navegar(p.latitude, p.longitude)}" target="_blank" rel="noopener">🧭 Ir até lá</a>` : '<div class="suave">Sem localização.</div>') +
    `</div>` +
    (encerrada ? "" :
      `<div class="cartao g-recado-caixa"><div class="rotulo" style="color:#B45309">★ Recado para ${esc(dono)}</div>` +
      (esp ? `<div class="g-espera">Recado atual: “${esc(u.texto)}” · ${u.enviado_em ? `chegou no celular ${haQuanto(u.enviado_em)}, esperando o ✓ Feito` : "ainda não chegou no celular"}</div>` : "") +
      (gFeito(p) && !esp ? `<div class="g-ok">✓ ${esc(dono)} fez ${haQuanto(u.feito_em)}${u.resposta ? `: “${esc(u.resposta)}”` : ""}</div>` : "") +
      `<textarea class="campo" id="g-recado-texto" maxlength="140" rows="3" placeholder="Ex.: ver se o reboco já começou e quem fornece argamassa">${esp ? esc(u.texto) : ""}</textarea>` +
      `<button class="botao principal" id="g-recado-botao" onclick="gEnviarRecado()">${esp ? "Trocar o recado" : "★ Enviar recado"}</button>` +
      (esp ? `<button class="botao perigo" onclick="gTirarRecado()">Tirar a ★ (não precisa mais)</button>` : "") +
      `<div class="dica">Chega no celular de ${esc(dono)} na próxima sincronização (em geral, em poucos minutos). Quando tocar “✓ Feito”, aparece aqui e no Painel.</div></div>`) +
    (historico ? `<div class="cartao"><div class="rotulo">Recados anteriores</div>${historico}</div>` : "") +
    `<div class="dica" style="text-align:center">Mudar os dados da obra de um vendedor continua no computador.</div>`;
}
async function gChamarRecado(corpo, ok) {
  if (!conectado()) { perguntar("Precisa entrar", "Para mandar recado, entre de novo com o seu login.", [{texto: "🔑 Entrar", classe: "principal", acao: () => abrirLogin()}, {texto: "Fechar"}]); return; }
  const botao = document.getElementById("g-recado-botao");
  if (botao) { botao.disabled = true; botao.textContent = "Enviando…"; }
  try {
    const d = await chamarServidor("recado", corpo, nuvem.token);
    cartao.gerencia = cartao.gerencia || {recados: {}, propostas: []};
    cartao.gerencia.recados = cartao.gerencia.recados || {};
    if (d.recado) cartao.gerencia.recados[corpo.codigo] = d.recado; else delete cartao.gerencia.recados[corpo.codigo];
    await gravarConfig("cartao", cartao);
    montarFichaGerente();
    if (mapa) desenharMapa(false);
    aviso(ok);
  } catch (e) {
    perguntar("Não deu para mandar", e.semRede ? "Sem internet agora. O recado precisa de internet: tente de novo quando tiver sinal." : e.message, [{texto: "Entendi", classe: "principal"}]);
    if (botao) { botao.disabled = false; botao.textContent = "★ Enviar recado"; }
  }
}
function gEnviarRecado() {
  const texto = (document.getElementById("g-recado-texto").value || "").trim();
  if (!texto) { aviso("Escreva o recado.", true); return; }
  gChamarRecado({codigo: gAberta, texto}, "★ Recado enviado. Chega no celular do vendedor na próxima sincronização.");
}
function gTirarRecado() {
  // Confirma antes (28/12/2026): o botão fica logo abaixo de "Trocar o recado".
  perguntar("Tirar a ★ desta obra?", "O recado sai do celular do vendedor na próxima sincronização.", [
    {texto: "Cancelar", classe: "principal"},
    {texto: "Tirar a ★", classe: "perigo", acao: () => gChamarRecado({codigo: gAberta, tirar: true}, "★ tirada.")}]);
}

// ─────────────────────────────────────────────── ✉ Recados dos vendedores para o gerente (21/12/2026)
// O cartão do gerente traz gerencia.recados_vendedores: os novos e os últimos respondidos.
// Responder e "visto" vão direto para o servidor (precisa de internet), como o ★ recado.
function gRecadosV() { return gerencia().recados_vendedores || []; }
function gTileRecadosV() {
  const lista = gRecadosV(), sem = lista.filter(r => !r.resposta).length, novos = lista.filter(r => r.novo).length;
  return `<div class="cartao toque" onclick="gAbrirRecadosV()"><div class="rotulo">✉ Recados dos vendedores</div>` +
    `<div class="linha"><b style="font-size:20px">${sem}</b><span class="suave">sem resposta${novos ? ` · <b style="color:#A52828">${novos} novo${novos === 1 ? "" : "s"}</b>` : ""}</span>` +
    `<span style="margin-left:auto;color:var(--azul);font-weight:700">ver ›</span></div></div>`;
}
function gItemRecadoV(r) {
  return `<div class="rv-item${r.resposta ? " respondido" : ""}"><div class="rv-cabeca"><b>${esc(r.vendedor || "?")}</b> · ${esc(r.assunto_nome || "")}` +
    `${r.urgente ? ' <span class="rv-urgente">URGENTE</span>' : ""}${r.novo ? ' <span class="rv-urgente" style="background:var(--azul)">NOVO</span>' : ""}<span class="suave">${esc(rvHora(r.criado_em))}</span></div>` +
    (r.ref_nome ? `<div class="suave">${r.tipo === "obra" ? "💼 " : "📍 "}${esc(r.ref_nome)}</div>` : "") + `<div>${esc(r.texto)}</div>` +
    (r.resposta ? `<div class="rv-resposta"><b>↩ ${esc(r.respondido_por || "")}</b> <span class="suave">${esc(rvHora(r.respondido_em))}</span><div>${esc(r.resposta)}</div></div>`
      : `<div class="linha"><button class="botao pequeno principal" onclick="fecharJanela('janela'); gResponderRecadoV('${esc(r.codigo)}')">↩ Responder</button>` +
        (r.novo ? `<button class="botao pequeno" onclick="fecharJanela('janela'); gChamarRecadoV({codigo: '${esc(r.codigo)}', visto: true}, 'Marcado como visto ✓')">✓ Visto</button>` : "") + `</div>`) + `</div>`;
}
function gAbrirRecadosV() {
  const lista = gRecadosV();
  perguntar("✉ Recados dos vendedores", lista.length ? "" : "Nenhum recado dos vendedores.", [{texto: "Fechar"}],
    lista.length ? `<div class="rv-lista">${lista.map(gItemRecadoV).join("")}</div>` : "");
}
function gResponderRecadoV(codigo, rascunho) {
  const r = gRecadosV().find(x => x.codigo === codigo);
  if (!r) return;
  perguntar(`↩ Responder ${r.vendedor || ""}`, r.texto, [
    {texto: "↩ Mandar resposta", classe: "principal", acao: () => {
      const t = (document.getElementById("g-rv-resposta").value || "").trim();
      if (!t) { aviso("Escreva a resposta.", true); gResponderRecadoV(codigo); return; }
      gChamarRecadoV({codigo, resposta: t}, "Resposta mandada ✓", t);
    }}, {texto: "Cancelar", acao: gAbrirRecadosV}],
    `<textarea class="campo" id="g-rv-resposta" rows="4" maxlength="600" placeholder="A resposta volta para o vendedor no app e no computador">${esc(rascunho || "")}</textarea>`);
}
async function gChamarRecadoV(corpo, ok, rascunho) {
  if (!conectado()) { perguntar("Precisa entrar", "Para responder, entre de novo com o seu login.", [{texto: "🔑 Entrar", classe: "principal", acao: () => abrirLogin()}, {texto: "Fechar"}]); return; }
  try {
    const d = await chamarServidor("recado-vendedor", corpo, nuvem.token);
    cartao.gerencia = cartao.gerencia || {recados: {}, propostas: []};
    cartao.gerencia.recados_vendedores = d.recados_vendedores || [];
    aviso(ok);
    montarPainel();
  } catch (e) {
    perguntar("Não deu para mandar", e.semRede ? "Sem internet agora. Tente de novo quando tiver sinal." : e.message, [
      ...(corpo.resposta ? [{texto: "Tentar de novo", classe: "principal", acao: () => gResponderRecadoV(corpo.codigo, rascunho)}] : []), {texto: "Entendi"}]);
  }
}
