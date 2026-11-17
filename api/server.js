// server.js — backend do BIKO, agora com banco de dados persistente (SQLite)
//
// A diferença principal em relação à versão anterior: em vez de guardar
// usuários e serviços em arrays (que sumiam ao reiniciar o servidor), agora
// cada operação de "salvar" ou "buscar" vira uma consulta SQL de verdade
// no arquivo biko.db (gerenciado pelo db.js).
//
// NOVO na 4ª entrega (v3):
//   - Cidade e estado no cadastro (Feed local por distância).
//   - Portfólio com fotos dos trabalhos do biqueiro (tabela `portfolio`).
//   - Avaliações de 1 a 5 estrelas após o serviço concluído (tabela `reviews`).
//   - Edição do perfil (bio, cidade e estado) pela janela "Minha conta".
//
// NOVO na versão anterior (v2):
//   - As sessões (tokens de login) agora também ficam no banco (tabela
//     `sessions`), com validade de 7 dias. Reiniciar o servidor NÃO desloga
//     mais ninguém.
//   - O próprio servidor entrega o site (index.html, css/, js/, componentes/).
//     Basta rodar `npm start` e abrir http://biko.localhost:3000 — sem CORS e sem
//     precisar de Live Server.
//   - Rotas novas: lista de biqueiros (Feed real, sem dados falsos),
//     histórico do usuário/biqueiro, aceitar proposta, concluir serviço,
//     logout.
//   - Uploads mais seguros: só imagens, até 5 MB, e a foto do DOCUMENTO
//     (CPF) fica numa pasta privada que NÃO é servida publicamente.

const express = require('express'); // framework que cria o servidor HTTP e as rotas
const cors = require('cors'); // libera o navegador a chamar a API vindo de outra origem
const multer = require('multer'); // lê formulários multipart/form-data (com arquivos)
const path = require('path'); // monta caminhos de arquivo de forma segura
const fs = require('fs'); // cria pastas / mexe com arquivos
const crypto = require('crypto'); // gera tokens aleatórios seguros
const bcrypt = require('bcryptjs'); // transforma a senha num hash (nunca salvamos a senha pura)
const db = require('./db'); // conexão com o SQLite (ver db.js)

const app = express(); // cria a aplicação Express
const PORT = process.env.PORT || 3000; // porta do servidor (pode ser trocada por variável de ambiente)
const SESSION_DAYS = 7; // quantos dias um login continua válido
const FRONTEND_DIR = path.join(__dirname, '..'); // pasta do site (um nível acima de api/)

// ---------------------------------------------------------------
// Pastas de upload
// ---------------------------------------------------------------
// uploads/servicos   -> fotos dos pedidos (PÚBLICAS: aparecem no Feed)
// uploads/documentos -> fotos de documento do cadastro (PRIVADAS: nunca
//                       são servidas pelo express.static — contêm CPF!)
const uploadsDir = path.join(__dirname, 'uploads');
const servicosDir = path.join(uploadsDir, 'servicos');
const documentosDir = path.join(uploadsDir, 'documentos');
const portfolioDir = path.join(uploadsDir, 'portfolio'); // fotos do portfólio (PÚBLICAS: aparecem no perfil)
[uploadsDir, servicosDir, documentosDir, portfolioDir].forEach((dir) => {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true }); // cria a pasta se ainda não existir
});

// Extensões aceitas para cada tipo de imagem (o nome do arquivo salvo
// ganha a extensão certa, então o navegador consegue abrir a imagem)
const IMAGE_EXT = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/gif': '.gif' };

// Fábrica de "upload" do multer: cada uma salva numa pasta diferente
function criarUpload(destino) {
  return multer({
    storage: multer.diskStorage({
      destination: destino, // pasta onde o arquivo será gravado
      // Nome aleatório (nunca usamos o nome original: ele pode conter
      // caracteres estranhos ou tentar algo como "../../server.js")
      filename: (req, file, cb) => cb(null, crypto.randomBytes(16).toString('hex') + IMAGE_EXT[file.mimetype]),
    }),
    limits: { fileSize: 5 * 1024 * 1024 }, // no máximo 5 MB por arquivo
    // Só deixa passar imagens; qualquer outra coisa vira erro 400
    fileFilter: (req, file, cb) => {
      if (IMAGE_EXT[file.mimetype]) cb(null, true);
      else cb(new HttpError(400, 'Envie apenas imagens (JPG, PNG, WEBP ou GIF).'));
    },
  });
}
const uploadServico = criarUpload(servicosDir);
const uploadDocumento = criarUpload(documentosDir);
const uploadPortfolio = criarUpload(portfolioDir);
const MAX_FOTOS_PORTFOLIO = 8; // limite de fotos no portfólio de cada biqueiro

