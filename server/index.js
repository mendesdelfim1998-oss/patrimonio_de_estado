const express = require('express');
const session = require('express-session');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { db, init, logAudit, getSetting, setSetting } = require('./db');
const { login, requireAuth, requirePerm, getUserById } = require('./auth');

init();

const app = express();
const PORT = process.env.PORT || 3000;
const ROOT = path.join(__dirname, '..');
const UPLOAD_DIR = path.join(ROOT, 'uploads', 'documents');
const IMAGE_DIR = path.join(ROOT, 'uploads', 'images');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });
fs.mkdirSync(IMAGE_DIR, { recursive: true });

app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: false }));
app.use(session({
  secret: process.env.SESSION_SECRET || 'snpe-dev-secret-change-me',
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: 'lax', secure: false, maxAge: 1000 * 60 * 60 * 8 }
}));

function ip(req) { return req.headers['x-forwarded-for']?.split(',')[0]?.trim() || req.socket.remoteAddress || null; }
function slugify(s) { return String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,'-').replace(/(^-|-$)/g,'').slice(0,80) || 'item'; }
function safeText(v, max=5000) { return String(v ?? '').trim().slice(0, max); }
function nowIso() { return new Date().toISOString().slice(0,19).replace('T',' '); }

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase();
      cb(null, `${Date.now()}-${crypto.randomBytes(8).toString('hex')}${ext}`);
    }
  }),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ok = ['application/pdf'].includes(file.mimetype);
    cb(ok ? null : new Error('Apenas ficheiros PDF são permitidos.'), ok);
  }
});
const imageUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, IMAGE_DIR),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase();
      cb(null, `${Date.now()}-${crypto.randomBytes(8).toString('hex')}${ext}`);
    }
  }),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ok = ['image/jpeg','image/png','image/webp'].includes(file.mimetype);
    cb(ok ? null : new Error('Apenas imagens JPG, PNG ou WEBP são permitidas.'), ok);
  }
});

function handleUpload(req, res, next) {
  upload.single('file')(req, res, (err) => {
    if (err) return res.status(400).json({ error: err.message || 'Erro no upload.' });
    next();
  });
}
function handleImageUpload(req, res, next) {
  imageUpload.single('image')(req, res, (err) => {
    if (err) return res.status(400).json({ error: err.message || 'Erro no upload.' });
    next();
  });
}

// Public API
app.get('/api/public/settings', (_req, res) => {
  const rows = db.prepare('SELECT key,value FROM site_settings').all();
  const settings = {};
  for (const r of rows) settings[r.key] = r.value;
  res.json(settings);
});

app.get('/api/public/news', (_req, res) => {
  const rows = db.prepare(`SELECT id,title,slug,summary,body,image_path,published_at,created_at FROM news WHERE status='published' ORDER BY datetime(published_at) DESC, id DESC`).all();
  res.json(rows);
});

app.get('/api/public/documents', (_req, res) => {
  const { q = '', category = '' } = reqQuery(_req);
  let sql = `SELECT id,title,description,category,year,issuer,reference,file_path,original_name,published_at,created_at FROM documents WHERE status='published'`;
  const params = [];
  if (q) { sql += ` AND (lower(title) LIKE ? OR lower(description) LIKE ? OR lower(reference) LIKE ?)`; const like = `%${q.toLowerCase()}%`; params.push(like,like,like); }
  if (category && category !== 'todos') { sql += ` AND category = ?`; params.push(category); }
  sql += ` ORDER BY datetime(published_at) DESC, id DESC`;
  res.json(db.prepare(sql).all(...params));
});

function reqQuery(req) { return req.query || {}; }

app.post('/api/public/requests', (req, res) => {
  const name = safeText(req.body.name, 120);
  const phone = safeText(req.body.phone, 40);
  const email = safeText(req.body.email, 120);
  const subject = safeText(req.body.subject, 160);
  const message = safeText(req.body.message, 5000);
  if (!name || !phone || !subject || !message) return res.status(400).json({ error: 'Preencha os campos obrigatórios.' });
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: 'E-mail inválido.' });

  const year = new Date().getFullYear();
  let protocol;
  for (let i = 0; i < 10; i++) {
    const candidate = `SNPE-${year}-${String(Math.floor(1000 + Math.random() * 9000))}`;
    const exists = db.prepare('SELECT 1 FROM requests WHERE protocol = ?').get(candidate);
    if (!exists) { protocol = candidate; break; }
  }
  if (!protocol) protocol = `SNPE-${year}-${Date.now().toString().slice(-6)}`;
  const token = crypto.randomBytes(24).toString('hex');

  const stmt = db.prepare(`INSERT INTO requests(protocol,token,name,phone,email,subject,message,status,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,datetime('now'),datetime('now'))`);
  const info = stmt.run(protocol, token, name, phone, email || null, subject, message, 'novo');
  db.prepare(`INSERT INTO request_history(request_id,action,details) VALUES (?,?,?)`).run(info.lastInsertRowid, 'created', 'Pedido submetido pelo portal público.');
  logAudit({ action: 'request.create', entity: 'request', entityId: info.lastInsertRowid, details: protocol, ip: ip(req) });
  res.status(201).json({ protocol, token, status: 'novo', created_at: nowIso() });
});

