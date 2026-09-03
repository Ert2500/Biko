/* ============================================================
     ESTADO GLOBAL DA SPA (equivalente ao Home.jsx original)
  ============================================================ */
const state = { activeTab: 'inicial', authMode: 'login', authRole: null, biqueiros: null, currentUser: null, token: null, pendingAction: null };
const API_BASE = 'http://localhost:3000';

const TAB_MAP = { "Página Inicial": "inicial", "Upload": "upload", "Feed": "feed", "Histórico": "historico" };
const TAB_LABEL = { inicial: "Página Inicial", upload: "Upload", feed: "Feed", historico: "Histórico" };

/* ------------------------------ HEADER ------------------------------ */
const desktopBtns = document.querySelectorAll('#desktop-nav .tab-btn');
const mobileBtns = document.querySelectorAll('#mobile-nav .mobile-tab-btn');
const mobileNav = document.getElementById('mobile-nav');
const btnMenu = document.getElementById('btn-menu');
const iconMenu = document.getElementById('icon-menu');
const iconClose = document.getElementById('icon-close');
let menuOpen = false;

function setMenuOpen(open) {
  menuOpen = open;
  mobileNav.classList.toggle('open', open);
  iconMenu.style.display = open ? 'none' : 'block';
  iconClose.style.display = open ? 'block' : 'none';
}

const viewInicial = document.getElementById('view-inicial');
const viewWorkspace = document.getElementById('view-workspace');

function selectTab(tab) {
  state.activeTab = tab;
  const label = TAB_LABEL[tab];
  desktopBtns.forEach((b) => b.classList.toggle('active', b.dataset.tab === label));

  if (tab === 'inicial') {
    viewInicial.style.display = 'block';
    viewWorkspace.style.display = 'none';
    window.scrollTo({ top: 0, behavior: 'smooth' });
  } else {
    viewInicial.style.display = 'none';
    viewWorkspace.style.display = 'block';
    renderWorkspacePanel(tab);
    viewWorkspace.scrollIntoView({ behavior: 'smooth' });
  }
  setMenuOpen(false);
}

desktopBtns.forEach((btn) => btn.addEventListener('click', () => handleTabClick(btn.dataset.tab)));
mobileBtns.forEach((btn) => btn.addEventListener('click', () => handleTabClick(btn.dataset.tab)));
document.getElementById('logo-btn').addEventListener('click', () => selectTab('inicial'));
btnMenu.addEventListener('click', () => setMenuOpen(!menuOpen));
document.getElementById('btn-entrar').addEventListener('click', () => {
  if (state.currentUser) {
    if (confirm(`Sair da conta de ${state.currentUser.name}?`)) logout();
  } else {
    openAuthModal('login');
  }
});

// "Upload" é a única aba bloqueada: exige login antes de deixar entrar.
// As outras (Início, Feed, Histórico) continuam livres pra qualquer um ver.
function handleTabClick(label) {
  const tab = TAB_MAP[label];
  if (tab === 'upload') {
    requireAuthOrPrompt(() => selectTab('upload'));
  } else {
    selectTab(tab);
  }
}

/* ------------------------------- HERO -------------------------------- */
document.getElementById('btn-publicar').addEventListener('click', () => {
  requireAuthOrPrompt(() => selectTab('upload'));
});

/* --------------------------- HOW IT WORKS ----------------------------- */
(function observeSteps() {
  const cards = document.querySelectorAll('.step-card');
  const observer = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) { entry.target.classList.add('in-view'); observer.unobserve(entry.target); }
    });
  }, { threshold: 0.15 });
  cards.forEach((c) => observer.observe(c));
})();

