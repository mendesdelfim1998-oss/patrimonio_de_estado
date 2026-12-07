const { DatabaseSync } = require('node:sqlite');
const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');

const dataDir = path.join(__dirname, '..', 'data');
const dbPath = path.join(dataDir, 'portal.db');
fs.mkdirSync(dataDir, { recursive: true });

const db = new DatabaseSync(dbPath);
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

function init() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('superadmin','admin','editor','gestor_documental','atendimento','leitor')),
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      last_login_at TEXT
    );

    CREATE TABLE IF NOT EXISTS news (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      slug TEXT NOT NULL UNIQUE,
      summary TEXT NOT NULL DEFAULT '',
      body TEXT NOT NULL DEFAULT '',
      image_path TEXT,
      status TEXT NOT NULL CHECK (status IN ('draft','published','archived')) DEFAULT 'draft',
      author_id INTEGER REFERENCES users(id),
      published_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS documents (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      category TEXT NOT NULL,
      year INTEGER,
      issuer TEXT NOT NULL DEFAULT 'SNPE/MF',
      reference TEXT,
      file_path TEXT NOT NULL,
      original_name TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      file_size INTEGER NOT NULL,
      version INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL CHECK (status IN ('draft','published','archived')) DEFAULT 'published',
      author_id INTEGER REFERENCES users(id),
      published_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      protocol TEXT NOT NULL UNIQUE,
      token TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      phone TEXT NOT NULL,
      email TEXT,
      subject TEXT NOT NULL,
      message TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('novo','em_analise','respondido','encerrado')) DEFAULT 'novo',
      assigned_to INTEGER REFERENCES users(id),
      internal_notes TEXT NOT NULL DEFAULT '',
      response TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS request_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      request_id INTEGER NOT NULL REFERENCES requests(id) ON DELETE CASCADE,
      user_id INTEGER REFERENCES users(id),
      action TEXT NOT NULL,
      details TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER REFERENCES users(id),
      action TEXT NOT NULL,
      entity TEXT NOT NULL,
      entity_id TEXT,
      details TEXT NOT NULL DEFAULT '',
      ip TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS site_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `);

  seed();
}

function getSetting(key, fallback = '') {
  const row = db.prepare('SELECT value FROM site_settings WHERE key = ?').get(key);
  return row ? row.value : fallback;
}

function setSetting(key, value) {
  db.prepare('INSERT INTO site_settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(key, String(value));
}

function seed() {
  const userCount = db.prepare('SELECT COUNT(*) AS c FROM users').get().c;
  if (userCount === 0) {
    const hash = bcrypt.hashSync('Admin@12345', 12);
    db.prepare(`INSERT INTO users(name,email,password_hash,role) VALUES (?,?,?,?)`)
      .run('Administrador SNPE', 'admin@snpe.gov.gw', hash, 'superadmin');
  }

  const defaults = {
    org_name: 'Secretariado Nacional do Património de Estado (SNPE / MF)',
    tutela: 'Ministério das Finanças da República da Guiné-Bissau',
    address: 'Bairro de Quelele, Bissau, Guiné-Bissau',
    phone: '+245 956 174 134',
    email: 'mendesdelfim1998@gmail.com',
    hours: 'Segunda a Sexta-feira, das 08h00 às 15h30',
    facebook: 'https://www.facebook.com/profile.php?id=61578976855904',
    validation_notice: 'Conteúdos institucionais publicados para demonstração/piloto. Dados oficiais devem ser validados pelo SNPE/MF antes da publicação definitiva.',
    hero_badge: 'Portal Oficial de Transparência e Gestão Patrimonial',
    hero_title: 'Gestão Moderna, Transparente e Eficiente do Património Público da Guiné-Bissau',
    hero_text: 'Acompanhe os inventários oficiais, consulte regulamentos, acompanhe as ações institucionais e submeta pedidos de vistoria ou regularização patrimonial diretamente ao SNPE/MF.',
    about_title: 'Sobre o Secretariado Nacional do Património de Estado',
    about_text: 'O Secretariado Nacional do Património de Estado (SNPE), integrado na estrutura do Ministério das Finanças (MF), é o órgão responsável por coordenar, inventariar, administrar e zelar pela boa conservação dos bens móveis e imóveis pertencentes ao Estado da Guiné-Bissau.',
    logo_image: '/logo.jpg',
    hero_bg_image: '/images/hero.jpg',
    home_banner_image: '/images/inicio-banner.jpg',
    about_image: '/images/snpe.jpg',
    contact_image: '/images/contactos.jpg',
    patrimonio_title: '?reas de Gest?o Patrimonial',
    patrimonio_desc: 'O SNPE assegura a gest?o eficiente e transparente do patrim?nio p?blico da Guin?-Bissau.',
    pat1_title: 'Patrim?nio Imobili?rio',
    pat1_text: 'Registo predial do Estado, gest?o de edif?cios administrativos, resid?ncias oficiais e vistorias t?cnicas de ocupa??o.',
    pat1_image: '/images/patrimonio-imoveis.jpg',
    pat2_title: 'Patrim?nio Mobili?rio e Frota',
    pat2_text: 'Etiquetagem, atribui??o de c?digos de invent?rio, controlo de viaturas oficiais, equipamentos inform?ticos e mobili?rio.',
    pat2_image: '/images/patrimonio-frota.jpg',
    pat3_title: 'Regulariza??o e Fiscaliza??o',
    pat3_text: 'Levantamento de bens sem registo, emiss?o de pareceres patrimoniais e acompanhamento de processos de regulariza??o.',
    pat3_image: '/images/patrimonio-fiscalizacao.jpg'
  };
  for (const [k, v] of Object.entries(defaults)) {
    const exists = db.prepare('SELECT 1 FROM site_settings WHERE key=?').get(k);
    if (!exists) setSetting(k, v);
  }

  const newsCount = db.prepare('SELECT COUNT(*) AS c FROM news').get().c;
  if (newsCount === 0) {
    const admin = db.prepare('SELECT id FROM users ORDER BY id LIMIT 1').get();
    const insert = db.prepare(`INSERT INTO news(title,slug,summary,body,status,author_id,published_at,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)`);
    insert.run(
      'Encontro de trabalho entre a Direção Superior do SNPE/MF e a equipa do FMI',
      'encontro-snpe-fmi-2026',
      'Decorreu um importante encontro de trabalho entre a Direção Superior do SNPE/MF e a equipa técnica do FMI.',
      'Decorreu um encontro de trabalho entre a Direção Superior do Secretariado Nacional do Património de Estado (SNPE/MF) e a equipa técnica do Fundo Monetário Internacional (FMI). A sessão teve como objetivo principal avaliar o desempenho alcançado na inventariação, controlo e modernização da gestão do património público da Guiné-Bissau, reforçando os mecanismos de transparência financeira e boa governação. Conteúdo pendente de validação institucional final antes de publicação oficial.',
      'published', admin.id, '2026-10-26 10:00:00', '2026-10-26 10:00:00', '2026-10-26 10:00:00'
    );
    insert.run(
      'Reforço do levantamento e inventariação dos bens imóveis do Estado',
      'reforco-inventariacao-imoveis',
      'As equipas técnicas do SNPE prosseguem com os trabalhos de atualização cadastral e verificação documental.',
      'As equipas técnicas do Secretariado Nacional do Património de Estado prosseguem com os trabalhos de levantamento físico e verificação documental dos imóveis públicos, assegurando o registo atualizado e a salvaguarda do património do Estado. Conteúdo pendente de validação institucional.',
      'published', admin.id, '2026-10-15 10:00:00', '2026-10-15 10:00:00', '2026-10-15 10:00:00'
    );
    insert.run(
      'Canais oficiais de atendimento e informação ao cidadão em Quelele',
      'canais-oficiais-atendimento',
      'O SNPE disponibiliza atendimento presencial na sua sede em Quelele e canais digitais de contacto.',
      'Para maior proximidade com os serviços públicos e cidadãos, o Secretariado Nacional do Património de Estado mantém abertos os seus canais de atendimento presencial em Quelele (Bissau), pelo telefone +245 956 174 134 e pelo correio eletrónico mendesdelfim1998@gmail.com. Conteúdo pendente de validação institucional.',
      'published', admin.id, '2026-10-01 10:00:00', '2026-10-01 10:00:00', '2026-10-01 10:00:00'
    );
  }

  const docCount = db.prepare('SELECT COUNT(*) AS c FROM documents').get().c;
  if (docCount === 0) {
    const admin = db.prepare('SELECT id FROM users ORDER BY id LIMIT 1').get();
    const docs = [
      ['Relatório de Avaliação de Desempenho Patrimonial (Apresentação Técnica)', 'Documento de demonstração. Substituir por versão oficial aprovada.', 'Inventario', 2026, 'SNPE/MF', 'SNPE-REL-2026-001', '/pdfs/relatorio-avaliacao-patrimonial-2026.pdf', 'relatorio-avaliacao-patrimonial-2026.pdf'],
      ['Aviso Geral sobre Recenseamento de Imóveis e Viaturas Afetos aos Ministérios', 'Documento de demonstração. Substituir por versão oficial aprovada.', 'Aviso', 2026, 'SNPE/MF', 'SNPE-AV-2026-001', '/pdfs/aviso-recenseamento-2026.pdf', 'aviso-recenseamento-2026.pdf'],
      ['Regulamento Interno de Gestão e Conservação do Património Público', 'Documento de demonstração. Substituir por versão oficial aprovada.', 'Legislacao', 2026, 'SNPE/MF', 'SNPE-LEG-2026-001', '/pdfs/regulamento-gestao-patrimonio.pdf', 'regulamento-gestao-patrimonio.pdf'],
      ['Ficha Modelo de Pedido de Vistoria e Regularização Patrimonial', 'Documento de demonstração. Substituir por versão oficial aprovada.', 'Formulario', 2026, 'SNPE/MF', 'SNPE-FRM-2026-001', '/pdfs/ficha-pedido-vistoria.pdf', 'ficha-pedido-vistoria.pdf'],
    ];
    const insert = db.prepare(`INSERT INTO documents(title,description,category,year,issuer,reference,file_path,original_name,mime_type,file_size,version,status,author_id,published_at,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
    for (const d of docs) {
      const filePath = path.join(__dirname, '..', 'public', d[6]);
      let size = 0;
      try { size = fs.statSync(filePath).size; } catch {}
      insert.run(d[0], d[1], d[2], d[3], d[4], d[5], d[6], d[7], 'application/pdf', size, 1, 'published', admin.id, '2026-10-26 10:00:00', '2026-10-26 10:00:00', '2026-10-26 10:00:00');
    }
  }
}

function logAudit({ userId = null, action, entity, entityId = null, details = '', ip = null }) {
  db.prepare(`INSERT INTO audit_logs(user_id,action,entity,entity_id,details,ip) VALUES (?,?,?,?,?,?)`)
    .run(userId, action, entity, entityId == null ? null : String(entityId), details, ip);
}

module.exports = { db, init, logAudit, getSetting, setSetting };
