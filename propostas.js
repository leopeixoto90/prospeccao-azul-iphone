// Azul Comercial 360 · PROPOSTA no celular (desenho aprovado pelo Leonardo em 01/12/2026).
// - Aba 📄 Propostas: "＋ Criar nova proposta" (Argamassa ou Concreto) e as feitas no celular.
// - Ficha da obra: "📄 Fazer proposta" já preenche obra, construtora e contato.
// - Proposta sem obra (cliente ligou): ao gerar o PDF vira prospecção 📞 Telefone/Indicação (Falta visita).
// - Gerar o PDF marca "Há proposta ativa" = Sim e a proposta vai para o gerente no próximo "Validar e exportar".
// O desenho do PDF é o proposta_pdf.js (o mesmo do programa do gerente). As listas, os textos fixos,
// a assinatura e a numeração (P-2026-FS-001) vêm no cartão/mapa (cartao.proposta).
//
// ESTE ARQUIVO RODA NO APP E NA VERSÃO DO COMPUTADOR (vendedor_web, que o junta pelo montar.py).
// O que muda em cada um fica no objeto PH ("proposta host"), definido em app.js e em web.js:
//   PH.obras()                       obras para procurar/abrir (as de outros vendedores são filtradas aqui)
//   PH.gravarProposta(p)             guarda a proposta nova
//   PH.obraDaProposta(p, agora, mud) marca a obra (proposta ativa) ou cria a obra por telefone; devolve o código
//   PH.depois()                      recarrega e redesenha depois de gravar
//   PH.prepararPdf(p)                antes de gravar: gera o PDF (pode dar erro); devolve o que entregar() usa
//   PH.entregar(p, pdf)              depois de gravar: compartilha ou abre a impressão
//   PH.entregarImagens(p, arquivos)  proposta como imagem (JPG, uma por página): compartilha ou baixa
//   PH.carregarDesenho()             carrega o html2canvas (usado para a imagem)
//   PH.novoCodigo(), PH.logo, PH.cabeca, PH.imprimePrevia, PH.rotuloEnviar, PH.textoEnviar, PH.podeNaFicha()
"use strict";

const MAX_ITENS = {argamassa: 5, concreto: 3};
const TIPOS_BOMBA = ["Estacionária", "Lança"];
const BRITAS = ["0", "1", "0 e 1"];
let propostas = [];   // as propostas feitas neste celular (store "propostas")
let pr = null;        // a proposta sendo preenchida

function cfgProp() { return cartao && cartao.proposta; }
function listaProp(nome) { const c = cfgProp(); return (c && c.listas && c.listas[nome]) || []; }
function dinheiro(n) { return PropostaPDF.reais(n) || "R$ 0,00"; }
function hojeIso() { return agoraTexto().slice(0, 10); }

// Número: P-ANO-SIGLA-SEQ. O último que o gerente já recebeu vem no cartão; o celular soma as dele.
function proximoNumero() {
  const c = cfgProp(), ano = Number(hojeIso().slice(0, 4)), sigla = c.sigla;
  let ult = c.numeracao && Number(c.numeracao.ano) === ano ? Number(c.numeracao.ultimo) || 0 : 0;
  const re = new RegExp(`^P-${ano}-${sigla}-(\\d+)$`);
  propostas.forEach(p => { const m = re.exec(p.numero || ""); if (m) ult = Math.max(ult, Number(m[1])); });
  return `P-${ano}-${sigla}-${String(ult + 1).padStart(3, "0")}`;
}

// ═══════════════════════════════════════════════ Decisão do gerente (09/12, feito em 16/12/2026)
// O gerente aprova (✓ selo verde) ou desaprova (✕ vermelha: o vendedor não manda mais ao cliente)
// no site. Chega na sincronização junto com as propostas (p.decisao). Na lixeira: sai do aparelho.
function desaprovada(p) { return !!p && p.decisao === "desaprovada"; }
function seloDecisao(p) {
  if (p.decisao === "aprovada") return '<span class="etiqueta" style="background:#E8F4EE;color:#1F6B45">✓ aprovada</span>';
  if (desaprovada(p)) return '<span class="etiqueta" style="background:#FDECEC;color:#A52828">✕ desaprovada</span>';
  return "";
}
function avisarDesaprovada(p) {
  perguntar("Proposta desaprovada", `O gerente desaprovou a proposta ${p.numero}. Ela não pode mais ser mandada ao cliente.\nSe precisar, faça uma proposta nova ou fale com o gerente.`,
    [{texto: "Entendi", classe: "principal"}]);
}
// O que veio do servidor: as que faltam aqui entram, as que já tem recebem a decisão do gerente,
// e as da lixeira saem. Devolve {novas: [...], mudadas: [...], tirar: [códigos]} para o app/site gravar.
function propostasDoServidor(locais, lista, lixeira) {
  const novas = [], mudadas = [], tirar = [], renumeradas = [];
  // 🗑 As que o vendedor jogou na lixeira e ainda esperam internet não voltam (21/12/2026).
  const esperando = typeof rvLixeiraEsperando === "function" ? rvLixeiraEsperando() : new Set();
  for (const p of lista || []) {
    if (!p || !p.codigo || esperando.has(p.codigo)) continue;
    const atual = locais.find(x => x.codigo === p.codigo);
    if (!atual) { novas.push(p); continue; }
    let mudou = false;
    if ((atual.decisao || null) !== (p.decisao || null)) {
      atual.decisao = p.decisao || null; atual.decisao_em = p.decisao_em || null;
      mudou = true;
    }
    // Número repetido com outro aparelho: o servidor deu o próximo livre (28/12/2026).
    if (p.numero && atual.numero !== p.numero) {
      renumeradas.push(`${atual.numero} → ${p.numero}`);
      atual.numero_antes = atual.numero; atual.numero = p.numero;
      mudou = true;
    }
    if (mudou) mudadas.push(atual);
  }
  for (const cod of lixeira || []) if (locais.some(x => x.codigo === cod)) tirar.push(cod);
  if (renumeradas.length && typeof perguntar === "function")
    setTimeout(() => perguntar("Número de proposta trocado",
      `Outro aparelho já tinha usado este número, então a proposta ganhou o próximo livre:\n${renumeradas.join("\n")}\n` +
      "Se você já mandou a proposta ao cliente, mande de novo com o número novo.", [{texto: "Entendi", classe: "principal"}]), 500);
  return {novas, mudadas, tirar};
}