// Erro com código HTTP embutido — facilita responder 400/403/404 no
// "tratador de erros" lá no final do arquivo
class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// O Express 4 não captura erros de funções async sozinho: se um `await`
// falhar, a requisição ficaria pendurada. Este "embrulho" repassa qualquer
// erro pro tratador central (next(err)).
const rota = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

app.use(cors()); // libera chamadas de outras origens (ex: Live Server na porta 5500)
app.use(express.json({ limit: '100kb' })); // entende corpo JSON (com limite de tamanho)
app.use('/uploads/servicos', express.static(servicosDir)); // fotos de pedidos são públicas
app.use('/uploads/portfolio', express.static(portfolioDir)); // fotos do portfólio também são públicas

// ---------------------------------------------------------------
// Consultas preparadas (prepared statements)
// ---------------------------------------------------------------
// db.prepare(...) compila a consulta SQL uma única vez; .run()/.get()/.all()
// só passam os valores depois. Isso é mais rápido E mais seguro do que
// montar a string SQL na mão (evita SQL injection, um dos bugs de segurança
// mais clássicos que existe — vale já ir pegando o hábito certo).
const stmts = {
  findUserByEmail: db.prepare('SELECT * FROM users WHERE email = ?'),
  findUserById: db.prepare('SELECT * FROM users WHERE id = ?'),
  findUserByDocument: db.prepare('SELECT id FROM users WHERE document_number = ?'),
  insertUser: db.prepare(`
    INSERT INTO users (name, email, password_hash, role, document_number, document_photo, profissao, anos_experiencia, estado, cidade)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `),
  listUsers: db.prepare('SELECT id, name, email, role, created_at FROM users ORDER BY created_at DESC'),

  // Sessões (login) — agora no banco
  insertSession: db.prepare(`INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, datetime('now', ?))`),
  findSession: db.prepare(`SELECT * FROM sessions WHERE token = ? AND expires_at > datetime('now')`),
  deleteSession: db.prepare('DELETE FROM sessions WHERE token = ?'),

  // Biqueiros (Feed do usuário). Nunca devolvemos e-mail, CPF ou senha aqui.
  // A subconsulta conta quantos serviços cada biqueiro já fechou.
  listBiqueiros: db.prepare(`
    SELECT users.id, users.name, users.profissao, users.anos_experiencia, users.bio, users.created_at,
      users.estado, users.cidade,
      (SELECT COUNT(*) FROM proposals WHERE proposals.biqueiro_id = users.id AND proposals.status = 'aceita') AS servicos_fechados
    FROM users
    WHERE users.role = 'biqueiro'
    ORDER BY users.created_at DESC
  `),

  insertService: db.prepare(`
    INSERT INTO services (titulo, categoria, detalhes, estado, cidade, foto, author_id)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `),
  // Feed do biqueiro: só pedidos ABERTOS. O "?" recebe o id de quem está
  // olhando, pra marcar os pedidos em que ele já mandou proposta (ja_enviei = 1).
  listOpenServices: db.prepare(`
    SELECT services.*, users.name AS autor_nome,
      EXISTS (SELECT 1 FROM proposals WHERE proposals.service_id = services.id AND proposals.biqueiro_id = ?) AS ja_enviei
    FROM services
    JOIN users ON users.id = services.author_id
    WHERE services.status = 'aberto'
    ORDER BY services.created_at DESC
  `),
  findServiceById: db.prepare('SELECT * FROM services WHERE id = ?'),
  listServicesByAuthor: db.prepare('SELECT * FROM services WHERE author_id = ? ORDER BY created_at DESC'),
  setServiceStatus: db.prepare('UPDATE services SET status = ? WHERE id = ?'),

  insertProposal: db.prepare(`
    INSERT INTO proposals (service_id, biqueiro_id, valor, mensagem)
    VALUES (?, ?, ?, ?)
  `),
  listProposalsByService: db.prepare(`
    SELECT proposals.*, users.name AS biqueiro_nome, users.profissao AS biqueiro_profissao
    FROM proposals
    JOIN users ON users.id = proposals.biqueiro_id
    WHERE proposals.service_id = ?
    ORDER BY proposals.valor ASC
  `),
  // Histórico do biqueiro: as propostas que ELE enviou, com dados do pedido
  listProposalsByBiqueiro: db.prepare(`
    SELECT proposals.*, services.titulo AS servico_titulo, services.categoria AS servico_categoria,
      services.cidade AS servico_cidade, services.estado AS servico_estado, services.status AS servico_status,
      users.name AS cliente_nome
    FROM proposals
    JOIN services ON services.id = proposals.service_id
    JOIN users ON users.id = services.author_id
    WHERE proposals.biqueiro_id = ?
    ORDER BY proposals.created_at DESC
  `),
  findProposalById: db.prepare('SELECT * FROM proposals WHERE id = ?'),
  findProposalByServiceAndBiqueiro: db.prepare('SELECT id FROM proposals WHERE service_id = ? AND biqueiro_id = ?'),
  acceptProposal: db.prepare("UPDATE proposals SET status = 'aceita' WHERE id = ?"),
  rejectOtherProposals: db.prepare("UPDATE proposals SET status = 'recusada' WHERE service_id = ? AND id <> ?"),
  findAcceptedProposal: db.prepare("SELECT * FROM proposals WHERE service_id = ? AND status = 'aceita'"),

  // Perfil (4ª entrega): bio, cidade e estado podem ser editados depois do cadastro
  updateProfile: db.prepare('UPDATE users SET bio = ?, estado = ?, cidade = ? WHERE id = ?'),

  // Portfólio (4ª entrega)
  listPortfolioAll: db.prepare('SELECT id, biqueiro_id, foto, legenda, created_at FROM portfolio ORDER BY created_at DESC, id DESC'),
  listPortfolioByBiqueiro: db.prepare('SELECT id, foto, legenda, created_at FROM portfolio WHERE biqueiro_id = ? ORDER BY created_at DESC, id DESC'),
  countPortfolio: db.prepare('SELECT COUNT(*) AS total FROM portfolio WHERE biqueiro_id = ?'),
  insertPortfolio: db.prepare('INSERT INTO portfolio (biqueiro_id, foto, legenda) VALUES (?, ?, ?)'),
  findPortfolioById: db.prepare('SELECT * FROM portfolio WHERE id = ?'),
  deletePortfolio: db.prepare('DELETE FROM portfolio WHERE id = ?'),

  // Avaliações (4ª entrega). Do cliente mostramos só o primeiro nome.
  listReviewsAll: db.prepare(`
    SELECT reviews.id, reviews.biqueiro_id, reviews.nota, reviews.comentario, reviews.created_at, users.name AS cliente_nome
    FROM reviews JOIN users ON users.id = reviews.cliente_id
    ORDER BY reviews.created_at DESC, reviews.id DESC
  `),
  findReviewByService: db.prepare('SELECT nota, comentario, created_at FROM reviews WHERE service_id = ?'),
  insertReview: db.prepare('INSERT INTO reviews (service_id, biqueiro_id, cliente_id, nota, comentario) VALUES (?, ?, ?, ?, ?)'),
};