/* ----------------------------- TESTIMONIALS --------------------------- */
(function renderTestimonials() {
  const avaliacoes = [
    { nome: "Letícia Alves", papel: "Contratou um eletricista", texto: "Publiquei o serviço de noite e na manhã seguinte já tinha três orçamentos. Não podia ser mais fácil!" },
    { nome: "Roberto Damas", papel: "Contratou um pedreiro", texto: "Gostei de ver as avaliações e o portfólio antes de fechar. O biqueiro foi pontual e o acabamento ficou perfeito." },
    { nome: "Camila Freitas", papel: "Contratou um encanador", texto: "Resolveu um vazamento em menos de duas horas depois do upload. A BIKO virou meu app de confiança." },
  ];
  const starSvg = `<svg viewBox="0 0 24 24" stroke="none"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>`;
  const grid = document.getElementById('testimonials-grid');
  avaliacoes.forEach((a, i) => {
    const fig = document.createElement('figure');
    fig.className = 'testimonial-card';
    fig.style.transitionDelay = (i * 100) + 'ms';
    fig.innerHTML = `<div class="stars">${starSvg.repeat(5)}</div><blockquote class="testimonial-quote">"${a.texto}"</blockquote><figcaption class="testimonial-author"><strong>${a.nome}</strong><small>${a.papel}</small></figcaption>`;
    grid.appendChild(fig);
  });
  const observer = new IntersectionObserver((entries) => {
    entries.forEach((entry) => { if (entry.isIntersecting) { entry.target.classList.add('in-view'); observer.unobserve(entry.target); } });
  }, { threshold: 0.15 });
  document.querySelectorAll('.testimonial-card').forEach((c) => observer.observe(c));
})();

/* ------------------------------ WORKSPACE ------------------------------ */
function renderWorkspacePanel(tab) {
  document.querySelectorAll('[data-panel]').forEach((p) => p.classList.toggle('active', p.dataset.panel === tab));
  if (tab === 'feed' && state.biqueiros === null) loadFeed();
}

/* Upload panel */
const uploadForm = document.getElementById('upload-form');
const fotoInput = document.getElementById('foto');
const addPhotoLabel = document.getElementById('add-photo-label');
fotoInput.addEventListener('change', () => { addPhotoLabel.textContent = fotoInput.files[0] ? fotoInput.files[0].name : 'Adicionar foto'; });
function showUploadView(name) {
  document.querySelectorAll('[data-panel="upload"] [data-view]').forEach((v) => v.classList.toggle('active', v.dataset.view === name));
}
showUploadView('form');
const uploadErrorBox = document.getElementById('upload-error');

/* ------------------------------------------------------------------
   Estado -> Cidade em cascata, usando a API pública e gratuita do IBGE.
   Não precisa de chave de API nem instalar nada — é só fetch mesmo.
   Docs: https://servicodados.ibge.gov.br/api/docs/localidades
------------------------------------------------------------------ */
const IBGE_BASE = 'https://servicodados.ibge.gov.br/api/v1/localidades';
const estadoSelect = document.getElementById('estado');
const cidadeSelect = document.getElementById('cidade');

async function carregarEstados() {
  try {
    const res = await fetch(`${IBGE_BASE}/estados?orderBy=nome`);
    const estados = await res.json(); // [{ id, sigla, nome, regiao: {...} }, ...]
    estados.forEach((uf) => {
      const opt = document.createElement('option');
      opt.value = uf.sigla;
      opt.textContent = uf.nome;
      estadoSelect.appendChild(opt);
    });
  } catch (err) {
    // Sem internet ou API do IBGE fora do ar — não trava o resto do formulário.
    const opt = document.createElement('option');
    opt.textContent = 'Não foi possível carregar os estados';
    opt.disabled = true;
    estadoSelect.appendChild(opt);
  }
}

async function carregarCidades(uf) {
  cidadeSelect.disabled = true;
  cidadeSelect.innerHTML = '<option value="">Carregando cidades...</option>';
  try {
    const res = await fetch(`${IBGE_BASE}/estados/${uf}/municipios`);
    const cidades = await res.json(); // [{ id, nome, ... }, ...]
    cidadeSelect.innerHTML = '<option value="">Cidade</option>';
    cidades.forEach((cidade) => {
      const opt = document.createElement('option');
      opt.value = cidade.nome;
      opt.textContent = cidade.nome;
      cidadeSelect.appendChild(opt);
    });
    cidadeSelect.disabled = false;
  } catch (err) {
    cidadeSelect.innerHTML = '<option value="">Não foi possível carregar as cidades</option>';
  }
}

