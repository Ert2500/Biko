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
   Estado -> Cidade em cascata, usando a API pública e gratuita do IBGE.
   Não precisa de chave de API nem instalar nada — é só fetch mesmo.
   Docs: https://servicodados.ibge.gov.br/api/docs/localidades
------------------------------------------------------------------ */
const IBGE_BASE = 'https://servicodados.ibge.gov.br/api/v1/localidades';
const estadoSelect = document.getElementById('estado');
const cidadeSelect = document.getElementById('cidade');
let cidadesRequestId = 0; // número da última busca de cidades (evita mostrar a lista do estado errado)

async function carregarEstados() {
  try {
    const res = await fetch(`${IBGE_BASE}/estados?orderBy=nome`);
    if (!res.ok) throw new Error('IBGE indisponível'); // fetch não "estoura" sozinho em erro 500
    const estados = await res.json(); // [{ id, sigla, nome, regiao: {...} }, ...]
    estados.forEach((uf) => {
      const opt = document.createElement('option'); // cria <option>
      opt.value = uf.sigla; // o valor enviado é a sigla ("SP")...
      opt.textContent = uf.nome; // ...e o texto visível é o nome ("São Paulo")
      estadoSelect.appendChild(opt);
    });
  } catch (err) {
    // Sem internet ou API do IBGE fora do ar — não trava o resto do formulário.
    const opt = document.createElement('option');
    opt.textContent = 'Não foi possível carregar os estados';
    opt.disabled = true;
    estadoSelect.appendChild(opt);
  }
}

async function carregarCidades(uf) {
  const requestId = ++cidadesRequestId; // numera esta busca
  cidadeSelect.disabled = true;
  cidadeSelect.innerHTML = '<option value="">Carregando cidades...</option>';
  try {
    const res = await fetch(`${IBGE_BASE}/estados/${encodeURIComponent(uf)}/municipios?orderBy=nome`);
    if (!res.ok) throw new Error('IBGE indisponível');
    const cidades = await res.json(); // [{ id, nome, ... }, ...]
    // Se a pessoa trocou de estado enquanto esta busca rodava, ignora o resultado antigo
    if (requestId !== cidadesRequestId) return;
    cidadeSelect.innerHTML = '<option value="">Cidade</option>';
    cidades.forEach((cidade) => {
      const opt = document.createElement('option');
      opt.value = cidade.nome;
      opt.textContent = cidade.nome;
      cidadeSelect.appendChild(opt);
    });
    cidadeSelect.disabled = false; // libera a escolha
  } catch (err) {
    if (requestId !== cidadesRequestId) return;
    cidadeSelect.innerHTML = '<option value="">Não foi possível carregar as cidades</option>';
  }
}

// Volta o select de cidade para o estado inicial (vazio e travado)
function resetarCidades() {
  cidadesRequestId++; // invalida qualquer busca que ainda esteja rodando
  cidadeSelect.innerHTML = '<option value="">Cidade</option>';
  cidadeSelect.disabled = true;
}

estadoSelect.addEventListener('change', () => {
  if (estadoSelect.value) {
    carregarCidades(estadoSelect.value);
  } else {
    resetarCidades();
  }
});

carregarEstados();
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