// ═══════════════════════════════════════════════ Aba Propostas
function montarPropostas() {
  const caixa = document.getElementById("pr-lista");
  if (!caixa) return;
  const minhas = propostas.filter(p => p.vendedor_codigo === cartao.vendedor.codigo);
  caixa.innerHTML = minhas.length ? minhas.map(p => {
    const obra = p.obra && p.obra.nome ? p.obra.nome : "";
    const fora = desaprovada(p);
    return `<div class="item"${fora ? ' style="border-left:4px solid #A52828;background:#FFF7F7"' : ""}><div class="titulo"><span>${esc(p.numero)} · ${p.tipo === "concreto" ? "Concreto" : "Argamassa"}</span>` +
      `<span>${seloDecisao(p)}${p.exportado_em ? '<span class="etiqueta">exportada ✓</span>' : '<span class="etiqueta novo">a exportar</span>'}</span></div>` +
      `<div>${esc(p.destinatario && p.destinatario.nome || "")}</div>` +
      `<div class="suave">${[obra, PropostaPDF.volumeTotal(p) ? fmtVolume(PropostaPDF.volumeTotal(p)) + " m³" : "", PropostaPDF.totalGeral(p) ? dinheiro(PropostaPDF.totalGeral(p)) : "",
        PropostaPDF.dataCurta(p.data)].filter(Boolean).map(esc).join(" · ")}</div>` +
      `<div class="suave">${vencida(p) ? "<b style=\"color:#A52828\">Vencida</b>" : "Vale"} até ${esc(PropostaPDF.validaAte(p.data, p.validade_dias))}${avisoVence(p)}</div>` +
      (fora ? '<div style="color:#A52828"><b>✕ Desaprovada pelo gerente:</b> não pode ser mandada ao cliente.</div>' : "") +
      `<div class="linha"><button class="botao pequeno" onclick="verProposta('${p.codigo}')">👁️ Ver</button>` +
      (fora ? "" : `<button class="botao pequeno" onclick="enviarDeNovo('${p.codigo}')">${PH.rotuloEnviar}</button>` +
      `<button class="botao pequeno" onclick="enviarDeNovo('${p.codigo}', true)">🖼️ Imagem</button>`) +
      (PH.podeRecado() || !p.exportado_em ? `<button class="botao pequeno perigo" style="margin-left:auto" onclick="rvLixeiraProposta('${p.codigo}')" aria-label="Jogar a proposta ${esc(p.numero)} na lixeira" title="Jogar na lixeira">🗑</button>` : "") +
      "</div></div>";
  }).join("") : '<div class="suave" style="text-align:center;padding:24px">Nenhuma proposta ainda.<br>Toque em <b>＋ Criar nova proposta</b> ou abra uma obra na Lista e toque em <b>📄 Fazer proposta</b>.</div>';
}
// B3 (parte 8a, 28/12/2026): a proposta que vence em até 3 dias ganha um aviso, para o vendedor ligar antes.
function diasParaVencer(p) {
  const d = new Date(p.data + "T00:00:00"); d.setDate(d.getDate() + (Number(p.validade_dias) || 0));
  return Math.round((d - new Date(hojeIso() + "T00:00:00")) / 86400000);
}
function avisoVence(p) {
  const n = diasParaVencer(p);
  if (n < 0 || n > 3) return "";
  return ` · <b style="color:#B45309">⏰ ${n === 0 ? "vence hoje" : n === 1 ? "vence amanhã" : `vence em ${n} dias`}: vale ligar para o cliente</b>`;
}
function vencida(p) {
  const d = new Date(p.data + "T00:00:00"); d.setDate(d.getDate() + (Number(p.validade_dias) || 0));
  return d < new Date(hojeIso() + "T00:00:00");
}
function semConfig() {
  if (cfgProp()) return false;
  perguntar("Falta o cartão novo", "Para fazer proposta, o app precisa do cartão (ou mapa) novo do gerente, que traz os traços, os prazos do boleto, a sua assinatura e o número da proposta.\nPeça ao Leonardo um mapa novo.", [{texto: "Entendi", classe: "principal"}]);
  return true;
}
function escolherTipo(titulo, texto, aoEscolher) {
  perguntar(titulo, texto, [
    {texto: "🧱 Argamassa", classe: "principal", acao: () => aoEscolher("argamassa")},
    {texto: "🏗️ Concreto", classe: "principal", acao: () => aoEscolher("concreto")},
    {texto: "Cancelar"}]);
}
function criarNovaProposta() {
  if (semConfig()) return;
  escolherTipo("Nova proposta de…", "Cliente ligou? Pode fazer a proposta antes da prospecção. No fim ela vira uma obra 📞 sem visita na sua Lista.",
    tipo => abrirProposta(tipo, null));
}
function fazerPropostaDaObra() {
  if (!ficha || semConfig()) return;
  const cod = ficha.codigo, nome = ficha.obra || ficha.construtora || "esta obra";
  escolherTipo(`Proposta para ${nome}`, "Obra, construtora e contato já vêm preenchidos.", tipo => abrirProposta(tipo, cod));
}

