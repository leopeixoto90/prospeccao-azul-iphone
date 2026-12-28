/* Desenho da proposta (PDF) do Azul Comercial 360.
 *
 * Os dois modelos do Leonardo (Word "Proposta Argamassa MODELO SIMPLES" e
 * "Proposta Concreto MODELO 1 folha", 01/12/2026), no mesmo desenho que o
 * Comercial Azul já usa (CSS do modelo novo de proposta).
 *
 * O MESMO arquivo roda no celular (gera o PDF) e no programa do gerente (abre
 * a proposta que chegou): sistema/prospeccao_azul/static/proposta_pdf.js é uma
 * cópia igual (o teste test_proposta.py confere).
 *
 * PropostaPDF.html(proposta, {logo}) → HTML completo (A4).
 */
(function (raiz) {
  "use strict";

  const CSS = "@page{size:A4;margin:11mm 12mm 6mm 12mm}"
    + "*{box-sizing:border-box}"
    + "body{font-family:Arial,Helvetica,sans-serif;font-size:8pt;color:#0D2B3C;margin:0;padding:0;background:#fff}"
    + "@media print{body{-webkit-print-color-adjust:exact;print-color-adjust:exact}}"
    + "table{width:100%;border-collapse:collapse}"
    + ".topo{display:flex;align-items:center;gap:6mm;padding-bottom:3mm;border-bottom:2.2pt solid #042233}"
    + ".topo img{height:15mm;width:auto}"
    + ".titulo{flex:1;color:#144966;font-weight:bold;font-size:10.5pt;line-height:1.2;text-transform:uppercase}"
    + ".caixa{text-align:right;margin-left:6mm}"
    + ".caixa .r{font-size:6pt;letter-spacing:1.5pt;color:#6B808C;text-transform:uppercase}"
    + ".caixa .v{font-size:13pt;font-weight:bold;color:#042233;white-space:nowrap}"
    + ".validade{display:flex;align-items:stretch;background:#042233;color:#fff;margin-top:2.5mm;height:8.5mm}"
    + ".validade .r{background:#F3C139;color:#042233;font-weight:bold;font-size:6.5pt;letter-spacing:1.5pt;display:flex;align-items:center;padding:0 5mm}"
    + ".validade .v{font-weight:bold;font-size:12pt;display:flex;align-items:center;padding:0 3mm;flex:1}"
    + ".validade .ate{font-size:7.5pt;display:flex;align-items:center;padding:0 4mm}"
    + ".sec{color:#C06019;font-weight:bold;font-size:6.5pt;letter-spacing:1.5pt;text-transform:uppercase;border-bottom:0.6pt solid #CFE0EA;padding-bottom:0.8mm;margin:3.5mm 0 1.2mm}"
    + ".cliente{display:flex;gap:7mm}.cliente .col{flex:1}"
    + ".linha{display:flex;gap:2mm;border-bottom:0.6pt dashed #9FB2BF;padding:1.2mm 0 0.6mm;min-height:5mm}"
    + ".linha .r{font-size:6pt;letter-spacing:0.6pt;color:#41596A;text-transform:uppercase;white-space:nowrap;padding-top:0.4mm}"
    + ".linha .v{font-size:8pt;font-weight:bold;color:#042233}"
    + ".itens th{background:#144966;color:#fff;font-size:6pt;font-weight:bold;letter-spacing:0.5pt;text-transform:uppercase;padding:1.5mm 1mm;border:0.6pt solid #fff;text-align:center}"
    + ".itens td{border:0.6pt solid #CFE0EA;padding:1.5mm 1.5mm;text-align:center;font-size:8pt}"
    + ".itens td.esq{text-align:left}"
    + ".itens td.tipo{background:#EEF3F6;font-weight:bold;text-align:left}"
    + ".itens td.valor{font-weight:bold;white-space:nowrap}"
    + ".itens td.total-r{background:#042233;color:#fff;font-weight:bold;font-size:6.5pt;letter-spacing:0.8pt;text-transform:uppercase}"
    + ".itens td.total-v{background:#F3C139;color:#042233;font-weight:bold;font-size:9pt;white-space:nowrap}"
    + ".itens td.vazio{border:0}"
    + ".nota{font-size:6.5pt;color:#6B808C;margin-top:1mm}"
    + ".quadro td.sub-r{background:#EEF3F6;font-weight:bold;text-align:right;font-size:7pt;letter-spacing:0.5pt;text-transform:uppercase}"
    + ".quadro td.sub-v{background:#EEF3F6;font-weight:bold;white-space:nowrap}"
    + ".quadro td.opc{color:#6B808C;font-weight:normal}"
    + ".pagamento{border:0.6pt solid #CFE0EA;padding:2mm 2.5mm;min-height:8mm;font-size:8.5pt;font-weight:bold;color:#042233}"
    + ".pagamento div+div{margin-top:1mm}"
    + ".pagamento .q{font-weight:normal;color:#6B808C;font-size:7pt}"
    + ".credito{font-size:6.5pt;color:#6B808C;font-style:italic;margin-top:1mm}"
    + ".obs-item{border-left:2pt solid #C06019;padding:0.6mm 0 0.6mm 2.5mm;margin-bottom:1.2mm;font-size:8pt}"
    + ".obs-item strong{color:#042233}.obs-item .val{color:#C06019;font-weight:bold}"
    + ".obs-livre{font-size:8pt;white-space:pre-line;margin-top:1mm}"
    + ".oferta{background:#EEF3F6;border-left:3pt solid #C06019;padding:2.5mm 3.5mm}"
    + ".oferta .t{font-weight:bold;font-size:9.5pt;color:#042233;margin-bottom:1mm}"
    + ".oferta .x{font-size:7.5pt;color:#41596A;line-height:1.35}"
    + ".chips{display:flex;gap:3mm;margin-top:2mm}"
    + ".chips div{flex:1;background:#fff;text-align:center;font-weight:bold;font-size:6.5pt;letter-spacing:0.8pt;color:#042233;padding:1.5mm 0}"
    + ".lado{display:flex;gap:6mm;align-items:flex-start;margin-top:3.5mm}.lado>div{flex:1}.lado .sec{margin-top:0}"
    + ".cond{display:flex;gap:6mm}.cond>div{flex:1}"
    + ".cond .ct{font-weight:bold;font-size:6pt;letter-spacing:0.5pt;white-space:nowrap;color:#144966;text-decoration:underline;text-transform:uppercase;text-align:center;margin-bottom:1.2mm}"
    + ".adic{display:flex;font-size:7.5pt;line-height:1.5}.adic .d{white-space:nowrap}"
    + ".adic .p{flex:1;border-bottom:1pt dotted #C06019;margin:0 0.5mm 1.2mm}.adic .v{color:#C06019;font-weight:bold}"
    + ".cond ul{margin:0;padding-left:3.5mm;font-size:7.5pt;line-height:1.35}.cond li{margin-bottom:1mm}.cond li::marker{color:#C06019}"
    + ".assinatura{display:flex;gap:8mm;margin-top:6mm;page-break-inside:avoid}"
    + ".assinatura .agr{flex:1;font-size:7.5pt;color:#41596A;line-height:1.4;padding-top:1.5mm}"
    + ".assinatura .quem{flex:1;border-left:2.2pt solid #042233;padding-left:3mm;font-size:7.5pt;color:#41596A}"
    + ".assinatura .cargo{color:#C06019;font-weight:bold;font-size:6pt;letter-spacing:1.5pt;text-transform:uppercase}"
    + ".assinatura .nome{font-weight:bold;font-size:11pt;color:#042233}"
    + ".pg,.pg>tbody>tr>td,.pg>tfoot>tr>td{border:0;padding:0}"
    + ".rodape{position:fixed;left:0;right:0;bottom:0;border-top:1.5pt solid #C06019;background:#042233;color:#fff;text-align:center;font-size:6.5pt;padding:1.6mm 2mm}";

  const RODAPE = "Av. Ivo Lucchi, 40 · Jd. Eldorado · CEP 88133-510 · Palhoça – SC · Telefone: (48) 3344-0091 · www.azulconcretos.com.br";
  const NOTA_ESTABILIZACAO = "Estabilização: prazo máximo de uso da argamassa, contado a partir do carregamento até o acabamento final na obra.";
  const NOTA_CONCRETO = "C = convencional · B = bombeável. Volume estimado: o faturamento considera o volume efetivamente entregue.";

  function vazio(v) { return v === null || v === undefined || String(v).trim() === ""; }
  function esc(v) {
    return vazio(v) ? "" : String(v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }
  /** "1.234,5" · "1.500" (= 1500) · "1234.5" → número (ou null). Igual ao numeros.py do site. */
  function numero(v) {
    if (typeof v === "number") return isFinite(v) ? v : null;
    let t = String(v == null ? "" : v).trim().replace(/\s/g, "").replace(/^R\$/i, "").replace(/(m³|m3)$/i, "");
    if (!t) return null;
    if (t.includes(",")) t = t.replace(/\./g, "").replace(",", ".");
    else if (/^-?\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, "");   // "1.500" = mil e quinhentos
    if (!/^-?(\d+(\.\d+)?|\.\d+)$/.test(t)) return null;
    const n = parseFloat(t);
    return isNaN(n) ? null : n;
  }
  /** Volume de 0,5 em 0,5 m³ (vazio passa). */
  function meioEmMeio(v) { const n = numero(v); return n === null || Math.abs(n * 2 - Math.round(n * 2)) < 1e-9; }
  /** Valor em R$ com no máximo 2 casas (vazio passa). */
  function duasCasas(v) { const n = numero(v); return n === null || Math.abs(n * 100 - Math.round(n * 100)) < 1e-6; }
  function reais(v) {
    const n = numero(v);
    return n === null ? "" : "R$ " + n.toLocaleString("pt-BR", {minimumFractionDigits: 2, maximumFractionDigits: 2});
  }
  function m3(v) {
    const n = numero(v);
    return n === null ? "" : n.toLocaleString("pt-BR", {maximumFractionDigits: 2});
  }
  function dataCurta(iso) {
    const p = String(iso || "").slice(0, 10).split("-");
    return p.length === 3 ? `${p[2]}/${p[1]}/${p[0]}` : "";
  }
  function validaAte(iso, dias) {
    const p = String(iso || "").slice(0, 10).split("-").map(Number);
    if (p.length !== 3 || p.some(isNaN)) return "";
    const d = new Date(Date.UTC(p[0], p[1] - 1, p[2]));
    d.setUTCDate(d.getUTCDate() + (parseInt(dias, 10) || 0));
    return dataCurta(d.toISOString());
  }
  /** Texto de CONFIGURAÇÃO: *assim* sai em negrito. */
  function negrito(t) { return esc(t).split("*").map((p, i) => i % 2 ? `<strong>${p}</strong>` : p).join(""); }
  function linhas(t) { return String(t || "").split("\n").map(x => x.trim()).filter(Boolean); }

  /** "ARGAMASSA PARA REBOCO INTERNO 36 HORAS" → "36 horas". */
  function estabilizacao(traco) {
    const m = /(\d+)\s*(H|HS|HORAS?)\b/i.exec(String(traco || ""));
    return m ? `${m[1]} horas` : "";
  }
  /** Item de concreto que é um contrapiso (vem pela bomba, sem as colunas do concreto). */
  function ehContrapiso(i) { return !!i && !vazio(i.produto) && i.produto !== "concreto"; }

  function itensValidos(p) { return (p.itens || []).filter(i => numero(i.volume) !== null && (p.tipo === "concreto" || !vazio(i.traco))); }
  function total(p) {
    return itensValidos(p).reduce((s, i) => s + (numero(i.volume) || 0) * (numero(i.preco) || 0), 0);
  }
  function volumeTotal(p) { return itensValidos(p).reduce((s, i) => s + (numero(i.volume) || 0), 0); }

  // ── Quadro de valor total (concreto, 16/12/2026, aprovado pelo gerente em 15/12) ──
  // Cada traço = volume × preço; bomba = volume bombeado (ou o da proposta) × preço/m³,
  // mas abaixo do volume mínimo vale a taxa mínima. Total geral = concreto + bombas que somam.
  function linhasBomba(p) { return (p.bombas || []).filter(b => !vazio(b.tipo)); }
  /** {valor, vol, minima} de uma linha de bomba (normal ou taxa específica). */
  function valorBomba(b, volProposta) {
    const vb = numero(b.volume), vol = vb !== null ? vb : (volProposta || 0);
    const preco = numero(b.preco_m3), volMin = numero(b.vol_min), taxa = numero(b.taxa_min);
    if (taxa !== null && (preco === null || (volMin !== null && vol < volMin))) return {valor: taxa, vol, minima: true};
    return {valor: vol * (preco || 0), vol, minima: false};
  }
  function somaNoTotal(b) { return b.soma_total !== false; }
  function quadroLigado(p) { return !!p && p.tipo === "concreto" && !!p.quadro_total; }
  /** {concreto, bomba, geral} da proposta (bomba só conta as linhas que somam). */
  function totais(p) {
    const concreto = total(p), vol = volumeTotal(p);
    const bomba = p.tipo === "concreto" ? linhasBomba(p).filter(somaNoTotal).reduce((s, b) => s + valorBomba(b, vol).valor, 0) : 0;
    return {concreto, bomba, geral: concreto + bomba};
  }
  /** O valor que a proposta mostra nas listas: com o quadro ligado, o total geral. */
  function totalGeral(p) { return quadroLigado(p) ? totais(p).geral : total(p); }
  function descricaoConcreto(i) {
    if (ehContrapiso(i)) return esc(i.produto);
    const partes = ["Concreto" + (vazio(i.fck) ? "" : ` FCK ${esc(i.fck)} MPa`)];
    if (!vazio(i.utilizacao)) partes.push(esc(i.utilizacao));
    if (i.cb === "B") partes.push("bombeável"); else if (i.cb === "C") partes.push("convencional");
    return partes.join(" · ");
  }
  function nomeBomba(b) { return `Bomba ${esc(String(b.tipo).toLowerCase())}` + (vazio(b.obs) ? "" : ` · ${esc(b.obs)}`); }

  function quadroValorTotal(p) {
    if (!quadroLigado(p)) return "";
    const vol = volumeTotal(p), t = totais(p), linhas = linhasBomba(p);
    let corpo = itensValidos(p).map((i, n) => `<tr><td class="esq">Item ${n + 1} · ${descricaoConcreto(i)}</td><td>${m3(i.volume)}</td>`
      + `<td>${reais(i.preco)}</td><td class="valor">${reais((numero(i.volume) || 0) * (numero(i.preco) || 0))}</td></tr>`).join("");
    corpo += `<tr><td colspan="3" class="sub-r">Total do concreto</td><td class="sub-v">${reais(t.concreto) || "R$ 0,00"}</td></tr>`;
    let opcional = false, minima = false;
    for (const b of linhas) {
      const v = valorBomba(b, vol), soma = somaNoTotal(b);
      if (!soma) opcional = true;
      const fechado = v.minima && numero(b.preco_m3) === null;
      if (v.minima && !fechado) minima = true;
      corpo += `<tr><td class="esq">${nomeBomba(b)}</td><td>${fechado && numero(b.volume) === null ? "—" : m3(v.vol)}</td>`
        + `<td>${fechado ? "Valor fechado" : v.minima ? "Taxa mínima" + (vazio(b.vol_min) ? "" : ` (até ${m3(b.vol_min)} m³)`) : reais(b.preco_m3)}</td>`
        + `<td class="valor${soma ? "" : " opc"}">${reais(v.valor) || "R$ 0,00"}${soma ? "" : " *"}</td></tr>`;
    }
    if (linhas.length) corpo += `<tr><td colspan="3" class="sub-r">Total do bombeamento</td><td class="sub-v">${reais(t.bomba) || "R$ 0,00"}</td></tr>`;
    corpo += `<tr><td colspan="3" class="total-r" style="text-align:right">Total geral</td><td class="total-v">${reais(t.geral) || "R$ 0,00"}</td></tr>`;
    const notas = ["Valores estimados pelo volume desta proposta: o faturamento considera o volume efetivamente entregue e bombeado."];
    if (minima) notas.push("Bombeamento abaixo do volume mínimo: cobrada a taxa mínima.");
    if (opcional) notas.push("* Opcional: não somado no total geral.");
    return '<div class="sec">Quadro de valor total</div><table class="itens quadro"><thead><tr><th>Descrição</th>'
      + '<th style="width:12%">Volume (m³)</th><th style="width:17%">Valor / m³</th><th style="width:17%">Valor</th></tr></thead><tbody>'
      + corpo + `</tbody></table><div class="nota">${notas.join(" ")}</div>`;
  }

  function campo(rotulo, valor) {
    return `<div class="linha"><span class="r">${rotulo}:</span><span class="v">${esc(valor)}</span></div>`;
  }

  function tabelaArgamassa(p) {
    const corpo = itensValidos(p).map((i, n) => `<tr><td>${n + 1}</td><td>${m3(i.volume)}</td>`
      + `<td class="esq"><strong>${esc(i.traco)}</strong></td><td>${esc(estabilizacao(i.traco))}</td>`
      + `<td class="esq">${esc(i.obs)}</td><td class="valor">${reais(i.preco)}</td></tr>`).join("")
      || "<tr><td>1</td><td></td><td></td><td></td><td></td><td></td></tr>";
    return '<table class="itens"><thead><tr><th style="width:6%">Item</th><th style="width:10%">Volume<br>(m³)</th>'
      + '<th>Produto</th><th style="width:13%">Estabilização</th><th style="width:16%">Obs.</th>'
      + '<th style="width:16%">Valor unit. / m³</th></tr></thead><tbody>' + corpo + "</tbody></table>"
      + `<div class="nota">${NOTA_ESTABILIZACAO}</div>`;
  }

  function tabelaConcreto(p) {
    const traco = "—";
    const corpo = itensValidos(p).map((i, n) => {
      const cp = ehContrapiso(i);
      const brita = String(i.brita || "");
      const cb = cp ? "B" : (i.cb === "C" || i.cb === "B" ? i.cb : "");
      return `<tr><td>${n + 1}</td><td>${m3(i.volume)}</td><td>${cp ? traco : esc(i.fck)}</td>`
        + `<td>${esc(cp ? i.produto : i.utilizacao)}</td><td>${cb}</td><td>${cp ? traco : esc(i.abatimento)}</td>`
        + `<td>${!cp && brita.includes("0") ? "X" : ""}</td><td>${!cp && brita.includes("1") ? "X" : ""}</td>`
        + `<td>${cp ? traco : esc(i.adicao)}</td><td class="valor">${reais(i.preco)}</td></tr>`;
    }).join("") || "<tr>" + "<td></td>".repeat(10) + "</tr>";
    return '<table class="itens"><thead><tr>'
      + '<th rowspan="2" style="width:6%">Item</th><th rowspan="2" style="width:9%">Volume<br>(m³)</th>'
      + '<th rowspan="2" style="width:8%">FCK<br>(MPa)</th><th rowspan="2">Utilização</th>'
      + '<th rowspan="2" style="width:6%">C / B</th><th rowspan="2" style="width:11%">Abatimento<br>(cm)</th>'
      + '<th colspan="2" style="width:9%">Brita</th><th rowspan="2" style="width:11%">Adição</th>'
      + '<th rowspan="2" style="width:15%">Valor unit. / m³</th></tr><tr><th>0</th><th>1</th></tr>'
      + "</thead><tbody>" + corpo + "</tbody></table>"
      + `<div class="nota">${NOTA_CONCRETO}</div>`;
  }

  function tabelaBombas(p) {
    const linhas = linhasBomba(p), comObs = linhas.some(b => !vazio(b.obs));
    const lin = linhas.map(b => `<tr><td class="tipo">${esc(b.tipo)}</td>`
      + `<td>${m3(b.volume)}</td><td>${reais(b.preco_m3)}</td><td>${m3(b.vol_min)}</td><td>${reais(b.taxa_min)}</td>`
      + (comObs ? `<td class="esq">${esc(b.obs)}</td>` : "") + "</tr>").join("");
    if (!lin) return "";
    return `<div class="sec">Bombeamento</div><table class="itens"><thead><tr><th style="width:${comObs ? 16 : 28}%">Tipo</th>`
      + "<th>Volume (m³)</th><th>Valor / m³</th><th>Volume taxa mínima (m³)</th><th>Taxa mínima</th>"
      + (comObs ? '<th style="width:24%">Observação</th>' : "") + "</tr></thead><tbody>"
      + lin + "</tbody></table>";
  }

  function pagamento(p) {
    const pg = p.pagamento || {};
    const partes = [];
    if (pg.antecipado) partes.push('<div>ANTECIPADO <span class="q">· Pix ou cartão de crédito</span></div>');
    if (!vazio(pg.boleto)) partes.push(`<div>BOLETO ${esc(String(pg.boleto).toUpperCase())} APÓS O FATURAMENTO `
      + '<span class="q">· mediante consulta de crédito</span></div>');
    return '<div class="sec">Forma e prazo de pagamento</div>'
      + `<div class="pagamento">${partes.join("") || "&nbsp;"}</div>`;
  }

  function observacoes(p) {
    const itens = [];
    const t = p.textos || {};
    if (p.tipo === "argamassa" && p.taxa_retorno && !vazio(t.taxa_retorno)) {
      itens.push(`<div class="obs-item"><strong>Taxa de retorno de material:</strong> <span class="val">${esc(t.taxa_retorno)}</span></div>`);
    }
    const livre = vazio(p.obs) ? "" : `<div class="obs-livre">${esc(p.obs)}</div>`;
    if (!itens.length && !livre) return "";
    return '<div class="sec">Observações</div>' + itens.join("") + livre;
  }

  function oferta(p) {
    const t = p.textos || {};
    if (p.tipo === "argamassa") {
      if (vazio(t.quadro_argamassa)) return "";
      return `<div class="oferta"><div class="t">Sua obra também precisa de concreto?</div><div class="x">${esc(t.quadro_argamassa)}</div>`
        + '<div class="chips"><div>CONVENCIONAL</div><div>BOMBEÁVEL</div><div>ESPECIAIS</div></div></div>';
    }
    if (vazio(t.quadro_concreto)) return "";
    return `<div class="oferta"><div class="t">Sua obra também precisa de argamassa?</div><div class="x">${esc(t.quadro_concreto)}</div></div>`;
  }

  function condicoes(p) {
    const t = p.textos || {};
    let adicionais = "";
    for (const l of linhas(t.adicionais)) {
      const [d, ...v] = l.split("|");
      adicionais += `<div class="adic"><span class="d">${negrito(d.trim())}</span><span class="p"></span><span class="v">${negrito(v.join("|").trim())}</span></div>`;
    }
    const lista = nome => "<ul>" + linhas(t[nome]).map(x => `<li>${negrito(x)}</li>`).join("") + "</ul>";
    const colunas = [["Adicionais (concreto e bombeamento)", adicionais], ["Programação e descarga", lista("programacao")],
      ["Taxas", lista("taxas")]].filter(([, c]) => c && c !== "<ul></ul>");
    if (!colunas.length) return "";
    return '<div class="sec">Condições operacionais</div><div class="cond">'
      + colunas.map(([tt, c]) => `<div><div class="ct">${tt}</div>${c}</div>`).join("") + "</div>";
  }

  function assinatura(a) {
    a = a || {};
    return '<div class="assinatura"><div class="agr">Agradecemos a atenção e nos colocamos à disposição para quaisquer'
      + ' esclarecimentos que se fizerem necessários.<br><br>Atenciosamente,</div><div class="quem">'
      + `<div class="cargo">${esc(a.funcao)}</div><div class="nome">${esc(a.nome)}</div>`
      + (vazio(a.telefone) ? "" : `<div>${esc(a.telefone)}</div>`)
      + (vazio(a.email) ? "" : `<div>${esc(a.email)}</div>`) + "</div></div>";
  }

  function html(p, opcoes) {
    opcoes = opcoes || {};
    const argamassa = p.tipo !== "concreto";
    const dest = p.destinatario || {}, obra = p.obra || {};
    const validade = parseInt(p.validade_dias, 10) || 7;
    const logo = opcoes.logo || "proposta/logo.png";
    const topo = `<div class="topo"><img src="${esc(logo)}" alt="AZUL Concreto e Argamassa">`
      + `<div class="titulo">Proposta de fornecimento<br>de ${argamassa ? "argamassa estabilizada" : "concreto usinado"}</div>`
      + `<div class="caixa"><div class="r">Proposta nº</div><div class="v">${esc(p.numero) || "—"}</div></div>`
      + `<div class="caixa"><div class="r">Data</div><div class="v">${dataCurta(p.data)}</div></div></div>`
      + `<div class="validade"><div class="r">VALIDADE</div><div class="v">${validade} dias</div>`
      + `<div class="ate">Válida até: ${validaAte(p.data, validade)}</div></div>`;
    const cliente = '<div class="sec">Cliente e obra</div><div class="cliente"><div class="col">'
      + campo("Cliente", dest.nome) + campo("CNPJ", dest.doc) + campo("A/C", dest.ac) + campo("E-mail", dest.email)
      + campo("Telefone", dest.telefone) + '</div><div class="col">'
      + campo("Obra", obra.nome) + campo("Endereço", obra.endereco) + campo("Bairro", obra.bairro) + campo("Cidade", obra.cidade)
      + "</div></div>";
    let corpo;
    if (argamassa) {
      corpo = '<div class="sec">Argamassa · valores e características</div>' + tabelaArgamassa(p)
        + pagamento(p) + observacoes(p) + `<div style="margin-top:6mm">${oferta(p)}</div>`;
    } else {
      corpo = '<div class="sec">Concreto · valores e características</div>' + tabelaConcreto(p) + tabelaBombas(p)
        + quadroValorTotal(p) + observacoes(p)
        + `<div class="lado"><div>${pagamento(p)}</div><div>${oferta(p)}</div></div>`
        + condicoes(p);
    }
    return '<!DOCTYPE html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1">'
      + `<title>Proposta ${esc(p.numero)}</title><style>${CSS}</style>${opcoes.cabeca || ""}</head><body>`
      + '<table class="pg"><tbody><tr><td>' + topo + cliente + corpo + assinatura(p.assinatura)
      + '</td></tr></tbody><tfoot><tr><td><div style="height:12mm"></div></td></tr></tfoot></table>'
      + `<div class="rodape">${RODAPE}</div></body></html>`;
  }

  raiz.PropostaPDF = {html, total, volumeTotal, totais, totalGeral, valorBomba, quadroLigado, estabilizacao, numero, meioEmMeio, duasCasas, reais, ehContrapiso, validaAte, dataCurta};
})(typeof window !== "undefined" ? window : globalThis);
