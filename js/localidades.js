/* ============================================================
     js/localidades.js — 4ª entrega
     Tudo o que envolve LUGAR, reaproveitado por várias partes:
       - Estado -> Cidade em cascata (Upload, Cadastro, Minha conta e
         filtro do Feed), usando a API pública do IBGE;
       - Coordenadas (latitude/longitude) da sede de cada cidade, lidas
         do arquivo dados/municipios.json, para calcular a distância
         entre quem contrata e quem faz o serviço;
       - "Usar minha localização" (Geolocation API do navegador).
     Se a API do IBGE estiver fora do ar, as listas de estados e cidades
     vêm do mesmo arquivo local — o formulário nunca fica travado.
  ============================================================ */
const IBGE_BASE = 'https://servicodados.ibge.gov.br/api/v1/localidades';

let municipiosPromise = null; // o arquivo local só é baixado uma vez (na primeira vez que alguém precisa)

// Carrega dados/municipios.json: { estados: [{sigla, nome}], municipios: { "SP": [["Campinas", lat, lon], ...] } }
function carregarMunicipiosLocais() {
  if (!municipiosPromise) {
    municipiosPromise = fetch('dados/municipios.json')
      .then((res) => { if (!res.ok) throw new Error('arquivo indisponível'); return res.json(); })
      .catch((err) => { municipiosPromise = null; throw err; }); // deixa tentar de novo numa próxima vez
  }
  return municipiosPromise;
}

// Lista de estados: IBGE primeiro, arquivo local se o IBGE falhar
async function buscarEstados() {
  try {
    const res = await fetch(`${IBGE_BASE}/estados?orderBy=nome`);
    if (!res.ok) throw new Error('IBGE indisponível'); // fetch não "estoura" sozinho em erro 500
    return (await res.json()).map((uf) => ({ sigla: uf.sigla, nome: uf.nome }));
  } catch (_) {
    const dados = await carregarMunicipiosLocais();
    return dados.estados;
  }
}

// Lista de cidades de um estado (só os nomes)
async function buscarCidades(uf) {
  try {
    const res = await fetch(`${IBGE_BASE}/estados/${encodeURIComponent(uf)}/municipios?orderBy=nome`);
    if (!res.ok) throw new Error('IBGE indisponível');
    return (await res.json()).map((c) => c.nome);
  } catch (_) {
    const dados = await carregarMunicipiosLocais();
    return (dados.municipios[uf] || []).map((m) => m[0]);
  }
}

let estadosCache = null; // a lista de estados é a mesma para todos os formulários
function estadosUmaVez() {
  if (!estadosCache) estadosCache = buscarEstados().catch((err) => { estadosCache = null; throw err; });
  return estadosCache;
}

