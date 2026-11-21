/* ============================================================
     js/modal-perfil-biqueiro.js
     BIQUEIRO PROFILE: preenche e abre a janela "Ver perfil" com os
     dados de um biqueiro do Feed (vindos de GET /api/biqueiros).
     4ª entrega: cidade, portfólio com legendas e avaliações reais.
     HTML: componentes/modal-perfil-biqueiro.html
  ============================================================ */
const profileOverlay = document.getElementById('profile-overlay');
const profileModal = document.getElementById('profile-modal');
const starSvgSmall = `<svg viewBox="0 0 24 24" stroke="none" aria-hidden="true" style="width:13px;height:13px;fill:#E4B17D;"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>`;
let biqueiroAberto = null; // biqueiro exibido agora (usado pelo "Solicitar serviço")

function openBiqueiroProfile(b) {
  if (!b) return;
  biqueiroAberto = b;
  const media = mediaAvaliacao(b); // função do js/painel-feed.js
  // textContent (e não innerHTML) para textos simples: nunca interpreta HTML
  document.getElementById('profile-avatar').textContent = ICONE_PROFISSAO[b.profissao] || '🛠';
  document.getElementById('profile-name').textContent = b.name || '';
  document.getElementById('profile-profissao').textContent = b.profissao || 'Biqueiro';
  document.getElementById('profile-experiencia').textContent = `${textoAnos(b.anos_experiencia)} de experiência`;
  const qtd = (b.avaliacoes || []).length;
  document.getElementById('profile-media').textContent = media > 0
    ? `${media.toFixed(1).replace('.', ',')} · ${qtd} ${qtd === 1 ? 'avaliação' : 'avaliações'}`
    : 'Novo';
  // 4ª entrega: cidade onde o biqueiro atende
  const localEl = document.getElementById('profile-local');
  localEl.textContent = [b.cidade, b.estado].filter(Boolean).join(' - ');
  localEl.hidden = !b.cidade;

  // Bio: só aparece se existir
  const bioEl = document.getElementById('profile-bio');
  bioEl.textContent = b.bio || '';
  bioEl.hidden = !b.bio;

  // "Habilidades": por enquanto mostramos a profissão e quantos serviços já fechou pela BIKO
  const habilidades = [];
  if (b.profissao) habilidades.push(b.profissao);
  if (b.servicos_fechados) habilidades.push(`${b.servicos_fechados} serviço(s) fechado(s) pela BIKO`);
  const skillsBlock = document.getElementById('skills-block');
  document.getElementById('skills-list').innerHTML = habilidades.map((h) => `<span class="skill-chip">${escaparHtml(h)}</span>`).join('');
  skillsBlock.hidden = !habilidades.length;

  const portfolioBlock = document.getElementById('portfolio-block');
  // 4ª entrega: fotos REAIS do portfólio, cada uma com a legenda escrita pelo biqueiro
  if (b.portfolio && b.portfolio.length) {
    document.getElementById('portfolio-grid').innerHTML = b.portfolio.map((f) => `
      <figure>
        <img src="${escaparHtml(urlDaApi(f.foto))}" alt="${escaparHtml(f.legenda || 'Trabalho do biqueiro')}" loading="lazy" />
        ${f.legenda ? `<figcaption>${escaparHtml(f.legenda)}</figcaption>` : ''}
      </figure>`).join('');
    portfolioBlock.hidden = false;
  } else portfolioBlock.hidden = true;

  const reviewsBlock = document.getElementById('reviews-block');
  if (b.avaliacoes && b.avaliacoes.length) {
    // 4ª entrega: avaliações REAIS (nota de 1 a 5, comentário e data)
    document.getElementById('reviews-list').innerHTML = b.avaliacoes.map((a) => `
      <div class="review-item">
        <div class="review-top">
          <strong>${escaparHtml(a.cliente || 'Cliente')}</strong>
          <span class="review-score" aria-label="Nota ${Number(a.nota)} de 5"><span class="review-stars" aria-hidden="true">${estrelasTexto(a.nota)}</span></span>
        </div>
        ${a.comentario ? `<p class="review-comment">${escaparHtml(a.comentario)}</p>` : ''}
        <span class="review-date">${escaparHtml(formatarData(a.created_at))}</span>
      </div>`).join('');
    reviewsBlock.hidden = false;
  } else reviewsBlock.hidden = true;

  profileOverlay.classList.add('open');
  document.body.classList.add('modal-open'); // trava a rolagem da página por trás
  document.getElementById('profile-close').focus(); // foco dentro da janela (teclado)
}
function closeBiqueiroProfile() {
  profileOverlay.classList.remove('open');
  document.body.classList.remove('modal-open');
}
profileOverlay.addEventListener('mousedown', (e) => { if (e.target === profileOverlay) closeBiqueiroProfile(); });
profileModal.addEventListener('mousedown', (e) => e.stopPropagation());
document.getElementById('profile-close').addEventListener('click', closeBiqueiroProfile);

// "Solicitar serviço" (antes não fazia nada): fecha o perfil e abre o
// Upload com a categoria do biqueiro já escolhida (pede login se precisar)
document.getElementById('btn-solicitar').addEventListener('click', () => {
  const categoria = biqueiroAberto ? biqueiroAberto.profissao : null;
  closeBiqueiroProfile();
  requireAuthOrPrompt(() => abrirUploadComCategoria(categoria));
});

// Tecla Esc fecha qualquer janela aberta (perfil ou login)
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (profileOverlay.classList.contains('open')) closeBiqueiroProfile();
  if (authOverlay.classList.contains('open')) closeAuthModal();
});
