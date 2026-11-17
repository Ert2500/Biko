/* ============================================================
     js/painel-historico.js
     History panel — antes era uma lista FIXA ("Troca de tomada",
     "Pintura da sala"). Agora vem da API:
       - quem contrata vê os pedidos que publicou e as propostas
         recebidas, podendo ACEITAR uma e depois CONCLUIR o serviço;
       - o biqueiro vê as propostas que enviou (aguardando/aceita/recusada);
       - visitante vê um convite para entrar.
     HTML: componentes/painel-historico.html
     API: GET /api/services/mine, GET /api/proposals/mine,
          PATCH /api/proposals/:id/aceitar, PATCH /api/services/:id/concluir
  ============================================================ */
const historyList = document.getElementById('history-list');
const historyEyebrow = document.getElementById('history-eyebrow');
let historicoRequestId = 0; // mesmo truque do Feed: ignora respostas de cargas antigas

const iconDone = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21.801 10A10 10 0 1 1 17 3.335"></path><path d="m9 11 3 3L22 4"></path></svg>`;
const iconPending = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16.5 14"></polyline></svg>`;

// Monta uma linha (.history-item) — mesmo visual da lista antiga
function linhaHistorico({ titulo, subtitulo, status, statusClasse = '', concluido }) {
  return `<div class="history-item">
      <span class="history-icon ${concluido ? 'done' : 'pending'}">${concluido ? iconDone : iconPending}</span>
      <div class="history-info"><h3>${escaparHtml(titulo)}</h3><p>${escaparHtml(subtitulo)}</p></div>
      <span class="history-status ${statusClasse}">${escaparHtml(status)}</span>
    </div>`;
}

// Mostra uma mensagem simples (lista vazia, erro...)
function mensagemHistorico(texto, comBotaoEntrar = false) {
  historyList.innerHTML = `<div class="history-empty">
      <p class="empty-message">${escaparHtml(texto)}</p>
      ${comBotaoEntrar ? '<button type="button" class="btn-mini" data-acao="entrar">Entrar na minha conta</button>' : ''}
    </div>`;
}

// Spinner enquanto carrega (reaproveita o visual do Feed)
function carregandoHistorico() {
  historyList.innerHTML = '<div class="loading-wrap" role="status" aria-label="Carregando"><div class="loading-spinner"></div></div>';
}

/* ---------------- Visão de quem CONTRATA (pedidos publicados) ---------------- */
const STATUS_PEDIDO = { aberto: 'Aguardando propostas', agendado: 'Agendado', concluido: 'Concluído' };
const STATUS_PROPOSTA = { pendente: 'Aguardando', aceita: 'Aceita', recusada: 'Recusada' };

function htmlPedido(servico) {
  const local = [servico.cidade, servico.estado].filter(Boolean).join(' - ');
  const subtitulo = [servico.categoria, local, formatarData(servico.created_at)].filter(Boolean).join(' · ');
  const qtd = servico.propostas.length;

  // Pedido aberto com propostas -> mostra quantas chegaram no selo
  let status = STATUS_PEDIDO[servico.status] || servico.status;
  if (servico.status === 'aberto' && qtd) status = qtd === 1 ? '1 proposta' : `${qtd} propostas`;

  // Uma linha por proposta recebida (já vêm ordenadas do menor valor para o maior)
  const propostasHtml = servico.propostas.map((p) => {
    let acao = '';
    if (servico.status === 'aberto') {
      acao = `<button type="button" class="btn-mini" data-acao="aceitar" data-id="${Number(p.id)}">Aceitar</button>`;
    } else {
      const classe = p.status === 'aceita' ? 'ok' : 'muted';
      acao = `<span class="history-status ${classe}">${escaparHtml(STATUS_PROPOSTA[p.status] || p.status)}</span>`;
    }
    return `<div class="proposal-row">
        <div class="proposal-info">
          <strong>${escaparHtml(p.biqueiro_nome)}</strong>${p.biqueiro_profissao ? ` · ${escaparHtml(p.biqueiro_profissao)}` : ''}
          ${p.mensagem ? `<span class="proposal-msg">"${escaparHtml(p.mensagem)}"</span>` : ''}
        </div>
        <span class="proposal-valor">${formatarReais(p.valor)}</span>
        ${acao}
      </div>`;
  }).join('');

  // Botão para fechar o ciclo depois que o serviço foi feito
  let concluirHtml = servico.status === 'agendado'
    ? `<div><button type="button" class="btn-mini" data-acao="concluir" data-id="${Number(servico.id)}">Marcar como concluído</button></div>`
    : '';
  // 4ª entrega: serviço concluído -> avaliar o biqueiro (ou mostrar a nota já dada)
  if (servico.status === 'concluido') concluirHtml = htmlAvaliacaoCliente(servico);

  return `<div class="history-group">
      ${linhaHistorico({
        titulo: servico.titulo,
        subtitulo,
        status,
        statusClasse: servico.status === 'agendado' ? 'ok' : '',
        concluido: servico.status === 'concluido',
      })}
      <div class="proposals-list">
        ${propostasHtml || (servico.status === 'aberto' ? '<p class="proposals-empty">Nenhuma proposta ainda. Os biqueiros já podem ver seu pedido no Feed.</p>' : '')}
        ${concluirHtml}
      </div>
    </div>`;
}

