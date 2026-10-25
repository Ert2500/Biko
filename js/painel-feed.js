/* ============================================================
     js/painel-feed.js
     Feed panel — muda de conteúdo dependendo do papel de quem está logado:
     "usuario" (ou visitante sem login) vê a lista de biqueiros disponíveis;
     "biqueiro" vê os PEDIDOS abertos por perto, com botão pra enviar proposta.
     HTML: componentes/painel-feed.html
     API: GET /api/biqueiros, GET /api/services, POST /api/proposals
  ============================================================ */
const feedEyebrow = document.getElementById('feed-eyebrow');
const feedTitle = document.getElementById('feed-title');
const loadingWrap = document.getElementById('loading-wrap');
const cardsGrid = document.getElementById('cards-grid');
const tones = ['#E7A17A', '#E4B17D', '#E06F72']; // cores de fundo dos cards sem foto (vão alternando)

let feedBiqueiros = []; // última lista de biqueiros carregada (usada pelo "Ver perfil")
let feedRequestId = 0; // número do último carregamento (evita misturar duas cargas ao mesmo tempo)

const pinSvg = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"></path><circle cx="12" cy="10" r="3"></circle></svg>`;

// Mostra uma mensagem simples no lugar dos cards
function mostrarMensagemFeed(texto) {
  cardsGrid.innerHTML = `<p class="empty-message">${escaparHtml(texto)}</p>`;
}

function mediaAvaliacao(b) {
  if (!b.avaliacoes || !b.avaliacoes.length) return 0;
  return b.avaliacoes.reduce((s, a) => s + (a.nota || 0), 0) / b.avaliacoes.length; // soma das notas / quantidade
}

// "1 ano" / "8 anos"
function textoAnos(anos) {
  const n = Number(anos) || 0;
  return n === 1 ? '1 ano' : `${n} anos`;
}

function renderBiqueiroCard(b, i) {
  const media = mediaAvaliacao(b);
  const tone = tones[i % tones.length]; // % = resto da divisão: 0,1,2,0,1,2...
  const icone = ICONE_PROFISSAO[b.profissao] || '🛠';
  // Antes aqui havia uma distância falsa ("1,0 km", "1,9 km"...) calculada
  // pela posição na lista. Como não temos a localização real, mostramos
  // desde quando a pessoa está na BIKO.
  const desde = b.created_at ? `Na BIKO desde ${b.created_at.slice(0, 4)}` : 'Novo na BIKO';
  const notaTexto = media > 0 ? media.toFixed(1) : 'Novo'; // sem avaliações ainda -> "Novo"
  const mediaHtml = (b.portfolio && b.portfolio[0])
    ? `<img src="${escaparHtml(urlDaApi(b.portfolio[0]))}" alt="Trabalho de ${escaparHtml(b.name)}" />`
    : `<div class="card-media-fallback" style="background:${tone}" aria-hidden="true">${icone}</div>`;
  const article = document.createElement("article");
  article.className = "biqueiro-card";
  // Tudo que veio do banco passa por escaparHtml (proteção contra XSS)
  article.innerHTML = `
      <div class="card-media">${mediaHtml}</div>
      <div class="card-body">
        <div class="card-meta">
          <span>${pinSvg}${escaparHtml(desde)}</span>
          <span><svg class="star" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>${notaTexto}</span>
        </div>
        <h3 class="card-name">${escaparHtml(b.name)}</h3>
        <p class="card-role">${escaparHtml(b.profissao || 'Biqueiro')} · ${textoAnos(b.anos_experiencia)}</p>
        <button type="button" class="btn-perfil" data-id="${Number(b.id)}">Ver perfil</button>
      </div>`;
  // Se a foto do portfólio não carregar, troca pelo fundo colorido com o emoji
  const img = article.querySelector('.card-media img');
  if (img) {
    img.addEventListener('error', () => {
      img.parentElement.innerHTML = `<div class="card-media-fallback" style="background:${tone}" aria-hidden="true">${icone}</div>`;
    });
  }
  return article;
}

