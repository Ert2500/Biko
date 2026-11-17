/* ============================================================
     js/modal-minha-conta.js — 4ª entrega
     Janela "Minha conta": editar cidade/estado e apresentação,
     gerenciar o portfólio de fotos (biqueiro) e sair da conta.
     HTML: componentes/modal-minha-conta.html
     API: PATCH /api/auth/me, GET /api/portfolio/mine,
          POST /api/portfolio, DELETE /api/portfolio/:id
  ============================================================ */
const contaOverlay = document.getElementById('conta-overlay');
const contaModal = document.getElementById('conta-modal');
const contaForm = document.getElementById('conta-form');
const contaErro = document.getElementById('conta-erro');
const contaBio = document.getElementById('conta-bio');
const contaBioContador = document.getElementById('conta-bio-contador');
const portfolioForm = document.getElementById('portfolio-form');
const portfolioFoto = document.getElementById('portfolio-foto');
const portfolioFotoTexto = document.getElementById('portfolio-foto-texto');
const portfolioErro = document.getElementById('portfolio-erro');
const portfolioGrid = document.getElementById('conta-portfolio-grid');
const portfolioContador = document.getElementById('conta-portfolio-contador');
const MAX_FOTOS_PORTFOLIO = 8; // o mesmo limite da API (server.js)
let totalFotosPortfolio = 0;

const localConta = ligarSeletoresLocal(
  document.getElementById('conta-estado'),
  document.getElementById('conta-cidade'),
  { textoCidade: 'Sua cidade' },
);

// Mostra/esconde a caixa de erro de um formulário
function erroEm(caixa, texto) {
  caixa.textContent = texto || '';
  caixa.hidden = !texto;
}

// Sessão caiu no meio (401): fecha a janela e pede login de novo
function tratarSessaoExpirada() {
  fecharMinhaConta();
  encerrarSessaoLocal();
  requireAuthOrPrompt(() => abrirMinhaConta());
  showAuthError('Sua sessão expirou. Faça login novamente.');
}

function abrirMinhaConta() {
  const u = state.currentUser;
  if (!u) return;
  const ehBiqueiro = u.role === 'biqueiro';

  document.getElementById('conta-avatar').textContent = ehBiqueiro ? (ICONE_PROFISSAO[u.profissao] || '🛠') : '👤';
  document.getElementById('conta-nome').textContent = u.name;
  document.getElementById('conta-email').textContent = u.email;
  document.getElementById('conta-tipo').textContent = ehBiqueiro ? `Biqueiro · ${u.profissao || ''}` : 'Usuário';

  erroEm(contaErro, '');
  erroEm(portfolioErro, '');
  localConta.definir(u.estado, u.cidade);

  // Apresentação e portfólio só existem para biqueiro
  document.getElementById('conta-bio-wrap').hidden = !ehBiqueiro;
  document.getElementById('conta-portfolio').hidden = !ehBiqueiro;
  contaBio.value = u.bio || '';
  contaBioContador.textContent = String(contaBio.value.length);
  if (ehBiqueiro) carregarMeuPortfolio();

  contaOverlay.classList.add('open');
  document.body.classList.add('modal-open');
  document.getElementById('conta-close').focus();
}

function fecharMinhaConta() {
  contaOverlay.classList.remove('open');
  document.body.classList.remove('modal-open');
}

// Contador de caracteres da apresentação (atualiza a cada tecla)
contaBio.addEventListener('input', () => { contaBioContador.textContent = String(contaBio.value.length); });

/* ------------------------------ SALVAR PERFIL ------------------------------ */
contaForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  erroEm(contaErro, '');
  const estado = contaForm.estado.value;
  const cidade = contaForm.cidade.value;
  if (!estado || !cidade) {
    erroEm(contaErro, 'Escolha o seu estado e a sua cidade.');
    return;
  }
  const btn = document.getElementById('conta-salvar');
  btn.disabled = true;
  btn.textContent = 'Salvando...';
  try {
    const dados = await apiFetch('/api/auth/me', {
      method: 'PATCH',
      json: { estado, cidade, bio: contaBio.value },
    });
    const mudouLocal = state.currentUser.estado !== dados.user.estado || state.currentUser.cidade !== dados.user.cidade;
    state.currentUser = dados.user; // guarda os dados novos (o Feed passa a usar a cidade nova)
    // Corrigido: o Feed guardava a cidade antiga como referência e continuava
    // medindo a distância a partir dela. Marcando o dono como "desconhecido"
    // (-1), o próximo loadFeed limpa os filtros e usa a cidade nova.
    if (mudouLocal) donoDoFeed = -1;
    mostrarAviso('Perfil atualizado!');
    atualizarPainelAtivo(); // se o Feed estiver aberto, recalcula as distâncias
  } catch (err) {
    if (err.status === 401) { tratarSessaoExpirada(); return; }
    erroEm(contaErro, err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = 'Salvar perfil';
  }
});

