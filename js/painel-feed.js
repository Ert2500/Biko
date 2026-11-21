/* ============================================================
     js/painel-feed.js
     Feed panel — muda de conteúdo dependendo do papel de quem está logado:
     "usuario" (ou visitante sem login) vê a lista de biqueiros disponíveis;
     "biqueiro" vê os PEDIDOS abertos por perto, com botão pra enviar proposta.
     HTML: componentes/painel-feed.html
     API: GET /api/biqueiros, GET /api/services, POST /api/proposals
     4ª entrega: barra de filtros (busca, categoria, distância máxima e
     ordenação) aplicada no próprio navegador, distância real entre
     cidades (js/localidades.js), nota média e portfólio nos cards.
  ============================================================ */
const feedEyebrow = document.getElementById('feed-eyebrow');
const feedTitle = document.getElementById('feed-title');
const loadingWrap = document.getElementById('loading-wrap');
const cardsGrid = document.getElementById('cards-grid');
const tones = ['#E7A17A', '#E4B17D', '#E06F72']; // cores de fundo dos cards sem foto (vão alternando)

let feedBiqueiros = []; // última lista de biqueiros carregada (usada pelo "Ver perfil")
let feedPedidos = []; // última lista de pedidos carregada (visão do biqueiro)
let feedModo = 'usuario'; // 'usuario' (vê biqueiros) ou 'biqueiro' (vê pedidos)
let feedRequestId = 0; // número do último carregamento (evita misturar duas cargas ao mesmo tempo)

/* ---------------------- FILTROS DO FEED (4ª entrega) ---------------------- */
const filtroForm = document.getElementById('feed-filtros');
const filtroBusca = document.getElementById('filtro-busca');
const filtroCategoria = document.getElementById('filtro-categoria');
const filtroRaio = document.getElementById('filtro-raio');
const filtroOrdem = document.getElementById('filtro-ordem');
const filtroEstado = document.getElementById('filtro-estado');
const filtroCidade = document.getElementById('filtro-cidade');
const feedResumo = document.getElementById('feed-resumo');
const btnLocalizacao = document.getElementById('btn-minha-localizacao');
const localFeed = ligarSeletoresLocal(filtroEstado, filtroCidade);

// Ponto de referência para medir a distância: { uf, cidade, coords: {lat, lon} } ou null
let referenciaFeed = null;
let referenciaVeioDoGps = false; // true quando veio do "Usar minha localização"
let donoDoFeed = -1; // id de quem estava logado quando o Feed carregou pela última vez

const ORDENS = {
  usuario: [['perto', 'Mais perto'], ['avaliacao', 'Melhor avaliados'], ['experiencia', 'Mais experientes']],
  biqueiro: [['perto', 'Mais perto'], ['recentes', 'Mais recentes']],
};

// Troca as opções de "Ordenar" conforme quem está vendo o Feed
function montarOpcoesOrdem(modo) {
  if (filtroOrdem.dataset.modo === modo) return; // já está certo
  filtroOrdem.dataset.modo = modo;
  filtroOrdem.innerHTML = ORDENS[modo].map(([v, t]) => `<option value="${v}">${t}</option>`).join('');
}

// Coordenadas de um item (biqueiro ou pedido), guardadas para não procurar de novo
async function coordenadasDoItem(item) {
  if (item._coords === undefined) item._coords = await coordenadasDaCidade(item.estado, item.cidade).catch(() => null);
  return item._coords;
}

// Define o ponto de referência a partir dos selects (estado/cidade)
async function atualizarReferenciaPelosSelects() {
  const uf = filtroEstado.value;
  const cidade = filtroCidade.value;
  referenciaVeioDoGps = false;
  if (!uf || !cidade) { referenciaFeed = null; return; }
  const coords = await coordenadasDaCidade(uf, cidade).catch(() => null);
  referenciaFeed = coords ? { uf, cidade, coords } : null;
}

