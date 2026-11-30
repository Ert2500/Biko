# BIKO — seu problema encontra quem resolve

Trabalho da disciplina **PI: Desenvolvimento de Sistemas Web** (código 218040) do 2º semestre de 2026, Engenharia da Computação — PUC-Campinas. O trabalho consiste em criar um site que seja útil para a sociedade e que demonstre o conhecimento dos alunos em desenvolvimento web. Neste caso, o projeto é um site que facilita o acesso a trabalhos de pessoas que não vêm de empresas.

O BIKO conecta quem precisa de um serviço (**usuário**) a quem faz o serviço (**biqueiro**): eletricistas, pedreiros, encanadores e outros pequenos prestadores de serviço.

**Professor:** Fernando Luiz de Almeida Silveira · **Turma:** 101 · **Grupo 02**

**Site no GitHub Pages:** https://ert2500.github.io/Biko/ — as telas abrem sempre; cadastro, login, Feed e propostas usam o servidor que roda no notebook do grupo (pelo link fixo do ngrok) e só funcionam enquanto ele estiver ligado. Para rodar tudo no seu computador, veja "Como rodar".
O Pages publica a branch `gh-pages`: depois de atualizar o `main`, envie também para ela (`git push origin main:gh-pages`).

| Integrante | RA |
|---|---|
| Eric Picelli Stevanato | 26001973 |
| Felipe Caseli Oliveira | 26001169 |
| Luca Barbosa Barsanti | 26004012 |
| Matheus Albrechet Henklain | 26009002 |
| Pietro Sureira | 26001682 |

## Documentos das entregas

| Entrega | Arquivo |
|---|---|
| 1ª entrega — ideia do projeto | [documentos/1a_entrega_ideia_do_projeto.docx](documentos/1a_entrega_ideia_do_projeto.docx) |
| 2ª entrega — protótipo, planejamento e início da implementação | [documentos/2a_entrega_prototipo_e_planejamento.pdf](documentos/2a_entrega_prototipo_e_planejamento.pdf) |
| 3ª entrega — desenvolvimento | [documentos/3a_entrega_desenvolvimento.pdf](documentos/3a_entrega_desenvolvimento.pdf) |
| 4ª entrega — validação final do MVP | [documentos/4a_entrega_validacao_final.pdf](documentos/4a_entrega_validacao_final.pdf) |
| Relatório de curricularização da extensão | [documentos/relatorio_curricularizacao_extensao_MATHEUS_26009002.pdf](documentos/relatorio_curricularizacao_extensao_MATHEUS_26009002.pdf) · versão editável (Word): [documentos/relatorio de extensao MATHEUS 26009002 oficial.docx](<documentos/relatorio de extensao MATHEUS 26009002 oficial.docx>) |

## Como rodar

1. Instale o Node.js (versão 22 ou mais nova) — nodejs.org
2. No terminal, entre na pasta `api`:
   ```
   cd api
   ```
3. Instale as dependências (só na primeira vez):
   ```
   npm install
   ```
4. Ligue o servidor:
   ```
   npm start
   ```
5. Abra **http://biko.localhost:3000** no navegador.
   (É o mesmo que `http://localhost:3000` — os navegadores levam qualquer nome terminado
   em `.localhost` para o próprio computador, sem precisar configurar nada.)

> Abrir o `index.html` clicando duas vezes **não funciona**: a página monta as partes
> (componentes) com `fetch`, e o navegador bloqueia isso em arquivos locais (`file://`).

O banco de dados (`api/biko.db`) é criado sozinho na primeira vez que o servidor liga, já vazio.

### Acessar de outros aparelhos (notebook como servidor)

**Na mesma rede Wi-Fi:** com o servidor ligado, libere a porta 3000 no firewall do Windows
(uma vez só, num PowerShell aberto como administrador):

```
New-NetFirewallRule -DisplayName "BIKO 3000" -Direction Inbound -Protocol TCP -LocalPort 3000 -Action Allow -Profile Private
```

Deixe o Wi-Fi como **rede privada** e abra `http://<IP do notebook>:3000` nos outros aparelhos
(o IP aparece no comando `ipconfig`, ex: `192.168.1.10`). Nesse modo o botão
**Usar minha localização** não funciona, porque o navegador só libera o GPS em HTTPS ou em `localhost`.

**Pela internet (com HTTPS):** com o servidor ligado, abra outro terminal e crie um túnel:

```
cloudflared tunnel --url http://localhost:3000
```

Ele mostra um endereço `https://….trycloudflare.com` que qualquer pessoa pode abrir (o `ngrok http 3000`
também serve). O notebook precisa ficar ligado com o `npm start` rodando, e o site fica público
enquanto o túnel estiver aberto.

## Funcionalidades

- **Cadastro e login** como usuário ou biqueiro, com validação de CPF, foto do documento (guardada em pasta privada) e cidade; senhas criptografadas e sessão de 7 dias.
- **Upload de serviço:** título, categoria, estado e cidade (lista oficial do IBGE), detalhes e foto.
- **Feed local:** quem contrata vê os biqueiros; o biqueiro vê os pedidos abertos. A distância real entre as cidades é calculada e os resultados vêm do mais perto ao mais longe, com o botão **Usar minha localização** (GPS do navegador).
- **Filtros no Feed:** busca por texto, categoria, distância máxima e ordenação.
- **Propostas:** o biqueiro envia valor e mensagem; quem contratou aceita uma (as outras são recusadas) e depois marca o serviço como concluído.
- **Avaliações:** nota de 1 a 5 estrelas e comentário depois do serviço concluído; a média aparece no Feed e no perfil.
- **Minha conta:** editar cidade e apresentação, portfólio com até 8 fotos dos trabalhos e botão de sair.
- **Histórico** de pedidos, propostas e avaliações, para usuários e biqueiros.
- Site **responsivo** (computador, tablet e celular) e com recursos de acessibilidade.

