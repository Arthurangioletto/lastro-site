/* Jarvis — app web (celular primeiro). Todo texto vindo do servidor entra por textContent. */
{
const SUPABASE_URL = "https://tzwrfzgtndarwqbssgtv.supabase.co";
const SUPABASE_KEY = "sb_publishable_wFgcsfBy9YGjFaiTojkTIw_lyqxe_D9"; // chave pública (só faz login)
const API = SUPABASE_URL + "/functions/v1/jarvis";

const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: true, autoRefreshToken: true } });
const $ = (id) => document.getElementById(id);
const el = (tag, attrs = {}, ...filhos) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") n.className = v;
    else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
    else n.setAttribute(k, v);
  }
  for (const f of filhos) if (f != null) n.append(f);
  return n;
};
const ehIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const ehAndroid = /Android/.test(navigator.userAgent);
const horaCurta = (iso) => new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

/* ---------------- sessão ---------------- */
let token = null;
async function api(rota, corpo) {
  const r = await fetch(API + rota, {
    method: corpo ? "POST" : "GET",
    headers: { "Authorization": "Bearer " + token, "apikey": SUPABASE_KEY, ...(corpo ? { "Content-Type": "application/json" } : {}) },
    body: corpo ? JSON.stringify(corpo) : undefined,
  });
  const dados = await r.json().catch(() => ({}));
  if (r.status === 401) { mostrarLogin("Sem acesso. Entre com o e-mail do dono."); throw new Error("401"); }
  if (!r.ok) throw new Error(dados.erro || "Erro " + r.status);
  return dados;
}

function mostrarLogin(msg) {
  $("app").hidden = true; $("login").hidden = false;
  $("msgLogin").textContent = msg || "";
  parar();
}
function mostrarApp() {
  $("login").hidden = true; $("app").hidden = false;
  iniciar();
}

sb.auth.onAuthStateChange((_ev, sessao) => {
  token = sessao?.access_token || null;
  if (!token) mostrarLogin();
  else if ($("app").hidden) mostrarApp();
});

