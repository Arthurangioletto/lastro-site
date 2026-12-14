#!/usr/bin/env node
/* Agente do PC da Jarvis.
 * Roda no seu computador, pergunta à Jarvis se há algo para fazer e executa SÓ dentro das pastas que você liberar.
 * Ações que mudam algo (salvar, abrir, rodar comando) só chegam aqui depois de você aprovar no app.
 * Node 18+ e nenhuma dependência. Configuração em config.json (mesma pasta). */
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { spawn } = require("node:child_process");

const ARQ_CONFIG = path.join(__dirname, "config.json");
const URL_PADRAO = "https://tzwrfzgtndarwqbssgtv.supabase.co/functions/v1/jarvis";

function pastasPadrao() {
  const h = os.homedir();
  return ["Documents", "Desktop", "Downloads", "OneDrive/Documents", "OneDrive/Desktop"]
    .map((p) => path.join(h, p)).filter((p) => fs.existsSync(p));
}

// Primeira vez: pergunta o código e as pastas no próprio terminal
async function configurar() {
  const rl = require("node:readline/promises").createInterface({ input: process.stdin, output: process.stdout });
  console.log("\n=== Configuração do agente da Jarvis ===\n");
  let token = "";
  while (!/^[a-f0-9]{64}$/i.test(token)) token = (await rl.question("Cole o código do PC (app da Jarvis > aba Você > Conectar o PC): ")).trim();
  const sugeridas = pastasPadrao();
  console.log("\nPastas que a Jarvis poderá ver e usar:\n  " + (sugeridas.join("\n  ") || "(nenhuma encontrada)"));
  const outras = (await rl.question("\nEnter para aceitar, ou digite outras pastas separadas por ; : ")).trim();
  rl.close();
  const pastas = outras ? outras.split(";").map((p) => p.trim()).filter(Boolean) : sugeridas;
  const cfg = { url: URL_PADRAO, token, pastas };
  fs.writeFileSync(ARQ_CONFIG, JSON.stringify(cfg, null, 2));
  console.log("\nPronto. Para mudar depois, edite config.json ou apague-o e rode de novo.\n");
  return cfg;
}

