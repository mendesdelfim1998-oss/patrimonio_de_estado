const bcrypt = require('bcryptjs');
const { db, logAudit } = require('./db');

const ROLE_PERMS = {
  superadmin: ['*'],
  admin: ['news', 'documents', 'requests', 'users', 'settings', 'audit'],
  editor: ['news'],
  gestor_documental: ['documents'],
  atendimento: ['requests'],
  leitor: ['read_dashboard']
};

function hasPerm(user, perm) {
  if (!user) return false;
  const perms = ROLE_PERMS[user.role] || [];
  return perms.includes('*') || perms.includes(perm);
}

function requireAuth(req, res, next) {
  if (req.session && req.session.user) return next();
  return res.status(401).json({ error: 'Não autenticado.' });
}

function requirePerm(perm) {
  return (req, res, next) => {
    if (!req.session || !req.session.user) return res.status(401).json({ error: 'Não autenticado.' });
    if (!hasPerm(req.session.user, perm)) return res.status(403).json({ error: 'Sem permissão.' });
    return next();
  };
}

async function login(email, password) {
  const user = db.prepare('SELECT * FROM users WHERE email = ? AND active = 1').get(String(email).toLowerCase().trim());
  if (!user) return null;
  const ok = await bcrypt.compare(String(password), user.password_hash);
  if (!ok) return null;
  db.prepare("UPDATE users SET last_login_at = datetime('now') WHERE id = ?").run(user.id);
  return sanitizeUser(user);
}

function sanitizeUser(u) {
  return { id: u.id, name: u.name, email: u.email, role: u.role, active: !!u.active };
}

function getUserById(id) {
  const u = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  return u ? sanitizeUser(u) : null;
}

module.exports = { login, requireAuth, requirePerm, hasPerm, sanitizeUser, getUserById, ROLE_PERMS };