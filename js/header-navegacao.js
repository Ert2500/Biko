/* 
     js/header-navegacao.js
     HEADER: abas (desktop e mobile), menu hambúrguer, botão
     Entrar/Sair e a troca entre a Página Inicial e o workspace.
     HTML: componentes/header-navegacao.html
*/

/* ------------------------------ HEADER ------------------------------ */
const desktopBtns = document.querySelectorAll('#desktop-nav .tab-btn'); // abas do desktop
const mobileBtns = document.querySelectorAll('#mobile-nav .mobile-tab-btn'); // abas do menu do celular
const mobileNav = document.getElementById('mobile-nav');
const btnMenu = document.getElementById('btn-menu');
const iconMenu = document.getElementById('icon-menu'); // ícone ☰
const iconClose = document.getElementById('icon-close'); // ícone ✕
let menuOpen = false; // o menu do celular está aberto?

// Abre/fecha o menu do celular e troca o ícone ☰ <-> ✕
function setMenuOpen(open) {
  menuOpen = open;
  mobileNav.classList.toggle('open', open); // classe "open" mostra o menu (ver CSS)
  iconMenu.style.display = open ? 'none' : 'block';
  iconClose.style.display = open ? 'block' : 'none';
  btnMenu.setAttribute('aria-expanded', String(open)); // avisa leitores de tela
  btnMenu.setAttribute('aria-label', open ? 'Fechar menu' : 'Abrir menu');
}

const viewInicial = document.getElementById('view-inicial'); // conteúdo da Página Inicial
const viewWorkspace = document.getElementById('view-workspace'); // área das abas Upload/Feed/Histórico

// Troca a tela visível. "tab" é o nome interno: 'inicial', 'upload', 'feed' ou 'historico'
function selectTab(tab) {
  state.activeTab = tab;
  const label = TAB_LABEL[tab]; // nome que aparece no botão (ex: "Histórico")

  // Marca o botão certo como ativo — agora nas DUAS navegações (antes o menu mobile não marcava)
  [...desktopBtns, ...mobileBtns].forEach((b) => {
    const ativo = b.dataset.tab === label;
    b.classList.toggle('active', ativo);
    if (ativo) b.setAttribute('aria-current', 'page'); // leitores de tela: "página atual"
    else b.removeAttribute('aria-current');
  });

  if (tab === 'inicial') {
    viewInicial.hidden = false; // mostra a Página Inicial
    viewWorkspace.hidden = true; // esconde o workspace
    window.scrollTo({ top: 0, behavior: 'smooth' }); // volta ao topo
  } else {
    viewInicial.hidden = true;
    viewWorkspace.hidden = false;
    renderWorkspacePanel(tab); // mostra o painel certo (definido mais abaixo)
    viewWorkspace.scrollIntoView({ behavior: 'smooth' }); // rola até o painel
  }
  setMenuOpen(false); // ao trocar de aba, fecha o menu do celular
}

// Cliques nas abas (desktop e mobile), na logo e no hambúrguer
desktopBtns.forEach((btn) => btn.addEventListener('click', () => handleTabClick(btn.dataset.tab)));
mobileBtns.forEach((btn) => btn.addEventListener('click', () => handleTabClick(btn.dataset.tab)));
document.getElementById('logo-btn').addEventListener('click', () => selectTab('inicial'));
btnMenu.addEventListener('click', () => setMenuOpen(!menuOpen)); // inverte: aberto <-> fechado

// Botão "Entrar": se ninguém está logado, abre o login; se alguém está, oferece sair
// 4ª entrega: logado, o botão abre a janela "Minha conta" (dados, perfil,
// portfólio e o botão "Sair"). Antes um clique no nome já saía da conta.
document.getElementById('btn-entrar').addEventListener('click', () => {
  if (state.currentUser) {
    abrirMinhaConta();
  } else {
    openAuthModal('login');
  }
});

// "Upload" é a única aba bloqueada: exige login antes de deixar entrar.
// As outras (Início, Feed, Histórico) continuam livres pra qualquer um ver.
// (No Histórico, quem não está logado vê um convite para entrar.)
function handleTabClick(label) {
  const tab = TAB_MAP[label];
  if (tab === 'upload') {
    requireAuthOrPrompt(() => selectTab('upload'));
  } else {
    selectTab(tab);
  }
}

/* ------------------------------ WORKSPACE ------------------------------ */
function renderWorkspacePanel(tab) {
  // Só o painel com data-panel igual à aba recebe "active" (os outros somem pelo CSS)
  document.querySelectorAll('[data-panel]').forEach((p) => p.classList.toggle('active', p.dataset.panel === tab));
  // Sempre recarrega o Feed ao abrir a aba — o conteúdo depende de quem
  // está logado no momento (usuário x biqueiro), então não dá pra usar
  // um cache simples como antes.
  if (tab === 'feed') loadFeed();
  if (tab === 'upload') preencherLocalDoUsuarioNoUpload(); // 4ª entrega: cidade já preenchida
  // O Histórico também vem da API e muda a cada proposta/pedido novo
  if (tab === 'historico') loadHistorico();
}

// Recarrega o painel aberto (usado depois de login/logout, quando o
// conteúdo de Feed e Histórico muda conforme quem está logado)
function atualizarPainelAtivo() {
  if (state.activeTab === 'feed') loadFeed();
  if (state.activeTab === 'historico') loadHistorico();
}