/* ---------------- Avaliações (4ª entrega) ---------------- */
// Mostra a avaliação já feita ou o formulário de 1 a 5 estrelas
function htmlAvaliacaoCliente(servico) {
  const id = Number(servico.id);
  if (servico.avaliacao) {
    const a = servico.avaliacao;
    return `<div class="avaliacao-feita">
        <span>Sua avaliação:</span>
        <span class="review-stars" aria-label="Nota ${Number(a.nota)} de 5">${estrelasTexto(a.nota)}</span>
        ${a.comentario ? `<span class="proposal-msg">"${escaparHtml(a.comentario)}"</span>` : ''}
      </div>`;
  }
  const aceita = servico.propostas.find((p) => p.status === 'aceita');
  const nome = aceita ? aceita.biqueiro_nome.split(' ')[0] : 'o biqueiro';
  // Estrelas feitas com <input type="radio">: funcionam com teclado (setas) e leitores de tela
  const estrelas = [5, 4, 3, 2, 1].map((n) => `
      <input type="radio" id="nota-${id}-${n}" name="nota" value="${n}" />
      <label for="nota-${id}-${n}" title="${n} estrela${n > 1 ? 's' : ''}"><span class="sr-only">${n} estrela${n > 1 ? 's' : ''}</span>★</label>`).join('');
  return `<form class="avaliacao-form" data-service-id="${id}" novalidate>
      <fieldset>
        <legend>Como foi o serviço de ${escaparHtml(nome)}?</legend>
        <div class="estrelas-input">${estrelas}</div>
      </fieldset>
      <textarea name="comentario" rows="2" maxlength="300" placeholder="Comentário (opcional)" aria-label="Comentário sobre o serviço"></textarea>
      <div class="alert-error" role="alert" hidden></div>
      <button type="submit" class="btn-mini">Enviar avaliação</button>
    </form>`;
}

/* ---------------- Visão do BIQUEIRO (propostas enviadas) ---------------- */
function htmlPropostaEnviada(p) {
  const local = [p.servico_cidade, p.servico_estado].filter(Boolean).join(' - ');
  const subtitulo = [`Cliente: ${p.cliente_nome}`, formatarReais(p.valor), local, formatarData(p.created_at)].filter(Boolean).join(' · ');
  let status = STATUS_PROPOSTA[p.status] || p.status;
  if (p.status === 'aceita' && p.servico_status === 'concluido') status = 'Concluído';
  const linha = linhaHistorico({
    titulo: p.servico_titulo,
    subtitulo,
    status,
    statusClasse: p.status === 'aceita' ? 'ok' : (p.status === 'recusada' ? 'muted' : ''),
    concluido: p.status === 'aceita',
  });
  // 4ª entrega: o biqueiro vê a avaliação que recebeu do cliente
  if (!p.avaliacao) return linha;
  return `<div class="history-group">${linha}
      <div class="proposals-list"><div class="avaliacao-feita">
        <span>Avaliação do cliente:</span>
        <span class="review-stars" aria-label="Nota ${Number(p.avaliacao.nota)} de 5">${estrelasTexto(p.avaliacao.nota)}</span>
        ${p.avaliacao.comentario ? `<span class="proposal-msg">"${escaparHtml(p.avaliacao.comentario)}"</span>` : ''}
      </div></div>
    </div>`;
}

// Título pequeno separando as seções (usado quando o biqueiro também publicou pedidos)
function tituloSecao(texto) {
  return `<p class="section-eyebrow" style="margin-top:12px;">${escaparHtml(texto)}</p>`;
}