async function loadFeedUsuario(requestId) {
  feedEyebrow.textContent = 'Feed local';
  feedTitle.textContent = 'Biqueiros por perto';
  try {
    // Agora é uma rota REAL: lista quem se cadastrou como biqueiro
    // (antes era uma lista falsa com 3 nomes fixos).
    const biqueiros = await apiFetch('/api/biqueiros');
    if (requestId !== feedRequestId) return; // chegou uma carga mais nova: descarta esta
    feedBiqueiros = biqueiros;
    loadingWrap.hidden = true;
    cardsGrid.hidden = false;
    if (!biqueiros.length) {
      mostrarMensagemFeed('Ainda não há biqueiros cadastrados. Conhece alguém que faz bicos? Convide para a BIKO!');
      return;
    }
    biqueiros.forEach((b, i) => cardsGrid.appendChild(renderBiqueiroCard(b, i)));
  } catch (err) {
    if (requestId !== feedRequestId) return;
    loadingWrap.hidden = true;
    cardsGrid.hidden = false;
    mostrarMensagemFeed(err.message || 'Não foi possível carregar os biqueiros agora.');
  }
}

// ------------------------------------------------------------------
// Visão do biqueiro: pedidos de serviço reais (vindos do backend),
// cada um com um botão que abre um pequeno formulário de proposta
// (valor + mensagem) direto no card.
// ------------------------------------------------------------------
function renderPedidoCard(servico) {
  const local = [servico.cidade, servico.estado].filter(Boolean).join(' - '); // "Campinas - SP"
  const id = Number(servico.id); // garante que é número (nada de texto estranho no HTML)

  // Botão de ação: muda se o pedido é da própria pessoa ou se já mandou proposta
  let acaoHtml;
  if (servico.meu) {
    acaoHtml = `<button type="button" class="btn-proposta" disabled>Este pedido é seu</button>`;
  } else if (servico.ja_enviei) {
    acaoHtml = `<button type="button" class="btn-proposta" disabled>Proposta enviada</button>`;
  } else {
    acaoHtml = `
      <button type="button" class="btn-proposta" data-service-id="${id}" aria-expanded="false">Enviar proposta</button>
      <form class="proposta-form" data-service-id="${id}">
        <input type="number" name="valor" min="1" max="1000000" step="0.01" placeholder="Valor (R$)" aria-label="Valor da proposta em reais" required />
        <textarea name="mensagem" rows="2" maxlength="500" placeholder="Mensagem (opcional)" aria-label="Mensagem para o cliente"></textarea>
        <div class="alert-error" role="alert" hidden></div>
        <button type="submit" class="btn-enviar-proposta">Confirmar proposta</button>
      </form>`;
  }

  const article = document.createElement('article');
  article.className = 'biqueiro-card pedido-card';
  article.innerHTML = `
      ${servico.foto ? `<div class="pedido-foto"><img src="${escaparHtml(urlDaApi(servico.foto))}" alt="Foto do pedido" loading="lazy" /></div>` : ''}
      <div class="pedido-meta">
        <span class="categoria-chip">${escaparHtml(servico.categoria)}</span>
        <span>por ${escaparHtml(servico.autor_nome)}</span>
        <span>· ${escaparHtml(formatarData(servico.created_at))}</span>
      </div>
      <h3 class="pedido-titulo">${escaparHtml(servico.titulo)}</h3>
      ${local ? `<p class="pedido-local">${pinSvg}${escaparHtml(local)}</p>` : ''}
      <p class="pedido-detalhes">${escaparHtml(servico.detalhes)}</p>
      ${acaoHtml}
    `;
  // Foto quebrada? Some com ela em vez de mostrar o ícone de imagem quebrada
  const img = article.querySelector('.pedido-foto img');
  if (img) img.addEventListener('error', () => img.parentElement.remove());
  return article;
}

async function loadFeedBiqueiro(requestId) {
  feedEyebrow.textContent = 'Pedidos por perto';
  feedTitle.textContent = 'Envie sua proposta';
  try {
    // O token vai junto (apiFetch), então a API marca os pedidos em que
    // este biqueiro já mandou proposta (ja_enviei) e os dele mesmo (meu).
    const servicos = await apiFetch('/api/services');
    if (requestId !== feedRequestId) return;
    loadingWrap.hidden = true;
    cardsGrid.hidden = false;

    if (!servicos.length) {
      mostrarMensagemFeed('Nenhum pedido publicado por perto ainda.');
      return;
    }

    servicos.forEach((s) => cardsGrid.appendChild(renderPedidoCard(s)));
  } catch (err) {
    if (requestId !== feedRequestId) return;
    loadingWrap.hidden = true;
    cardsGrid.hidden = false;
    mostrarMensagemFeed(err.message || 'Não foi possível carregar os pedidos agora.');
  }
}