// ═══════════════════════════════════════════════ Formulário
function itemNovo(tipo) {
  return tipo === "concreto"
    ? {produto: "concreto", fck: "", abatimento: "", brita: "", cb: "", utilizacao: "", adicao: "", volume: "", preco: ""}
    : {traco: "", volume: "", preco: "", obs: ""};
}
function abrirProposta(tipo, obraCodigo) {
  const c = cfgProp();
  pr = {tipo, obra_codigo: null, destinatario: {nome: "", ac: "", telefone: "", doc: "", email: ""},
    obra: {nome: "", endereco: "", bairro: "", cidade: ""}, itens: [itemNovo(tipo)], bombas: [],
    pagamento: {antecipado: true, boleto: ""}, boletoLigado: false, taxa_retorno: true, obs: "", quadro_total: false,
    validade_dias: Number(c.validade_padrao) || 7};
  if (obraCodigo) usarObra(obraCodigo);
  document.getElementById("pr-titulo").textContent = `Nova proposta · ${tipo === "concreto" ? "Concreto" : "Argamassa"}`;
  document.getElementById("pr-busca").value = "";
  document.getElementById("pr-sugestoes").hidden = true;
  montarFormProposta();
  document.querySelector("#proposta .rolar").scrollTop = 0;
  document.getElementById("proposta").classList.add("ver");
  if (typeof guardarRetrato === "function") guardarRetrato("proposta", () => pr);
}
function usarObra(cod) {
  const o = PH.obras().find(x => x.codigo === cod);
  if (!o) return;
  pr.obra_codigo = cod;
  const ct = (o.contatos || []).find(x => x.nome || x.telefone) || {};
  const d = pr.destinatario;
  d.nome = o.construtora || d.nome; d.ac = ct.nome || d.ac; d.telefone = ct.telefone || d.telefone;
  pr.obra.nome = o.obra || pr.obra.nome; pr.obra.bairro = o.bairro || pr.obra.bairro; pr.obra.cidade = o.cidade || pr.obra.cidade;
}
function fecharProposta(semPerguntar) {
  // "✕ Voltar" com coisa preenchida pergunta antes de jogar fora (28/12/2026).
  if (!semPerguntar && pr && typeof sairSemSalvar === "function")
    return sairSemSalvar("proposta", pr, () => fecharProposta(true), "A proposta que você está preenchendo vai ser perdida.");
  if (typeof esquecerRetrato === "function") esquecerRetrato("proposta");
  document.getElementById("proposta").classList.remove("ver"); pr = null;
}
function sugerirObra(campo) {
  const caixa = document.getElementById("pr-sugestoes");
  const partes = normal(campo.value).split(/\s+/).filter(Boolean);
  if (!partes.length) { caixa.hidden = true; return; }
  const achadas = PH.obras().filter(p => !deOutro(p) && !p.excluida && partes.every(x => normal(`${p.obra} ${p.construtora}`).includes(x))).slice(0, 8);
  caixa.innerHTML = achadas.map(p => `<div data-cod="${esc(p.codigo)}"><b>${esc(p.obra || p.construtora || "Sem nome")}</b>` +
    (p.obra && p.construtora ? `<br><span class="suave">${esc(p.construtora)}</span>` : "") + "</div>").join("") ||
    '<div class="suave">Nenhuma obra sua com esse nome.</div>';
  caixa.querySelectorAll("[data-cod]").forEach(el => el.addEventListener("pointerdown", e => {
    e.preventDefault(); usarObra(el.dataset.cod); campo.value = ""; caixa.hidden = true; montarFormProposta();
  }));
  caixa.hidden = false;
}
function tirarObra() { pr.obra_codigo = null; montarFormProposta(); }