/* ------------------------------------------------------------------
   ligarSeletoresLocal(estadoSelect, cidadeSelect, opcoes)
   Liga um par de <select> (estado e cidade) em cascata e devolve um
   pequeno "controle" com:
     - definir(uf, cidade): já deixa um estado/cidade escolhidos;
     - limpar(): volta ao estado inicial (cidade vazia e travada);
     - pronto: Promise que termina quando a lista de estados chegou.
   opcoes.textoCidade: texto da primeira opção do select de cidade.
------------------------------------------------------------------ */
function ligarSeletoresLocal(estadoSelect, cidadeSelect, opcoes = {}) {
  const textoCidade = opcoes.textoCidade || 'Cidade';
  let requestId = 0; // número da última busca de cidades (evita mostrar a lista do estado errado)

  async function preencherCidades(uf, cidadeEscolhida) {
    const id = ++requestId;
    cidadeSelect.disabled = true;
    cidadeSelect.innerHTML = '<option value="">Carregando cidades...</option>';
    try {
      const cidades = await buscarCidades(uf);
      if (id !== requestId) return; // a pessoa trocou de estado no meio: ignora esta lista
      cidadeSelect.innerHTML = `<option value="">${escaparHtml(textoCidade)}</option>`;
      cidades.forEach((nome) => {
        const opt = document.createElement('option');
        opt.value = nome;
        opt.textContent = nome;
        cidadeSelect.appendChild(opt);
      });
      if (cidadeEscolhida) cidadeSelect.value = cidadeEscolhida;
      cidadeSelect.disabled = false;
    } catch (_) {
      if (id !== requestId) return;
      cidadeSelect.innerHTML = '<option value="">Não foi possível carregar as cidades</option>';
    }
  }

  function limpar() {
    requestId++; // invalida qualquer busca que ainda esteja rodando
    cidadeSelect.innerHTML = `<option value="">${escaparHtml(textoCidade)}</option>`;
    cidadeSelect.disabled = true;
  }

  const pronto = estadosUmaVez().then((estados) => {
    estados.forEach((uf) => {
      const opt = document.createElement('option');
      opt.value = uf.sigla; // o valor enviado é a sigla ("SP")...
      opt.textContent = uf.nome; // ...e o texto visível é o nome ("São Paulo")
      estadoSelect.appendChild(opt);
    });
  }).catch(() => {
    const opt = document.createElement('option');
    opt.textContent = 'Não foi possível carregar os estados';
    opt.disabled = true;
    estadoSelect.appendChild(opt);
  });

  estadoSelect.addEventListener('change', () => {
    if (estadoSelect.value) preencherCidades(estadoSelect.value);
    else limpar();
    // avisa quem estiver ouvindo (ex.: o filtro do Feed) que o local mudou
    cidadeSelect.dispatchEvent(new Event('change', { bubbles: true }));
  });

  async function definir(uf, cidade) {
    await pronto;
    if (!uf) { estadoSelect.value = ''; limpar(); return; }
    estadoSelect.value = uf;
    await preencherCidades(uf, cidade);
  }

  limpar();
  return { definir, limpar, pronto };
}

/* ----------------------- DISTÂNCIA ENTRE CIDADES ----------------------- */

// Tira acentos e maiúsculas: "São Paulo" -> "sao paulo" (para comparar nomes)
function normalizarNome(nome) {
  return String(nome || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}

// Devolve { lat, lon } da sede da cidade, ou null se não achar
async function coordenadasDaCidade(uf, cidade) {
  if (!uf || !cidade) return null;
  const dados = await carregarMunicipiosLocais();
  const alvo = normalizarNome(cidade);
  const achada = (dados.municipios[uf] || []).find((m) => normalizarNome(m[0]) === alvo);
  return achada ? { lat: achada[1], lon: achada[2] } : null;
}

// Fórmula de Haversine: distância "em linha reta" (km) entre dois pontos do globo
function distanciaKm(a, b) {
  const R = 6371; // raio médio da Terra em km
  const rad = (g) => (g * Math.PI) / 180; // graus -> radianos
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

// "a 0 km" fica estranho: na mesma cidade mostramos "Na sua cidade"
function textoDistancia(km) {
  if (km == null) return '';
  if (km < 1) return 'Na sua cidade';
  return `a ${Math.round(km).toLocaleString('pt-BR')} km`;
}

// Acha a cidade (sede de município) mais próxima de um ponto do GPS
async function cidadeMaisProxima(lat, lon) {
  const dados = await carregarMunicipiosLocais();
  let melhor = null;
  Object.entries(dados.municipios).forEach(([uf, lista]) => {
    lista.forEach(([nome, la, lo]) => {
      const d = distanciaKm({ lat, lon }, { lat: la, lon: lo });
      if (!melhor || d < melhor.d) melhor = { uf, cidade: nome, d };
    });
  });
  return melhor; // { uf, cidade, d }
}

// Pede a posição ao navegador (o navegador pergunta à pessoa se ela permite)
function pedirPosicaoAtual() {
  return new Promise((resolve, reject) => {
    if (!('geolocation' in navigator)) {
      reject(new Error('Seu navegador não permite usar a localização.'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lon: pos.coords.longitude }),
      (err) => reject(new Error(err.code === 1
        ? 'Você não permitiu o uso da localização. Escolha sua cidade na lista.'
        : 'Não foi possível descobrir sua localização agora. Escolha sua cidade na lista.')),
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 },
    );
  });
}
