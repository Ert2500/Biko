/* ============================================================
     js/painel-upload.js
     PAINEL DE UPLOAD: formulário "O que precisa ser feito?",
     estados/cidades do IBGE e envio do pedido para a API.
     HTML: componentes/painel-upload-servico.html
     API: POST /api/services (exige login)
  ============================================================ */

/* Upload panel */
const uploadForm = document.getElementById('upload-form');
const fotoInput = document.getElementById('foto');
const addPhotoLabel = document.getElementById('add-photo-label');
const categoriaSelect = document.getElementById('categoria');

// Mostra o nome do arquivo escolhido no lugar de "Adicionar foto"
fotoInput.addEventListener('change', () => { addPhotoLabel.textContent = fotoInput.files[0] ? fotoInput.files[0].name : 'Adicionar foto'; });

// Alterna entre o formulário ('form') e a tela "Pedido publicado!" ('success')
function showUploadView(name) {
  document.querySelectorAll('[data-panel="upload"] [data-view]').forEach((v) => v.classList.toggle('active', v.dataset.view === name));
}
showUploadView('form');
const uploadErrorBox = document.getElementById('upload-error');

/* ------------------------------------------------------------------
   Estado -> Cidade em cascata. Desde a 4ª entrega, a lógica fica em
   js/localidades.js e é reaproveitada pelo cadastro, pela janela
   "Minha conta" e pelo filtro do Feed (antes ela existia só aqui).
------------------------------------------------------------------ */
const estadoSelect = document.getElementById('estado');
const cidadeSelect = document.getElementById('cidade');
const localUpload = ligarSeletoresLocal(estadoSelect, cidadeSelect);

// Volta o select de cidade para o estado inicial (vazio e travado)
function resetarCidades() {
  localUpload.limpar();
}

// 4ª entrega: o pedido já começa com a cidade de quem está logado
// (a pessoa pode trocar, se o serviço for em outro lugar)
function preencherLocalDoUsuarioNoUpload() {
  const u = state.currentUser;
  if (u && u.estado && !estadoSelect.value) localUpload.definir(u.estado, u.cidade);
}
const btnPublicarServico = document.getElementById('btn-publicar-servico');
const btnPublicarLabel = document.getElementById('btn-publicar-label');

function showUploadError(message) {
  uploadErrorBox.textContent = message; // textContent: nunca interpreta HTML (seguro)
  uploadErrorBox.hidden = false;
}
function hideUploadError() {
  uploadErrorBox.hidden = true;
}

uploadForm.addEventListener('submit', async (e) => {
  e.preventDefault(); // impede o navegador de recarregar a página (comportamento padrão de <form>)
  hideUploadError();

  // Checagem no navegador antes de gastar uma chamada à API
  const foto = fotoInput.files[0];
  if (foto && foto.size > 5 * 1024 * 1024) {
    showUploadError('A foto pode ter no máximo 5 MB.');
    return;
  }

  btnPublicarServico.disabled = true; // evita clique duplo (pedido publicado 2x)
  btnPublicarLabel.innerHTML = '<span class="spinner"></span> Publicando...';

  try {
    // O backend agora exige um token válido nessa rota (requireAuth no
    // server.js). O apiFetch manda o token guardado no login/cadastro no
    // header Authorization — sem ele (ou se ele expirar), o servidor
    // devolve 401 antes mesmo de tentar salvar o serviço.
    // FormData(uploadForm) junta todos os campos do formulário + a foto.
    await apiFetch('/api/services', { method: 'POST', body: new FormData(uploadForm) });
    showUploadView('success');
  } catch (err) {
    if (err.status === 401) {
      // Sessão caiu (ex: token venceu) — pede login de novo, MAS mantém o
      // formulário preenchido: assim que logar, a pessoa volta ao Upload e
      // é só clicar em "Publicar" outra vez.
      encerrarSessaoLocal();
      requireAuthOrPrompt(() => selectTab('upload'));
      showAuthError('Sua sessão expirou. Faça login novamente para publicar.');
      showUploadError('Sua sessão expirou. Entre de novo e clique em "Publicar".');
    } else {
      showUploadError(err.message || 'Não foi possível publicar o serviço. Tente novamente.');
    }
  } finally {
    // "finally" roda sempre, deu certo ou errado: destrava o botão
    btnPublicarServico.disabled = false;
    btnPublicarLabel.textContent = 'Publicar';
  }
});

// Limpa o formulário inteiro (campos, foto, cidade, erro)
function limparFormularioUpload() {
  uploadForm.reset();
  addPhotoLabel.textContent = 'Adicionar foto';
  resetarCidades();
  hideUploadError();
  preencherLocalDoUsuarioNoUpload();
}

document.getElementById('btn-outro').addEventListener('click', () => {
  limparFormularioUpload();
  showUploadView('form');
});

// NOVO: depois de publicar, atalho para ver as propostas no Histórico
document.getElementById('btn-ver-historico').addEventListener('click', () => {
  limparFormularioUpload();
  showUploadView('form');
  selectTab('historico');
});

// NOVO: usado pelo botão "Solicitar serviço" do perfil do biqueiro.
// Abre o Upload já com a categoria (profissão do biqueiro) escolhida.
function abrirUploadComCategoria(categoria) {
  showUploadView('form');
  if (categoria) categoriaSelect.value = categoria;
  selectTab('upload');
  document.getElementById('titulo').focus({ preventScroll: true }); // cursor já no título
}