// Campo de texto ligado ao objeto pr (caminho "destinatario.nome", "itens.0.volume"…).
function prCampo(caminho, rotulo, extra) {
  const v = caminho.split(".").reduce((o, k) => (o == null ? "" : o[k]), pr);
  return `${rotulo ? `<label class="rotulo-campo">${rotulo}</label>` : ""}<input class="campo" value="${esc(v)}" autocomplete="off" data-c="${caminho}" ${extra || ""} oninput="prMudar('${caminho}', this.value)">`;
}
function prMudar(caminho, valor) {
  const k = caminho.split("."), ultimo = k.pop();
  k.reduce((o, x) => o[x], pr)[ultimo] = valor;
  const b = /^bombas\.(\d+)\.(\w+)$/.exec(caminho);
  if (b) taxaMinimaAutomatica(pr.bombas[Number(b[1])], Number(b[1]), b[2]);
  if (/^itens\.\d+\.(volume|preco)$/.test(caminho) || b) mostrarTotal();
  if (/^itens\.\d+\.traco$/.test(caminho)) montarFormProposta();
}
// Taxa mínima já vem preenchida = volume da taxa mínima × preço/m³ bombeado (o vendedor pode mudar;
// depois que ele digita a taxa, ela não muda mais sozinha).
function numTexto(n) { return n == null ? "" : n.toFixed(2).replace(".", ","); }
function taxaMinimaAutomatica(b, i, campo) {
  if (!b) return;
  if (campo === "taxa_min") { b.taxa_manual = String(b.taxa_min || "").trim() !== ""; return; }
  if ((campo !== "preco_m3" && campo !== "vol_min") || b.taxa_manual) return;
  const preco = PropostaPDF.numero(b.preco_m3), vol = PropostaPDF.numero(b.vol_min);
  if (preco === null || vol === null) return;
  b.taxa_min = numTexto(preco * vol);
  const el = document.querySelector(`#pr-bombas [data-c="bombas.${i}.taxa_min"]`);
  if (el) el.value = b.taxa_min;
}
function prChips(opcoes, atual, acao, travado) {
  return `<div class="chips${travado ? " travado" : ""}">` + opcoes.map(o => {
    const [v, r] = Array.isArray(o) ? o : [o, o];
    return `<span class="chip${String(v) === String(atual) ? " on" : ""}" onclick="${acao}(${esc(JSON.stringify(v))})">${esc(r)}</span>`;
  }).join("") + "</div>";
}
function mostrarTotal() {
  const el = document.getElementById("pr-total");
  if (el) el.innerHTML = `Valor total <b>${dinheiro(PropostaPDF.total(pr))}</b>`;
  if (pr.tipo !== "concreto") return;
  const vol = PropostaPDF.volumeTotal(pr);
  pr.bombas.forEach((b, i) => {
    const v = PropostaPDF.valorBomba(b, vol), c = document.getElementById(`pr-bv-${i}`);
    const fechado = v.minima && PropostaPDF.numero(b.preco_m3) === null;
    if (c) c.innerHTML = `= <b>${dinheiro(v.valor)}</b>${fechado ? " (valor fechado)" : v.minima ? " (taxa mínima)" : ` (${fmtVolume(v.vol)} m³)`}`;
  });
  const q = document.getElementById("pr-quadro-resumo");
  if (q) {
    const t = PropostaPDF.totais(pr);
    q.innerHTML = `Concreto <b>${dinheiro(t.concreto)}</b> + Bombeamento <b>${dinheiro(t.bomba)}</b><br>Total geral <b style="font-size:16px">${dinheiro(t.geral)}</b>`;
  }
}
function montarFormProposta() {
  const c = cfgProp(), arg = pr.tipo === "argamassa";
  document.getElementById("pr-numero").innerHTML = `Número: <b>${esc(proximoNumero())}</b> <span class="suave">(série ${esc(c.sigla)})</span>`;
  // Obra
  const o = pr.obra_codigo && PH.obras().find(x => x.codigo === pr.obra_codigo);
  document.getElementById("pr-obra-escolhida").innerHTML = o
    ? `<div class="obra-escolhida"><div><b>${esc(o.obra || o.construtora || "Sem nome")}</b>${o.obra && o.construtora ? `<br><span class="suave">${esc(o.construtora)}</span>` : ""}</div>` +
      '<button class="botao pequeno" onclick="tirarObra()">Trocar</button></div>'
    : '<div class="aviso-telefone"><b>📞 Obra nova</b><span>Não achou? Preencha abaixo. Ao gerar o PDF, ela entra na sua Lista como prospecção <b>Telefone / Indicação</b> com <b>Falta visita</b>.</span></div>';
  document.getElementById("pr-busca-caixa").hidden = !!o;
  // Destinatário e obra
  document.getElementById("pr-dest").innerHTML = '<div class="rotulo">Destinatário</div>' +
    prCampo("destinatario.nome", "Nome / empresa *") +
    `<div class="duas"><div>${prCampo("destinatario.ac", "A/C")}</div><div>${prCampo("destinatario.telefone", "Telefone", 'type="tel" inputmode="tel"')}</div></div>` +
    `<div class="duas"><div>${prCampo("destinatario.doc", "CNPJ / CPF", 'inputmode="numeric" placeholder="opcional"')}</div><div>${prCampo("destinatario.email", "E-mail", 'type="email" placeholder="opcional"')}</div></div>`;
  document.getElementById("pr-obra").innerHTML = '<div class="rotulo">Obra</div>' + prCampo("obra.nome", "Nome da obra") +
    prCampo("obra.endereco", "Endereço") +
    `<div class="duas"><div>${prCampo("obra.bairro", "Bairro")}</div><div>${prCampo("obra.cidade", "Cidade")}</div></div>`;
  // Itens
  const max = MAX_ITENS[pr.tipo];
  document.getElementById("pr-itens").innerHTML = pr.itens.map((it, i) => `<div class="cartao">
      <div class="entre"><div class="rotulo">${arg ? "Argamassa" : "Concreto"} · item ${i + 1}</div>${pr.itens.length > 1 ? `<button class="botao pequeno perigo" onclick="tirarItem(${i})">🗑</button>` : ""}</div>
      ${arg ? itemArgamassa(it, i) : itemConcreto(it, i)}
    </div>`).join("") +
    `<div class="entre">${pr.itens.length < max ? `<button class="botao" onclick="maisItem()">＋ Item (até ${max})</button>` : `<span class="dica">Máximo de ${max} itens</span>`}<span id="pr-total"></span></div>`;
  mostrarTotal();
  // Bombas (concreto)
  const bombas = document.getElementById("pr-bombas");
  bombas.hidden = arg;
  if (!arg) {
    bombas.innerHTML = '<div class="rotulo">Bombeamento</div><div class="linha">' + TIPOS_BOMBA.map(t =>
      `<label class="marca"><input type="checkbox" ${pr.bombas.some(b => b.tipo === t) ? "checked" : ""} onchange="ligarBomba('${t}', this.checked)"> ${t}</label>`).join("") + "</div>" +
      pr.bombas.map((b, i) => cartaoBomba(b, i)).join("") +
      (pr.bombas.length ? "" : '<div class="dica">Sem bomba: marque Estacionária e/ou Lança se for bombeado.</div>') +
      '<button class="botao" onclick="maisTaxaEspecifica()">＋ Adicionar taxa de bomba específica</button>' +
      '<div class="dica">Ex.: hélice contínua, bomba o dia todo. Pode adicionar quantas precisar. Valor fechado? Preencha só a Taxa mínima R$.</div>' +
      `<div class="sub-cartao" style="margin-top:6px"><label class="marca" style="white-space:normal"><input type="checkbox" ${pr.quadro_total ? "checked" : ""} onchange="ligarQuadro(this.checked)"> 📊 Gerar quadro de valor total</label>` +
      (pr.quadro_total
        ? '<div class="dica">No PDF sai o quadro: cada traço (volume × preço), o bombeamento e o total geral. Volume da bomba vazio = volume da proposta.</div><div id="pr-quadro-resumo"></div>'
        : '<div class="dica">Desligado: o PDF sai sem valor total, como hoje.</div>') + "</div>";
    mostrarTotal();
  }
  // Pagamento
  const pg = pr.pagamento;
  document.getElementById("pr-pagamento").innerHTML = '<div class="rotulo">Forma e prazo de pagamento</div><div class="duas">' +
    `<button type="button" class="opcao-pag${pg.antecipado ? " on" : ""}" onclick="ligarPagamento('antecipado')">${pg.antecipado ? "✓ " : ""}Antecipado<small>Pix ou cartão</small></button>` +
    `<button type="button" class="opcao-pag${pr.boletoLigado ? " on" : ""}" onclick="ligarPagamento('boleto')">${pr.boletoLigado ? "✓ " : ""}Boleto<small>após o faturamento</small></button></div>` +
    (pr.boletoLigado ? '<div class="rotulo-campo">Prazo do boleto</div>' + prChips(listaProp("prazos_boleto"), pg.boleto, "escolherPrazo") : "") +
    `<div class="dica">${pg.antecipado && pr.boletoLigado && pg.boleto ? `No PDF saem as duas: <b>Antecipado</b> e <b>Boleto ${esc(pg.boleto)} após o faturamento — mediante consulta de crédito</b>. Para tirar uma, toque nela de novo.`
      : pr.boletoLigado ? "Escolha o prazo: no PDF sai “mediante consulta de crédito” ao lado." : "Já vem marcado Antecipado. Tocou em Boleto, aparecem os prazos."}</div>`;
  // Observações e validade
  const t = c.textos || {};
  document.getElementById("pr-obs").innerHTML = '<div class="rotulo">Observações</div>' +
    (arg && t.taxa_retorno ? `<label class="marca"><input type="checkbox" ${pr.taxa_retorno ? "checked" : ""} onchange="pr.taxa_retorno=this.checked"> Taxa de retorno de material: <b>${esc(t.taxa_retorno)}</b></label>` : "") +
    `<textarea class="campo" placeholder="Observação (opcional): sai no PDF" oninput="pr.obs=this.value">${esc(pr.obs)}</textarea>`;
  document.getElementById("pr-validade").innerHTML = '<div class="rotulo">Validade</div>' +
    prChips((c.validades || [7]).map(d => [Number(d), `${d} dias`]), pr.validade_dias, "escolherValidade") +
    '<button class="botao" onclick="visualizarProposta()">👁️ Visualizar</button>';
}
function itemArgamassa(it, i) {
  const tracos = listaProp("tracos_argamassa").concat(it.traco && !listaProp("tracos_argamassa").includes(it.traco) ? [it.traco] : []);
  const est = PropostaPDF.estabilizacao(it.traco);
  return `<label class="rotulo-campo">Traço</label><select class="campo" onchange="prMudar('itens.${i}.traco', this.value)"><option value="">Escolha o traço…</option>` +
    tracos.map(t => `<option${t === it.traco ? " selected" : ""}>${esc(t)}</option>`).join("") + "</select>" +
    (it.traco ? `<div class="dica">Estabilização no PDF: <b>${esc(est || "—")}</b></div>` : "") +
    `<div class="duas"><div>${prCampo(`itens.${i}.volume`, "Volume m³", 'inputmode="decimal"')}</div><div>${prCampo(`itens.${i}.preco`, "Valor R$/m³ (livre)", 'inputmode="decimal"')}</div></div>` +
    prCampo(`itens.${i}.obs`, "Obs. do item", 'placeholder="opcional"');
}
function itemConcreto(it, i) {
  const cp = PropostaPDF.ehContrapiso(it);
  const col = (rotulo, lista, campo) => `<div class="rotulo-campo${cp ? " apagado" : ""}">${rotulo}</div>` + prChips(lista, it[campo], `(v => escolherColuna(${i}, '${campo}', v))`, cp);
  return '<div class="rotulo-campo">Produto</div>' +
    prChips([["concreto", "Concreto"]].concat(listaProp("contrapisos").map(x => [x, nomeCurto(x)])), it.produto, `(v => escolherColuna(${i}, 'produto', v))`) +
    (cp ? '<div class="dica" style="color:#C2410C">Contrapiso: as colunas do concreto ficam travadas e sai <b>B</b> (bombeável).</div>' : "") +
    col("FCK (MPa)", listaProp("fck"), "fck") + col("Abatimento (cm)", listaProp("abatimento"), "abatimento") +
    `<div class="duas"><div>${col("Brita", BRITAS, "brita")}</div><div><div class="rotulo-campo">C / B</div>${prChips([["C", "C"], ["B", "B"]], cp ? "B" : it.cb, `(v => escolherColuna(${i}, 'cb', v))`, cp)}</div></div>` +
    col("Utilização", listaProp("utilizacao"), "utilizacao") + col("Adição", listaProp("adicao"), "adicao") +
    `<div class="duas"><div>${prCampo(`itens.${i}.volume`, "Volume m³", 'inputmode="decimal"')}</div><div>${prCampo(`itens.${i}.preco`, "Valor R$/m³ (livre)", 'inputmode="decimal"')}</div></div>`;
}
function nomeCurto(x) {
  // "ARGAMASSA PARA CONTRAPISO BOMBEÁVEL" → "Contrapiso bombeável" (só no botão; no PDF vai o nome inteiro).
  const t = x.replace(/^ARGAMASSA PARA /i, "").toLowerCase();
  return t.charAt(0).toUpperCase() + t.slice(1);
}
function escolherColuna(i, campo, v) {
  const it = pr.itens[i];
  it[campo] = it[campo] === v && campo !== "produto" ? "" : v;
  if (campo === "produto" && PropostaPDF.ehContrapiso(it)) { it.cb = "B"; it.fck = ""; it.abatimento = ""; it.brita = ""; it.utilizacao = ""; it.adicao = ""; }
  montarFormProposta();
}
function maisItem() { if (pr.itens.length < MAX_ITENS[pr.tipo]) { pr.itens.push(itemNovo(pr.tipo)); montarFormProposta(); } }
function tirarItem(i) { pr.itens.splice(i, 1); montarFormProposta(); }
function bombaNova(tipo, especifica) {
  const b = cfgProp().bomba || {}, txt = n => (n == null || Number(n) === 0 ? "" : String(n).replace(".", ","));
  const nova = {tipo, volume: "", preco_m3: "", vol_min: txt(b.vol_min), taxa_min: txt(b.taxa_min)};
  if (especifica) Object.assign(nova, {especifica: true, obs: "", vol_min: "", taxa_min: ""});
  return nova;
}
function ligarBomba(tipo, sim) {
  if (sim && !pr.bombas.some(x => x.tipo === tipo && !x.especifica)) pr.bombas.push(bombaNova(tipo));
  if (!sim) pr.bombas = pr.bombas.filter(x => x.tipo !== tipo || x.especifica);
  // As normais primeiro (Estacionária, Lança); as taxas específicas depois, na ordem em que entraram.
  const ordem = x => (x.especifica ? 10 : TIPOS_BOMBA.indexOf(x.tipo));
  pr.bombas = pr.bombas.map((x, i) => [x, i]).sort((a, b2) => ordem(a[0]) - ordem(b2[0]) || a[1] - b2[1]).map(x => x[0]);
  montarFormProposta();
}
function cartaoBomba(b, i) {
  const topo = b.especifica
    ? `<div class="entre"><b>Taxa específica</b><button class="botao pequeno perigo" onclick="tirarTaxaEspecifica(${i})">🗑</button></div>` +
      '<div class="rotulo-campo">Tipo de bomba</div>' + prChips(TIPOS_BOMBA, b.tipo, `(v => tipoTaxaEspecifica(${i}, v))`) +
      prCampo(`bombas.${i}.obs`, "Observação *", 'placeholder="ex.: hélice contínua, bomba o dia todo"')
    : `<b>${esc(b.tipo)}</b>`;
  const soma = pr.quadro_total && pr.bombas.length > 1
    ? `<label class="marca" style="white-space:normal;font-weight:400"><input type="checkbox" ${b.soma_total === false ? "" : "checked"} onchange="somaBomba(${i}, this.checked)"> Soma no total geral</label>` : "";
  return `<div class="sub-cartao">${topo}
        <div class="duas"><div>${prCampo(`bombas.${i}.volume`, "Volume m³", 'inputmode="decimal"')}</div><div>${prCampo(`bombas.${i}.preco_m3`, "Valor R$/m³", 'inputmode="decimal"')}</div></div>
        <div class="duas"><div>${prCampo(`bombas.${i}.vol_min`, "Volume taxa mínima m³", 'inputmode="decimal"')}</div><div>${prCampo(`bombas.${i}.taxa_min`, "Taxa mínima R$", 'inputmode="decimal"')}</div></div>` +
    (pr.quadro_total ? `<div class="dica" id="pr-bv-${i}"></div>` : "") + soma + "</div>";
}
function maisTaxaEspecifica() { pr.bombas.push(bombaNova(TIPOS_BOMBA[0], true)); montarFormProposta(); }
function tirarTaxaEspecifica(i) { pr.bombas.splice(i, 1); montarFormProposta(); }
function tipoTaxaEspecifica(i, v) { pr.bombas[i].tipo = v; montarFormProposta(); }
function somaBomba(i, sim) { pr.bombas[i].soma_total = sim; mostrarTotal(); }
function ligarQuadro(sim) { pr.quadro_total = sim; montarFormProposta(); }
// Antecipado já vem marcado e só sai se tocar nele; Boleto liga os prazos.
function ligarPagamento(qual) {
  if (qual === "antecipado") pr.pagamento.antecipado = !pr.pagamento.antecipado;
  else { pr.boletoLigado = !pr.boletoLigado; if (!pr.boletoLigado) pr.pagamento.boleto = ""; }
  montarFormProposta();
}
function escolherPrazo(v) { pr.pagamento.boleto = pr.pagamento.boleto === v ? "" : v; montarFormProposta(); }
function escolherValidade(v) { pr.validade_dias = v; montarFormProposta(); }

