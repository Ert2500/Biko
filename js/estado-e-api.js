/*
     js/estado-e-api.js
     ESTADO GLOBAL DA SPA
*/
const state = {
  activeTab: 'inicial', // aba aberta agora: 'inicial' | 'upload' | 'feed' | 'historico'
  authMode: 'login', // tela do modal de conta: 'login' | 'signup'
  authRole: null, // tipo de conta escolhido no cadastro: 'usuario' | 'biqueiro' | null
  currentUser: null, // dados de quem está logado (ou null)
  token: null, // "crachá" de login enviado em cada chamada protegida da API
  pendingAction: null, // o que fazer assim que o login der certo (ex: abrir o Upload)
};

// Endereço da API. Normalmente a página é servida pelo próprio servidor do
// BIKO — seja em localhost:3000, pelo IP do notebook na rede (192.168.x.x:3000)
// ou por um túnel HTTPS (cloudflared/ngrok) — e aí usamos caminhos relativos
// ("" + "/api/..."), que funcionam em qualquer endereço.
// Quando ela foi aberta pelo Live Server (portas 5500/5501), apontamos
// para http://localhost:3000.
// No GitHub Pages (*.github.io) o site é só estático: os dados vêm do
// servidor que roda no notebook do grupo, pelo link fixo do ngrok
// (ligado com o iniciar-biko.bat).
const ABERTA_PELO_LIVE_SERVER = ['5500', '5501'].includes(window.location.port);
const NO_GITHUB_PAGES = window.location.hostname.endsWith('github.io');
const LINK_FIXO_SERVIDOR = 'https://crewman-sponge-ethics.ngrok-free.dev';
const API_BASE = NO_GITHUB_PAGES ? LINK_FIXO_SERVIDOR
  : (ABERTA_PELO_LIVE_SERVER ? 'http://localhost:3000' : '');

const TAB_MAP = { "Página Inicial": "inicial", "Upload": "upload", "Feed": "feed", "Histórico": "historico" };
const TAB_LABEL = { inicial: "Página Inicial", upload: "Upload", feed: "Feed", historico: "Histórico" };
// TAB_MAP: texto do botão -> nome interno da aba. TAB_LABEL: o caminho inverso.

// Emoji de cada profissão (usado nos cards do Feed e no perfil)
const ICONE_PROFISSAO = {
  'Eletricista': '⚡', 'Pedreiro': '🧱', 'Encanador': '🔧', 'Pintor': '🎨', 'Faxineiro': '🧹',
  'Cuidador': '🤝', 'Tutor de pets': '🐾', 'Ar-condicionado': '❄️', 'Marceneiro': '🪚',
  'Calheiro': '🏠', 'Limpeza de estofados': '🛋️', 'Técnico de informática': '💻',
};

/* ------------------------- FUNÇÕES DE AJUDA ------------------------- */