/* -------------------------------- PORTFÓLIO -------------------------------- */
function desenharPortfolio(fotos) {
  totalFotosPortfolio = fotos.length;
  portfolioContador.textContent = `${fotos.length} de ${MAX_FOTOS_PORTFOLIO} fotos`;
  if (!fotos.length) {
    portfolioGrid.innerHTML = '<p class="field-hint portfolio-vazio">Você ainda não tem fotos. Clientes contratam mais quem mostra o trabalho!</p>';
  } else {
    portfolioGrid.innerHTML = fotos.map((f) => `
      <figure class="portfolio-item">
        <img src="${escaparHtml(urlDaApi(f.foto))}" alt="${escaparHtml(f.legenda || 'Foto de um trabalho')}" loading="lazy" />
        ${f.legenda ? `<figcaption>${escaparHtml(f.legenda)}</figcaption>` : ''}
        <button type="button" class="btn-apagar-foto" data-id="${Number(f.id)}" aria-label="Apagar foto${f.legenda ? `: ${escaparHtml(f.legenda)}` : ''}">×</button>
      </figure>`).join('');
  }
  // Chegou no limite? trava o formulário de envio
  const cheio = fotos.length >= MAX_FOTOS_PORTFOLIO;
  document.getElementById('portfolio-enviar').disabled = cheio;
  if (cheio) erroEm(portfolioErro, `Limite de ${MAX_FOTOS_PORTFOLIO} fotos atingido. Apague uma para enviar outra.`);
}

async function carregarMeuPortfolio() {
  portfolioGrid.innerHTML = '<div class="loading-wrap" role="status" aria-label="Carregando"><div class="loading-spinner"></div></div>';
  try {
    desenharPortfolio(await apiFetch('/api/portfolio/mine'));
  } catch (err) {
    if (err.status === 401) { tratarSessaoExpirada(); return; }
    portfolioGrid.innerHTML = `<p class="field-hint">${escaparHtml(err.message)}</p>`;
  }
}

// Mostra o nome do arquivo escolhido
portfolioFoto.addEventListener('change', () => {
  const f = portfolioFoto.files[0];
  portfolioFotoTexto.textContent = f ? f.name : 'Escolher foto de um trabalho';
  document.getElementById('portfolio-foto-label').classList.toggle('has-file', Boolean(f));
});

portfolioForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  erroEm(portfolioErro, '');
  const foto = portfolioFoto.files[0];
  // Validações no navegador antes de chamar a API
  if (!foto) { erroEm(portfolioErro, 'Escolha uma foto do seu trabalho.'); return; }
  if (!foto.type.startsWith('image/')) { erroEm(portfolioErro, 'Envie apenas imagens (JPG, PNG, WEBP ou GIF).'); return; }
  if (foto.size > 5 * 1024 * 1024) { erroEm(portfolioErro, 'A foto pode ter no máximo 5 MB.'); return; }
  if (totalFotosPortfolio >= MAX_FOTOS_PORTFOLIO) { erroEm(portfolioErro, `Limite de ${MAX_FOTOS_PORTFOLIO} fotos atingido.`); return; }

  const btn = document.getElementById('portfolio-enviar');
  btn.disabled = true;
  btn.textContent = 'Enviando...';
  try {
    await apiFetch('/api/portfolio', { method: 'POST', body: new FormData(portfolioForm) });
    portfolioForm.reset();
    portfolioFotoTexto.textContent = 'Escolher foto de um trabalho';
    document.getElementById('portfolio-foto-label').classList.remove('has-file');
    mostrarAviso('Foto adicionada ao portfólio!');
    await carregarMeuPortfolio();
  } catch (err) {
    if (err.status === 401) { tratarSessaoExpirada(); return; }
    erroEm(portfolioErro, err.message);
  } finally {
    btn.textContent = 'Adicionar ao portfólio';
    btn.disabled = totalFotosPortfolio >= MAX_FOTOS_PORTFOLIO;
  }
});

// Apagar foto (delegação de eventos: um ouvinte para todos os botões ×)
portfolioGrid.addEventListener('click', async (e) => {
  const btn = e.target.closest('.btn-apagar-foto');
  if (!btn) return;
  if (!confirm('Apagar esta foto do seu portfólio?')) return;
  btn.disabled = true;
  try {
    await apiFetch(`/api/portfolio/${btn.dataset.id}`, { method: 'DELETE' });
    mostrarAviso('Foto removida do portfólio.');
    erroEm(portfolioErro, '');
    await carregarMeuPortfolio();
  } catch (err) {
    if (err.status === 401) { tratarSessaoExpirada(); return; }
    btn.disabled = false;
    mostrarAviso(err.message, 'erro');
  }
});

/* ------------------------------ ABRIR / FECHAR ------------------------------ */
document.getElementById('btn-sair').addEventListener('click', () => {
  fecharMinhaConta();
  logout();
});
document.getElementById('conta-close').addEventListener('click', fecharMinhaConta);
contaOverlay.addEventListener('mousedown', (e) => { if (e.target === contaOverlay) fecharMinhaConta(); });
contaModal.addEventListener('mousedown', (e) => e.stopPropagation());
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && contaOverlay.classList.contains('open')) fecharMinhaConta();
});
