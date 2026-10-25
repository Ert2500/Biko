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
  const concluirHtml = servico.status === 'agendado'
    ? `<div><button type="button" class="btn-mini" data-acao="concluir" data-id="${Number(servico.id)}">Marcar como concluído</button></div>`
    : '';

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

/* ---------------- Visão do BIQUEIRO (propostas enviadas) ---------------- */
function htmlPropostaEnviada(p) {
  const local = [p.servico_cidade, p.servico_estado].filter(Boolean).join(' - ');
  const subtitulo = [`Cliente: ${p.cliente_nome}`, formatarReais(p.valor), local, formatarData(p.created_at)].filter(Boolean).join(' · ');
  let status = STATUS_PROPOSTA[p.status] || p.status;
  if (p.status === 'aceita' && p.servico_status === 'concluido') status = 'Concluído';
  return linhaHistorico({
    titulo: p.servico_titulo,
    subtitulo,
    status,
    statusClasse: p.status === 'aceita' ? 'ok' : (p.status === 'recusada' ? 'muted' : ''),
    concluido: p.status === 'aceita',
  });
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
    loadHistorico(); // recarrega a lista com os status novos
  } catch (err) {
    btn.disabled = false;
    if (err.status === 401) {
      encerrarSessaoLocal();
      requireAuthOrPrompt(() => selectTab('historico'));
      showAuthError('Sua sessão expirou. Faça login novamente.');
      return;
    }
    alert(err.message);
  }
});