// SEGURANÇA (XSS): tudo o que vem do usuário (títulos, nomes, mensagens)
// passa por aqui antes de ir para um innerHTML. Sem isso, alguém poderia
// publicar um pedido com o título "<img src=x onerror=...>" e rodar
// JavaScript no navegador de todo biqueiro que abrisse o Feed.
function escaparHtml(valor) {
  return String(valor ?? '')
    .replace(/&/g, '&amp;') // & precisa ser o primeiro (senão estragaria os outros)
    .replace(/</g, '&lt;') // < vira texto, não abre tag
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;') // aspas não fecham atributos
    .replace(/'/g, '&#39;');
}

// Formata número como dinheiro: 150 -> "R$ 150,00"
function formatarReais(valor) {
  return Number(valor).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

// O SQLite guarda datas como "2026-10-19 13:45:00" em UTC (horário de
// Greenwich). Aqui convertemos para "19 de out." no fuso do navegador.
function formatarData(textoSqlite) {
  if (!textoSqlite) return '';
  const data = new Date(textoSqlite.replace(' ', 'T') + 'Z'); // "Z" = a data está em UTC
  if (Number.isNaN(data.getTime())) return ''; // data inválida -> texto vazio
  return data.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' });
}

// localStorage pode falhar (aba anônima, armazenamento bloqueado...).
// Estas funções "engolem" o erro para o app não quebrar por causa disso.
function lerArmazenamento(chave) {
  try { return localStorage.getItem(chave); } catch (_) { return null; }
}
function salvarArmazenamento(chave, valor) {
  try { localStorage.setItem(chave, valor); } catch (_) { /* sem armazenamento: segue sem lembrar o login */ }
}
function removerArmazenamento(chave) {
  try { localStorage.removeItem(chave); } catch (_) { /* nada a fazer */ }
}

/* --------------------------- CLIENTE DA API --------------------------- */

// Erro que carrega também o código HTTP (401, 404...), para quem chamou
// poder decidir o que fazer (ex: 401 = sessão expirou -> pedir login).
class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// Uma única função para TODAS as chamadas à API. Ela:
//  - monta a URL completa (API_BASE + caminho);
//  - envia o token de login no header Authorization, se houver;
//  - transforma o objeto em JSON quando passamos { json: {...} };
//  - lê a resposta e, se der erro, lança um ApiError com a mensagem da API.
async function apiFetch(caminho, opcoes = {}) {
  const headers = { ...(opcoes.headers || {}) }; // copia headers extras, se vierem
  if (state.token) headers.Authorization = `Bearer ${state.token}`; // "crachá" de login
  // No GitHub Pages a API passa pelo ngrok gratuito: este header pula a página de aviso dele
  if (NO_GITHUB_PAGES) headers['ngrok-skip-browser-warning'] = '1';

  let body = opcoes.body; // ex: um FormData (com arquivos)
  if (opcoes.json !== undefined) {
    headers['Content-Type'] = 'application/json'; // avisa que o corpo é JSON
    body = JSON.stringify(opcoes.json); // objeto -> texto JSON
  }
  // Obs.: com FormData NÃO definimos Content-Type — o navegador gera
  // sozinho o "boundary" correto do multipart/form-data.

  let res;
  try {
    res = await fetch(API_BASE + caminho, { method: opcoes.method || 'GET', headers, body });
  } catch (_) {
    // fetch só "estoura" quando nem chegou ao servidor (offline, servidor desligado)
    throw new ApiError(0, NO_GITHUB_PAGES
      ? 'O servidor de dados do BIKO (no notebook do grupo) está desligado agora. As telas funcionam, mas cadastro, login, Feed e propostas precisam dele ligado.'
      : 'Não foi possível falar com o servidor. Ele está ligado? (rode "npm start" na pasta api)');
  }

  let dados = null;
  try { dados = await res.json(); } catch (_) { /* resposta sem JSON: mantém null */ }

  if (!res.ok) {
    throw new ApiError(res.status, (dados && dados.message) || 'Algo deu errado. Tente novamente.');
  }
  return dados;
}

// Monta a URL de uma imagem que veio da API (ex: "/uploads/servicos/abc.jpg")
function urlDaApi(caminho) {
  return caminho ? API_BASE + caminho : '';
}

/* ----------------------- AVISOS NA TELA (4ª entrega) ----------------------- */
// Mostra uma mensagem curta no canto da tela que some sozinha depois de
// alguns segundos ("toast"). Substitui os alert(), que travavam a página
// até a pessoa clicar em OK. tipo: 'ok' (verde) ou 'erro' (vermelho).
// A área tem role="status": leitores de tela também leem o aviso.
function mostrarAviso(texto, tipo = 'ok') {
  let area = document.getElementById('avisos');
  if (!area) {
    area = document.createElement('div');
    area.id = 'avisos';
    area.className = 'avisos';
    area.setAttribute('role', 'status');
    area.setAttribute('aria-live', 'polite');
    document.body.appendChild(area);
  }
  const aviso = document.createElement('div');
  aviso.className = `aviso aviso-${tipo === 'erro' ? 'erro' : 'ok'}`;
  aviso.textContent = texto; // textContent: nunca interpreta HTML
  area.appendChild(aviso);
  setTimeout(() => aviso.classList.add('saindo'), 3800); // começa a sumir...
  setTimeout(() => aviso.remove(), 4300); // ...e sai da página
}

// Estrelas em texto: 4 -> "★★★★☆" (usado no Feed, no perfil e no Histórico)
function estrelasTexto(nota) {
  const n = Math.max(0, Math.min(5, Math.round(Number(nota) || 0)));
  return '★'.repeat(n) + '☆'.repeat(5 - n);
}
