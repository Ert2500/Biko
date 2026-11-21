// db.js — configura o banco de dados SQLite do BIKO
//
// SQLite guarda tudo num único arquivo (biko.db), que é criado sozinho na
// primeira vez que o servidor roda. Diferente de Postgres/MySQL, não existe
// um "servidor de banco" separado pra instalar e manter rodando — o próprio
// arquivo .db É o banco.
//
// As tabelas abaixo substituem os arrays `users` e `services` que
// existiam antes na memória do server.js.
//
// NOVO nesta versão:
//   - tabela `sessions` (antes os logins ficavam só na memória e todo mundo
//     era deslogado quando o servidor reiniciava);
//   - colunas de perfil do biqueiro (profissão, anos de experiência, bio);
//   - colunas `status` em serviços e propostas (pra saber se um pedido está
//     aberto, agendado ou concluído, e se uma proposta foi aceita);
//   - "migrações" simples: se você já tinha um biko.db antigo, as colunas
//     novas são adicionadas sem apagar nada do que já existia.

const Database = require('better-sqlite3'); // biblioteca que conversa com o SQLite
const path = require('path'); // módulo nativo do Node pra montar caminhos de arquivo

// Cria (ou abre, se já existir) o arquivo biko.db na mesma pasta deste arquivo
const db = new Database(path.join(__dirname, 'biko.db'));

// WAL = Write-Ahead Logging. Deixa o banco mais rápido e mais seguro contra
// corrupção se o processo travar no meio de uma escrita. É praticamente
// sempre a escolha certa pra SQLite em produção.
db.pragma('journal_mode = WAL');

// Por padrão o SQLite NÃO confere as FOREIGN KEYs (por compatibilidade com
// versões antigas). Essa linha liga a checagem: o banco passa a recusar,
// por exemplo, uma proposta apontando pra um serviço que não existe.
db.pragma('foreign_keys = ON');

// ---------------------------------------------------------------
// Tabela: users
// ---------------------------------------------------------------
// INTEGER PRIMARY KEY AUTOINCREMENT: o SQLite gera o id sozinho (1, 2, 3...)
// TEXT NOT NULL: campo obrigatório, tipo texto
// UNIQUE: o banco recusa sozinho um segundo cadastro com o mesmo e-mail
// (isso é uma segunda camada de proteção além da checagem que já fazemos
// no código — nunca é demais ter as duas)
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id               INTEGER PRIMARY KEY AUTOINCREMENT,
    name             TEXT NOT NULL,
    email            TEXT NOT NULL UNIQUE,
    password_hash    TEXT NOT NULL,
    role             TEXT NOT NULL DEFAULT 'usuario',
    document_number  TEXT,
    document_photo   TEXT,
    created_at       TEXT NOT NULL DEFAULT (datetime('now'))
  )
`);

// ---------------------------------------------------------------
// Tabela: services
// ---------------------------------------------------------------
// FOREIGN KEY: cada serviço "aponta" pra quem o criou (author_id -> users.id).
// Isso é o que, num banco relacional, conecta as tabelas entre si — é a
// base do que você vai estudar a fundo em Banco de Dados I/II na faculdade.
db.exec(`
  CREATE TABLE IF NOT EXISTS services (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    titulo      TEXT NOT NULL,
    categoria   TEXT NOT NULL DEFAULT 'Outro serviço',
    detalhes    TEXT NOT NULL,
    estado      TEXT,
    cidade      TEXT,
    foto        TEXT,
    author_id   INTEGER NOT NULL,
    created_at  TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (author_id) REFERENCES users(id)
  )
`);

// ---------------------------------------------------------------
// Tabela: proposals
// ---------------------------------------------------------------
// Cada proposta "aponta" pra um serviço (o pedido que o usuário publicou)
// E pra um biqueiro (quem está oferecendo o trabalho, com um valor).
db.exec(`
  CREATE TABLE IF NOT EXISTS proposals (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    service_id  INTEGER NOT NULL,
    biqueiro_id INTEGER NOT NULL,
    valor       REAL NOT NULL,
    mensagem    TEXT,
    created_at  TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (service_id) REFERENCES services(id),
    FOREIGN KEY (biqueiro_id) REFERENCES users(id)
  )
`);

// ---------------------------------------------------------------
// Tabela: sessions (NOVA)
// ---------------------------------------------------------------
// Guarda os tokens de login. Antes eles ficavam num Map() na memória do
// server.js — bastava reiniciar o servidor pra todo mundo ser deslogado.
// Agora o token sobrevive ao reinício e tem data de validade (expires_at).
// ON DELETE CASCADE: se o usuário for apagado, as sessões dele somem junto.
db.exec(`
  CREATE TABLE IF NOT EXISTS sessions (
    token       TEXT PRIMARY KEY,
    user_id     INTEGER NOT NULL,
    created_at  TEXT NOT NULL DEFAULT (datetime('now')),
    expires_at  TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  )
