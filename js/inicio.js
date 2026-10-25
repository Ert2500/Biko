/* ============================================================
     js/inicio.js
     PÁGINA INICIAL: botão do hero, animação de entrada dos cards
     "Como funciona" e criação dos cards de depoimentos.
     HTML: componentes/inicio-hero.html, inicio-como-funciona.html,
           inicio-depoimentos.html
  ============================================================ */

/* ------------------------------- HERO -------------------------------- */
// "Publicar um serviço" leva ao Upload — mas pede login antes, se precisar
document.getElementById('btn-publicar').addEventListener('click', () => {
  requireAuthOrPrompt(() => selectTab('upload'));
});

// IntersectionObserver "vigia" elementos e avisa quando eles entram na
// tela. Usamos isso para animar os cards só quando a pessoa rola até eles.
// threshold 0.15 = dispara quando 15% do card já está visível.
function animarQuandoAparecer(seletor) {
  const elementos = document.querySelectorAll(seletor);

  // Navegadores muito antigos não têm IntersectionObserver: mostra tudo direto
  if (!('IntersectionObserver' in window)) {
    elementos.forEach((el) => el.classList.add('in-view'));
    return;
  }

  const observer = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        entry.target.classList.add('in-view'); // a classe dispara a animação (CSS)
        observer.unobserve(entry.target); // anima uma vez só
      }
    });
  }, { threshold: 0.15 });
  elementos.forEach((el) => observer.observe(el));
}

/* --------------------------- HOW IT WORKS ----------------------------- */
animarQuandoAparecer('.step-card');

/* ----------------------------- TESTIMONIALS --------------------------- */
(function renderTestimonials() {
  // Depoimentos fixos (conteúdo de divulgação da página inicial)
  const avaliacoes = [
    { nome: "Letícia Alves", papel: "Contratou um eletricista", texto: "Publiquei o serviço de noite e na manhã seguinte já tinha três orçamentos. Não podia ser mais fácil!" },
    { nome: "Roberto Damas", papel: "Contratou um pedreiro", texto: "Gostei de ver as avaliações e o portfólio antes de fechar. O biqueiro foi pontual e o acabamento ficou perfeito." },
    { nome: "Camila Freitas", papel: "Contratou um encanador", texto: "Resolveu um vazamento em menos de duas horas depois do upload. A BIKO virou meu app de confiança." },
  ];
  const starSvg = `<svg viewBox="0 0 24 24" stroke="none" aria-hidden="true"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>`;
  const grid = document.getElementById('testimonials-grid');
  avaliacoes.forEach((a, i) => {
    const fig = document.createElement('figure'); // <figure> = conteúdo com legenda (o autor)
    fig.className = 'testimonial-card';
    fig.style.setProperty('--step-delay', (i * 100) + 'ms'); // 0ms, 100ms, 200ms: entram um de cada vez
    // starSvg.repeat(5) = 5 estrelas. escaparHtml protege caso o texto um dia venha da API.
    fig.innerHTML = `<div class="stars" role="img" aria-label="5 de 5 estrelas">${starSvg.repeat(5)}</div><blockquote class="testimonial-quote">"${escaparHtml(a.texto)}"</blockquote><figcaption class="testimonial-author"><strong>${escaparHtml(a.nome)}</strong><small>${escaparHtml(a.papel)}</small></figcaption>`;
    grid.appendChild(fig);
  });
  animarQuandoAparecer('.testimonial-card');
})();