// "Maria Souza" -> "Maria" (avaliações públicas não mostram o nome completo)
function primeiroNome(nome) {
  return String(nome || 'Cliente').trim().split(/\s+/)[0];
}

// Escolhe só os campos que podem ir pro navegador (nunca o hash da senha nem o CPF)
function publicUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    profissao: user.profissao || null,
    anos_experiencia: user.anos_experiencia || 0,
    bio: user.bio || '',
    estado: user.estado || null,
    cidade: user.cidade || null,
  };
}

// Cria um token aleatório, salva no banco e devolve
function criarSessao(userId) {
  const token = crypto.randomBytes(24).toString('hex'); // 48 caracteres hexadecimais imprevisíveis
  stmts.insertSession.run(token, userId, `+${SESSION_DAYS} days`); // vence daqui a 7 dias
  return token;
}

// Lista de categorias aceitas (a mesma do <select> do formulário de Upload)
const CATEGORIAS = [
  'Eletricista', 'Pedreiro', 'Encanador', 'Pintor', 'Faxineiro', 'Cuidador', 'Tutor de pets',
  'Ar-condicionado', 'Marceneiro', 'Calheiro', 'Limpeza de estofados', 'Técnico de informática',
];

// Corta espaços das pontas e limita o tamanho de um texto vindo do formulário
function texto(valor, max) {
  return String(valor ?? '').trim().slice(0, max);
}

// ---------------------------------------------------------------
// Validação de CPF (algoritmo dos dígitos verificadores)
// ---------------------------------------------------------------
// O CPF não é só "11 números aleatórios" — os 2 últimos dígitos são
// calculados matematicamente a partir dos 9 primeiros. Essa função confirma
// que o número SEGUE essa regra (é "estruturalmente" válido).
//
// IMPORTANTE — o que isso NÃO garante: que o CPF realmente pertence à
// pessoa que está se cadastrando, nem que a foto enviada é de um documento
// de verdade. Isso exigiria um serviço de verificação de identidade externo
// (ex: unico check, Serpro) — fora do escopo deste projeto por enquanto.
function isValidCPF(raw) {
  const cpf = String(raw || '').replace(/\D/g, ''); // tira pontos e traço

  if (cpf.length !== 11) return false;
  // Rejeita sequências óbvias tipo 000.000.000-00, 111.111.111-11, etc.
  if (/^(\d)\1{10}$/.test(cpf)) return false;

  const digits = cpf.split('').map(Number);

  // Primeiro dígito verificador
  let soma = 0;
  for (let i = 0; i < 9; i++) soma += digits[i] * (10 - i);
  let resto = (soma * 10) % 11;
  if (resto === 10) resto = 0;
  if (resto !== digits[9]) return false;

  // Segundo dígito verificador
  soma = 0;
  for (let i = 0; i < 10; i++) soma += digits[i] * (11 - i);
  resto = (soma * 10) % 11;
  if (resto === 10) resto = 0;
  if (resto !== digits[10]) return false;

  return true;
}