$("formLogin").addEventListener("submit", async (e) => {
  e.preventDefault();
  $("msgLogin").textContent = "Entrando…";
  const botao = e.submitter; if (botao) botao.disabled = true;
  const { error } = await sb.auth.signInWithPassword({ email: $("email").value.trim(), password: $("senha").value });
  if (botao) botao.disabled = false;
  $("msgLogin").textContent = error ? "E-mail ou senha incorretos, ou e-mail ainda não confirmado." : "";
});
$("btnCriar").addEventListener("click", async (e) => {
  const botao = e.currentTarget;
  const email = $("email").value.trim(), senha = $("senha").value;
  if (!email || senha.length < 8) { $("msgLogin").textContent = "Preencha e-mail e uma senha de 8+ caracteres."; return; }
  botao.disabled = true; $("msgLogin").textContent = "Criando…";
  try {
    const r = await fetch(SUPABASE_URL + "/functions/v1/jarvis-acesso", {
      method: "POST", headers: { "Content-Type": "application/json", "apikey": SUPABASE_KEY },
      body: JSON.stringify({ email, senha }),
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { botao.disabled = false; $("msgLogin").textContent = d.erro || "Erro ao criar a conta."; return; }
  } catch (_) { botao.disabled = false; $("msgLogin").textContent = "Sem conexão. Tente de novo."; return; }
  botao.textContent = "Conta criada ✓";
  $("msgLogin").textContent = "Conta criada. Entrando…";
  const { error } = await sb.auth.signInWithPassword({ email, password: senha });
  if (error) $("msgLogin").textContent = "Conta criada. Agora toque em Entrar com a mesma senha.";
});
$("verSenha").addEventListener("change", (e) => { $("senha").type = e.currentTarget.checked ? "text" : "password"; });
$("btnSair").addEventListener("click", () => sb.auth.signOut());

/* ---------------- abas ---------------- */
for (const b of document.querySelectorAll("nav button")) {
  b.addEventListener("click", () => abrirAba(b.dataset.aba));
}
function abrirAba(nome) {
  for (const b of document.querySelectorAll("nav button")) b.setAttribute("aria-selected", String(b.dataset.aba === nome));
  for (const s of document.querySelectorAll(".aba")) s.hidden = s.id !== "aba-" + nome;
  $("rodape").hidden = nome !== "conversa";
  if (nome === "evolucao") carregarEvolucao();
  if (nome === "voce") carregarMemorias();
}

/* ---------------- texto das mensagens (negrito e links, sem HTML) ---------------- */
function renderizarTexto(texto) {
  const frag = document.createDocumentFragment();
  const linhas = texto.split("\n");
  linhas.forEach((linha, i) => {
    let l = linha, titulo = false;
    if (/^#{1,4}\s/.test(l)) { l = l.replace(/^#{1,4}\s/, ""); titulo = true; }
    const alvo = titulo ? el("strong") : frag;
    for (const parte of l.split(/(\*\*[^*]+\*\*|https?:\/\/[^\s)<>\]]+)/)) {
      if (!parte) continue;
      if (/^\*\*[^*]+\*\*$/.test(parte)) alvo.append(el("strong", {}, parte.slice(2, -2)));
      else if (/^https:\/\//.test(parte)) alvo.append(el("a", { href: parte, target: "_blank", rel: "noopener noreferrer" }, parte));
      else alvo.append(document.createTextNode(parte));
    }
    if (titulo) frag.append(alvo);
    if (i < linhas.length - 1) frag.append("\n");
  });
  return frag;
}

/* ---------------- conversa ---------------- */
let ultimoId = 0, esperando = false, esperandoDesde = 0, timer = null, ultimoEstado = null;
const vistos = new Set();

function bolhaMensagem(m) {
  const bolha = el("div", { class: "msg " + m.papel + (m.origem === "evolucao" ? " evolucao" : "") });
  bolha.append(renderizarTexto(m.conteudo));
  bolha.append(el("div", { class: "hora" }, horaCurta(m.criado_em) + (m.origem === "evolucao" ? " · revisão de evolução" : "")));
  if (m.papel === "assistant") {
    const nota = Array.isArray(m.feedback) ? m.feedback[0]?.nota : m.feedback?.nota;
    const notas = el("div", { class: "notas" });
    const criar = (valor, rotulo, aria) => el("button", {
      "aria-label": aria, "aria-pressed": String(nota === valor),
      onclick: async (ev) => {
        let comentario = null;
        if (valor === -1) comentario = await pedirTexto("O que ficou ruim? (ajuda a Jarvis a melhorar)");
        try {
          await api("/feedback", { mensagem_id: m.id, nota: valor, comentario });
          for (const b of notas.children) b.setAttribute("aria-pressed", "false");
          ev.currentTarget.setAttribute("aria-pressed", "true");
        } catch (_) { /* sem rede */ }
      },
    }, rotulo);
    notas.append(criar(1, "👍", "Boa resposta"), criar(-1, "👎", "Resposta ruim"));
    bolha.append(notas);
  }
  return bolha;
}

function pedirTexto(pergunta) {
  return new Promise((ok) => {
    const caixa = el("div", { class: "cartao" }, el("b", {}, pergunta));
    const campo = el("textarea", { rows: "2", style: "width:100%;margin-top:8px;border-radius:10px;background:var(--bg);border:1px solid var(--line);padding:8px" });
    const fim = (v) => { caixa.remove(); ok(v); };
    caixa.append(campo, el("div", { class: "acoes" },
      el("button", { class: "pri", onclick: () => fim(campo.value.trim() || null) }, "Enviar"),
      el("button", { onclick: () => fim(null) }, "Pular")));
    $("cartoes").prepend(caixa); campo.focus();
  });
}

function rolarParaFim() { const a = $("aba-conversa"); a.scrollTop = a.scrollHeight; }

function aplicarMensagens(lista) {
  const area = $("lista");
  $("vazio")?.remove();
  let novaDaJarvis = false;
  for (const m of lista) {
    if (vistos.has(m.id)) continue;
    vistos.add(m.id);
    area.append(bolhaMensagem(m));
    ultimoId = Math.max(ultimoId, m.id);
    if (m.papel === "assistant") novaDaJarvis = true;
  }
  if (novaDaJarvis) esperando = false;
  if (!area.children.length) {
    area.append(el("div", { class: "vazio", id: "vazio" }, el("strong", {}, "Oi, Arthur."), "Me conte sobre você ou peça qualquer coisa: uma pesquisa, um plano, um alarme, algo no seu PC."));
  }
  $("digitando")?.remove();
  if (esperando) area.append(el("div", { class: "digitando", id: "digitando" }, "Jarvis está pensando"));
  if (lista.length) rolarParaFim();
}

/* ---------------- cartões: aprovações do PC e ações no celular ---------------- */
const ROTULO_ACAO = { alarme: "⏰ Alarme", evento: "📅 Agenda", lembrete: "🔔 Lembrete", ligar: "📞 Ligar", whatsapp: "💬 WhatsApp", sms: "✉️ SMS", email: "📧 E-mail", rota: "🗺️ Rota", abrir: "🔗 Abrir" };
const soNumeros = (t) => String(t || "").replace(/\D/g, "");
function linkDireto(a) {
  const texto = a.notas || "";
  switch (a.tipo) {
    case "ligar": return { href: "tel:+" + soNumeros(a.destino), rotulo: "Ligar agora" };
    case "whatsapp": return { href: "https://wa.me/" + soNumeros(a.destino) + "?text=" + encodeURIComponent(texto), rotulo: "Abrir no WhatsApp" };
    case "sms": return { href: "sms:+" + soNumeros(a.destino) + (ehIOS ? "&" : "?") + "body=" + encodeURIComponent(texto), rotulo: "Abrir SMS" };
    case "email": {
      const [assunto, ...resto] = texto.split("\n");
      return { href: "mailto:" + encodeURIComponent(a.destino || "") + "?subject=" + encodeURIComponent(assunto) + "&body=" + encodeURIComponent(resto.join("\n").trim()), rotulo: "Abrir e-mail" };
    }
    case "rota": return { href: ehIOS ? "https://maps.apple.com/?daddr=" + encodeURIComponent(a.destino || "") : "https://www.google.com/maps/dir/?api=1&destination=" + encodeURIComponent(a.destino || ""), rotulo: "Abrir rota" };
    case "abrir": return /^https:\/\//i.test(a.destino || "") ? { href: a.destino, rotulo: "Abrir" } : null;
    default: return null;
  }
}

function dataICS(iso) { return new Date(iso).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, ""); }
function textoICS(s) { return String(s || "").replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n"); }

function baixarICS(a) {
  const fim = a.fim || new Date(new Date(a.inicio).getTime() + (a.tipo === "evento" ? 3600e3 : 900e3)).toISOString();
  const ics = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Jarvis//PT-BR", "BEGIN:VEVENT",
    "UID:jarvis-" + a.id + "@jarvis", "DTSTAMP:" + dataICS(new Date().toISOString()),
    "DTSTART:" + dataICS(a.inicio), "DTEND:" + dataICS(fim),
    "SUMMARY:" + textoICS(a.titulo), "DESCRIPTION:" + textoICS(a.notas),
    "BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:" + textoICS(a.titulo), "TRIGGER:PT0M", "END:VALARM",
    "END:VEVENT", "END:VCALENDAR"].join("\r\n");
  const url = URL.createObjectURL(new Blob([ics], { type: "text/calendar" }));
  const link = el("a", { href: url, download: "jarvis-" + a.id + ".ics" });
  document.body.append(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

function linkGoogleAgenda(a) {
  const fim = a.fim || new Date(new Date(a.inicio).getTime() + 3600e3).toISOString();
  const p = new URLSearchParams({ action: "TEMPLATE", text: a.titulo, dates: dataICS(a.inicio) + "/" + dataICS(fim), details: a.notas || "" });
  return "https://calendar.google.com/calendar/render?" + p.toString();
}

function linkAtalhoIOS(a) {
  const dados = JSON.stringify({ tipo: a.tipo, titulo: a.titulo, inicio: a.inicio, fim: a.fim, notas: a.notas });
  return "shortcuts://run-shortcut?name=Jarvis&input=text&text=" + encodeURIComponent(dados);
}

function linkAlarmeAndroid(a) {
  const d = new Date(a.inicio);
  return "intent:#Intent;action=android.intent.action.SET_ALARM;i.android.intent.extra.alarm.HOUR=" + d.getHours() +
    ";i.android.intent.extra.alarm.MINUTES=" + d.getMinutes() + ";S.android.intent.extra.alarm.MESSAGE=" + encodeURIComponent(a.titulo) + ";end";
}

function cartaoCelular(a) {
  const feito = async () => { try { await api("/acao-feita", { id: a.id }); atualizar(); } catch (_) {} };
  const botoes = [];
  const direto = linkDireto(a);
  if (direto || !a.inicio) {
    if (direto) botoes.push(el("a", { class: "btn pri", href: direto.href, target: /^https/.test(direto.href) ? "_blank" : "_self", rel: "noopener noreferrer" }, direto.rotulo));
    botoes.push(el("button", { class: "perigo", onclick: feito }, "Feito"));
    return el("div", { class: "cartao cel" }, el("b", {}, ROTULO_ACAO[a.tipo] + (a.destino ? " · " + a.destino : "")), a.titulo,
      a.notas ? el("div", { style: "color:var(--mute);font-size:14px;white-space:pre-wrap" }, a.notas) : null,
      el("div", { class: "acoes" }, ...botoes));
  }
  if (ehIOS) botoes.push(el("a", { class: "btn pri", href: linkAtalhoIOS(a) }, "Adicionar no iPhone"));
  if (ehAndroid && a.tipo === "alarme") botoes.push(el("a", { class: "btn pri", href: linkAlarmeAndroid(a) }, "Criar alarme"));
  if (a.tipo !== "alarme" || !ehIOS) {
    if (!ehIOS) botoes.push(el("a", { class: ehAndroid && a.tipo === "alarme" ? "btn" : "btn pri", href: linkGoogleAgenda(a), target: "_blank", rel: "noopener noreferrer" }, "Google Agenda"));
    botoes.push(el("button", { onclick: () => baixarICS(a) }, "Agenda do celular (.ics)"));
  }
  botoes.push(el("button", { class: "perigo", onclick: feito }, "Feito"));
  return el("div", { class: "cartao cel" },
    el("b", {}, ROTULO_ACAO[a.tipo] + " · " + horaCurta(a.inicio)),
    a.titulo, a.notas ? el("div", { style: "color:var(--mute);font-size:14px" }, a.notas) : null,
    el("div", { class: "acoes" }, ...botoes));
}

function cartaoTarefa(t) {
  const corpo = [el("b", {}, t.status === "aguardando_aprovacao" ? "A Jarvis quer fazer no seu PC" : "Fazendo no PC…"), t.resumo];
  if (t.acao === "pc_escrever_arquivo" && t.parametros?.conteudo) corpo.push(el("pre", {}, String(t.parametros.conteudo).slice(0, 3000)));
  if (t.acao === "pc_executar_comando") corpo.push(el("pre", {}, String(t.parametros?.comando ?? "")));
  if (t.status === "aguardando_aprovacao") {
    const decidir = async (sim) => { try { await api("/aprovar", { id: t.id, aprovar: sim }); esperando = true; esperandoDesde = Date.now(); atualizar(); } catch (_) {} };
    corpo.push(el("div", { class: "acoes" },
      el("button", { class: "pri", onclick: () => decidir(true) }, "Aprovar"),
      el("button", { class: "perigo", onclick: () => decidir(false) }, "Recusar")));
  }
  return el("div", { class: "cartao" }, ...corpo);
}

function aplicarCartoes(estado) {
  const chave = JSON.stringify([estado.tarefas.map((t) => t.id + t.status), estado.acoes.map((a) => a.id)]);
  if (chave === aplicarCartoes.ultima) return;
  aplicarCartoes.ultima = chave;
  const area = $("cartoes");
  for (const c of [...area.children]) if (!c.querySelector("textarea") && c.id !== "avisoChave") c.remove();
  for (const t of estado.tarefas) area.append(cartaoTarefa(t));
  for (const a of estado.acoes) area.append(cartaoCelular(a));
}

/* ---------------- atualização periódica ---------------- */
async function atualizar() {
  clearTimeout(timer);
  try {
    const estado = await api("/estado?desde=" + ultimoId);
    ultimoEstado = estado;
    const pc = $("pcStatus");
    pc.classList.toggle("on", estado.pc.online);
    pc.querySelector("span").textContent = estado.pc.online ? "PC online" : "PC offline";
    const nProp = estado.propostas.length;
    $("badgeEvo").hidden = !nProp; $("badgeEvo").textContent = nProp;
    if (esperando && Date.now() - esperandoDesde > 180000) esperando = false;
    const trabalhando = estado.retomando || estado.tarefas.some((t) => t.status !== "aguardando_aprovacao");
    if (trabalhando) esperando = true;
    aplicarCartoes(estado);
    aplicarMensagens(estado.mensagens);
    $("erroEnvio").textContent = "";
  } catch (e) {
    if (e.message !== "401") $("erroEnvio").textContent = "Sem conexão. Tentando de novo…";
  }
  if (!token) return;
  const ativo = esperando || ultimoEstado?.tarefas?.length;
  timer = setTimeout(atualizar, document.hidden ? 60000 : ativo ? 2500 : 12000);
}
function iniciar() { ultimoId = 0; vistos.clear(); $("lista").replaceChildren(); aplicarCartoes.ultima = null; atualizar(); verificarChave(); }
function parar() { clearTimeout(timer); }
document.addEventListener("visibilitychange", () => { if (!document.hidden && token) atualizar(); });

/* ---------------- enviar ---------------- */
const caixa = $("texto");
caixa.addEventListener("input", () => { caixa.style.height = "auto"; caixa.style.height = Math.min(caixa.scrollHeight, 140) + "px"; });
caixa.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey && !("ontouchstart" in window)) { e.preventDefault(); $("formMsg").requestSubmit(); }
});
$("formMsg").addEventListener("submit", async (e) => {
  e.preventDefault();
  const texto = caixa.value.trim();
  if (!texto) return;
  caixa.value = ""; caixa.style.height = "auto";
  try {
    const r = await api("/mensagem", { texto });
    aplicarMensagens([{ id: r.id, papel: "user", conteudo: texto, criado_em: new Date().toISOString(), origem: "chat" }]);
    esperando = true; esperandoDesde = Date.now();
    aplicarMensagens([]);
    atualizar();
  } catch (err) {
    caixa.value = texto;
    $("erroEnvio").textContent = err.message === "401" ? "" : err.message;
  }
});