// Na primeira vez que o Feed abre, usa a cidade de quem está logado
async function prepararReferenciaInicial() {
  if (referenciaFeed || filtroCidade.value) return; // a pessoa já escolheu um local
  const u = state.currentUser;
  if (u && u.estado && u.cidade) {
    await localFeed.definir(u.estado, u.cidade);
    await atualizarReferenciaPelosSelects();
  }
}

// Texto curto com o local do item: "Campinas - SP"
function textoLocal(item) {
  return [item.cidade, item.estado].filter(Boolean).join(' - ');
}

// Aplica busca, categoria, distância e ordenação sobre a lista JÁ carregada
// e redesenha os cards. Não chama a API: a resposta é imediata.
let filtroRodando = 0;
async function aplicarFiltrosFeed() {
  const rodada = ++filtroRodando;
  const lista = feedModo === 'biqueiro' ? feedPedidos : feedBiqueiros;
  const termo = normalizarNome(filtroBusca.value);
  const categoria = filtroCategoria.value;
  const raio = Number(filtroRaio.value) || 0;
  const ordem = filtroOrdem.value || 'perto';

  // 1) Distância de cada item até a referência (null = sem referência ou sem cidade)
  const comDistancia = await Promise.all(lista.map(async (item) => {
    let km = null;
    if (referenciaFeed) {
      const c = await coordenadasDoItem(item);
      if (c) km = distanciaKm(referenciaFeed.coords, c);
    }
    return { item, km };
  }));
  if (rodada !== filtroRodando) return; // a pessoa mudou outro filtro no meio: vale o mais novo

  // 2) Filtra
  const filtrados = comDistancia.filter(({ item, km }) => {
    const textoItem = feedModo === 'biqueiro'
      ? [item.titulo, item.detalhes, item.categoria, item.cidade].join(' ')
      : [item.name, item.profissao, item.bio, item.cidade].join(' ');
    if (termo && !normalizarNome(textoItem).includes(termo)) return false;
    const cat = feedModo === 'biqueiro' ? item.categoria : item.profissao;
    if (categoria && cat !== categoria) return false;
    if (raio && (km == null || km > raio)) return false; // com raio, quem não tem local fica de fora
    return true;
  });

  // 3) Ordena (quem não tem distância vai para o fim na ordem "Mais perto")
  const recente = (x) => x.item.created_at || '';
  filtrados.sort((a, b) => {
    if (ordem === 'avaliacao') {
      return (mediaAvaliacao(b.item) - mediaAvaliacao(a.item))
        || ((b.item.avaliacoes || []).length - (a.item.avaliacoes || []).length);
    }
    if (ordem === 'experiencia') return (b.item.anos_experiencia || 0) - (a.item.anos_experiencia || 0);
    if (ordem === 'recentes') return recente(b).localeCompare(recente(a));
    // 'perto'
    if (a.km == null && b.km == null) return recente(b).localeCompare(recente(a));
    if (a.km == null) return 1;
    if (b.km == null) return -1;
    return a.km - b.km;
  });

  // 4) Desenha
  cardsGrid.innerHTML = '';
  if (!lista.length) {
    mostrarMensagemFeed(feedModo === 'biqueiro'
      ? 'Nenhum pedido publicado ainda. Assim que alguém publicar, ele aparece aqui.'
      : 'Ainda não há biqueiros cadastrados. Conhece alguém que faz bicos? Convide para a BIKO!');
  } else if (!filtrados.length) {
    mostrarMensagemFeed('Nada encontrado com esses filtros. Tente aumentar a distância ou limpar a busca.');
  } else {
    filtrados.forEach(({ item, km }, i) => {
      cardsGrid.appendChild(feedModo === 'biqueiro' ? renderPedidoCard(item, km) : renderBiqueiroCard(item, i, km));
    });
  }

  // 5) Resumo ("3 biqueiros encontrados perto de Campinas - SP")
  const n = filtrados.length;
  const nome = feedModo === 'biqueiro' ? (n === 1 ? 'pedido aberto' : 'pedidos abertos') : (n === 1 ? 'biqueiro encontrado' : 'biqueiros encontrados');
  const onde = referenciaFeed
    ? ` perto de ${referenciaFeed.cidade} - ${referenciaFeed.uf}${referenciaVeioDoGps ? ' (sua localização)' : ''}`
    : ' · escolha uma cidade para ver a distância';
  feedResumo.textContent = lista.length ? `${n} ${nome}${onde}` : '';
}