app.get('/api/public/requests/:token', (req, res) => {
  const row = db.prepare(`SELECT protocol,status,subject,created_at,updated_at,response FROM requests WHERE token = ?`).get(req.params.token);
  if (!row) return res.status(404).json({ error: 'Pedido não encontrado.' });
  res.json(row);
});

// Auth
app.post('/api/auth/login', async (req, res) => {
  const email = safeText(req.body.email, 120).toLowerCase();
  const password = String(req.body.password || '');
  if (!email || !password) return res.status(400).json({ error: 'E-mail e palavra-passe são obrigatórios.' });
  const user = await login(email, password);
  if (!user) return res.status(401).json({ error: 'Credenciais inválidas.' });
  req.session.user = user;
  logAudit({ userId: user.id, action: 'auth.login', entity: 'user', entityId: user.id, ip: ip(req) });
  res.json({ user });
});

app.post('/api/auth/logout', (req, res) => {
  const user = req.session.user;
  req.session.destroy(() => {
    if (user) logAudit({ userId: user.id, action: 'auth.logout', entity: 'user', entityId: user.id, ip: ip(req) });
    res.json({ ok: true });
  });
});

app.get('/api/auth/me', (req, res) => {
  if (!req.session.user) return res.status(401).json({ error: 'Não autenticado.' });
  const fresh = getUserById(req.session.user.id);
  if (!fresh) return res.status(401).json({ error: 'Não autenticado.' });
  req.session.user = fresh;
  res.json({ user: fresh });
});

// Admin - dashboard
app.get('/api/admin/stats', requireAuth, (req, res) => {
  const stats = {
    news: db.prepare('SELECT COUNT(*) c FROM news').get().c,
    newsPublished: db.prepare("SELECT COUNT(*) c FROM news WHERE status='published'").get().c,
    documents: db.prepare('SELECT COUNT(*) c FROM documents').get().c,
    documentsPublished: db.prepare("SELECT COUNT(*) c FROM documents WHERE status='published'").get().c,
    requests: db.prepare('SELECT COUNT(*) c FROM requests').get().c,
    requestsNew: db.prepare("SELECT COUNT(*) c FROM requests WHERE status='novo'").get().c,
    users: db.prepare('SELECT COUNT(*) c FROM users').get().c,
  };
  res.json(stats);
});