estadoSelect.addEventListener('change', () => {
  if (estadoSelect.value) {
    carregarCidades(estadoSelect.value);
  } else {
    cidadeSelect.innerHTML = '<option value="">Cidade</option>';
    cidadeSelect.disabled = true;
  }
});

carregarEstados();
const btnPublicarServico = document.getElementById('btn-publicar-servico');
const btnPublicarLabel = document.getElementById('btn-publicar-label');

function showUploadError(message) {
  uploadErrorBox.textContent = message;
  uploadErrorBox.style.display = 'block';
}
function hideUploadError() {
  uploadErrorBox.style.display = 'none';
}

uploadForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  hideUploadError();
  btnPublicarServico.disabled = true;
  btnPublicarLabel.innerHTML = '<span class="spinner"></span> Publicando...';

  try {
    // O backend agora exige um token válido nessa rota (requireAuth no
    // server.js). Mandamos o token guardado no login/cadastro no header
    // Authorization — sem ele (ou se ele expirar), o servidor devolve 401
    // antes mesmo de tentar salvar o serviço.
    const res = await fetch(`${API_BASE}/api/services`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${state.token}` },
      body: new FormData(uploadForm),
    });

    if (res.status === 401) {
      // Sessão caiu (ex: servidor reiniciou) — manda de volta pro login
      // e, assim que logar de novo, tenta publicar automaticamente.
      logout();
      requireAuthOrPrompt(() => selectTab('upload'));
      throw new Error('Sua sessão expirou. Faça login novamente para publicar.');
    }

    if (!res.ok) {
      let detail = '';
      try { detail = (await res.json()).message; } catch (_) { /* mantém padrão */ }
      throw new Error(detail || 'Não foi possível publicar o serviço. Tente novamente.');
    }

    showUploadView('success');
  } catch (err) {
    showUploadError(err.message || 'Não foi possível publicar o serviço. Tente novamente.');
  } finally {
    btnPublicarServico.disabled = false;
    btnPublicarLabel.textContent = 'Publicar';
  }
});
document.getElementById('btn-outro').addEventListener('click', () => {
  uploadForm.reset();
  addPhotoLabel.textContent = 'Adicionar foto';
  cidadeSelect.innerHTML = '<option value="">Cidade</option>';
  cidadeSelect.disabled = true;
  showUploadView('form');
});

/* Feed panel */
const tones = ['#E7A17A', '#E4B17D', '#E06F72'];
async function fetchBiqueiros() {
  // Troque pela chamada real: const res = await fetch('/api/biqueiros'); return res.json();
  await new Promise((r) => setTimeout(r, 600));
  return [
    { id: 1, nome: "Carlos Mendes", profissao: "Eletricista", anos_experiencia: 12, icone: "⚡", portfolio: [], foto: null, avaliacoes: [{ nota: 4.7 }] },
    { id: 2, nome: "João Vitor", profissao: "Pedreiro", anos_experiencia: 8, icone: "🧱", portfolio: [], foto: null, avaliacoes: [{ nota: 5.0 }] },
    { id: 3, nome: "Marcos Rocha", profissao: "Encanador", anos_experiencia: 15, icone: "🔧", portfolio: [], foto: null, avaliacoes: [{ nota: 4.5 }] },
  ];
}
function mediaAvaliacao(b) {
  if (!b.avaliacoes || !b.avaliacoes.length) return 0;
  return b.avaliacoes.reduce((s, a) => s + (a.nota || 0), 0) / b.avaliacoes.length;
}
function renderBiqueiroCard(b, i) {
  const media = mediaAvaliacao(b);
  const km = (1 + i * 0.9).toFixed(1).replace(".", ",");
  const tone = tones[i % tones.length];
  const mediaHtml = (b.portfolio && b.portfolio[0])
    ? `<img src="${b.portfolio[0]}" alt="Trabalho de ${b.nome}" onerror="this.parentElement.innerHTML='<div class=\\'card-media-fallback\\' style=\\'background:${tone}\\'>${b.icone || '🛠'}</div>'" />`
    : `<div class="card-media-fallback" style="background:${tone}">${b.icone || "🛠"}</div>`;
  const article = document.createElement("article");
  article.className = "biqueiro-card";
  article.innerHTML = `
      <div class="card-media">${mediaHtml}</div>
      <div class="card-body">
        <div class="card-meta">
          <span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"></path><circle cx="12" cy="10" r="3"></circle></svg>${km} km</span>
          <span><svg class="star" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>${media.toFixed(1)}</span>
        </div>
        <h3 class="card-name">${b.nome}</h3>
        <p class="card-role">${b.profissao} · ${b.anos_experiencia} anos</p>
        <button class="btn-perfil" data-id="${b.id}">Ver perfil</button>
      </div>`;
  return article;
}
async function loadFeed() {
  const loadingWrap = document.getElementById('loading-wrap');
  const cardsGrid = document.getElementById('cards-grid');
  try {
    const biqueiros = await fetchBiqueiros();
    state.biqueiros = biqueiros;
    loadingWrap.style.display = 'none';
    cardsGrid.style.display = 'grid';
    biqueiros.forEach((b, i) => cardsGrid.appendChild(renderBiqueiroCard(b, i)));
    cardsGrid.addEventListener('click', (e) => {
      const btn = e.target.closest('.btn-perfil');
      if (!btn) return;
      const biqueiro = biqueiros.find((b) => String(b.id) === btn.dataset.id);
      openBiqueiroProfile(biqueiro);
    });
  } catch (err) {
    loadingWrap.style.display = 'none';
    cardsGrid.style.display = 'grid';
    cardsGrid.innerHTML = '<p style="color:rgba(88,93,93,0.6);">Não foi possível carregar os biqueiros agora.</p>';
  }
}

/* History panel */
(function renderHistory() {
  const history = [
    { title: "Troca de tomada", date: "28 ago", status: "Concluído", done: true },
    { title: "Pintura da sala", date: "Hoje, 14h", status: "Agendado", done: false },
  ];
  const iconDone = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21.801 10A10 10 0 1 1 17 3.335"></path><path d="m9 11 3 3L22 4"></path></svg>`;
  const iconPending = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16.5 14"></polyline></svg>`;
  const list = document.getElementById('history-list');
  history.forEach((item) => {
    const row = document.createElement('div');
    row.className = 'history-item';
    row.innerHTML = `<span class="history-icon ${item.done ? 'done' : 'pending'}">${item.done ? iconDone : iconPending}</span><div class="history-info"><h3>${item.title}</h3><p>${item.date}</p></div><span class="history-status">${item.status}</span>`;
    list.appendChild(row);
  });
})();