async function loadHistorico() {
  const requestId = ++historicoRequestId;

  if (!state.currentUser) {
    historyEyebrow.textContent = 'Seus serviços';
    mensagemHistorico('Entre na sua conta para ver os serviços que você publicou e as propostas recebidas.', true);
    return;
  }

  carregandoHistorico();
  const ehBiqueiro = state.currentUser.role === 'biqueiro';
  historyEyebrow.textContent = ehBiqueiro ? 'Suas propostas' : 'Seus serviços';

  try {
    // Promise.all: busca as duas listas em paralelo. Quem contrata não
    // envia propostas, então nem pedimos essa lista para ele.
    const [pedidos, propostas] = await Promise.all([
      apiFetch('/api/services/mine'),
      ehBiqueiro ? apiFetch('/api/proposals/mine') : Promise.resolve([]),
    ]);
    if (requestId !== historicoRequestId) return; // chegou uma carga mais nova

    let html = '';
    if (ehBiqueiro) {
      html += propostas.length
        ? propostas.map(htmlPropostaEnviada).join('')
        : '<div class="history-empty"><p class="empty-message">Você ainda não enviou propostas. Veja os pedidos abertos na aba Feed.</p></div>';
      if (pedidos.length) html += tituloSecao('Pedidos que você publicou') + pedidos.map(htmlPedido).join('');
    } else {
      html += pedidos.length
        ? pedidos.map(htmlPedido).join('')
        : '<div class="history-empty"><p class="empty-message">Você ainda não publicou nenhum serviço. Use a aba Upload para criar o primeiro!</p></div>';
    }
    historyList.innerHTML = html;
  } catch (err) {
    if (requestId !== historicoRequestId) return;
    if (err.status === 401) {
      encerrarSessaoLocal();
      mensagemHistorico('Sua sessão expirou. Entre novamente para ver seu histórico.', true);
      return;
    }
    mensagemHistorico(err.message || 'Não foi possível carregar o histórico agora.');
  }
}

// Botões da lista (delegação de eventos: um único ouvinte para todos)
historyList.addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-acao]');
  if (!btn) return;
  const acao = btn.dataset.acao;

  if (acao === 'entrar') {
    requireAuthOrPrompt(() => selectTab('historico'));
    return;
  }

  // Confirmação antes de ações que não dá para desfazer
  const perguntas = {
    aceitar: 'Aceitar esta proposta? As outras propostas deste pedido serão recusadas.',
    concluir: 'Marcar este serviço como concluído?',
  };
  if (!confirm(perguntas[acao])) return;

  const rotas = {
    aceitar: `/api/proposals/${btn.dataset.id}/aceitar`,
    concluir: `/api/services/${btn.dataset.id}/concluir`,
  };

  btn.disabled = true;
  try {
    await apiFetch(rotas[acao], { method: 'PATCH' });
    mostrarAviso(acao === 'aceitar' ? 'Proposta aceita! O serviço foi agendado.' : 'Serviço concluído! Que tal avaliar o biqueiro?');
    loadHistorico(); // recarrega a lista com os status novos
  } catch (err) {
    btn.disabled = false;
    if (err.status === 401) {
      encerrarSessaoLocal();
      requireAuthOrPrompt(() => selectTab('historico'));
      showAuthError('Sua sessão expirou. Faça login novamente.');
      return;
    }
    mostrarAviso(err.message, 'erro'); // 4ª entrega: aviso na tela em vez de alert()
  }
});

// 4ª entrega: envio da avaliação (delegação: um único ouvinte para todos os formulários)
historyList.addEventListener('submit', async (e) => {
  const form = e.target.closest('.avaliacao-form');
  if (!form) return;
  e.preventDefault();
  const erroBox = form.querySelector('.alert-error');
  const escolhida = form.querySelector('input[name="nota"]:checked');
  if (!escolhida) {
    erroBox.textContent = 'Escolha de 1 a 5 estrelas antes de enviar.';
    erroBox.hidden = false;
    return;
  }
  const btn = form.querySelector('button[type="submit"]');
  btn.disabled = true;
  btn.textContent = 'Enviando...';
  erroBox.hidden = true;
  try {
    await apiFetch(`/api/services/${form.dataset.serviceId}/avaliar`, {
      method: 'POST',
      json: { nota: Number(escolhida.value), comentario: form.querySelector('[name="comentario"]').value },
    });
    mostrarAviso('Obrigado pela avaliação!');
    loadHistorico();
  } catch (err) {
    if (err.status === 401) {
      encerrarSessaoLocal();
      requireAuthOrPrompt(() => selectTab('historico'));
      showAuthError('Sua sessão expirou. Faça login novamente.');
      return;
    }
    erroBox.textContent = err.message;
    erroBox.hidden = false;
    btn.disabled = false;
    btn.textContent = 'Enviar avaliação';
  }
});