// Admin - news
app.get('/api/admin/news', requireAuth, requirePerm('news'), (_req, res) => {
  res.json(db.prepare(`SELECT n.*, u.name as author_name FROM news n LEFT JOIN users u ON u.id=n.author_id ORDER BY datetime(n.created_at) DESC, n.id DESC`).all());
});
app.post('/api/admin/news', requireAuth, requirePerm('news'), handleImageUpload, (req, res) => {
  const title = safeText(req.body.title, 200);
  const summary = safeText(req.body.summary, 500);
  const body = safeText(req.body.body, 20000);
  const status = ['draft','published','archived'].includes(req.body.status) ? req.body.status : 'draft';
  if (!title) return res.status(400).json({ error: 'Título é obrigatório.' });
  let slug = slugify(req.body.slug || title);
  const exists = db.prepare('SELECT id FROM news WHERE slug=?').get(slug);
  if (exists) slug = `${slug}-${Date.now().toString().slice(-4)}`;
  const publishedAt = status === 'published' ? nowIso() : null;
  const imagePath = req.file ? '/uploads/images/' + req.file.filename : null;
  const info = db.prepare(`INSERT INTO news(title,slug,summary,body,image_path,status,author_id,published_at,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,datetime('now'),datetime('now'))`)
    .run(title, slug, summary, body, imagePath, status, req.session.user.id, publishedAt);
  logAudit({ userId: req.session.user.id, action: 'news.create', entity: 'news', entityId: info.lastInsertRowid, ip: ip(req) });
  res.status(201).json({ id: info.lastInsertRowid });
});
app.put('/api/admin/news/:id', requireAuth, requirePerm('news'), handleImageUpload, (req, res) => {
  const id = Number(req.params.id);
  const prev = db.prepare('SELECT * FROM news WHERE id=?').get(id);
  if (!prev) return res.status(404).json({ error: 'Notícia não encontrada.' });
  const title = safeText(req.body.title, 200) || prev.title;
  const summary = safeText(req.body.summary, 500);
  const body = safeText(req.body.body, 20000);
  const status = ['draft','published','archived'].includes(req.body.status) ? req.body.status : prev.status;
  let slug = slugify(req.body.slug || prev.slug || title);
  const exists = db.prepare('SELECT id FROM news WHERE slug=? AND id<>?').get(slug, id);
  if (exists) slug = `${slug}-${Date.now().toString().slice(-4)}`;
  const publishedAt = status === 'published' ? (prev.published_at || nowIso()) : prev.published_at;
  const imagePath = req.file ? '/uploads/images/' + req.file.filename : prev.image_path;
  db.prepare(`UPDATE news SET title=?,slug=?,summary=?,body=?,image_path=?,status=?,published_at=?,updated_at=datetime('now') WHERE id=?`)
    .run(title, slug, summary, body, imagePath, status, publishedAt, id);
  logAudit({ userId: req.session.user.id, action: 'news.update', entity: 'news', entityId: id, ip: ip(req) });
  res.json({ ok: true });
});
app.delete('/api/admin/news/:id', requireAuth, requirePerm('news'), (req, res) => {
  const id = Number(req.params.id);
  db.prepare('DELETE FROM news WHERE id=?').run(id);
  logAudit({ userId: req.session.user.id, action: 'news.delete', entity: 'news', entityId: id, ip: ip(req) });
  res.json({ ok: true });
});

