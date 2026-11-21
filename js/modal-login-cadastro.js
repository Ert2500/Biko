/* ============================================================
     js/modal-login-cadastro.js
     AUTH MODAL: abrir/fechar a janela, alternar entre Login,
     escolha de tipo de conta e Cadastro, enviar para a API e
     guardar a sessão (token) no navegador.
     HTML: componentes/modal-login-cadastro.html
     API: POST /api/auth/login, POST /api/auth/register,
          POST /api/auth/logout, GET /api/auth/me
  ============================================================ */
const authOverlay = document.getElementById('auth-overlay');
const authModal = document.getElementById('auth-modal');
const modeTabs = document.getElementById('mode-tabs');
const authContents = document.querySelectorAll('#auth-modal [data-content]'); // as 3 telas internas
const authTabs = document.querySelectorAll('.mode-tab'); // abas "Login" / "Cadastre-se"
const authErrorBox = document.getElementById('auth-error');
const btnEntrar = document.getElementById('btn-entrar');
const biqueiroFields = document.getElementById('biqueiro-fields'); // profissão + anos (só biqueiro)
// 4ª entrega: estado e cidade no cadastro (cascata do js/localidades.js)
const localCadastro = ligarSeletoresLocal(document.getElementById('cad-estado'), document.getElementById('cad-cidade'), { textoCidade: 'Sua cidade' });

function showAuthError(message) { authErrorBox.textContent = message; authErrorBox.hidden = false; }
function hideAuthError() { authErrorBox.hidden = true; }

// Desenha o modal de acordo com o estado (authMode + authRole)
function renderAuth() {
  // As abas Login/Cadastre-se somem depois que o tipo de conta foi escolhido
  modeTabs.style.display = state.authRole ? 'none' : 'inline-flex';
  authTabs.forEach((t) => t.classList.toggle('active', t.dataset.mode === state.authMode));
  // Qual tela mostrar: login, escolha do tipo, ou formulário de cadastro
  const key = state.authMode === 'login' ? 'login' : (state.authRole ? 'signup-form' : 'signup-choice');
  authContents.forEach((c) => c.classList.toggle('active', c.dataset.content === key));
  if (state.authMode === 'signup' && state.authRole) {
    document.getElementById('signup-heading').textContent = `Cadastro de ${state.authRole === 'usuario' ? 'usuário' : 'biqueiro'}`;
  }

  // NOVO: campos de profissão/experiência só para biqueiro (e só aí são obrigatórios)
  const ehBiqueiro = state.authRole === 'biqueiro';
  biqueiroFields.hidden = !ehBiqueiro;
  biqueiroFields.querySelectorAll('select, input').forEach((campo) => { campo.required = ehBiqueiro; });
  // Dica do campo de cidade muda conforme o tipo de conta
  document.getElementById('cad-local-dica').textContent = ehBiqueiro
    ? 'Cidade onde você atende: os clientes mais perto verão você primeiro.'
    : 'Usamos sua cidade para mostrar os biqueiros mais perto de você.';
}
function switchAuthMode(next) { state.authMode = next; state.authRole = null; hideAuthError(); renderAuth(); }

function openAuthModal(initialMode) {
  switchAuthMode(initialMode || 'login');
  authOverlay.classList.add('open');
  document.body.classList.add('modal-open'); // trava a rolagem da página por trás
  // Coloca o cursor no primeiro campo (bom para quem usa teclado)
  const primeiroCampo = authModal.querySelector('[data-content].active input');
  if (primeiroCampo) primeiroCampo.focus();
}
function closeAuthModal() {
  authOverlay.classList.remove('open');
  document.body.classList.remove('modal-open');
  // Fechou sem logar? Esquece a ação pendente (senão ela rodaria num login futuro qualquer)
  state.pendingAction = null;
}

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
    openAuthModal('login');
    state.pendingAction = afterLoginAction; // depois do openAuthModal, que não mexe nela
  }
}

// Guarda a sessão: na memória (state) e no navegador (localStorage), para
// continuar logado mesmo recarregando a página
function setSession(token, user) {
  state.token = token;
  state.currentUser = user;
  salvarArmazenamento('biko_token', token);
  updateHeaderAuthUI();
}

// Limpa a sessão SÓ no navegador (usado quando a API responde 401 = token vencido)
function encerrarSessaoLocal() {
  state.token = null;
  state.currentUser = null;
  removerArmazenamento('biko_token');
  updateHeaderAuthUI();
}

// Sair da conta (clique do usuário): avisa a API para invalidar o token
function logout() {
  if (state.token) {
    // Não esperamos a resposta (sem await): mesmo se o servidor estiver
    // fora do ar, a pessoa sai da conta no navegador.
    apiFetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
  }
  encerrarSessaoLocal();
  mostrarAviso('Você saiu da sua conta.');
  if (state.activeTab === 'upload') selectTab('inicial'); // não deixa "logado só na aparência"
  else atualizarPainelAtivo(); // Feed volta pra visão de visitante; Histórico mostra o convite
}

// Botão do header: "Entrar" ou o primeiro nome de quem está logado
function updateHeaderAuthUI() {
  btnEntrar.textContent = state.currentUser ? state.currentUser.name.split(' ')[0] : 'Entrar';
  // 4ª entrega: com login, o botão abre a janela "Minha conta" (antes ele saía da conta direto)
  btnEntrar.title = state.currentUser ? 'Abrir minha conta' : '';
  btnEntrar.setAttribute('aria-label', state.currentUser ? `Minha conta (${state.currentUser.name})` : 'Entrar');
}