/* ------------------------------ AUTH MODAL ----------------------------- */
const authOverlay = document.getElementById('auth-overlay');
const authModal = document.getElementById('auth-modal');
const modeTabs = document.getElementById('mode-tabs');
const authContents = document.querySelectorAll('#auth-modal [data-content]');
const authTabs = document.querySelectorAll('.mode-tab');
const authErrorBox = document.getElementById('auth-error');
const btnEntrar = document.getElementById('btn-entrar');

function showAuthError(message) { authErrorBox.textContent = message; authErrorBox.style.display = 'block'; }
function hideAuthError() { authErrorBox.style.display = 'none'; }

function renderAuth() {
  modeTabs.style.display = state.authRole ? 'none' : 'inline-flex';
  authTabs.forEach((t) => t.classList.toggle('active', t.dataset.mode === state.authMode));
  const key = state.authMode === 'login' ? 'login' : (state.authRole ? 'signup-form' : 'signup-choice');
  authContents.forEach((c) => c.classList.toggle('active', c.dataset.content === key));
  if (state.authMode === 'signup' && state.authRole) {
    document.getElementById('signup-heading').textContent = `Cadastro de ${state.authRole === 'usuario' ? 'usuário' : 'biqueiro'}`;
  }
}
function switchAuthMode(next) { state.authMode = next; state.authRole = null; hideAuthError(); renderAuth(); }
function openAuthModal(initialMode) { switchAuthMode(initialMode || 'login'); authOverlay.classList.add('open'); }
function closeAuthModal() { authOverlay.classList.remove('open'); }

