// ═══════════════════════════════════════════════ Carteira (etapa 5, 16/12/2026)
// O mesmo arquivo no celular (app) e no computador do vendedor (site, montar.py junta).
// No mapa: obra de carteira = losango laranja (argamassa), azul (concreto) ou meio a meio
// (as duas no mesmo ponto), anel com a cor do vendedor. Liga e desliga no chip "Carteira".
// No celular: aba 💼 Carteira só para consultar (saldo e previsão), 🧭 Ir até a obra e
// 📍 Estou na obra (quando a localização não é exata). Mudar saldo e previsão é no site.
let verCarteira = true, grupoCarteira = null, cartProduto = "concreto", cartEscolhido = false, cartAberta = null;
try { verCarteira = localStorage.getItem("ver_carteira") !== "0"; } catch (e) { /* sem localStorage */ }

function carteiraObras() { return (cartao && cartao.carteira && cartao.carteira.obras) || []; }
function cartM3(n) { return Number(n || 0).toLocaleString("pt-BR", {maximumFractionDigits: 1}) + " m³"; }
function cartRota(o) { return `https://www.google.com/maps/dir/?api=1&destination=${o.latitude},${o.longitude}&travelmode=driving`; }
function cartLugar(o) { return [o.bairro, o.cidade].filter(Boolean).join(" · "); }
function cartNomeProduto(p) { return p === "argamassa" ? "Argamassa" : "Concreto"; }

// Obras no mesmo ponto (~10 m) viram um pin só: argamassa + concreto = meio a meio.
function pinosCarteira() {
  const grupos = new Map();
  carteiraObras().filter(o => o.latitude != null && o.longitude != null).forEach(o => {
    const k = o.latitude.toFixed(4) + "," + o.longitude.toFixed(4);
    if (!grupos.has(k)) grupos.set(k, {lat: o.latitude, lng: o.longitude, cor: o.cor, obras: []});
    grupos.get(k).obras.push(o);
  });
  return [...grupos.values()].map(g => {
    const tem = p => g.obras.some(o => o.produto === p);
    return Object.assign(g, {tipo: tem("argamassa") && tem("concreto") ? "os-dois" : (tem("argamassa") ? "argamassa" : "concreto")});
  });
}
function chipCarteira() {
  const n = carteiraObras().filter(o => o.latitude != null).length;
  return n ? `<span class="chip${verCarteira ? " on" : ""}" onclick="ligarCarteira()"><span class="losango os-dois mini"></span>Carteira (${n})</span>` : "";
}
function ligarCarteira() {
  verCarteira = !verCarteira;
  try { localStorage.setItem("ver_carteira", verCarteira ? "1" : "0"); } catch (e) { /* sem localStorage */ }
  desenharMapa(false);
}
function desenharCarteira(m) {
  if (!m) return;
  if (!grupoCarteira) grupoCarteira = L.layerGroup().addTo(m);
  grupoCarteira.clearLayers();
  if (!verCarteira) return;
  pinosCarteira().forEach(g => {
    L.marker([g.lat, g.lng], {zIndexOffset: 300, icon: L.divIcon({className: "pino",
      html: `<span class="losango ${g.tipo}" style="--anel:${esc(g.cor || "#10233A")}"></span>`,
      iconSize: [20, 20], iconAnchor: [10, 10], popupAnchor: [0, -10]})})
      .bindPopup(() => popupCarteira(g), {maxWidth: 300}).addTo(grupoCarteira);
  });
}
function popupCarteira(g) {
  const dono = g.obras[0].vendedor_codigo && cartao.vendedor && g.obras[0].vendedor_codigo !== cartao.vendedor.codigo;
  let h = `<div class="pop"><div class="titulo">💼 Obra de carteira</div>`;
  if (dono) h += `<div class="dono"><span class="bolinha" style="background:#FFF;--anel:${esc(g.cor)}"></span>Carteira de ${esc(g.obras[0].vendedor)}</div>`;
  g.obras.forEach(o => {
    h += `<div class="cart-pop"><span class="losango ${o.produto} pequeno"></span><b>${esc(o.nome)}</b>` +
      `<div class="suave">${o.cliente !== o.nome ? esc(o.cliente) + " · " : ""}${cartNomeProduto(o.produto)}</div>` +
      `<div class="cart-pop-linha"><span>Saldo: <b>${cartM3(o.saldo)}</b></span>` +
      (document.getElementById("cart-ficha") ? `<button class="botao pequeno" onclick="abrirObraCarteira(${o.id})">Abrir</button>` : "") + `</div></div>`;
  });
  const o = g.obras[0];
  if (typeof distanciaTexto === "function") h += distanciaTexto(o.latitude, o.longitude);
  h += `<div class="acoes"><a href="${cartRota(o)}" target="_blank" rel="noopener">🧭 Ir até a obra</a></div></div>`;
  return h;
}

