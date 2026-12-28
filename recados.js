// ✉ Recado do vendedor para o gerente e 🗑 proposta na lixeira pelo vendedor (21/12/2026).
// O MESMO arquivo serve o app (celular) e a versão do computador (montar.py junta no HTML).
// Cada um dá no PH: online() (tem login), podeRecado(), agendar() (sincroniza logo) e
// tirarProposta(codigo) (tira a proposta do aparelho).
// O que espera internet fica guardado no aparelho (localStorage, por vendedor) e vai junto
// no próximo sincronizar: {recados: [...], propostas_lixeira: [...]}.
const RV_ASSUNTOS = [["preco", "Preço / condição"], ["parada", "Obra parada"], ["duvida", "Dúvida"], ["outro", "Outro"]];
const RV_MOTIVOS = [["errada", "Feita errada ou repetida"], ["nao_fechou", "Cliente não fechou"], ["outro", "Outro motivo"]];

function rvChave(qual) { return `rv_${qual}_${cartao && cartao.vendedor ? cartao.vendedor.codigo : ""}`; }
function rvLer(qual, padrao) {
  try { const v = JSON.parse(localStorage.getItem(rvChave(qual)) || "null"); return v == null ? padrao : v; } catch (e) { return padrao; }
}
function rvGuardar(qual, valor) {
  try { localStorage.setItem(rvChave(qual), JSON.stringify(valor)); } catch (e) { /* sem espaço */ }
  // Cópia no banco do aparelho (28/12/2026): o iPhone apaga o localStorage com mais facilidade.
  try { if (typeof gravarConfig === "function" && typeof db !== "undefined" && db) gravarConfig(rvChave(qual), valor).catch(() => {}); } catch (e) {}
}
// Ao abrir: se o localStorage foi apagado, volta o que estava guardado no banco do aparelho.
async function rvRestaurar() {
  if (typeof lerConfig !== "function") return;
  for (const qual of ["pendentes", "lista", "avisadas", "lidas"]) {
    try {
      if (localStorage.getItem(rvChave(qual)) != null) continue;
      const v = await lerConfig(rvChave(qual));
      if (v != null) localStorage.setItem(rvChave(qual), JSON.stringify(v));
    } catch (e) { /* segue */ }
  }
}
function rvPendentes() {
  const o = rvLer("pendentes", {});
  return {recados: Array.isArray(o.recados) ? o.recados : [], propostas_lixeira: Array.isArray(o.propostas_lixeira) ? o.propostas_lixeira : []};
}
function rvQuantosPendentes() { const o = rvPendentes(); return o.recados.length + o.propostas_lixeira.length; }
// Códigos de proposta que o vendedor jogou na lixeira e ainda não foram: não voltam pelo servidor.
function rvLixeiraEsperando() { return new Set(rvPendentes().propostas_lixeira.map(x => x.codigo)); }
// Vai junto no corpo do sincronizar.
function rvExtras() {
  const o = rvPendentes();
  return {recados: o.recados.slice(0, 50), propostas_lixeira: o.propostas_lixeira.slice(0, 50)};
}
// O servidor respondeu ok: tira o que foi e guarda os recados com a resposta do gerente.
// Devolve quantas respostas novas chegaram (ainda não avisadas).
function rvDepoisDoEnvio(enviados, lista) {
  const o = rvPendentes();
  const foiR = new Set((enviados.recados || []).map(x => x.codigo)), foiP = new Set((enviados.propostas_lixeira || []).map(x => x.codigo));
  rvGuardar("pendentes", {recados: o.recados.filter(x => !foiR.has(x.codigo)), propostas_lixeira: o.propostas_lixeira.filter(x => !foiP.has(x.codigo))});
  return rvReceber(lista);
}
function rvReceber(lista) {
  if (!Array.isArray(lista)) return 0;
  rvGuardar("lista", lista);
  const avisadas = new Set(rvLer("avisadas", []));
  const novas = lista.filter(r => r.resposta && !avisadas.has(r.codigo));
  if (novas.length) rvGuardar("avisadas", [...avisadas, ...novas.map(r => r.codigo)].slice(-300));
  return novas.length;
}
// Respondidos que o vendedor ainda não abriu em "Meus recados".
function rvNaoLidas() {
  const lidas = new Set(rvLer("lidas", []));
  return rvLer("lista", []).filter(r => r.resposta && !lidas.has(r.codigo)).length;
}
// Os meus recados: os que esperam internet primeiro, depois os do servidor (mais novo primeiro).
function rvTodos() {
  return [...rvPendentes().recados.map(r => Object.assign({esperando: true}, r)), ...rvLer("lista", [])];
}
function rvHora(t) { return t ? `${t.slice(8, 10)}/${t.slice(5, 7)} ${t.slice(11, 16)}` : ""; }
function rvItem(r, comRef) {
  const nome = (RV_ASSUNTOS.find(a => a[0] === r.assunto) || [0, r.assunto_nome || "Outro"])[1];
  return `<div class="rv-item${r.resposta ? " respondido" : ""}">` +
    `<div class="rv-cabeca"><b>${esc(nome)}</b>${r.urgente ? ' <span class="rv-urgente">URGENTE</span>' : ""}<span class="suave">${esc(rvHora(r.criado_em))}</span></div>` +
    (comRef && r.ref_nome ? `<div class="suave">${r.tipo === "obra" ? "💼 " : "📍 "}${esc(r.ref_nome)}</div>` : "") +
    `<div>${esc(r.texto)}</div>` +
    (r.esperando ? '<div class="rv-estado">⏳ esperando internet para ir ao gerente</div>'
      : r.resposta ? `<div class="rv-resposta"><b>↩ ${esc(r.respondido_por || "Gerente")}</b> <span class="suave">${esc(rvHora(r.respondido_em))}</span><div>${esc(r.resposta)}</div></div>`
        : `<div class="rv-estado">${r.visto_em ? "👁 o gerente já viu" : "✓ chegou no gerente"}</div>`) + `</div>`;
}