// ---------------------------------------------------------------
// Middleware de autenticação
// ---------------------------------------------------------------
// Lê o header "Authorization: Bearer <token>" e devolve o token (ou null)
function lerToken(req) {
  const authHeader = req.headers.authorization || '';
  return authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
}

// Descobre qual usuário é dono do token (ou null se o token for inválido/vencido)
function usuarioDoToken(token) {
  if (!token) return null;
  const session = stmts.findSession.get(token); // procura a sessão ainda válida
  if (!session) return null;
  return stmts.findUserById.get(session.user_id) || null;
}

// requireAuth: BLOQUEIA a rota se não houver login válido (responde 401)
function requireAuth(req, res, next) {
  const user = usuarioDoToken(lerToken(req));
  if (!user) {
    return res.status(401).json({ message: 'Você precisa fazer login para continuar.' });
  }
  req.user = user; // deixa o usuário disponível pra rota
  next(); // segue pra rota de verdade
}

// optionalAuth: NÃO bloqueia; só preenche req.user se houver login
function optionalAuth(req, res, next) {
  req.user = usuarioDoToken(lerToken(req));
  next();
}

// ---------------------------------------------------------------
// POST /api/auth/register
// ---------------------------------------------------------------
// Agora recebe multipart/form-data (por causa da foto do documento), então
// passa pelo multer (upload.single) antes de chegar aqui — igual a rota de
// publicar serviço. Campos de texto continuam em req.body normalmente.
app.post('/api/auth/register', uploadDocumento.single('foto_documento'), rota(async (req, res) => {
  const name = texto(req.body.name, 100);
  const email = texto(req.body.email, 160).toLowerCase();
  const password = String(req.body.password || '');
  const { role, documento } = req.body;

  // Se qualquer validação falhar, apagamos a foto que o multer já gravou no
  // disco — senão a pasta enche de arquivos "órfãos" de cadastros recusados.
  const recusar = (status, message) => {
    if (req.file) fs.unlink(req.file.path, () => {});
    return res.status(status).json({ message });
  };

  if (!name || !email || !password) {
    return recusar(400, 'Nome, e-mail e senha são obrigatórios.');
  }

  // Checagem simples de formato: algo@algo.algo
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return recusar(400, 'Informe um e-mail válido.');
  }

  if (password.length < 6) {
    return recusar(400, 'A senha precisa ter pelo menos 6 caracteres.');
  }

  if (!documento) {
    return recusar(400, 'O número do documento é obrigatório.');
  }

  if (!isValidCPF(documento)) {
    return recusar(400, 'CPF inválido. Confira o número digitado.');
  }

  if (!req.file) {
    return recusar(400, 'A foto do documento é obrigatória.');
  }

  const jaExiste = stmts.findUserByEmail.get(email);
  if (jaExiste) {
    return recusar(409, 'Já existe uma conta com esse e-mail.');
  }

  const cpfLimpo = String(documento).replace(/\D/g, ''); // salva só os 11 dígitos
  if (stmts.findUserByDocument.get(cpfLimpo)) {
    return recusar(409, 'Já existe uma conta com esse CPF.');
  }

  const roleFinal = role === 'biqueiro' ? 'biqueiro' : 'usuario';

  // 4ª entrega: estado e cidade são obrigatórios — o Feed local usa essa
  // informação para mostrar primeiro quem está mais perto
  const estado = texto(req.body.estado, 2).toUpperCase();
  const cidade = texto(req.body.cidade, 80);
  if (!/^[A-Z]{2}$/.test(estado) || !cidade) {
    return recusar(400, 'Informe o seu estado e a sua cidade.');
  }

  // Campos extras do biqueiro (profissão e experiência). Para "usuario"
  // eles ficam vazios.
  let profissao = null;
  let anosExperiencia = 0;
  if (roleFinal === 'biqueiro') {
    profissao = texto(req.body.profissao, 60);
    if (!CATEGORIAS.includes(profissao)) {
      return recusar(400, 'Escolha a sua profissão na lista.');
    }
    anosExperiencia = Math.max(0, Math.min(70, parseInt(req.body.anos_experiencia, 10) || 0)); // entre 0 e 70
  }

  const passwordHash = await bcrypt.hash(password, 10); // 10 = "custo" do hash (mais alto = mais lento de quebrar)
  // Caminho interno da foto do documento (pasta privada — não vira URL pública)
  const documentPhotoPath = path.join('documentos', req.file.filename);

  const result = stmts.insertUser.run(
    name,
    email,
    passwordHash,
    roleFinal,
    cpfLimpo,
    documentPhotoPath,
    profissao,
    anosExperiencia,
    estado,
    cidade
  );
  const user = stmts.findUserById.get(result.lastInsertRowid);

  const token = criarSessao(user.id); // já deixa a pessoa logada após o cadastro

  console.log(`Novo usuário cadastrado: ${user.name} (${user.email}) como ${user.role}`);

  res.status(201).json({ token, user: publicUser(user) });
}));