// ─────────────────────────────── Aba 💼 Carteira (só no celular; gerente vê a de todos)
function montarCarteira() {
  const caixa = document.getElementById("cart-lista");
  if (!caixa) return;
  let obras = carteiraObras();
  // Gerente (18/12/2026): carteira de todos os vendedores, com filtro por vendedor.
  const selVend = document.getElementById("cart-vendedor");
  if (selVend && typeof modoGerente !== "undefined" && modoGerente) {
    const nomes = [...new Set(obras.map(o => o.vendedor).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR"));
    const atual = nomes.includes(selVend.value) ? selVend.value : "";
    selVend.innerHTML = `<option value="">Todos os vendedores (${obras.length} obras)</option>` +
      nomes.map(n => `<option value="${esc(n)}">${esc(n)} (${obras.filter(o => o.vendedor === n).length})</option>`).join("");
    selVend.value = atual;
    if (atual) obras = obras.filter(o => o.vendedor === atual);
  }
  const total = p => obras.filter(o => o.produto === p).reduce((s, o) => s + (o.saldo || 0), 0);
  const conta = p => obras.filter(o => o.produto === p).length;
  // Abre no produto com mais obras (o vendedor de argamassa cai direto na argamassa).
  if (!cartEscolhido && obras.length) cartProduto = conta("argamassa") > conta("concreto") ? "argamassa" : "concreto";
  document.getElementById("cart-produtos").innerHTML = ["concreto", "argamassa"].map(p =>
    `<button class="cart-produto ${p}${cartProduto === p ? " on" : ""}" onclick="cartProduto='${p}'; cartEscolhido=true; montarCarteira()">` +
    `<span class="nome">${p === "concreto" ? "CONCRETO" : "ARGAMASSA"}</span><span class="saldo">${cartM3(total(p))}</span>` +
    `<span class="obras">${conta(p)} ${conta(p) === 1 ? "obra" : "obras"}</span></button>`).join("");
  if (!obras.length) {
    caixa.innerHTML = `<div class="suave" style="text-align:center;padding:24px">Nenhuma obra de carteira ainda.<br>` +
      `As obras de carteira são criadas no site, no computador (aba Carteira). Depois de sincronizar, aparecem aqui.</div>`;
    return;
  }
  const busca = (document.getElementById("cart-busca").value || "").toLowerCase();
  const doProduto = obras.filter(o => o.produto === cartProduto &&
    (!busca || [o.nome, o.cliente, o.bairro, o.cidade, o.vendedor].join(" ").toLowerCase().includes(busca)));
  const porCliente = new Map();
  doProduto.forEach(o => { if (!porCliente.has(o.cliente)) porCliente.set(o.cliente, []); porCliente.get(o.cliente).push(o); });
  const outros = o => cartao.vendedor && o.vendedor_codigo && o.vendedor_codigo !== cartao.vendedor.codigo;
  caixa.innerHTML = porCliente.size ? [...porCliente].map(([cli, lista]) =>
    `<div class="cart-cliente ${cartProduto}"><div class="cart-cli-nome"><span>${esc(cli)}</span>` +
    `<b>${cartM3(lista.reduce((s, o) => s + (o.saldo || 0), 0))}</b></div>` +
    lista.map(o => `<div class="item toque" onclick="abrirObraCarteira(${o.id})"><div class="titulo"><span>${esc(o.nome)}</span>` +
      `<b>${cartM3(o.saldo)}</b></div><div class="suave">${esc(cartLugar(o) || "sem endereço")}` +
      (outros(o) ? ` · ${esc(o.vendedor)}` : "") + `</div>` +
      (o.local_exato ? "" : `<div class="cart-sem-local">📍 ${o.latitude == null ? "sem localização" : "localização aproximada"}</div>`) +
      `</div>`).join("") + `</div>`).join("")
    : `<div class="suave" style="text-align:center;padding:24px">Nada encontrado.</div>`;
}
function abrirObraCarteira(id) {
  const o = carteiraObras().find(x => x.id === id);
  if (!o) return;
  cartAberta = id;
  if (typeof mapa !== "undefined" && mapa) mapa.closePopup();
  const meses = (cartao.carteira && cartao.carteira.meses) || [];
  const minha = !cartao.vendedor || !o.vendedor_codigo || o.vendedor_codigo === cartao.vendedor.codigo;
  document.getElementById("cart-f-titulo").textContent = o.nome;
  document.getElementById("cart-f-corpo").innerHTML =
    `<div class="cartao cart-cabeca ${o.produto}">${o.cliente !== o.nome ? `<div class="suave">Cliente: ${esc(o.cliente)}</div>` : ""}` +
    `<div class="cart-etiqueta ${o.produto}">${cartNomeProduto(o.produto).toUpperCase()}</div>` +
    `<div class="rotulo">Saldo a entregar</div><div class="cart-saldo">${cartM3(o.saldo)}</div>` +
    (minha ? "" : `<div class="suave">Carteira de ${esc(o.vendedor)}</div>`) + `</div>` +
    `<div class="cartao"><div class="rotulo">Previsão (m³)</div><div class="cart-meses">` +
    meses.map(m => `<div><span>${esc(m.curto)}</span><b>${o.previsao && o.previsao[m.mes] ? cartM3(o.previsao[m.mes]).replace(" m³", "") : "–"}</b></div>`).join("") +
    `</div></div>` +
    `<div class="cartao"><div class="rotulo">Endereço</div><div>${esc(o.endereco || "sem endereço")}</div><div class="suave">${esc(cartLugar(o))}</div>` +
    (o.latitude == null ? `<div class="cart-sem-local">📍 A obra ainda não tem localização no mapa.</div>`
      : (o.local_exato ? "" : `<div class="cart-sem-local">📍 Localização aproximada (achada pelo endereço).</div>`)) +
    (typeof distanciaTexto === "function" && o.latitude != null ? distanciaTexto(o.latitude, o.longitude) : "") + `</div>` +
    `<div class="cart-botoes">` +
    (o.latitude != null ? `<a class="botao principal" href="${cartRota(o)}" target="_blank" rel="noopener">🧭 Ir até a obra</a>` +
      `<button class="botao" onclick="verObraCarteiraNoMapa(${o.id})">🗺️ Ver no mapa</button>` : "") +
    (minha ? `<button class="botao ${o.local_exato ? "" : "ok"}" id="cart-estou" onclick="estouNaObra(${o.id})">📍 Estou na obra${o.local_exato ? " (corrigir)" : ""}</button>` +
      `<div class="suave pequeno">${o.local_exato ? "A localização já foi marcada na obra. Se estiver errada, toque de novo estando lá." : "Na obra, toque para gravar a localização certa pelo GPS do celular."}</div>` : "") +
    `</div>` + rvBlocoObraCarteira(o, minha) + `<div class="suave pequeno" style="text-align:center">Só consulta. Saldo e previsão você muda no site, no computador.</div>`;
  document.getElementById("cart-ficha").classList.add("ver");
}
function fecharObraCarteira() { cartAberta = null; document.getElementById("cart-ficha").classList.remove("ver"); }
function verObraCarteiraNoMapa(id) {
  const o = carteiraObras().find(x => x.id === id);
  if (!o || o.latitude == null) return;
  fecharObraCarteira();
  if (!verCarteira) ligarCarteira();
  mostrarAba("mapa");
  setTimeout(() => { if (mapa) mapa.setView([o.latitude, o.longitude], 17); }, 150);
}
// "Estou na obra" da Carteira (28/12/2026): a mesma tela da prospecção (barra até a precisão
// boa, "Usar assim mesmo", confirmar antes de gravar). Sem internet, fica guardada e vai na
// próxima sincronização. Dá para marcar de novo para corrigir.
function estouNaObra(id) {
  if (!conectado()) { aviso("Entre com o seu login para gravar a localização.", true); return; }
  const o = carteiraObras().find(x => x.id === id);
  abrirCorrigir({latitude: o && o.local_exato ? o.latitude : null, longitude: o && o.local_exato ? o.longitude : null,
                 usar: e => gravarLocalCarteira({obra_id: id, latitude: e.lat, longitude: e.lng, precisao: e.precisao})});
}
async function gravarLocalCarteira(local, quieto) {
  try {
    const d = await chamarServidor("carteira/local", local, nuvem.token);
    cartao.carteira = d.carteira;
    await gravarConfig("cartao", cartao);
    montarCarteira();
    if (mapa) desenharMapa(false);
    if (cartAberta === local.obra_id) abrirObraCarteira(local.obra_id);
    if (!quieto) aviso("Localização da obra gravada ✓");
    return true;
  } catch (e) {
    if (!e.semRede) { if (!quieto) aviso(e.message, true); return true; }   // erro do servidor: não adianta guardar
    const fila = ((await lerConfig("carteira_locais")) || []).filter(x => x.obra_id !== local.obra_id).concat([local]);
    await gravarConfig("carteira_locais", fila);
    if (!quieto) aviso("Sem internet: a localização ficou guardada e vai na próxima sincronização ✓");
    return false;
  }
}
// Chamado no fim de cada sincronização que deu certo.
async function enviarLocaisCarteira() {
  const fila = (await lerConfig("carteira_locais")) || [];
  if (!fila.length) return;
  const sobra = [];
  for (const l of fila) if (!(await gravarLocalCarteira(l, true))) sobra.push(l);
  await gravarConfig("carteira_locais", sobra);
  if (sobra.length < fila.length) aviso("Localização da obra da carteira gravada ✓");
}