// ─────────────────────────────────────────────── ✉ Mandar um recado
// ref = {tipo: "prospeccao" | "obra" | "geral", prospeccao_codigo, obra_id, ref_nome}
function abrirRecadoGerente(ref, rascunho) {
  ref = ref || {tipo: "geral"};
  const r = rascunho || {};
  const extra = `<div class="rv-form"><div class="rotulo">Assunto</div><div class="chips" id="rv-assunto">` +
    RV_ASSUNTOS.map(([k, t]) => `<span class="chip${r.assunto === k ? " on" : ""}" data-k="${k}" onclick="rvEscolher(this)">${t}</span>`).join("") + `</div>` +
    `<textarea class="campo" id="rv-texto" rows="4" maxlength="600" placeholder="Escreva o recado. Ex.: o cliente pediu uma condição especial de preço">${esc(r.texto || "")}</textarea>` +
    `<label class="rv-urgente-caixa"><input type="checkbox" id="rv-urgente"${r.urgente ? " checked" : ""}> Urgente</label></div>`;
  perguntar("✉ Recado para o gerente", ref.ref_nome ? `Sobre: ${ref.ref_nome}` : "Recado geral, sem obra.", [
    {texto: "✉ Mandar", classe: "principal", acao: () => rvMandar(ref)}, {texto: "Cancelar"}], extra);
  setTimeout(() => { const t = document.getElementById("rv-texto"); if (t) t.focus(); }, 80);
}
function rvEscolher(el) {
  for (const c of el.parentNode.querySelectorAll(".chip")) c.classList.toggle("on", c === el && !c.classList.contains("on"));
}
function rvMandar(ref) {
  const on = document.querySelector("#rv-assunto .chip.on");
  const dados = {assunto: on ? on.dataset.k : "outro", texto: (document.getElementById("rv-texto").value || "").trim(),
    urgente: document.getElementById("rv-urgente").checked};
  if (!dados.texto) { aviso("Escreva o recado.", true); abrirRecadoGerente(ref, dados); return; }
  const o = rvPendentes();
  o.recados.push(Object.assign({codigo: "RV-" + PH.novoCodigo(), tipo: ref.tipo || "geral", obra_id: ref.obra_id || null,
    prospeccao_codigo: ref.prospeccao_codigo || null, ref_nome: ref.ref_nome || null, criado_em: agoraTexto()}, dados));
  rvGuardar("pendentes", o);
  aviso("Recado guardado. Vai para o gerente na próxima sincronização ✓");
  rvAtualizarFicha();
  PH.agendar();
}

// ─────────────────────────────────────────────── 📨 Meus recados
function abrirMeusRecados() {
  const todos = rvTodos();
  rvGuardar("lidas", rvLer("lista", []).filter(r => r.resposta).map(r => r.codigo).slice(-300));
  perguntar("📨 Meus recados ao gerente", todos.length ? "" : "Você ainda não mandou recado ao gerente.", [
    ...(PH.podeRecado() ? [{texto: "✉ Novo recado", classe: "principal", acao: () => abrirRecadoGerente({tipo: "geral"})}] : []),
    {texto: "Fechar"}], todos.length ? `<div class="rv-lista">${todos.slice(0, 40).map(r => rvItem(r, true)).join("")}</div>` : "");
}
function rvBotoesDoMenu() {
  if (!PH.podeRecado()) return [];
  const n = rvNaoLidas();
  return [{texto: "✉ Recado para o gerente", acao: () => abrirRecadoGerente({tipo: "geral"})},
    {texto: `📨 Meus recados${n ? ` (${n} resposta${n === 1 ? "" : "s"} nova${n === 1 ? "" : "s"})` : ""}`, acao: abrirMeusRecados}];
}
// Depois de sincronizar: avisa quando o gerente respondeu.
function rvAvisarRespostas(n) {
  if (!n) return false;
  perguntar("↩ Resposta do gerente", `O gerente respondeu ${n === 1 ? "um recado seu" : `${n} recados seus`}.`, [
    {texto: "📨 Ver", classe: "principal", acao: abrirMeusRecados}, {texto: "Depois"}]);
  return true;
}