// ------------------------------------------------------------------
// "Bloqueio": se a ação exige login e o usuário não está logado, guarda
// o que ele queria fazer (afterLoginAction) e abre o modal em vez de
// deixar passar. Assim que o login/cadastro der certo, a gente executa
// essa ação pendente automaticamente — a pessoa nem perde o clique.
// ------------------------------------------------------------------
function requireAuthOrPrompt(afterLoginAction) {
  if (state.currentUser) {
    afterLoginAction();
  } else {
    state.pendingAction = afterLoginAction;
    openAuthModal('login');
  }
}

function setSession(token, user) {
  state.token = token;
  state.currentUser = user;
  localStorage.setItem('biko_token', token);
  updateHeaderAuthUI();
}

function logout() {
  state.token = null;
  state.currentUser = null;
  localStorage.removeItem('biko_token');
  updateHeaderAuthUI();
  if (state.activeTab === 'upload') selectTab('inicial'); // não deixa "logado só na aparência"
}

function updateHeaderAuthUI() {
  btnEntrar.textContent = state.currentUser ? state.currentUser.name.split(' ')[0] : 'Entrar';
}

// Ao carregar a página, checa se já existe um token salvo (de uma sessão
// anterior) e, se ainda for válido no servidor, restaura o login sozinho.
async function checkSession() {
  const token = localStorage.getItem('biko_token');
  if (!token) return;
  try {
    const res = await fetch(`${API_BASE}/api/auth/me`, { headers: { Authorization: `Bearer ${token}` } });
    if (res.ok) {
      const data = await res.json();
      state.token = token;
      state.currentUser = data.user;
      updateHeaderAuthUI();
    } else {
      localStorage.removeItem('biko_token');
    }
  } catch (err) {
    // Servidor offline no momento — não desloga, só não confirma agora.
  }
}

authTabs.forEach((t) => t.addEventListener('click', () => switchAuthMode(t.dataset.mode)));
authOverlay.addEventListener('mousedown', (e) => { if (e.target === authOverlay) closeAuthModal(); });
authModal.addEventListener('mousedown', (e) => e.stopPropagation());
document.getElementById('auth-close').addEventListener('click', closeAuthModal);
document.getElementById('btn-switch-to-signup').addEventListener('click', () => switchAuthMode('signup'));
document.getElementById('btn-back-to-login').addEventListener('click', () => switchAuthMode('login'));
document.querySelectorAll('.choice-btn').forEach((btn) => btn.addEventListener('click', () => { state.authRole = btn.dataset.role; renderAuth(); }));

// Mostra o nome do arquivo escolhido no campo "Adicionar foto do documento"
const docPhotoInput = document.querySelector('input[name="foto_documento"]');
const docPhotoLabel = document.querySelector('[data-doc-photo-label]');
if (docPhotoInput) {
  docPhotoInput.addEventListener('change', () => {
    const file = docPhotoInput.files[0];
    docPhotoLabel.textContent = file ? file.name : 'Adicionar foto do documento';
    docPhotoInput.closest('.doc-photo-field').classList.toggle('has-file', Boolean(file));
  });
}