async function loadFeed() {
  const requestId = ++feedRequestId; // numera esta carga
  loadingWrap.hidden = false; // mostra o spinner
  cardsGrid.hidden = true;
  cardsGrid.innerHTML = '';

  if (state.currentUser && state.currentUser.role === 'biqueiro') {
    await loadFeedBiqueiro(requestId);
  } else {
    await loadFeedUsuario(requestId);
  }
}

/* ------------------------------------------------------------------
   CLIQUES E ENVIOS DENTRO DA GRADE — registrados UMA vez só.
   Corrigido: antes esses addEventListener ficavam dentro de
   loadFeedUsuario/loadFeedBiqueiro, que rodam toda vez que a aba Feed
   abre. Cada visita somava mais um "ouvinte": na 2ª visita o botão
   "Enviar proposta" abria e fechava na mesma hora, e a proposta podia
   ser enviada duas vezes. Usando "delegação de eventos" (um ouvinte na
   grade, que descobre qual card foi clicado com closest()), basta um.
------------------------------------------------------------------ */
cardsGrid.addEventListener('click', (e) => {
  // "Ver perfil" (visão do usuário)
  const btnPerfil = e.target.closest('.btn-perfil');
  if (btnPerfil) {
    const biqueiro = feedBiqueiros.find((b) => String(b.id) === btnPerfil.dataset.id);
    openBiqueiroProfile(biqueiro);
    return;
  }

  // Clique em "Enviar proposta" abre/fecha o formulário inline do card
  const btnProposta = e.target.closest('.btn-proposta[data-service-id]');
  if (btnProposta) {
    const form = cardsGrid.querySelector(`.proposta-form[data-service-id="${btnProposta.dataset.serviceId}"]`);
    if (!form) return;
    const aberto = form.classList.toggle('open'); // toggle devolve true se ficou aberto
    btnProposta.setAttribute('aria-expanded', String(aberto));
    if (aberto) form.querySelector('[name="valor"]').focus(); // cursor já no campo de valor
  }
});

// Envio do formulário de proposta
cardsGrid.addEventListener('submit', async (e) => {
  const form = e.target.closest('.proposta-form');
  if (!form) return;
  e.preventDefault();

  const serviceId = form.dataset.serviceId;
  const valor = form.querySelector('[name="valor"]').value;
  const mensagem = form.querySelector('[name="mensagem"]').value;
  const submitBtn = form.querySelector('.btn-enviar-proposta');
  const erroBox = form.querySelector('.alert-error');

  submitBtn.disabled = true;
  submitBtn.textContent = 'Enviando...';
  erroBox.hidden = true;

  try {
    await apiFetch('/api/proposals', {
      method: 'POST',
      json: { service_id: Number(serviceId), valor, mensagem },
    });

    const confirmMsg = document.createElement('p');
    confirmMsg.className = 'proposta-enviada';
    confirmMsg.textContent = 'Proposta enviada! Acompanhe no Histórico.';
    form.replaceWith(confirmMsg); // troca o formulário pela mensagem de sucesso

    const btn = cardsGrid.querySelector(`.btn-proposta[data-service-id="${serviceId}"]`);
    if (btn) {
      btn.disabled = true;
      btn.textContent = 'Proposta enviada';
      btn.removeAttribute('data-service-id'); // não abre mais nenhum formulário
    }
  } catch (err) {
    if (err.status === 401) {
      // Sessão expirou: pede login e, depois dele, volta pro Feed
      encerrarSessaoLocal();
      requireAuthOrPrompt(() => selectTab('feed'));
      showAuthError('Sua sessão expirou. Faça login novamente.');
      return;
    }
    // Antes era um alert(); agora o erro aparece dentro do próprio card
    erroBox.textContent = err.message || 'Não foi possível enviar a proposta.';
    erroBox.hidden = false;
    submitBtn.disabled = false;
    submitBtn.textContent = 'Confirmar proposta';
  }
});