// Admin - documents
app.get('/api/admin/documents', requireAuth, requirePerm('documents'), (_req, res) => {
  res.json(db.prepare(`SELECT d.*, u.name as author_name FROM documents d LEFT JOIN users u ON u.id=d.author_id ORDER BY datetime(d.created_at) DESC, d.id DESC`).all());
});
app.post('/api/admin/documents', requireAuth, requirePerm('documents'), handleUpload, (req, res) => {
  const title = safeText(req.body.title, 200);
  const description = safeText(req.body.description, 1000);
  const category = safeText(req.body.category, 60) || 'Documento';
  const year = Number(req.body.year) || new Date().getFullYear();
  const issuer = safeText(req.body.issuer, 120) || 'SNPE/MF';
  const reference = safeText(req.body.reference, 120);
  const status = ['draft','published','archived'].includes(req.body.status) ? req.body.status : 'draft';
  if (!title) return res.status(400).json({ error: 'Título é obrigatório.' });
  if (!req.file) return res.status(400).json({ error: 'Ficheiro PDF é obrigatório.' });
  const filePath = `/uploads/documents/${req.file.filename}`;
  const publishedAt = status === 'published' ? nowIso() : null;
  const info = db.prepare(`INSERT INTO documents(title,description,category,year,issuer,reference,file_path,original_name,mime_type,file_size,version,status,author_id,published_at,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    .run(title, description, category, year, issuer, reference || null, filePath, req.file.originalname, req.file.mimetype, req.file.size, 1, status, req.session.user.id, publishedAt, nowIso(), nowIso());
  logAudit({ userId: req.session.user.id, action: 'document.create', entity: 'document', entityId: info.lastInsertRowid, ip: ip(req) });
  res.status(201).json({ id: info.lastInsertRowid });
});
app.put('/api/admin/documents/:id', requireAuth, requirePerm('documents'), handleUpload, (req, res) => {
  const id = Number(req.params.id);
  const prev = db.prepare('SELECT * FROM documents WHERE id=?').get(id);
  if (!prev) return res.status(404).json({ error: 'Documento não encontrado.' });
  const title = safeText(req.body.title, 200) || prev.title;
  const description = safeText(req.body.description, 1000);
  const category = safeText(req.body.category, 60) || prev.category;
  const year = Number(req.body.year) || prev.year;
  const issuer = safeText(req.body.issuer, 120) || prev.issuer;
  const reference = safeText(req.body.reference, 120);
  const status = ['draft','published','archived'].includes(req.body.status) ? req.body.status : prev.status;
  let filePath = prev.file_path, originalName = prev.original_name, mime = prev.mime_type, size = prev.file_size, version = prev.version;
  if (req.file) {
    filePath = `/uploads/documents/${req.file.filename}`;
    originalName = req.file.originalname; mime = req.file.mimetype; size = req.file.size; version = prev.version + 1;
  }
  const publishedAt = status === 'published' ? (prev.published_at || nowIso()) : prev.published_at;
  db.prepare(`UPDATE documents SET title=?,description=?,category=?,year=?,issuer=?,reference=?,file_path=?,original_name=?,mime_type=?,file_size=?,version=?,status=?,published_at=?,updated_at=datetime('now') WHERE id=?`)
    .run(title, description, category, year, issuer, reference || null, filePath, originalName, mime, size, version, status, publishedAt, id);
  logAudit({ userId: req.session.user.id, action: 'document.update', entity: 'document', entityId: id, ip: ip(req) });
  res.json({ ok: true });
});
app.delete('/api/admin/documents/:id', requireAuth, requirePerm('documents'), (req, res) => {
  const id = Number(req.params.id);
  db.prepare('DELETE FROM documents WHERE id=?').run(id);
  logAudit({ userId: req.session.user.id, action: 'document.delete', entity: 'document', entityId: id, ip: ip(req) });
  res.json({ ok: true });
});

// Admin - requests
app.get('/api/admin/requests', requireAuth, requirePerm('requests'), (_req, res) => {
  res.json(db.prepare(`SELECT r.*, u.name as assigned_name FROM requests r LEFT JOIN users u ON u.id=r.assigned_to ORDER BY datetime(r.created_at) DESC, r.id DESC`).all());
});
app.put('/api/admin/requests/:id', requireAuth, requirePerm('requests'), (req, res) => {
  const id = Number(req.params.id);
  const prev = db.prepare('SELECT * FROM requests WHERE id=?').get(id);
  if (!prev) return res.status(404).json({ error: 'Pedido não encontrado.' });
  const status = ['novo','em_analise','respondido','encerrado'].includes(req.body.status) ? req.body.status : prev.status;
  const internalNotes = safeText(req.body.internal_notes, 5000);
  const response = safeText(req.body.response, 5000);
  const assignedTo = req.body.assigned_to ? Number(req.body.assigned_to) : null;
  db.prepare(`UPDATE requests SET status=?,internal_notes=?,response=?,assigned_to=?,updated_at=datetime('now') WHERE id=?`)
    .run(status, internalNotes, response, assignedTo, id);
  db.prepare(`INSERT INTO request_history(request_id,user_id,action,details) VALUES (?,?,?,?)`)
    .run(id, req.session.user.id, 'update', `Estado: ${status}`);
  logAudit({ userId: req.session.user.id, action: 'request.update', entity: 'request', entityId: id, details: status, ip: ip(req) });
  res.json({ ok: true });
});

// Admin - users
app.get('/api/admin/users', requireAuth, requirePerm('users'), (_req, res) => {
  res.json(db.prepare('SELECT id,name,email,role,active,created_at,last_login_at FROM users ORDER BY id DESC').all());
});
app.post('/api/admin/users', requireAuth, requirePerm('users'), async (req, res) => {
  const name = safeText(req.body.name, 120);
  const email = safeText(req.body.email, 120).toLowerCase();
  const password = String(req.body.password || '');
  const role = ['superadmin','admin','editor','gestor_documental','atendimento','leitor'].includes(req.body.role) ? req.body.role : 'leitor';
  if (!name || !email || password.length < 8) return res.status(400).json({ error: 'Nome, e-mail e palavra-passe (mín. 8) são obrigatórios.' });
  const exists = db.prepare('SELECT id FROM users WHERE email=?').get(email);
  if (exists) return res.status(400).json({ error: 'E-mail já existe.' });
  const hash = await bcrypt.hash(password, 12);
  const info = db.prepare('INSERT INTO users(name,email,password_hash,role) VALUES (?,?,?,?)').run(name, email, hash, role);
  logAudit({ userId: req.session.user.id, action: 'user.create', entity: 'user', entityId: info.lastInsertRowid, ip: ip(req) });
  res.status(201).json({ id: info.lastInsertRowid });
});
app.put('/api/admin/users/:id', requireAuth, requirePerm('users'), async (req, res) => {
  const id = Number(req.params.id);
  const prev = db.prepare('SELECT * FROM users WHERE id=?').get(id);
  if (!prev) return res.status(404).json({ error: 'Utilizador não encontrado.' });
  const name = safeText(req.body.name, 120) || prev.name;
  const email = safeText(req.body.email, 120).toLowerCase() || prev.email;
  const role = ['superadmin','admin','editor','gestor_documental','atendimento','leitor'].includes(req.body.role) ? req.body.role : prev.role;
  const active = req.body.active ? 1 : 0;
  let hash = prev.password_hash;
  if (req.body.password) {
    if (String(req.body.password).length < 8) return res.status(400).json({ error: 'Palavra-passe deve ter pelo menos 8 caracteres.' });
    hash = await bcrypt.hash(String(req.body.password), 12);
  }
  db.prepare('UPDATE users SET name=?,email=?,role=?,active=?,password_hash=? WHERE id=?').run(name, email, role, active, hash, id);
  logAudit({ userId: req.session.user.id, action: 'user.update', entity: 'user', entityId: id, ip: ip(req) });
  res.json({ ok: true });
});

// Admin - settings & audit
app.get('/api/admin/settings', requireAuth, requirePerm('settings'), (_req, res) => {
  const rows = db.prepare('SELECT key,value FROM site_settings ORDER BY key').all();
  const obj = {}; rows.forEach(r => obj[r.key] = r.value); res.json(obj);
});
app.put('/api/admin/settings', requireAuth, requirePerm('settings'), (req, res) => {
  const allowed = ['org_name','tutela','address','phone','email','hours','facebook','validation_notice','hero_badge','hero_title','hero_text','about_title','about_text','logo_image','hero_bg_image','home_banner_image','about_image','contact_image','patrimonio_title','patrimonio_desc','pat1_title','pat1_text','pat1_image','pat2_title','pat2_text','pat2_image','pat3_title','pat3_text','pat3_image'];
  for (const k of allowed) if (k in req.body) setSetting(k, safeText(req.body[k], 1000));
  logAudit({ userId: req.session.user.id, action: 'settings.update', entity: 'settings', entityId: 'site', ip: ip(req) });
  res.json({ ok: true });
});

app.post('/api/admin/settings/upload', requireAuth, requirePerm('settings'), handleImageUpload, (req, res) => {
  const key = safeText(req.body.key, 60);
  const allowed = ['logo_image','hero_bg_image','home_banner_image','about_image','contact_image','pat1_image','pat2_image','pat3_image'];
  if (!allowed.includes(key)) return res.status(400).json({ error: 'Chave de imagem inválida.' });
  if (!req.file) return res.status(400).json({ error: 'Imagem é obrigatória.' });
  const filePath = '/uploads/images/' + req.file.filename;
  setSetting(key, filePath);
  logAudit({ userId: req.session.user.id, action: 'settings.upload', entity: 'settings', entityId: key, ip: ip(req) });
  res.json({ ok: true, key, value: filePath });
});
app.get('/api/admin/audit', requireAuth, requirePerm('audit'), (_req, res) => {
  res.json(db.prepare(`SELECT a.*, u.name as user_name, u.email as user_email FROM audit_logs a LEFT JOIN users u ON u.id=a.user_id ORDER BY a.id DESC LIMIT 200`).all());
});

// Serve uploaded documents (public only if published, or admin)
app.get('/uploads/documents/:file', (req, res) => {
  const file = path.basename(req.params.file);
  const doc = db.prepare('SELECT * FROM documents WHERE file_path = ?').get(`/uploads/documents/${file}`);
  if (!doc) return res.status(404).send('Não encontrado');
  if (doc.status !== 'published') {
    if (!req.session.user) return res.status(403).send('Não autorizado');
  }
  const abs = path.join(UPLOAD_DIR, file);
  if (!fs.existsSync(abs)) return res.status(404).send('Ficheiro não encontrado');
  res.type('application/pdf');
  res.sendFile(abs);
});

// Static
app.use('/uploads/images', express.static(IMAGE_DIR));
app.use((req,res,next)=>{ if(req.path.endsWith('.html')||req.path==='/'||req.path.startsWith('/api/')){ res.set('Cache-Control','no-store'); } next(); });
app.use('/admin', express.static(path.join(ROOT, 'admin')));
app.use(express.static(path.join(ROOT, 'public')));

app.get('/admin/*', (_req, res) => res.sendFile(path.join(ROOT, 'admin', 'index.html')));
app.get('*', (_req, res) => res.sendFile(path.join(ROOT, 'public', 'index.html')));

app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: 'Erro interno do servidor.' });
});

app.listen(PORT, () => {
  console.log(`Portal SNPE a correr em http://localhost:${PORT}`);
  console.log(`Admin: http://localhost:${PORT}/admin`);
});