/* ---------------- voz ---------------- */
const Reconhecimento = window.SpeechRecognition || window.webkitSpeechRecognition;
if (Reconhecimento) {
  const mic = $("btnMic"); mic.hidden = false;
  let rec = null;
  mic.addEventListener("click", () => {
    if (rec) { rec.stop(); return; }
    rec = new Reconhecimento();
    rec.lang = "pt-BR"; rec.interimResults = true; rec.continuous = false;
    const base = caixa.value ? caixa.value + " " : "";
    rec.onresult = (ev) => {
      let t = ""; for (const r of ev.results) t += r[0].transcript;
      caixa.value = base + t; caixa.dispatchEvent(new Event("input"));
    };
    rec.onend = () => { mic.classList.remove("ouvindo"); rec = null; };
    rec.onerror = () => { mic.classList.remove("ouvindo"); rec = null; };
    mic.classList.add("ouvindo");
    try { rec.start(); } catch (_) { mic.classList.remove("ouvindo"); rec = null; }
  });
}

/* ---------------- evolução ---------------- */
async function carregarEvolucao() {
  try {
    const [estado, manual] = await Promise.all([api("/estado?desde=" + ultimoId), api("/manual")]);
    const area = $("propostas"); area.replaceChildren();
    if (estado.propostas.length) {
      area.append(el("h3", {}, "Proposta de melhoria"));
      for (const p of estado.propostas) {
        const decidir = async (sim) => { await api("/melhoria", { id: p.id, aprovar: sim }); carregarEvolucao(); atualizar(); };
        area.append(el("div", { class: "cartao" },
          el("b", {}, "Por que mudar"), p.motivo,
          el("pre", {}, p.conteudo),
          el("div", { class: "acoes" },
            el("button", { class: "pri", onclick: () => decidir(true) }, "Aprovar nova versão"),
            el("button", { class: "perigo", onclick: () => decidir(false) }, "Recusar"))));
      }
    }
    $("manualAtivo").textContent = manual.ativo.conteudo;
    const v = $("versoes"); v.replaceChildren();
    const antigas = manual.historico.filter((x) => x.status === "antiga");
    if (!antigas.length) v.append(el("p", {}, "Nenhuma ainda."));
    for (const x of antigas) {
      v.append(el("div", { class: "versao" }, el("span", {}, "#" + x.id + " · " + horaCurta(x.criado_em) + " · " + x.motivo),
        el("button", { onclick: async () => { await api("/manual/voltar", { id: x.id }); carregarEvolucao(); } }, "Voltar para esta")));
    }
    if (manual.historico.length) {
      v.append(el("div", { class: "versao" }, el("span", {}, "Versão inicial"),
        el("button", { onclick: async () => { await api("/manual/voltar", { id: 0 }); carregarEvolucao(); } }, "Voltar para a inicial")));
    }
  } catch (_) { /* sem rede */ }
}
$("btnEvoluir").addEventListener("click", async (e) => {
  e.currentTarget.disabled = true;
  e.currentTarget.textContent = "Revisando… o relatório chega na conversa";
  try { await api("/evoluir", {}); } catch (_) {}
  esperando = true; esperandoDesde = Date.now();
});