// Celular: o botão "Mais filtros" abre/fecha as linhas de distância e ordenação
const btnMaisFiltros = document.getElementById('btn-mais-filtros');
btnMaisFiltros.addEventListener('click', () => {
  const aberto = filtroForm.classList.toggle('aberto');
  btnMaisFiltros.setAttribute('aria-expanded', String(aberto));
  btnMaisFiltros.textContent = aberto ? 'Menos filtros' : 'Mais filtros';
});

// Busca: espera a pessoa parar de digitar (200 ms) antes de filtrar
let buscaTimer = null;
filtroBusca.addEventListener('input', () => {
  clearTimeout(buscaTimer);
  buscaTimer = setTimeout(aplicarFiltrosFeed, 200);
});
[filtroCategoria, filtroRaio, filtroOrdem].forEach((sel) => sel.addEventListener('change', aplicarFiltrosFeed));
filtroCidade.addEventListener('change', async () => {
  await atualizarReferenciaPelosSelects();
  aplicarFiltrosFeed();
});
filtroForm.addEventListener('submit', (e) => e.preventDefault()); // Enter na busca não recarrega a página

// "Limpar filtros": o type="reset" limpa os campos; depois recolocamos a cidade da pessoa
filtroForm.addEventListener('reset', () => {
  setTimeout(async () => {
    referenciaFeed = null;
    referenciaVeioDoGps = false;
    localFeed.limpar();
    montarOpcoesOrdem(feedModo);
    await prepararReferenciaInicial();
    aplicarFiltrosFeed();
  }, 0); // depois que o navegador terminou de limpar os campos
});

// "Usar minha localização": GPS do navegador -> cidade mais próxima
btnLocalizacao.addEventListener('click', async () => {
  const rotulo = btnLocalizacao.querySelector('span');
  btnLocalizacao.disabled = true;
  rotulo.textContent = 'Localizando...';
  try {
    const pos = await pedirPosicaoAtual();
    const perto = await cidadeMaisProxima(pos.lat, pos.lon);
    await localFeed.definir(perto.uf, perto.cidade); // mostra a cidade nos selects
    referenciaFeed = { uf: perto.uf, cidade: perto.cidade, coords: pos }; // mas mede a partir do ponto exato
    referenciaVeioDoGps = true;
    mostrarAviso(`Localização encontrada: ${perto.cidade} - ${perto.uf}`);
    if (!filtroOrdem.value) filtroOrdem.value = 'perto';
    aplicarFiltrosFeed();
  } catch (err) {
    mostrarAviso(err.message, 'erro');
  } finally {
    btnLocalizacao.disabled = false;
    rotulo.textContent = 'Usar minha localização';
  }
});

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

