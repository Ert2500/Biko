# Biko
Trabalho da matéria de Pi: Desenvolvimento de Sistemas Web do 2ºSemestre de 2026. O trabalho consiste em criar um site que seja útil para a sociedade e que demonstre o conhecimento dos alunos sobre a linguagem HTML. Neste caso o projeto consiste de um site utilizado para facilitar o acesso a trabalhos de pessoas que não venham de empresas.

---

## BIKO — seu problema encontra quem resolve

App que conecta quem precisa de um serviço (usuário) com quem faz o serviço (biqueiro).

## Como rodar

1. Instale o Node.js (versão 18 ou mais nova) — nodejs.org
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

## Estrutura de pastas

```
BIKO_app_separado/
├── index.html                      esqueleto da página (só "espaços reservados")
├── componentes/                    cada parte do HTML num arquivo
│   ├── header-navegacao.html       logo, abas, botão Entrar, menu mobile
│   ├── inicio-hero.html            título principal + mascote tucano
│   ├── inicio-como-funciona.html   os 3 passos
│   ├── inicio-depoimentos.html     seção de depoimentos
│   ├── painel-upload-servico.html  formulário de novo pedido
│   ├── painel-feed.html            biqueiros (para quem contrata) / pedidos (para biqueiros)
│   ├── painel-historico.html       pedidos, propostas recebidas e enviadas
│   ├── footer.html                 rodapé
│   ├── modal-login-cadastro.html   janela de login e cadastro
│   └── modal-perfil-biqueiro.html  janela "Ver perfil"
├── icones/                         logo da aba do navegador (favicon: SVG, PNG, ICO e ícone de iPhone)
├── css/                            um arquivo de estilo por parte (mesmos nomes)
├── js/                             um arquivo de comportamento por parte
│   ├── carregar-componentes.js     monta a página e carrega os outros scripts
│   ├── estado-e-api.js             estado global + função apiFetch + ajudas
│   └── ...                         (header, inicio, painéis, modais, inicializacao)
├── api/                            servidor (Node + Express + SQLite)
│   ├── server.js                   rotas da API e entrega do site
│   ├── db.js                       tabelas do banco (criado sozinho em api/biko.db)
│   └── uploads/                    fotos enviadas (documentos ficam em pasta privada)
└── .launch/launch.json             atalho para ligar o servidor pelo painel de navegador do app do Claude
                                    (não é usado pelo site nem pela API; pode ser apagado sem problema)
```

## Rotas da API

| Método | Rota | Login? | O que faz |
|---|---|---|---|
| POST | `/api/auth/register` | não | Cadastro (multipart: nome, e-mail, senha, CPF, foto do documento; biqueiro também envia profissão e anos de experiência) |
| POST | `/api/auth/login` | não | Login (JSON: email, password) |
| POST | `/api/auth/logout` | sim | Sai da conta (invalida o token) |
| GET | `/api/auth/me` | sim | Dados de quem está logado |
| GET | `/api/biqueiros` | não | Lista de biqueiros (Feed de quem contrata) |
| POST | `/api/services` | sim | Publica um pedido (multipart, com foto opcional) |
| GET | `/api/services` | não | Pedidos abertos (Feed do biqueiro) |
| GET | `/api/services/mine` | sim | Meus pedidos + propostas recebidas |
| GET | `/api/services/:id/proposals` | sim (dono) | Propostas de um pedido |
| PATCH | `/api/services/:id/concluir` | sim (dono) | Marca um pedido agendado como concluído |
| POST | `/api/proposals` | sim (biqueiro) | Envia proposta (JSON: service_id, valor, mensagem) |
| GET | `/api/proposals/mine` | sim | Propostas que eu (biqueiro) enviei |
| PATCH | `/api/proposals/:id/aceitar` | sim (dono do pedido) | Aceita uma proposta (as outras viram recusadas) |

Rotas com login esperam o header `Authorization: Bearer <token>` (o token vem no login/cadastro).

## Fluxo completo

1. Usuário se cadastra e publica um pedido na aba **Upload**.
2. Biqueiro se cadastra, vê o pedido no **Feed** e envia uma proposta.
3. Usuário vê a proposta no **Histórico** e clica em **Aceitar** → pedido fica "Agendado".
4. Depois do serviço, o usuário clica em **Marcar como concluído**.