/* ---------------- memórias ---------------- */
async function carregarMemorias() {
  try {
    const { memorias } = await api("/memorias");
    const area = $("memorias"); area.replaceChildren();
    if (!memorias.length) { area.append(el("p", {}, "Ainda nada. Converse com ela e conte sobre você.")); return; }
    const grupos = {};
    for (const m of memorias) (grupos[m.categoria] ||= []).push(m);
    for (const [cat, itens] of Object.entries(grupos)) {
      area.append(el("div", { class: "cat" }, cat));
      for (const m of itens) {
        area.append(el("div", { class: "mem" }, el("span", {}, m.conteudo),
          el("button", { class: "perigo", onclick: async (ev) => { await api("/memorias/apagar", { id: m.id }); ev.currentTarget.closest(".mem").remove(); } }, "Apagar")));
      }
    }
  } catch (_) {}
}

/* ---------------- chave do Claude ---------------- */
async function verificarChave() {
  try {
    const { chave_ok } = await api("/config");
    $("statusChave").textContent = chave_ok ? "✅ Chave configurada. Para trocar, cole uma nova." : "⚠️ Ainda sem chave: a Jarvis não consegue responder.";
    $("avisoChave")?.remove();
    if (!chave_ok) {
      $("cartoes").prepend(el("div", { class: "cartao", id: "avisoChave" },
        el("b", {}, "Falta um passo"), "Cole sua chave do Claude para a Jarvis começar a responder.",
        el("div", { class: "acoes" }, el("button", { class: "pri", onclick: () => abrirAba("voce") }, "Colar chave agora"))));
    }
  } catch (_) {}
}
$("formChave").addEventListener("submit", async (e) => {
  e.preventDefault();
  const chave = $("chave").value.trim();
  if (!chave) return;
  $("msgChave").textContent = "Testando a chave…";
  try {
    await api("/config/chave", { chave });
    $("chave").value = ""; $("msgChave").textContent = "Pronto! Chave guardada. Volte para a Conversa e diga oi.";
    verificarChave();
  } catch (err) { $("msgChave").textContent = err.message; }
});

/* ---------------- conectar o PC ---------------- */
$("btnTokenPC").addEventListener("click", async () => {
  try {
    const { token: t } = await api("/token-pc");
    $("tokenPC").textContent = t || "Código ainda não disponível."; $("tokenPC").hidden = false; $("btnCopiarToken").hidden = !t;
  } catch (_) {}
});
$("btnCopiarToken").addEventListener("click", async (e) => {
  try { await navigator.clipboard.writeText($("tokenPC").textContent); e.currentTarget.textContent = "Copiado"; } catch (_) {}
});

/* ---------------- instalar como app ---------------- */
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
}