// ═══════════════════════════════════════════════ Montar, conferir, visualizar
function propostaPronta(numero) {
  const c = cfgProp();
  const limpo = o => { const r = {}; Object.keys(o).forEach(k => { r[k] = typeof o[k] === "string" ? o[k].trim() : o[k]; }); return r; };
  const itens = pr.itens.map(limpo).filter(i => (pr.tipo === "argamassa" ? i.traco : true) && (i.volume || i.preco));
  itens.forEach(i => { if (PropostaPDF.ehContrapiso(i)) { i.cb = "B"; } });
  return {
    numero, tipo: pr.tipo, data: hojeIso(), validade_dias: pr.validade_dias,
    destinatario: limpo(pr.destinatario), obra: limpo(pr.obra), itens,
    bombas: pr.tipo === "concreto" ? pr.bombas.map(b => { const r = limpo(b); delete r.taxa_manual; if (r.soma_total !== false) delete r.soma_total; return r; }) : [],
    quadro_total: pr.tipo === "concreto" && !!pr.quadro_total,
    pagamento: {antecipado: !!pr.pagamento.antecipado, boleto: pr.boletoLigado ? pr.pagamento.boleto : ""},
    taxa_retorno: pr.tipo === "argamassa" && !!pr.taxa_retorno, obs: (pr.obs || "").trim(),
    assinatura: Object.assign({}, c.assinatura), textos: Object.assign({}, c.textos),
  };
}
function conferirProposta(p) {
  if (!p.destinatario.nome) return "Preencha o nome do destinatário (cliente ou empresa).";
  if (pr.tipo === "argamassa" && pr.itens.some(i => !i.traco && (i.volume || i.preco))) return "Escolha o traço de cada item.";
  if (!p.itens.length) return pr.tipo === "argamassa" ? "Preencha pelo menos um item: traço, volume e valor." : "Preencha pelo menos um item: volume e valor.";
  if (p.itens.some(i => PropostaPDF.numero(i.volume) === null)) return "Falta o volume (m³) de algum item.";
  if (p.itens.some(i => PropostaPDF.numero(i.preco) === null)) return "Falta o valor (R$/m³) de algum item.";
  // Volume de 0,5 em 0,5 m³; valor com no máximo 2 casas (Leonardo, 23/12/2026).
  if (p.itens.some(i => !PropostaPDF.meioEmMeio(i.volume))) return "Volume dos itens: de 0,5 em 0,5 m³ (ex.: 12 ou 12,5).";
  if (p.bombas.some(b => !PropostaPDF.meioEmMeio(b.volume) || !PropostaPDF.meioEmMeio(b.vol_min))) return "Volume do bombeamento: de 0,5 em 0,5 m³ (ex.: 12 ou 12,5).";
  if (p.itens.some(i => !PropostaPDF.duasCasas(i.preco)) || p.bombas.some(b => !PropostaPDF.duasCasas(b.preco_m3) || !PropostaPDF.duasCasas(b.taxa_min)))
    return "Valor em R$: no máximo 2 casas depois da vírgula (centavos).";
  if (p.bombas.some(b => b.especifica && !b.obs)) return "Taxa de bomba específica: escreva a observação (ex.: hélice contínua, bomba o dia todo).";
  if (p.bombas.some(b => PropostaPDF.numero(b.preco_m3) === null && PropostaPDF.numero(b.taxa_min) === null)) return "Bombeamento: preencha o valor por m³ (ou a taxa mínima) de cada bomba e taxa específica.";
  if (pr.boletoLigado && !p.pagamento.boleto) return "Escolha o prazo do boleto.";
  if (!p.pagamento.antecipado && !p.pagamento.boleto) return "Escolha a forma de pagamento: Antecipado e/ou Boleto.";
  return null;
}
function htmlDaProposta(p) { return PropostaPDF.html(p, {logo: PH.logo, cabeca: PH.cabeca}); }
// Prévia: a folha inteira cabe na tela; tocar nela aumenta (para ler) e tocar de novo volta.
let pvGrande = false;
function escalaPrevia() {
  const largura = document.getElementById("pv-rolar").clientWidth || window.innerWidth;
  return pvGrande ? Math.max(1, largura / 794) * 1 : Math.min(1, largura / 794);
}
function ajustarPrevia() {
  const quadro = document.getElementById("pv-quadro"), caixa = document.getElementById("pv-caixa"), e = escalaPrevia();
  quadro.style.transform = `scale(${e})`;
  caixa.style.height = (parseFloat(quadro.style.height) || 1123) * e + "px";
  caixa.style.width = 794 * e + "px";
}
function zoomPrevia() { pvGrande = !pvGrande; ajustarPrevia(); }
let pvProposta = null;
function mostrarDocumento(p, titulo) {
  pvProposta = p;
  document.getElementById("pv-titulo").textContent = titulo;
  pvGrande = false;
  const quadro = document.getElementById("pv-quadro"), caixa = document.getElementById("pv-caixa");
  const escala = escalaPrevia();
  quadro.style.transform = `scale(${escala})`;
  quadro.onload = () => {
    let h = 1123;
    try { h = Math.max(quadro.contentDocument.documentElement.scrollHeight, 1123); } catch (e) {}
    quadro.style.height = h + "px"; ajustarPrevia();
    try { quadro.contentDocument.addEventListener("click", zoomPrevia); } catch (e) {}
  };
  caixa.style.height = 1123 * escala + "px";
  quadro.srcdoc = htmlDaProposta(p);
  document.getElementById("previa").classList.add("ver");
}
function visualizarProposta() {
  const p = propostaPronta(proximoNumero());
  document.getElementById("pv-imprimir").hidden = true;
  document.getElementById("pv-imagem").hidden = true;
  mostrarDocumento(p, `👁️ Prévia · ${p.numero}`);
}
function verProposta(cod) {
  const p = propostas.find(x => x.codigo === cod);
  if (!p) return;
  document.getElementById("pv-imprimir").hidden = !PH.imprimePrevia || desaprovada(p);
  document.getElementById("pv-imagem").hidden = desaprovada(p);
  mostrarDocumento(p, `📄 ${p.numero}${desaprovada(p) ? " · ✕ DESAPROVADA" : ""}`);
}
function imagemDaPrevia() { if (pvProposta) enviarDeNovo(pvProposta.codigo, true); }
function imprimirPrevia() {
  if (desaprovada(pvProposta)) { avisarDesaprovada(pvProposta); return; }
  if (PH.imprimir && pvProposta) { PH.imprimir(pvProposta); return; }
  const q = document.getElementById("pv-quadro");
  try { q.contentWindow.focus(); q.contentWindow.print(); } catch (e) { aviso("Não deu para abrir a impressão.", true); }
}

