/* ============================================================
     js/carregar-componentes.js — MONTA A PÁGINA
     ------------------------------------------------------------
     1) Procura no index.html todas as <div data-componente="...">.
     2) Busca (fetch) o arquivo HTML de cada uma, todas ao mesmo tempo.
     3) Troca cada div pelo HTML que veio do arquivo.
     4) Só DEPOIS disso carrega os outros scripts, um de cada vez, na
        ordem da lista SCRIPTS — porque eles procuram elementos (botões,
        formulários...) que só existem depois do passo 3.
  ============================================================ */

// Ordem importa: estado-e-api.js primeiro (os outros usam o que ele define)
// e inicializacao.js por último (ele "liga" o app).
const SCRIPTS = [
  'js/estado-e-api.js', // estado global, endereço da API e funções de ajuda
  'js/header-navegacao.js', // abas, menu mobile e troca de telas
  'js/inicio.js', // animações do "Como funciona" e depoimentos
  'js/painel-upload.js', // formulário de novo pedido (+ estados/cidades do IBGE)
  'js/painel-feed.js', // lista de biqueiros / pedidos e envio de propostas
  'js/painel-historico.js', // pedidos, propostas recebidas/enviadas
  'js/modal-login-cadastro.js', // login, cadastro e sessão
  'js/modal-perfil-biqueiro.js', // janela "Ver perfil"
  'js/inicializacao.js', // primeira tela + restaura login salvo
];

// Busca um componente e devolve o texto HTML dele
async function buscarComponente(caminho) {
  const res = await fetch(caminho); // pede o arquivo ao servidor
  if (!res.ok) throw new Error(`Não encontrei o componente ${caminho} (erro ${res.status})`);
  return res.text(); // o conteúdo do arquivo, como texto
}

// Carrega UM script e só "resolve" a Promise quando ele terminar de rodar
function carregarScript(src) {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script'); // cria <script>
    script.src = src; // aponta para o arquivo
    script.onload = resolve; // terminou de carregar e executar -> segue
    script.onerror = () => reject(new Error(`Não consegui carregar ${src}`));
    document.body.appendChild(script); // colocar na página dispara o download
  });
}

// Mostra um aviso na tela quando algo dá muito errado na montagem
function mostrarErroDeMontagem(mensagem) {
  const aviso = document.createElement('div');
  aviso.style.cssText = 'max-width:640px;margin:48px auto;padding:24px;border-radius:16px;background:#fff;font-family:sans-serif;line-height:1.6;color:#585D5D;';
  aviso.innerHTML = `
    <h2 style="margin-top:0">Não foi possível montar a página</h2>
    <p>${mensagem}</p>
    <p>Se você abriu o <code>index.html</code> clicando duas vezes no arquivo, o navegador bloqueia o
    carregamento dos componentes. Abra pelo servidor:</p>
    <ol>
      <li>No terminal, entre na pasta <code>api</code></li>
      <li>Rode <code>npm install</code> (só na primeira vez) e depois <code>npm start</code></li>
      <li>Abra <a href="http://biko.localhost:3000">http://biko.localhost:3000</a></li>
    </ol>`;
  document.body.prepend(aviso); // coloca o aviso no topo da página
}

// Função principal: monta tudo
async function montarPagina() {
  const espacos = [...document.querySelectorAll('[data-componente]')]; // todas as divs reservadas

  try {
    // Promise.all = busca TODOS os arquivos em paralelo (mais rápido que um por um)
    const htmls = await Promise.all(espacos.map((el) => buscarComponente(el.dataset.componente)));

    // Troca cada div reservada pelo HTML correspondente
    espacos.forEach((el, i) => {
      el.outerHTML = htmls[i]; // outerHTML substitui a própria div (não só o conteúdo dela)
    });
  } catch (err) {
    console.error(err);
    mostrarErroDeMontagem(err.message);
    return; // sem os componentes, não adianta carregar os scripts
  }

  // Agora sim: carrega os scripts, um depois do outro (await dentro do for)
  try {
    for (const src of SCRIPTS) {
      await carregarScript(src);
    }
  } catch (err) {
    console.error(err);
    mostrarErroDeMontagem(err.message);
  }
}

montarPagina(); // começa!