// ---------------------------------------------------------------
// POST /api/auth/login
// ---------------------------------------------------------------
app.post('/api/auth/login', rota(async (req, res) => {
  const email = texto(req.body.email, 160).toLowerCase();
  const password = String(req.body.password || '');

  if (!email || !password) {
    return res.status(400).json({ message: 'Informe e-mail e senha.' });
  }

  const user = stmts.findUserByEmail.get(email);
  if (!user) {
    return res.status(401).json({ message: 'E-mail ou senha inválidos.' });
  }

  // compara a senha digitada com o hash salvo (bcrypt faz a "conta" de novo)
  const senhaCorreta = await bcrypt.compare(password, user.password_hash);
  if (!senhaCorreta) {
    return res.status(401).json({ message: 'E-mail ou senha inválidos.' });
  }

  const token = criarSessao(user.id);

  res.json({ token, user: publicUser(user) });
}));

// ---------------------------------------------------------------
// POST /api/auth/logout — apaga a sessão do banco (o token deixa de valer)
// ---------------------------------------------------------------
app.post('/api/auth/logout', (req, res) => {
  const token = lerToken(req);
  if (token) stmts.deleteSession.run(token);
  res.json({ message: 'Você saiu da sua conta.' });
});

// ---------------------------------------------------------------
// GET /api/auth/me
// ---------------------------------------------------------------
app.get('/api/auth/me', requireAuth, (req, res) => {
  res.json({ user: publicUser(req.user) });
});

// PATCH /api/auth/me — 4ª entrega: edita a apresentação (bio), o estado e
// a cidade de quem está logado (janela "Minha conta")
app.patch('/api/auth/me', requireAuth, (req, res) => {
  const bio = texto(req.body.bio, 300);
  const estado = texto(req.body.estado, 2).toUpperCase();
  const cidade = texto(req.body.cidade, 80);
  if (!/^[A-Z]{2}$/.test(estado) || !cidade) {
    return res.status(400).json({ message: 'Informe o seu estado e a sua cidade.' });
  }
  stmts.updateProfile.run(bio || null, estado, cidade, req.user.id);
  res.json({ message: 'Perfil atualizado!', user: publicUser(stmts.findUserById.get(req.user.id)) });
});

// GET /api/auth/users — lista de cadastros, só pra debug/desenvolvimento.
// Ela expõe e-mails, então só existe quando NÃO estamos em produção
// (rode com NODE_ENV=production pra desligar).
if (process.env.NODE_ENV !== 'production') {
  app.get('/api/auth/users', (req, res) => {
    res.json(stmts.listUsers.all());
  });
}

// ---------------------------------------------------------------
// GET /api/biqueiros — público. Alimenta o Feed de quem quer contratar
// (substitui a lista falsa que existia no app.js).
// ---------------------------------------------------------------
app.get('/api/biqueiros', (req, res) => {
  // 4ª entrega: cada biqueiro vem com o portfólio (fotos) e as avaliações.
  // Buscamos tudo em 3 consultas e agrupamos aqui (em vez de 2 consultas
  // por biqueiro), o que mantém a rota rápida mesmo com muitos cadastros.
  const portfolioPor = {};
  stmts.listPortfolioAll.all().forEach((f) => {
    (portfolioPor[f.biqueiro_id] = portfolioPor[f.biqueiro_id] || []).push({ id: f.id, foto: f.foto, legenda: f.legenda || '' });
  });
  const avaliacoesPor = {};
  stmts.listReviewsAll.all().forEach((r) => {
    (avaliacoesPor[r.biqueiro_id] = avaliacoesPor[r.biqueiro_id] || []).push({
      cliente: primeiroNome(r.cliente_nome), nota: r.nota, comentario: r.comentario || '', created_at: r.created_at,
    });
  });
  const biqueiros = stmts.listBiqueiros.all().map((b) => ({
    ...b,
    portfolio: portfolioPor[b.id] || [],
    avaliacoes: avaliacoesPor[b.id] || [],
  }));
  res.json(biqueiros);
});

// ---------------------------------------------------------------
// Portfólio do biqueiro (4ª entrega)
// ---------------------------------------------------------------
// GET /api/portfolio/mine — fotos do biqueiro logado (janela "Minha conta")
app.get('/api/portfolio/mine', requireAuth, (req, res) => {
  res.json(stmts.listPortfolioByBiqueiro.all(req.user.id));
});