(async () => {
const config = fs.existsSync(ARQ_CONFIG) ? JSON.parse(fs.readFileSync(ARQ_CONFIG, "utf8")) : await configurar();
if (!config.token) { console.error("Falta o código do PC em config.json."); process.exit(1); }
const WIN = process.platform === "win32";
const norm = (p) => (WIN ? p.toLowerCase() : p);
const PASTAS = (config.pastas || []).map((p) => {
  try { return fs.realpathSync(path.resolve(p)); } catch { console.warn("Pasta não existe, ignorando:", p); return null; }
}).filter(Boolean);
if (!PASTAS.length) { console.error("Nenhuma pasta permitida válida em config.json."); process.exit(1); }

const LIMITE_TEXTO = 60000;
const log = (...a) => console.log(new Date().toLocaleTimeString("pt-BR"), ...a);

/* ---------------- segurança de caminhos ---------------- */
function dentroDasPastas(real) {
  const r = norm(real);
  return PASTAS.some((p) => { const b = norm(p); return r === b || r.startsWith(b.endsWith(path.sep) ? b : b + path.sep); });
}
// Resolve links simbólicos (para não escapar da pasta) e confere a permissão
function caminhoSeguro(bruto, { podeNaoExistir = false } = {}) {
  if (!bruto || typeof bruto !== "string") throw new Error("Caminho vazio.");
  const abs = path.resolve(bruto.replace(/^~(?=$|[\\/])/, os.homedir()));
  let real;
  if (fs.existsSync(abs)) real = fs.realpathSync(abs);
  else if (podeNaoExistir) {
    let pai = path.dirname(abs);
    while (!fs.existsSync(pai)) { const acima = path.dirname(pai); if (acima === pai) break; pai = acima; }
    real = path.join(fs.realpathSync(pai), path.relative(pai, abs));
  } else throw new Error("Não encontrei: " + abs);
  if (!dentroDasPastas(real)) throw new Error("Fora das pastas permitidas: " + abs + ". Permitidas: " + PASTAS.join(" ; "));
  return real;
}

/* ---------------- ações ---------------- */
function listar({ caminho }) {
  const p = caminhoSeguro(caminho);
  const itens = fs.readdirSync(p, { withFileTypes: true }).slice(0, 400);
  return itens.map((d) => {
    let info = "";
    try { const s = fs.statSync(path.join(p, d.name)); info = d.isDirectory() ? "" : ` (${(s.size / 1024).toFixed(1)} KB, ${s.mtime.toLocaleDateString("pt-BR")})`; } catch {}
    return (d.isDirectory() ? "📁 " : "📄 ") + d.name + info;
  }).join("\n") || "(pasta vazia)";
}

function buscar({ pasta, termo }) {
  const raiz = caminhoSeguro(pasta);
  const alvo = String(termo || "").toLowerCase();
  if (!alvo) throw new Error("Termo vazio.");
  const achados = []; let vistos = 0;
  const andar = (dir, nivel) => {
    if (nivel > 7 || achados.length >= 100 || vistos > 20000) return;
    let itens; try { itens = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const d of itens) {
      vistos++;
      if (d.name.startsWith(".") || d.name === "node_modules") continue;
      const completo = path.join(dir, d.name);
      if (d.name.toLowerCase().includes(alvo)) achados.push(completo);
      if (d.isDirectory() && !d.isSymbolicLink()) andar(completo, nivel + 1);
    }
  };
  andar(raiz, 0);
  return achados.length ? achados.join("\n") : "Nada encontrado.";
}

function ler({ caminho }) {
  const p = caminhoSeguro(caminho);
  const s = fs.statSync(p);
  if (s.isDirectory()) throw new Error("Isso é uma pasta. Use listar.");
  if (s.size > 5 * 1024 * 1024) throw new Error("Arquivo grande demais (mais de 5 MB).");
  const buf = fs.readFileSync(p);
  if (buf.subarray(0, 8000).includes(0)) return `Arquivo binário (${path.extname(p) || "sem extensão"}, ${(s.size / 1024).toFixed(1)} KB). Só consigo ler arquivos de texto.`;
  const txt = buf.toString("utf8");
  return txt.length > LIMITE_TEXTO ? txt.slice(0, LIMITE_TEXTO) + `\n\n[cortado: o arquivo tem ${txt.length} caracteres]` : txt;
}

function escrever({ caminho, conteudo }) {
  const p = caminhoSeguro(caminho, { podeNaoExistir: true });
  let backup = "";
  if (fs.existsSync(p)) {
    if (fs.statSync(p).isDirectory()) throw new Error("Já existe uma pasta com esse nome.");
    backup = p + ".jarvis-backup-" + new Date().toISOString().replace(/[:.]/g, "-");
    fs.copyFileSync(p, backup);
  }
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, String(conteudo ?? ""), "utf8");
  return "Salvo em " + p + (backup ? `. Cópia da versão anterior: ${backup}` : ".");
}

function abrir({ alvo }) {
  const a = String(alvo || "").trim();
  let destino;
  if (/^https?:\/\//i.test(a)) destino = a;
  else destino = caminhoSeguro(a);
  const [cmd, args] = WIN ? ["explorer.exe", [destino]] : process.platform === "darwin" ? ["open", [destino]] : ["xdg-open", [destino]];
  spawn(cmd, args, { detached: true, stdio: "ignore", windowsHide: false }).unref();
  return "Abri " + destino;
}

// Camada extra: mesmo com aprovação, comandos que apagam ou formatam são bloqueados
const PROIBIDOS = /\b(rm|rmdir|del|erase|rd|format|mkfs|shutdown|Remove-Item|Clear-Content|diskpart|reg\s+delete|Set-ExecutionPolicy|cipher\s+\/w)\b/i;

function executar({ comando, pasta }) {
  const cmd = String(comando || "").trim();
  if (!cmd) throw new Error("Comando vazio.");
  if (PROIBIDOS.test(cmd)) throw new Error("Comando bloqueado pelo agente: a Jarvis não apaga, formata nem desliga nada.");
  const cwd = caminhoSeguro(pasta);
  const [exe, args] = WIN ? ["powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", cmd]] : ["/bin/sh", ["-c", cmd]];
  return new Promise((ok) => {
    const filho = spawn(exe, args, { cwd, windowsHide: true });
    let saida = "";
    const juntar = (d) => { if (saida.length < LIMITE_TEXTO) saida += d.toString(); };
    filho.stdout.on("data", juntar); filho.stderr.on("data", juntar);
    const limite = setTimeout(() => { filho.kill(); saida += "\n[interrompido: passou de 2 minutos]"; }, 120000);
    filho.on("error", (e) => { clearTimeout(limite); ok(`Erro ao iniciar: ${e.message}`); });
    filho.on("close", (codigo) => { clearTimeout(limite); ok(`Código de saída: ${codigo}\n${saida.slice(0, LIMITE_TEXTO) || "(sem saída)"}`); });
  });
}

const ACOES = {
  pc_listar_pasta: listar, pc_buscar_arquivos: buscar, pc_ler_arquivo: ler,
  pc_escrever_arquivo: escrever, pc_abrir: abrir, pc_executar_comando: executar,
};

/* ---------------- conversa com o servidor ---------------- */
async function chamar(rota, corpo) {
  const r = await fetch(config.url + rota, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-agente-token": config.token },
    body: JSON.stringify(corpo),
    signal: AbortSignal.timeout(30000),
  });
  if (r.status === 401) throw new Error("Token recusado. Confira o token em config.json.");
  if (!r.ok) throw new Error("Servidor respondeu " + r.status);
  return r.json();
}

let inicio = true;
async function ciclo() {
  try {
    const { tarefa } = await chamar("/pc/ping", { sistema: `${os.type()} ${os.release()}`, pastas: PASTAS, inicio });
    inicio = false;
    if (tarefa) {
      log("▶", tarefa.acao, JSON.stringify(tarefa.parametros).slice(0, 200));
      let ok = true, saida;
      try {
        const fn = ACOES[tarefa.acao];
        if (!fn) throw new Error("Ação desconhecida: " + tarefa.acao);
        saida = await fn(tarefa.parametros || {});
      } catch (e) { ok = false; saida = e.message; }
      log(ok ? "✔" : "✖", String(saida).split("\n")[0].slice(0, 160));
      await chamar("/pc/resultado", { id: tarefa.id, ok, saida: String(saida) });
      return setTimeout(ciclo, 200);
    }
  } catch (e) {
    log("⚠", e.message);
    return setTimeout(ciclo, 10000);
  }
  setTimeout(ciclo, 2000);
}

log("Agente da Jarvis ligado. Pastas permitidas:\n  " + PASTAS.join("\n  "));
log("Deixe esta janela aberta. Para parar: Ctrl+C.");
ciclo();
})();