// ═══════════════════════════════════════════════ Gerar o PDF e enviar
function nomeDoPdf(p) {
  const cli = normal(p.destinatario.nome).toUpperCase().replace(/[^A-Z0-9 \-]/g, "").trim().slice(0, 40);
  return `Proposta ${p.numero}${cli ? " - " + cli : ""}.pdf`;
}
function confirmarGerar() {
  const p = propostaPronta(proximoNumero()), erro = conferirProposta(p);
  if (erro) { perguntar("Falta uma coisa", erro, [{texto: "Voltar", classe: "principal"}]); return; }
  const obra = pr.obra_codigo && PH.obras().find(x => x.codigo === pr.obra_codigo);
  perguntar(`Gerar a proposta ${p.numero}?`,
    `${p.tipo === "concreto" ? "Concreto" : "Argamassa"} para ${p.destinatario.nome} · ${dinheiro(PropostaPDF.totalGeral(p))}\n` +
    (obra ? `A obra "${obra.obra || obra.construtora}" fica com "Há proposta ativa" = Sim.` : "Sem obra: ela entra na sua Lista como 📞 Telefone/Indicação, com Falta visita.") +
    "\n" + PH.textoEnviar + "\nCliente não abre PDF? Use 🖼️ Gerar imagem: vai como foto no WhatsApp.", [
      {texto: "📄 Gerar PDF e enviar", classe: "principal", acao: () => gerarEEnviar()},
      {texto: "🖼️ Gerar imagem e enviar", acao: () => gerarEEnviar(true)},
      {texto: "Voltar"}]);
}
async function gerarEEnviar(comoImagem) {
  const p = propostaPronta(proximoNumero());
  let pdf;
  aviso(comoImagem ? "Gerando a imagem…" : "Gerando o PDF…");
  try { pdf = comoImagem ? await imagensDaProposta(p) : await PH.prepararPdf(p); }
  catch (e) { perguntar(comoImagem ? "Não deu para gerar a imagem" : "Não deu para gerar o PDF", String(e && e.message || e), [{texto: "Entendi", classe: "principal"}]); return; }
  const agora = agoraTexto();
  const mud = {campo: "Proposta", antes: "", depois: `${p.numero} · ${p.tipo === "concreto" ? "Concreto" : "Argamassa"} · ${dinheiro(PropostaPDF.totalGeral(p))}`};
  const obraCod = await PH.obraDaProposta(pr, p, agora, mud);
  const salva = Object.assign({codigo: PH.novoCodigo(), vendedor_codigo: cartao.vendedor.codigo, obra_codigo: obraCod, criado_em: agora, exportado_em: null}, p);
  await PH.gravarProposta(salva);
  await PH.depois();
  montarPropostasDaFicha();
  fecharProposta(true);
  if (abaAtual === "propostas") montarPropostas();
  try { if (comoImagem) await PH.entregarImagens(salva, pdf); else await PH.entregar(salva, pdf); }
  catch (e) { aviso("Não deu para compartilhar. Use " + (comoImagem ? "🖼️ Imagem" : PH.rotuloEnviar) + " na aba Propostas.", true); }
  aviso(`Proposta ${salva.numero} ✓ Vai para o gerente no próximo envio.`);
}
async function enviarDeNovo(cod, comoImagem) {
  const p = propostas.find(x => x.codigo === cod);
  if (!p) return;
  if (desaprovada(p)) { avisarDesaprovada(p); return; }
  if (comoImagem) {
    aviso("Gerando a imagem…");
    try { await PH.entregarImagens(p, await imagensDaProposta(p)); }
    catch (e) { perguntar("Não deu para gerar a imagem", String(e && e.message || e), [{texto: "Entendi", classe: "principal"}]); }
    return;
  }
  aviso("Gerando o PDF…");
  try { await PH.entregar(p, await PH.prepararPdf(p)); }
  catch (e) { perguntar("Não deu para gerar o PDF", String(e && e.message || e), [{texto: "Entendi", classe: "principal"}]); }
}