## Tecnologias

- **Front-end:** HTML5, CSS3 e JavaScript puro (sem frameworks); fontes Poppins e Inter (Google Fonts); API de localidades do IBGE.
- **Back-end:** Node.js com Express, SQLite (better-sqlite3), bcryptjs (senhas) e multer (fotos).

## Estrutura de pastas

```
Biko/
├── index.html                      esqueleto da página (só "espaços reservados")
├── componentes/                    cada parte do HTML num arquivo
│   ├── header-navegacao.html       logo, abas, botão Entrar, menu mobile
│   ├── inicio-hero.html            título principal + mascote tucano
│   ├── inicio-como-funciona.html   os 3 passos
│   ├── inicio-depoimentos.html     seção de depoimentos
│   ├── painel-upload-servico.html  formulário de novo pedido
│   ├── painel-feed.html            biqueiros / pedidos, com a barra de filtros
│   ├── painel-historico.html       pedidos, propostas e avaliações
│   ├── footer.html                 rodapé
│   ├── modal-login-cadastro.html   janela de login e cadastro
│   ├── modal-perfil-biqueiro.html  janela "Ver perfil"
│   └── modal-minha-conta.html      janela "Minha conta" (perfil, portfólio, sair)
├── css/                            um arquivo de estilo por parte (mesmos nomes)
├── js/                             um arquivo de comportamento por parte
│   ├── carregar-componentes.js     monta a página e carrega os outros scripts
│   ├── estado-e-api.js             estado global + função apiFetch + ajudas
│   ├── localidades.js              estados/cidades, distância entre cidades e GPS
│   └── ...                         (header, início, painéis, modais, inicialização)
├── dados/municipios.json           coordenadas dos 5.571 municípios do IBGE (distância no Feed)
├── icones/                         logo da aba do navegador (favicon)
├── api/                            servidor (Node + Express + SQLite)
│   ├── server.js                   rotas da API e entrega do site
│   ├── db.js                       tabelas do banco (criado sozinho em api/biko.db)
│   └── uploads/                    fotos enviadas (criada sozinha; documentos ficam em pasta privada)
├── documentos/                     documentos de cada entrega e relatório de extensão
└── .launch/launch.json             atalho para ligar o servidor pelo app do Claude (não é usado pelo site)
```

## Rotas da API

| Método | Rota | Login? | O que faz |
|---|---|---|---|
| POST | `/api/auth/register` | não | Cadastro (multipart: nome, e-mail, senha, CPF, estado, cidade e foto do documento; biqueiro também envia profissão e anos de experiência) |
| POST | `/api/auth/login` | não | Login (JSON: email, password) |
| POST | `/api/auth/logout` | sim | Sai da conta (invalida o token) |
| GET | `/api/auth/me` | sim | Dados de quem está logado |
| PATCH | `/api/auth/me` | sim | Edita apresentação (bio), estado e cidade — janela "Minha conta" |
| GET | `/api/biqueiros` | não | Lista de biqueiros com portfólio e avaliações (Feed de quem contrata) |
| POST | `/api/services` | sim | Publica um pedido (multipart, com foto opcional) |
| GET | `/api/services` | não | Pedidos abertos (Feed do biqueiro) |
| GET | `/api/services/mine` | sim | Meus pedidos + propostas recebidas |
| GET | `/api/services/:id/proposals` | sim (dono) | Propostas de um pedido |
| PATCH | `/api/services/:id/concluir` | sim (dono) | Marca um pedido agendado como concluído |
| POST | `/api/services/:id/avaliar` | sim (dono) | Avalia o biqueiro (nota 1 a 5 + comentário) depois de concluído |
| POST | `/api/proposals` | sim (biqueiro) | Envia proposta (JSON: service_id, valor, mensagem) |
| GET | `/api/proposals/mine` | sim | Propostas que eu (biqueiro) enviei |
| PATCH | `/api/proposals/:id/aceitar` | sim (dono do pedido) | Aceita uma proposta (as outras viram recusadas) |
| GET | `/api/portfolio/mine` | sim | Fotos do portfólio do biqueiro logado |
| POST | `/api/portfolio` | sim (biqueiro) | Envia uma foto ao portfólio (multipart: foto, legenda; máx. 8 fotos) |
| DELETE | `/api/portfolio/:id` | sim (dono) | Apaga uma foto do portfólio |

Rotas com login esperam o header `Authorization: Bearer <token>` (o token vem no login/cadastro).

## Fluxo completo

1. O usuário se cadastra e publica um pedido na aba **Upload**.
2. O biqueiro se cadastra, vê o pedido no **Feed** e envia uma proposta.
3. O usuário vê a proposta no **Histórico** e clica em **Aceitar** → o pedido fica "Agendado".
4. Depois do serviço, o usuário clica em **Marcar como concluído**.
5. Em seguida, o usuário dá de 1 a 5 estrelas (e um comentário) ao biqueiro.

> Se você já tinha um `biko.db` antigo, as tabelas e colunas novas são criadas sozinhas.
> Contas antigas aparecem como "Local não informado" até a pessoa escolher a cidade em **Minha conta**.