// POST /api/portfolio — envia uma foto (multipart: foto + legenda). Só biqueiro.
app.post('/api/portfolio', requireAuth, uploadPortfolio.single('foto'), (req, res) => {
  const recusar = (status, message) => {
    if (req.file) fs.unlink(req.file.path, () => {}); // não deixa arquivo órfão
    return res.status(status).json({ message });
  };
  if (req.user.role !== 'biqueiro') return recusar(403, 'Só biqueiros têm portfólio.');
  if (!req.file) return recusar(400, 'Escolha uma foto do seu trabalho.');
  if (stmts.countPortfolio.get(req.user.id).total >= MAX_FOTOS_PORTFOLIO) {
    return recusar(409, `O portfólio aceita no máximo ${MAX_FOTOS_PORTFOLIO} fotos. Apague uma para enviar outra.`);
  }
  const legenda = texto(req.body.legenda, 80);
  const foto = `/uploads/portfolio/${req.file.filename}`;
  const result = stmts.insertPortfolio.run(req.user.id, foto, legenda || null);
  res.status(201).json({ message: 'Foto adicionada ao portfólio!', foto: { id: result.lastInsertRowid, foto, legenda } });
});

// DELETE /api/portfolio/:id — apaga uma foto (só o dono)
app.delete('/api/portfolio/:id', requireAuth, (req, res) => {
  const item = stmts.findPortfolioById.get(req.params.id);
  if (!item) return res.status(404).json({ message: 'Foto não encontrada.' });
  if (item.biqueiro_id !== req.user.id) return res.status(403).json({ message: 'Você só pode apagar fotos do seu portfólio.' });
  stmts.deletePortfolio.run(item.id);
  fs.unlink(path.join(portfolioDir, path.basename(item.foto)), () => {}); // apaga o arquivo do disco
  res.json({ message: 'Foto removida do portfólio.' });
});

// ---------------------------------------------------------------
// POST /api/services — bloqueado por requireAuth
// ---------------------------------------------------------------
app.post('/api/services', requireAuth, uploadServico.single('foto'), (req, res) => {
  const titulo = texto(req.body.titulo, 120);
  const detalhes = texto(req.body.detalhes, 2000);
  const categoria = texto(req.body.categoria, 60);
  const estado = texto(req.body.estado, 2).toUpperCase(); // sigla da UF, ex: "SP"
  const cidade = texto(req.body.cidade, 80);

  if (!titulo || !detalhes) {
    if (req.file) fs.unlink(req.file.path, () => {}); // descarta a foto já gravada
    return res.status(400).json({ message: 'Título e detalhes são obrigatórios.' });
  }

  // URL pública da foto (servida pelo express.static de /uploads/servicos)
  const fotoPath = req.file ? `/uploads/servicos/${req.file.filename}` : null;

  const result = stmts.insertService.run(
    titulo,
    CATEGORIAS.includes(categoria) ? categoria : 'Outro serviço',
    detalhes,
    estado || null,
    cidade || null,
    fotoPath,
    req.user.id
  );

  console.log(`Novo serviço publicado por ${req.user.name}:`, titulo);

  res.status(201).json({
    message: 'Serviço publicado com sucesso!',
    service: { id: result.lastInsertRowid, titulo, categoria, detalhes, estado, cidade, foto: fotoPath, status: 'aberto' },
  });
});

// GET /api/services — público. Lista os pedidos ABERTOS (os que ainda
// aceitam propostas). Se quem pede estiver logado, cada pedido vem com
// `ja_enviei` = true/false (pro biqueiro não mandar proposta duas vezes)
// e `meu` = true quando o pedido foi publicado pela própria pessoa.
app.get('/api/services', optionalAuth, (req, res) => {
  const viewerId = req.user ? req.user.id : 0; // 0 = visitante (nenhum id real é 0)
  const services = stmts.listOpenServices.all(viewerId).map((s) => ({
    ...s,
    ja_enviei: Boolean(s.ja_enviei), // SQLite devolve 0/1 — convertemos pra true/false
    meu: s.author_id === viewerId,
  }));
  res.json(services);
});

// GET /api/services/mine — histórico de quem CONTRATA: os pedidos que a
// pessoa publicou, cada um com as propostas que recebeu.
app.get('/api/services/mine', requireAuth, (req, res) => {
  const services = stmts.listServicesByAuthor.all(req.user.id).map((s) => ({
    ...s,
    propostas: stmts.listProposalsByService.all(s.id),
    avaliacao: stmts.findReviewByService.get(s.id) || null, // 4ª entrega: nota dada ao biqueiro
  }));
  res.json(services);
});

// GET /api/services/:id/proposals — lista as propostas recebidas por um serviço.
// Agora só o DONO do pedido pode ver (antes qualquer pessoa via os valores).
app.get('/api/services/:id/proposals', requireAuth, (req, res) => {
  const service = stmts.findServiceById.get(req.params.id);
  if (!service) return res.status(404).json({ message: 'Serviço não encontrado.' });
  if (service.author_id !== req.user.id) {
    return res.status(403).json({ message: 'Só quem publicou o pedido pode ver as propostas.' });
  }
  res.json(stmts.listProposalsByService.all(req.params.id));
});