// ═══════════════════════════════════════════════ Proposta como imagem (16/12/2026)
// Pedido de vendedora: tem cliente que não abre PDF no WhatsApp. Então a proposta também sai como
// imagem JPG (uma por página, com a mesma cara do PDF) e vai como foto. O html2canvas desenha a
// proposta (PH.carregarDesenho carrega a biblioteca); o PDF do iPhone usa o mesmo desenho.
const FOLHA = {LARG: 703, ALT: 1058, ESCALA: 2};  // área útil da folha A4: 186 x 280 mm a 96 por polegada
async function desenharProposta(p) {
  if (!window.html2canvas) await PH.carregarDesenho();
  const {LARG, ALT, ESCALA} = FOLHA;
  const q = document.createElement("iframe");
  q.setAttribute("aria-hidden", "true");
  q.style.cssText = `position:fixed;left:-3000px;top:0;width:${LARG}px;height:${ALT}px;border:0;background:#fff`;
  document.body.appendChild(q);
  try {
    await new Promise(ok => { q.onload = ok; q.srcdoc = htmlDaProposta(p); });
    const d = q.contentDocument;
    try { await d.fonts.ready; } catch (e) {}
    await Promise.all([...d.images].map(i => i.complete ? null : new Promise(ok => { i.onload = i.onerror = ok; })));
    const alt = Math.max(ALT, d.documentElement.scrollHeight);
    q.style.height = alt + "px";
    await new Promise(ok => setTimeout(ok, 50));
    return await html2canvas(d.documentElement, {scale: ESCALA, backgroundColor: "#ffffff", width: LARG, height: alt,
      windowWidth: LARG, windowHeight: alt, logging: false});
  } finally { q.remove(); }
}
// Corta o desenho em folhas. O corte sobe até achar uma faixa toda branca, para não partir uma linha ao meio.
function folhasDoDesenho(tela) {
  const porFolha = FOLHA.ALT * FOLHA.ESCALA, c = tela.getContext("2d"), folhas = [];
  const branca = y => { const px = c.getImageData(0, y, tela.width, 1).data; for (let i = 0; i < px.length; i += 4) if (px[i] < 245 || px[i + 1] < 245 || px[i + 2] < 245) return false; return true; };
  // Sem nada desenhado depois desta altura (sobra em branco no fim).
  let fim = tela.height;
  while (fim > 0 && branca(fim - 1)) fim--;
  for (let y = 0; y < fim;) {
    let h = Math.min(porFolha, fim - y);
    if (y + h < fim) {
      for (let k = y + h; k > y + porFolha * 0.75; k -= 2) if (branca(k)) { h = k - y; break; }
    }
    folhas.push({y, h});
    y += h;
  }
  return folhas.length ? folhas : [{y: 0, h: tela.height}];
}
function pedacoDoDesenho(tela, f, margem) {
  const m = margem || 0, pedaco = document.createElement("canvas");
  pedaco.width = tela.width + 2 * m; pedaco.height = f.h + 2 * m;
  const c = pedaco.getContext("2d"); c.fillStyle = "#fff"; c.fillRect(0, 0, pedaco.width, pedaco.height);
  c.drawImage(tela, 0, f.y, tela.width, f.h, m, m, tela.width, f.h);
  return pedaco;
}
function nomeDaImagem(p, n, total) {
  return nomeDoPdf(p).replace(/\.pdf$/, "") + (total > 1 ? ` (${n} de ${total})` : "") + ".jpg";
}
async function imagensDaProposta(p) {
  const tela = await desenharProposta(p), folhas = folhasDoDesenho(tela), arquivos = [];
  for (let i = 0; i < folhas.length; i++) {
    const pedaco = pedacoDoDesenho(tela, folhas[i], 24 * FOLHA.ESCALA);
    const blob = await new Promise((ok, erro) => pedaco.toBlob(b => b ? ok(b) : erro(new Error("não deu para montar a imagem.")), "image/jpeg", 0.92));
    arquivos.push(new File([blob], nomeDaImagem(p, i + 1, folhas.length), {type: "image/jpeg"}));
  }
  return arquivos;
}
// Obra nova por telefone (proposta sem obra): os mesmos campos nos dois lados.
function obraPorTelefone(p, agora, mud) {
  const lugar = casarLugar(p.obra.cidade, p.obra.bairro);
  const contato = p.destinatario.ac || p.destinatario.telefone ? [{nome: p.destinatario.ac, cargo: "", telefone: p.destinatario.telefone}] : [];
  return {codigo: PH.novoCodigo(), vendedor_codigo: cartao.vendedor.codigo, criado_em: agora, atualizado_em: agora,
    construtora: p.destinatario.nome, obra: p.obra.nome, etapa: null, tem_fornecedor: null, fornecedor_concreto: null, fornecedor_argamassa: null,
    observacao: `Criada pela proposta ${p.numero}` + (p.obra.endereco ? ` · ${p.obra.endereco}` : ""), origem: "telefone",
    latitude: null, longitude: null, precisao: null, gps_latitude: null, gps_longitude: null,
    tipo_obra: null, volume_m3: null, contatos: contato, proposta_ativa: true, perdida: false, motivo_perda: null, motivo_perda_texto: null,
    cidade: lugar ? lugar.cidade : null, bairro: lugar ? lugar.bairro : null, historico: [{em: agora, mudancas: [mud]}], situacao: "novo", visitada_em: null,
    fechada: false, fechada_em: null, fechada_produto: null, fechada_volume_m3: null};
}
// Marca na obra (cópia guardada o) a proposta: "Há proposta ativa" = Sim e uma linha no histórico.
function marcarPropostaNaObra(o, agora, mud) {
  const mudancas = [mud];
  if (o.proposta_ativa !== true) mudancas.unshift({campo: "Proposta ativa", antes: o.proposta_ativa === false ? "Não" : "", depois: "Sim"});
  o.proposta_ativa = true; o.atualizado_em = agora; o.vendedor_em = agora;
  o.historico = (o.historico || []).concat([{em: agora, mudancas}]);
  if (o.situacao === "aprovado") o.situacao = "alterado";
  if (ficha && ficha.codigo === o.codigo) {
    Object.assign(ficha, {proposta_ativa: true, atualizado_em: agora, vendedor_em: agora, historico: o.historico, situacao: o.situacao});
    montarFicha();
  }
}