// Ao carregar a página, checa se já existe um token salvo (de uma sessão
// anterior) e, se ainda for válido no servidor, restaura o login sozinho.
async function checkSession() {
  const token = lerArmazenamento('biko_token');
  if (!token) return;
  state.token = token; // o apiFetch usa state.token para montar o header
  try {
    const data = await apiFetch('/api/auth/me');
    state.currentUser = data.user;
    updateHeaderAuthUI();
    atualizarPainelAtivo(); // se a pessoa já abriu Feed/Histórico, mostra a versão logada
  } catch (err) {
    if (err.status === 401) {
      encerrarSessaoLocal(); // token vencido ou inválido: esquece ele
    } else {
      // Servidor offline no momento — não desloga, só não confirma agora.
      // (o token fica guardado para a próxima vez que a página abrir)
      state.token = null;
    }
  }
}

authTabs.forEach((t) => t.addEventListener('click', () => switchAuthMode(t.dataset.mode)));
// Clicar no fundo escuro (fora da janela) fecha o modal.
// mousedown em vez de click: evita fechar quando a pessoa seleciona um
// texto dentro do campo e solta o mouse fora da janela.
authOverlay.addEventListener('mousedown', (e) => { if (e.target === authOverlay) closeAuthModal(); });
authModal.addEventListener('mousedown', (e) => e.stopPropagation());
document.getElementById('auth-close').addEventListener('click', closeAuthModal);
document.getElementById('btn-switch-to-signup').addEventListener('click', () => switchAuthMode('signup'));
document.getElementById('btn-back-to-login').addEventListener('click', () => switchAuthMode('login'));
document.querySelectorAll('.choice-btn').forEach((btn) => btn.addEventListener('click', () => {
  state.authRole = btn.dataset.role; // 'usuario' ou 'biqueiro'
  renderAuth();
  const primeiroCampo = authModal.querySelector('[data-content="signup-form"] input');
  if (primeiroCampo) primeiroCampo.focus();
}));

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

// NOVO: formata o CPF enquanto digita: 12345678909 -> 123.456.789-09
const cpfInput = document.querySelector('input[name="documento"]');
cpfInput.addEventListener('input', () => {
  const d = cpfInput.value.replace(/\D/g, '').slice(0, 11); // só números, no máximo 11
  cpfInput.value = d
    .replace(/(\d{3})(\d)/, '$1.$2') // 123.4...
    .replace(/(\d{3})\.(\d{3})(\d)/, '$1.$2.$3') // 123.456.7...
    .replace(/(\d{3})\.(\d{3})\.(\d{3})(\d{1,2})/, '$1.$2.$3-$4'); // 123.456.789-09
});

document.querySelectorAll('#auth-modal [data-auth-form]').forEach((form) => {
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    hideAuthError();
    const kind = form.dataset.authForm; // "login" | "signup"
    const submitBtn = form.querySelector('.btn-submit');
    const originalLabel = submitBtn.textContent;

    // Checagem do tamanho da foto do documento antes de enviar
    if (kind === 'signup' && docPhotoInput.files[0] && docPhotoInput.files[0].size > 5 * 1024 * 1024) {
      showAuthError('A foto do documento pode ter no máximo 5 MB.');
      return;
    }

    submitBtn.disabled = true;
    submitBtn.textContent = kind === 'login' ? 'Entrando...' : 'Criando conta...';

    try {
      let body;
      if (kind === 'login') {
        const email = form.querySelector('[name="email"]').value;
        const password = form.querySelector('[name="password"]').value;
        body = await apiFetch('/api/auth/login', { method: 'POST', json: { email, password } });
      } else {
        // FormData em vez de JSON: agora o cadastro carrega um arquivo
        // (a foto do documento), então precisa ser multipart/form-data.
        // Não definimos o header Content-Type manualmente — o navegador
        // gera o "boundary" correto sozinho quando o body é um FormData.
        const fd = new FormData(form);
        fd.append('role', state.authRole);
        body = await apiFetch('/api/auth/register', { method: 'POST', body: fd });
      }

      setSession(body.token, body.user);
      // 4ª entrega: aviso discreto no canto da tela (antes era um alert(), que travava a página)
      if (kind === 'signup') mostrarAviso(`Conta criada com sucesso! Bem-vindo à BIKO, ${body.user.name.split(' ')[0]}.`);
      else mostrarAviso(`Olá, ${body.user.name.split(' ')[0]}! Você entrou na sua conta.`);
      form.reset();
      if (kind === 'signup') localCadastro.limpar();
      if (docPhotoLabel) {
        docPhotoLabel.textContent = 'Adicionar foto do documento';
        docPhotoInput.closest('.doc-photo-field').classList.remove('has-file');
      }

      // Guarda a ação pendente ANTES de fechar (closeAuthModal apaga ela)
      const action = state.pendingAction;
      state.pendingAction = null;
      closeAuthModal();

      // Se o login foi provocado por uma tentativa de abrir o Upload,
      // essa é a hora de finalmente deixar a pessoa entrar lá.
      if (action) {
        action();
      } else {
        // Se a pessoa já estava no Feed/Histórico e logou por ali mesmo
        // (sem ser via bloqueio do Upload), recarrega pra já mostrar a
        // visão certa (usuário vê biqueiros, biqueiro vê pedidos).
        atualizarPainelAtivo();
      }
    } catch (err) {
      showAuthError(err.message || 'Não foi possível completar a ação. Tente novamente.');
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = originalLabel;
    }
  });
});