// PATCH /api/services/:id/concluir — o dono marca um serviço agendado como concluído
app.patch('/api/services/:id/concluir', requireAuth, (req, res) => {
  const service = stmts.findServiceById.get(req.params.id);
  if (!service) return res.status(404).json({ message: 'Serviço não encontrado.' });
  if (service.author_id !== req.user.id) {
    return res.status(403).json({ message: 'Só quem publicou o pedido pode concluí-lo.' });
  }
  if (service.status !== 'agendado') {
    return res.status(409).json({ message: 'Só é possível concluir um serviço que já foi agendado.' });
  }
  stmts.setServiceStatus.run('concluido', service.id);
  res.json({ message: 'Serviço marcado como concluído.' });
});

// ---------------------------------------------------------------
// POST /api/proposals — um biqueiro envia uma proposta (valor + mensagem)
// pra um serviço publicado. Só biqueiros podem enviar; requireAuth garante
// login, e checamos req.user.role logo em seguida.
// ---------------------------------------------------------------
app.post('/api/proposals', requireAuth, (req, res) => {
  if (req.user.role !== 'biqueiro') {
    return res.status(403).json({ message: 'Só biqueiros podem enviar propostas.' });
  }

  const { service_id, valor } = req.body;
  const mensagem = texto(req.body.mensagem, 500);

  if (!service_id || !valor) {
    return res.status(400).json({ message: 'Serviço e valor são obrigatórios.' });
  }

  const valorNumerico = Number(valor);
  if (Number.isNaN(valorNumerico) || valorNumerico <= 0 || valorNumerico > 1000000) {
    return res.status(400).json({ message: 'Informe um valor válido.' });
  }

  const service = stmts.findServiceById.get(service_id);
  if (!service) {
    return res.status(404).json({ message: 'Serviço não encontrado.' });
  }

  // Regras novas: não dá pra propor no próprio pedido, num pedido que já
  // foi fechado, nem mandar duas propostas pro mesmo pedido.
  if (service.author_id === req.user.id) {
    return res.status(400).json({ message: 'Você não pode enviar proposta para o seu próprio pedido.' });
  }
  if (service.status !== 'aberto') {
    return res.status(409).json({ message: 'Esse pedido não está mais recebendo propostas.' });
  }
  if (stmts.findProposalByServiceAndBiqueiro.get(service.id, req.user.id)) {
    return res.status(409).json({ message: 'Você já enviou uma proposta para esse pedido.' });
  }

  const valorFinal = Math.round(valorNumerico * 100) / 100; // arredonda pra centavos
  const result = stmts.insertProposal.run(service.id, req.user.id, valorFinal, mensagem || null);

  console.log(`Nova proposta de ${req.user.name} para o serviço #${service.id}: R$ ${valorFinal}`);

  res.status(201).json({
    message: 'Proposta enviada com sucesso!',
    proposal: { id: result.lastInsertRowid, service_id: service.id, valor: valorFinal, mensagem: mensagem || null, status: 'pendente' },
  });
});

// GET /api/proposals/mine — histórico do BIQUEIRO: propostas que ele enviou
app.get('/api/proposals/mine', requireAuth, (req, res) => {
  // 4ª entrega: nas propostas aceitas, mostra a avaliação recebida (se houver)
  const propostas = stmts.listProposalsByBiqueiro.all(req.user.id).map((p) => ({
    ...p,
    avaliacao: p.status === 'aceita' ? (stmts.findReviewByService.get(p.service_id) || null) : null,
  }));
  res.json(propostas);
});

// PATCH /api/proposals/:id/aceitar — o dono do pedido escolhe uma proposta.
// Tudo acontece numa TRANSAÇÃO: ou as 3 mudanças são gravadas juntas, ou
// nenhuma é (evita um pedido "agendado" sem proposta aceita, por exemplo).
const aceitarProposta = db.transaction((proposal) => {
  stmts.acceptProposal.run(proposal.id); // esta proposta vira 'aceita'
  stmts.rejectOtherProposals.run(proposal.service_id, proposal.id); // as outras viram 'recusada'
  stmts.setServiceStatus.run('agendado', proposal.service_id); // o pedido sai do Feed
});

app.patch('/api/proposals/:id/aceitar', requireAuth, (req, res) => {
  const proposal = stmts.findProposalById.get(req.params.id);
  if (!proposal) return res.status(404).json({ message: 'Proposta não encontrada.' });

  const service = stmts.findServiceById.get(proposal.service_id);
  if (!service || service.author_id !== req.user.id) {
    return res.status(403).json({ message: 'Só quem publicou o pedido pode aceitar propostas.' });
  }
  if (service.status !== 'aberto') {
    return res.status(409).json({ message: 'Esse pedido já tem uma proposta aceita.' });
  }

  aceitarProposta(proposal);
  console.log(`Proposta #${proposal.id} aceita para o serviço #${service.id}`);
  res.json({ message: 'Proposta aceita! O serviço foi agendado.' });
});