// ═══════════════════════════════════════════════ Ficha da obra: propostas desta obra
function montarPropostasDaFicha() {
  const caixa = document.getElementById("f-propostas");
  if (!caixa || !ficha) return;
  caixa.hidden = !PH.podeNaFicha() && !propostas.some(p => p.obra_codigo === ficha.codigo);
  const desta = propostas.filter(p => p.obra_codigo === ficha.codigo);
  caixa.innerHTML = '<div class="rotulo">Propostas desta obra</div>' + desta.map(p =>
    `<div class="entre"><div><b>${esc(p.numero)}</b> · ${p.tipo === "concreto" ? "Concreto" : "Argamassa"} ${seloDecisao(p)}<div class="suave">${PropostaPDF.dataCurta(p.data).slice(0, 5)} · ${fmtVolume(PropostaPDF.volumeTotal(p))} m³ · ${dinheiro(PropostaPDF.totalGeral(p))} · ${vencida(p) ? "vencida" : "vale até " + PropostaPDF.validaAte(p.data, p.validade_dias).slice(0, 5)}</div></div>` +
    `<button class="botao pequeno" onclick="verProposta('${p.codigo}')" aria-label="Ver a proposta ${esc(p.numero)}">👁️</button></div>`).join("") +
    (PH.podeNaFicha() ? '<button class="botao principal" onclick="fazerPropostaDaObra()">📄 Fazer proposta</button>' : (desta.length ? "" : '<div class="dica">Nenhuma proposta.</div>'));
  montarRecadosDaFicha(ficha);
}