`);

// ---------------------------------------------------------------
// Migrações simples: adiciona colunas novas em bancos já existentes
// ---------------------------------------------------------------
// `CREATE TABLE IF NOT EXISTS` não altera uma tabela que já existe. Então,
// se você já tinha um biko.db da versão anterior, as colunas novas não
// apareceriam. Esta função olha as colunas atuais da tabela (PRAGMA
// table_info) e só roda o ALTER TABLE se a coluna ainda não estiver lá.
function addColumnIfMissing(table, column, definition) {
  const columns = db.prepare(`PRAGMA table_info(${table})`).all(); // lista as colunas atuais
  const exists = columns.some((c) => c.name === column); // a coluna já existe?
  if (!exists) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`); // se não, cria
}

// Perfil do biqueiro (aparece no Feed e no modal "Ver perfil")
addColumnIfMissing('users', 'profissao', 'TEXT');
addColumnIfMissing('users', 'anos_experiencia', 'INTEGER NOT NULL DEFAULT 0');
addColumnIfMissing('users', 'bio', 'TEXT');

// Situação do pedido: 'aberto' (recebendo propostas) -> 'agendado'
// (o usuário aceitou uma proposta) -> 'concluido' (serviço finalizado)
addColumnIfMissing('services', 'status', "TEXT NOT NULL DEFAULT 'aberto'");

// Situação da proposta: 'pendente' -> 'aceita' ou 'recusada'
addColumnIfMissing('proposals', 'status', "TEXT NOT NULL DEFAULT 'pendente'");

// 4ª entrega: cidade e estado de cada pessoa (usados pelo Feed local para
// calcular a distância entre quem contrata e quem faz o serviço)
addColumnIfMissing('users', 'estado', 'TEXT');
addColumnIfMissing('users', 'cidade', 'TEXT');

// ---------------------------------------------------------------
// Tabela: portfolio (4ª entrega)
// ---------------------------------------------------------------
// Fotos de trabalhos já feitos pelo biqueiro, com uma legenda curta.
db.exec(`
  CREATE TABLE IF NOT EXISTS portfolio (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    biqueiro_id INTEGER NOT NULL,
    foto        TEXT NOT NULL,
    legenda     TEXT,
    created_at  TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (biqueiro_id) REFERENCES users(id) ON DELETE CASCADE
  )
`);

// ---------------------------------------------------------------
// Tabela: reviews (4ª entrega)
// ---------------------------------------------------------------
// Avaliação (nota de 1 a 5 + comentário) que o cliente dá ao biqueiro
// depois que o serviço é concluído. service_id é UNIQUE: cada serviço
// recebe no máximo UMA avaliação.
db.exec(`
  CREATE TABLE IF NOT EXISTS reviews (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    service_id  INTEGER NOT NULL UNIQUE,
    biqueiro_id INTEGER NOT NULL,
    cliente_id  INTEGER NOT NULL,
    nota        INTEGER NOT NULL CHECK (nota BETWEEN 1 AND 5),
    comentario  TEXT,
    created_at  TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (service_id) REFERENCES services(id),
    FOREIGN KEY (biqueiro_id) REFERENCES users(id),
    FOREIGN KEY (cliente_id) REFERENCES users(id)
  )
`);

// Índices deixam as buscas mais rápidas (como o índice remissivo de um
// livro: em vez de ler a tabela inteira, o banco pula direto pro lugar certo).
db.exec(`
  CREATE INDEX IF NOT EXISTS idx_services_author   ON services(author_id);
  CREATE INDEX IF NOT EXISTS idx_proposals_service ON proposals(service_id);
  CREATE INDEX IF NOT EXISTS idx_proposals_biqueiro ON proposals(biqueiro_id);
  CREATE INDEX IF NOT EXISTS idx_sessions_user     ON sessions(user_id);
  CREATE INDEX IF NOT EXISTS idx_portfolio_biqueiro ON portfolio(biqueiro_id);
  CREATE INDEX IF NOT EXISTS idx_reviews_biqueiro  ON reviews(biqueiro_id);
`);

// Faxina: apaga sessões vencidas toda vez que o servidor sobe
db.prepare("DELETE FROM sessions WHERE expires_at <= datetime('now')").run();

module.exports = db; // exporta a conexão pra ser usada no server.js
