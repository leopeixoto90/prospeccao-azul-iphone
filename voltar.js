// ═══════════════════════════════════════════════ Não perder trabalho (parte 3, 28/12/2026)
// 1) Botão Voltar do Android: fecha o que está aberto (perguntando antes, se tem coisa digitada),
//    em vez de fechar o app. Sem nada aberto, só minimiza: o que estava em ➕ Lançar continua lá.
// 2) "Sair sem salvar?": ficha, proposta e recado perguntam antes de jogar fora o que mudou.

// Retrato da tela: o objeto em edição + o que está nos campos. Mudou = diferente de quando abriu.
const RETRATOS = {};
function retratoTela(id, obj) {
  const el = document.getElementById(id);
  if (!el) return "";
  const campos = Array.from(el.querySelectorAll("input, select, textarea")).filter(i => i.type !== "file")
    .map(i => (i.type === "checkbox" || i.type === "radio") ? i.checked : i.value);
  return JSON.stringify([obj == null ? null : obj, campos]);
}
// Guarda depois que a tela terminou de montar (os campos são preenchidos logo após abrir).
function guardarRetrato(id, obterObj) {
  RETRATOS[id] = null;
  setTimeout(() => { RETRATOS[id] = retratoTela(id, obterObj()); }, 0);
}
function mudouTela(id, obj) { return RETRATOS[id] != null && RETRATOS[id] !== retratoTela(id, obj); }
function esquecerRetrato(id) { RETRATOS[id] = null; }
// Fecha direto se nada mudou; senão pergunta.
function sairSemSalvar(id, obj, fechar, texto) {
  if (!mudouTela(id, obj)) { esquecerRetrato(id); fechar(); return; }
  perguntar("Sair sem salvar?", texto || "O que você mudou aqui vai ser perdido.", [
    {texto: "Continuar editando", classe: "principal"},
    {texto: "Sair sem salvar", classe: "perigo", acao: () => { esquecerRetrato(id); fechar(); }}]);
}

// Janela de pergunta com texto digitado (ex.: recado ao gerente): tocar fora ou Voltar não fecha.
function janelaComTexto() {
  return Array.from(document.querySelectorAll("#janela textarea, #janela input[type=text]")).some(i => i.value.trim());
}
function tocouForaDaJanela(el) {
  if (janelaComTexto()) { aviso("Use os botões da janela (o que você escreveu não se perde)."); return; }
  fecharJanela(el);
}

// Do que fica por cima para o que fica por baixo.
const PILHA_VOLTAR = [
  ["janela", () => { if (!janelaComTexto()) fecharJanela("janela"); }],
  ["previa", () => fecharTela("previa")],
  ["corrigir", () => fecharCorrigir()],
  ["proposta", () => fecharProposta()],
  ["ficha", () => fecharFicha()],
  ["g-ficha", () => fecharFichaGerente()],
  ["cart-ficha", () => fecharObraCarteira()],
  ["exportar", () => fecharTela("exportar")],
  ["tela-login", () => fecharTela("tela-login")],
  ["lista-prox", () => fecharListaProx()],
  ["painel-prox", () => sairProximo()],
];
function voltar() {
  for (const [id, fechar] of PILHA_VOLTAR) {
    const el = document.getElementById(id);
    if (el && el.classList.contains("ver")) { fechar(); return true; }
  }
  return false;
}
(function () {
  // Precisa do plugin App (APK 0.23 em diante). No APK antigo e no iPhone, nada muda.
  const A = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.App;
  if (!A || !A.addListener) return;
  A.addListener("backButton", () => { if (!voltar()) A.minimizeApp(); });
})();