// ---------------------------------------------------------------
// POST /api/services/:id/avaliar — 4ª entrega
// ---------------------------------------------------------------
// Depois de marcar o serviço como concluído, quem contratou dá uma nota
// de 1 a 5 ao biqueiro (e um comentário opcional). Uma avaliação por serviço.
app.post('/api/services/:id/avaliar', requireAuth, (req, res) => {
  const service = stmts.findServiceById.get(req.params.id);
  if (!service) return res.status(404).json({ message: 'Serviço não encontrado.' });
  if (service.author_id !== req.user.id) {
    return res.status(403).json({ message: 'Só quem contratou o serviço pode avaliá-lo.' });
  }
  if (service.status !== 'concluido') {
    return res.status(409).json({ message: 'Só é possível avaliar um serviço concluído.' });
  }
  if (stmts.findReviewByService.get(service.id)) {
    return res.status(409).json({ message: 'Você já avaliou este serviço.' });
  }
  const nota = Number(req.body.nota);
  if (!Number.isInteger(nota) || nota < 1 || nota > 5) {
    return res.status(400).json({ message: 'Escolha uma nota de 1 a 5 estrelas.' });
  }
  const aceita = stmts.findAcceptedProposal.get(service.id);
  if (!aceita) return res.status(409).json({ message: 'Este serviço não tem um biqueiro contratado.' });
  const comentario = texto(req.body.comentario, 300);
  stmts.insertReview.run(service.id, aceita.biqueiro_id, req.user.id, nota, comentario || null);
  res.status(201).json({ message: 'Obrigado pela avaliação!', avaliacao: { nota, comentario } });
});

// Qualquer outra rota começando com /api que não existe -> 404 em JSON
// (sem isso o Express devolveria uma página HTML, e o front-end quebraria
// ao tentar ler a resposta como JSON)
app.use('/api', (req, res) => {
  res.status(404).json({ message: 'Rota da API não encontrada.' });
});

// ---------------------------------------------------------------
// Site (front-end) servido pelo próprio servidor
// ---------------------------------------------------------------
// Servimos SÓ as pastas do site, uma por uma. NUNCA faça
// express.static(FRONTEND_DIR) na pasta inteira: isso publicaria a pasta
// api/ junto — incluindo o biko.db (com hashes de senha e CPFs)!
app.use('/css', express.static(path.join(FRONTEND_DIR, 'css')));
app.use('/js', express.static(path.join(FRONTEND_DIR, 'js')));
app.use('/componentes', express.static(path.join(FRONTEND_DIR, 'componentes')));
app.use('/icones', express.static(path.join(FRONTEND_DIR, 'icones'))); // favicon (logo da aba do navegador)
app.use('/dados', express.static(path.join(FRONTEND_DIR, 'dados'))); // 4ª entrega: coordenadas das cidades (Feed local)
// Muitos navegadores pedem /favicon.ico sozinhos, mesmo sem <link> no HTML
app.get('/favicon.ico', (req, res) => res.sendFile(path.join(FRONTEND_DIR, 'icones', 'favicon.ico')));
app.get(['/', '/index.html'], (req, res) => res.sendFile(path.join(FRONTEND_DIR, 'index.html')));

// ---------------------------------------------------------------
// Tratador central de erros (precisa ter os 4 parâmetros)
// ---------------------------------------------------------------
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (req.file) fs.unlink(req.file.path, () => {}); // não deixa arquivo órfão se algo deu errado

  // Erros do multer (ex: arquivo maior que 5 MB)
  if (err instanceof multer.MulterError) {
    const message = err.code === 'LIMIT_FILE_SIZE' ? 'A imagem pode ter no máximo 5 MB.' : 'Não foi possível ler o arquivo enviado.';
    return res.status(400).json({ message });
  }
  // JSON malformado no corpo da requisição
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ message: 'Dados enviados em formato inválido.' });
  }
  // Nossos próprios erros com status (HttpError)
  if (err.status) {
    return res.status(err.status).json({ message: err.message });
  }
  // Qualquer outra coisa é um bug: mostra no terminal e responde 500
  console.error(err);
  res.status(500).json({ message: 'Erro interno no servidor. Tente novamente.' });
});

app.listen(PORT, () => {
  console.log(`Servidor rodando em http://localhost:${PORT}`);
  // Qualquer nome terminado em ".localhost" aponta para o próprio computador
  // (regra dos navegadores, não precisa configurar nada). Por isso
  // http://biko.localhost:3000 abre o mesmo site, só que com o nome BIKO no endereço.
  console.log(`Abra http://biko.localhost:${PORT} no navegador para usar o BIKO.`);
  console.log(`Banco de dados: ${path.join(__dirname, 'biko.db')}`);
});