document.querySelectorAll('#auth-modal [data-auth-form]').forEach((form) => {
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    hideAuthError();
    const kind = form.dataset.authForm; // "login" | "signup"
    const submitBtn = form.querySelector('.btn-submit');
    const originalLabel = submitBtn.textContent;
    submitBtn.disabled = true;
    submitBtn.textContent = kind === 'login' ? 'Entrando...' : 'Criando conta...';

    try {
      let res, body;
      if (kind === 'login') {
        const email = form.querySelector('[name="email"]').value;
        const password = form.querySelector('[name="password"]').value;
        res = await fetch(`${API_BASE}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, password }),
        });
      } else {
        // FormData em vez de JSON: agora o cadastro carrega um arquivo
        // (a foto do documento), então precisa ser multipart/form-data.
        // Não definimos o header Content-Type manualmente — o navegador
        // gera o "boundary" correto sozinho quando o body é um FormData.
        const fd = new FormData(form);
        fd.append('role', state.authRole);
        res = await fetch(`${API_BASE}/api/auth/register`, {
          method: 'POST',
          body: fd,
        });
      }

      body = await res.json();
      if (!res.ok) throw new Error(body.message || 'Não foi possível completar a ação.');

      setSession(body.token, body.user);
      if (kind === 'signup') alert(`Conta criada com sucesso! Bem-vindo à BIKO, ${body.user.name.split(' ')[0]}.`);
      form.reset();
      if (docPhotoLabel) {
        docPhotoLabel.textContent = 'Adicionar foto do documento';
        docPhotoInput.closest('.doc-photo-field').classList.remove('has-file');
      }
      closeAuthModal();

      // Se o login foi provocado por uma tentativa de abrir o Upload,
      // essa é a hora de finalmente deixar a pessoa entrar lá.
      if (state.pendingAction) {
        const action = state.pendingAction;
        state.pendingAction = null;
        action();
      }
    } catch (err) {
      showAuthError(err.message || 'Não foi possível completar a ação. Tente novamente.');
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = originalLabel;
    }
  });
});

/* --------------------------- BIQUEIRO PROFILE --------------------------- */
const profileOverlay = document.getElementById('profile-overlay');
const profileModal = document.getElementById('profile-modal');
const starSvgSmall = `<svg viewBox="0 0 24 24" stroke="none" style="width:13px;height:13px;fill:#E4B17D;"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>`;

function openBiqueiroProfile(b) {
  if (!b) return;
  const media = mediaAvaliacao(b);
  document.getElementById('profile-avatar').textContent = b.icone || '🛠';
  document.getElementById('profile-name').textContent = b.nome || '';
  document.getElementById('profile-profissao').textContent = b.profissao || '';
  document.getElementById('profile-experiencia').textContent = `${b.anos_experiencia || 0} anos de experiência`;
  document.getElementById('profile-media').textContent = media.toFixed(1);

  const bioEl = document.getElementById('profile-bio');
  if (b.bio) { bioEl.textContent = b.bio; bioEl.style.display = 'block'; } else bioEl.style.display = 'none';

  const skillsBlock = document.getElementById('skills-block');
  if (b.habilidades && b.habilidades.length) {
    document.getElementById('skills-list').innerHTML = b.habilidades.map((h) => `<span class="skill-chip">${h}</span>`).join('');
    skillsBlock.style.display = 'block';
  } else skillsBlock.style.display = 'none';

  const portfolioBlock = document.getElementById('portfolio-block');
  if (b.portfolio && b.portfolio.length) {
    document.getElementById('portfolio-grid').innerHTML = b.portfolio.map((url) => `<img src="${url}" alt="Trabalho do biqueiro" />`).join('');
    portfolioBlock.style.display = 'block';
  } else portfolioBlock.style.display = 'none';

  const reviewsBlock = document.getElementById('reviews-block');
  if (b.avaliacoes && b.avaliacoes.length) {
    document.getElementById('reviews-list').innerHTML = b.avaliacoes.map((a) => `<div class="review-item"><div class="review-top"><strong>${a.cliente || 'Cliente'}</strong><span class="review-score">${a.nota ?? ''} ${starSvgSmall}</span></div><p class="review-comment">${a.comentario || ''}</p></div>`).join('');
    reviewsBlock.style.display = 'block';
  } else reviewsBlock.style.display = 'none';

  profileOverlay.classList.add('open');
}
function closeBiqueiroProfile() { profileOverlay.classList.remove('open'); }
profileOverlay.addEventListener('mousedown', (e) => { if (e.target === profileOverlay) closeBiqueiroProfile(); });
profileModal.addEventListener('mousedown', (e) => e.stopPropagation());
document.getElementById('profile-close').addEventListener('click', closeBiqueiroProfile);

/* --------------------------------- INIT --------------------------------- */
selectTab('inicial');
checkSession();