// ─────────────────────────────────────────────── Na ficha da prospecção e da obra da carteira
let rvRefFicha = null;
function rvCaixaDaFicha() {
  let caixa = document.getElementById("f-recados-v");
  const props = document.getElementById("f-propostas");
  if (!caixa && props) {
    caixa = document.createElement("div");
    caixa.className = "cartao"; caixa.id = "f-recados-v";
    props.parentNode.insertBefore(caixa, props.nextSibling);
  }
  return caixa;
}
// Chamada de montarPropostasDaFicha (a ficha da prospecção, no app e no computador).
function montarRecadosDaFicha(f) {
  const caixa = rvCaixaDaFicha();
  if (!caixa) return;
  const pode = PH.podeRecado() && PH.podeNaFicha();
  const destes = f ? rvTodos().filter(r => r.tipo === "prospeccao" && r.prospeccao_codigo === f.codigo) : [];
  caixa.hidden = !f || (!pode && !destes.length);
  if (caixa.hidden) { rvRefFicha = null; return; }
  rvRefFicha = {tipo: "prospeccao", prospeccao_codigo: f.codigo, ref_nome: [f.obra, f.construtora].filter(Boolean).join(" · ") || "Obra sem nome"};
  caixa.innerHTML = '<div class="rotulo">✉ Recados ao gerente</div>' + destes.slice(0, 5).map(r => rvItem(r, false)).join("") +
    (pode ? '<button class="botao" onclick="abrirRecadoGerente(rvRefFicha)">✉ Recado para o gerente sobre esta obra</button>' : "");
}
function rvAtualizarFicha() {
  if (typeof ficha !== "undefined" && ficha && document.getElementById("f-recados-v")) montarRecadosDaFicha(ficha);
  if (typeof cartAberta !== "undefined" && cartAberta && document.getElementById("cart-ficha") &&
      document.getElementById("cart-ficha").classList.contains("ver")) abrirObraCarteira(cartAberta);
}
// Bloco da ficha da obra da carteira (carteira.js).
function rvBlocoObraCarteira(o, minha) {
  const destes = rvTodos().filter(r => r.tipo === "obra" && Number(r.obra_id) === Number(o.id));
  const pode = minha && PH.podeRecado();
  if (!pode && !destes.length) return "";
  return '<div class="cartao"><div class="rotulo">✉ Recados ao gerente</div>' + destes.slice(0, 5).map(r => rvItem(r, false)).join("") +
    (pode ? `<button class="botao" onclick="rvRecadoDaObra(${Number(o.id)})">✉ Recado para o gerente sobre esta obra</button>` : "") + "</div>";
}
function rvRecadoDaObra(id) {
  const o = carteiraObras().find(x => x.id === id);
  if (o) abrirRecadoGerente({tipo: "obra", obra_id: o.id, ref_nome: o.cliente && o.cliente !== o.nome ? `${o.nome} · ${o.cliente}` : o.nome});
}

// ─────────────────────────────────────────────── 🗑 Proposta na lixeira (pelo vendedor)
function rvLixeiraProposta(cod) {
  const p = propostas.find(x => x.codigo === cod);
  if (!p) return;
  const extra = `<div class="rv-form"><div class="rotulo">Por que vai para a lixeira?</div><div class="chips" id="rv-motivo">` +
    RV_MOTIVOS.map(([k, t]) => `<span class="chip" data-k="${k}" onclick="rvEscolher(this)">${t}</span>`).join("") + `</div>` +
    `<input class="campo" id="rv-obs" maxlength="200" placeholder="Observação (opcional)" autocomplete="off"></div>`;
  perguntar(`🗑 Jogar a proposta ${p.numero} na lixeira?`,
    p.exportado_em ? "Ela sai da sua lista aqui e no gerente. Fica guardada na lixeira: só o gerente consegue trazer de volta."
      : "Ela ainda não foi para o gerente: sai só deste aparelho.", [
      {texto: "🗑 Jogar na lixeira", classe: "perigo", acao: () => rvConfirmarLixeira(cod)}, {texto: "Cancelar"}], extra);
}
async function rvConfirmarLixeira(cod) {
  const p = propostas.find(x => x.codigo === cod);
  if (!p) return;
  const on = document.querySelector("#rv-motivo .chip.on");
  const item = {codigo: cod, motivo: on ? on.dataset.k : "outro", obs: (document.getElementById("rv-obs").value || "").trim()};
  if (p.exportado_em) {
    const o = rvPendentes();
    if (!o.propostas_lixeira.some(x => x.codigo === cod)) o.propostas_lixeira.push(item);
    rvGuardar("pendentes", o);
  }
  await PH.tirarProposta(cod);
  aviso(`Proposta ${p.numero} na lixeira ✓`);
  if (p.exportado_em) PH.agendar();
}