function renderBiqueiroCard(b, i, km = null) {
  const media = mediaAvaliacao(b);
  const qtdAvaliacoes = (b.avaliacoes || []).length;
  const tone = tones[i % tones.length]; // % = resto da divisão: 0,1,2,0,1,2...
  const icone = ICONE_PROFISSAO[b.profissao] || '🛠';
  // 4ª entrega: distância REAL entre a cidade do biqueiro e a cidade de
  // referência do Feed. Sem referência, mostramos a cidade dele.
  const local = textoLocal(b);
  const ondeTexto = km != null ? `${textoDistancia(km)}${local ? ` · ${b.cidade}` : ''}` : (local || 'Local não informado');
  // Nota média com 1 casa ("4,5") e quantas avaliações; sem avaliações -> "Novo"
  const notaTexto = media > 0 ? `${media.toFixed(1).replace('.', ',')} (${qtdAvaliacoes})` : 'Novo';
  const capa = b.portfolio && b.portfolio[0]; // a foto mais recente do portfólio vira a capa do card
  const mediaHtml = capa
    ? `<img src="${escaparHtml(urlDaApi(capa.foto))}" alt="${escaparHtml(capa.legenda || `Trabalho de ${b.name}`)}" loading="lazy" />`
    : `<div class="card-media-fallback" style="background:${tone}" aria-hidden="true">${icone}</div>`;
  const article = document.createElement("article");
  article.className = "biqueiro-card";
  // Tudo que veio do banco passa por escaparHtml (proteção contra XSS)
  article.innerHTML = `
      <div class="card-media">${mediaHtml}</div>
      <div class="card-body">
        <div class="card-meta">
          <span>${pinSvg}${escaparHtml(ondeTexto)}</span>
          <span aria-label="${media > 0 ? `Nota ${media.toFixed(1)} de 5, ${qtdAvaliacoes} avaliações` : 'Ainda sem avaliações'}"><svg class="star" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>${notaTexto}</span>
        </div>
        <h3 class="card-name">${escaparHtml(b.name)}</h3>
        <p class="card-role">${escaparHtml(b.profissao || 'Biqueiro')} · ${textoAnos(b.anos_experiencia)}${b.portfolio && b.portfolio.length ? ` · ${b.portfolio.length} foto(s)` : ''}</p>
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
    await prepararReferenciaInicial(); // 4ª entrega: cidade de quem está logado
    if (requestId !== feedRequestId) return;
    loadingWrap.hidden = true;
    cardsGrid.hidden = false;
    await aplicarFiltrosFeed(); // filtra, ordena por distância e desenha os cards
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
function renderPedidoCard(servico, km = null) {
  // "Campinas - SP · a 12 km" (a distância só aparece se houver uma cidade de referência)
  const local = [textoLocal(servico), km != null ? textoDistancia(km) : ''].filter(Boolean).join(' · ');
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
    feedPedidos = servicos;
    await prepararReferenciaInicial(); // 4ª entrega: cidade do biqueiro como referência
    if (requestId !== feedRequestId) return;
    loadingWrap.hidden = true;
    cardsGrid.hidden = false;
    await aplicarFiltrosFeed();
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
  feedResumo.textContent = '';

  // Outra pessoa entrou (ou saiu)? Esquece o local escolhido pela anterior
  const donoAtual = state.currentUser ? state.currentUser.id : 0;
  if (donoAtual !== donoDoFeed) {
    donoDoFeed = donoAtual;
    referenciaFeed = null;
    referenciaVeioDoGps = false;
    filtroForm.reset(); // o "reset" acima também recoloca a cidade da pessoa nova
  }

  feedModo = state.currentUser && state.currentUser.role === 'biqueiro' ? 'biqueiro' : 'usuario';
  montarOpcoesOrdem(feedModo);
  filtroBusca.placeholder = feedModo === 'biqueiro' ? 'Buscar pedidos (ex.: tomada, vazamento)' : 'Buscar por nome, profissão ou cidade';
  document.getElementById('filtro-perto-rotulo').textContent = feedModo === 'biqueiro' ? 'Pedidos perto de:' : 'Perto de:';

  if (feedModo === 'biqueiro') {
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
    // Marca na lista guardada: se os filtros redesenharem os cards, o botão continua "Proposta enviada"
    const pedido = feedPedidos.find((p) => String(p.id) === String(serviceId));
    if (pedido) pedido.ja_enviei = true;
    mostrarAviso('Proposta enviada! Acompanhe no Histórico.');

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
