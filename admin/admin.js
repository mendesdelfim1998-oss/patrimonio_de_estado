const $ = (s) => document.querySelector(s);
const esc = (s='') => String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
const STATUS = {draft:'Rascunho',published:'Publicado',archived:'Arquivado',novo:'Novo',em_analise:'Em an?lise',respondido:'Respondido',encerrado:'Encerrado'};
const statusLabel = (s) => STATUS[s] || s;
const ROLE_LABELS={superadmin:'Superadministrador',admin:'Administrador',editor:'Editor / Comunica??o',gestor_documental:'Gestor Documental',atendimento:'Atendimento / Secretaria',leitor:'Leitor / Dire??o'};
const roleLabel=(r)=>ROLE_LABELS[r]||r;
let me = null;
let cache = { news: [], documents: [], requests: [], users: [], audit: [], settings: {} };
const ROLE_VIEWS = {
  superadmin:['dashboard','news','documents','requests','users','settings','audit'],
  admin:['dashboard','news','documents','requests','users','settings','audit'],
  editor:['dashboard','news'],
  gestor_documental:['dashboard','documents'],
  atendimento:['dashboard','requests'],
  leitor:['dashboard']
};
function canView(v){ const allowed = ROLE_VIEWS[me?.role] || ['dashboard']; return allowed.includes(v); }

async function api(path, opts={}) {
  const res = await fetch(path, { headers: { 'Content-Type': 'application/json', ...(opts.headers||{}) }, ...opts });
  const text = await res.text();
  let data; try { data = text ? JSON.parse(text) : {}; } catch { data = { error: text }; }
  if (!res.ok) throw new Error(data.error || 'Erro na operação.');
  return data;
}
function showMsg(text, type='ok') { const m=$('#msg'); m.textContent=text; m.className=`msg ${type}`; m.classList.remove('hidden'); setTimeout(()=>m.classList.add('hidden'), 4000); }
function showView(name) {
  if (!canView(name)) { showMsg('Sem permissão para aceder a esta secção.', 'err'); name = 'dashboard'; }
  document.querySelectorAll('.view').forEach(v=>v.classList.add('hidden'));
  document.querySelector(`#view-${name}`)?.classList.remove('hidden');
  document.querySelectorAll('#nav button').forEach(b=>b.classList.toggle('active', b.dataset.view===name));
  if (name==='dashboard') loadDashboard();
  if (name==='news') loadNews();
  if (name==='documents') loadDocs();
  if (name==='requests') loadRequests();
  if (name==='users') loadUsers();
  if (name==='settings') loadSettings();
  if (name==='audit') loadAudit();
}

// Auth
$('#loginForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('#loginError').textContent = '';
  try {
    const data = await api('/api/auth/login', { method:'POST', body: JSON.stringify({ email: $('#loginEmail').value, password: $('#loginPassword').value }) });
    me = data.user; enterApp();
  } catch (err) { $('#loginError').textContent = err.message; }
});
$('#logoutBtn').addEventListener('click', async () => { await api('/api/auth/logout', { method:'POST' }); me=null; $('#appView').classList.add('hidden'); $('#loginView').classList.remove('hidden'); });
async function checkMe() {
  try { const d = await api('/api/auth/me'); me = d.user; enterApp(); } catch { $('#loginView').classList.remove('hidden'); }
}
function enterApp() {
  $('#loginView').classList.add('hidden');
  $('#appView').classList.remove('hidden');
  $('#currentUser').textContent = `${me.name} (${roleLabel(me.role)})`;
  document.querySelectorAll('#nav button').forEach(b => { b.style.display = canView(b.dataset.view) ? '' : 'none'; });
  showView('dashboard');
}

document.querySelectorAll('#nav button').forEach(b => b.addEventListener('click', () => showView(b.dataset.view)));

// Dashboard
async function loadDashboard() {
  try {
    const s = await api('/api/admin/stats');
    $('#dashWelcome').textContent = `Bem-vindo, ${me?.name || 'utilizador'}. Aqui tem o resumo institucional do SNPE/MF.`;
    const cards = [
      ['📰','Notícias', s.news], ['✅','Notícias publicadas', s.newsPublished], ['📄','Documentos', s.documents],
      ['📚','Documentos publicados', s.documentsPublished], ['📥','Pedidos', s.requests], ['🟡','Pedidos novos', s.requestsNew], ['👥','Utilizadores', s.users]
    ];
    $('#stats').innerHTML = cards.map(([ic,l,n],i) => `<div class="stat" style="animation-delay:${i*40}ms"><div class="l">${ic} ${esc(l)}</div><div class="n">${n}</div></div>`).join('');

    const [news, docs, reqs] = await Promise.all([
      canView('news') ? api('/api/admin/news').catch(()=>[]) : Promise.resolve([]),
      canView('documents') ? api('/api/admin/documents').catch(()=>[]) : Promise.resolve([]),
      canView('requests') ? api('/api/admin/requests').catch(()=>[]) : Promise.resolve([])
    ]);
    $('#dashNews').innerHTML = (news.slice(0,4).map(n=>`<div class="dash-item"><strong>${esc(n.title)}</strong><div class="meta">${esc(statusLabel(n.status))} • ${esc((n.published_at||n.created_at||'').slice(0,10))}</div></div>`).join('')) || '<div class="muted small">Sem dados disponíveis.</div>';
    $('#dashDocs').innerHTML = (docs.slice(0,4).map(d=>`<div class="dash-item"><strong>${esc(d.title)}</strong><div class="meta">${esc(statusLabel(d.status))} • ${esc(d.category||'')}</div></div>`).join('')) || '<div class="muted small">Sem dados disponíveis.</div>';
    $('#dashRequests').innerHTML = (reqs.slice(0,4).map(r=>`<div class="dash-item"><strong>${esc(r.protocol)}</strong> — ${esc(r.name)}<div class="meta">${esc(statusLabel(r.status))} • ${esc(r.subject||'')}</div></div>`).join('')) || '<div class="muted small">Sem dados disponíveis.</div>';
  } catch (err) { showMsg(err.message, 'err'); }
}

// News
function newsForm(n={}) {
  return `<form id="newsForm" class="form-grid" enctype="multipart/form-data">
    <input type="hidden" name="id" value="${n.id||''}">
    <label>Título <input name="title" required value="${esc(n.title||'')}"></label>
    <label>Slug <input name="slug" value="${esc(n.slug||'')}"></label>
    <label>Resumo <textarea name="summary">${esc(n.summary||'')}</textarea></label>
    <label>Corpo <textarea name="body" style="min-height:160px">${esc(n.body||'')}</textarea></label>
    <label>Estado <select name="status">${ [['draft','Rascunho'],['published','Publicado'],['archived','Arquivado']].map(([v,l])=>`<option value="${v}" ${n.status===v?'selected':''}>${l}</option>`).join('')}</select></label>
    <label>Foto/Imagem ${n.image_path?'<small class="muted">(opcional para substituir)</small>':''} <input name="image" type="file" accept="image/jpeg,image/png,image/webp"></label>
    ${n.image_path?'<img src="'+esc(n.image_path)+'" alt="Imagem atual" style="max-width:220px;border-radius:8px;border:1px solid #d9e2ec">':''}
    <div class="row"><button class="btn" type="submit">Guardar</button><button class="btn btn-muted" type="button" id="cancelNews">Cancelar</button></div>
  </form>`;
}
async function loadNews() {
  try { cache.news = await api('/api/admin/news'); } catch (e) { showMsg(e.message,'err'); return; }
  $('#newsTable').innerHTML = cache.news.map(n => `<tr><td>${esc(n.title)}</td><td><span class="badge-status badge-${esc(n.status)}">${esc(statusLabel(n.status))}</span></td><td>${esc((n.published_at||'').slice(0,10))}</td><td class="row">
    <button class="btn btn-sm" data-edit-news="${n.id}">Editar</button><button class="btn btn-sm btn-danger" data-del-news="${n.id}">Apagar</button></td></tr>`).join('') || '<tr><td colspan="4">Sem notícias.</td></tr>';
  $('#newsTable').querySelectorAll('[data-edit-news]').forEach(b=>b.onclick=()=>openNewsForm(cache.news.find(x=>x.id==b.dataset.editNews)));
  $('#newsTable').querySelectorAll('[data-del-news]').forEach(b=>b.onclick=()=>delNews(b.dataset.delNews));
}
function openNewsForm(n={}) {
  const w=$('#newsFormWrap'); w.classList.remove('hidden'); w.innerHTML=newsForm(n);
  $('#cancelNews').onclick=()=>w.classList.add('hidden');
  $('#newsForm').onsubmit=async (e)=>{ e.preventDefault(); const fd=new FormData(e.target); const id=fd.get('id'); fd.delete('id');
    try {
      const res = await fetch(id?`/api/admin/news/${id}`:'/api/admin/news', { method: id?'PUT':'POST', body: fd });
      const data = await res.json().catch(()=>({}));
      if (!res.ok) throw new Error(data.error || 'Erro ao guardar.');
      showMsg('Notícia guardada.'); w.classList.add('hidden'); loadNews(); if(typeof carregarGestaoNoticias==='function') carregarGestaoNoticias();
    } catch(err){ showMsg(err.message,'err'); }
  };
}
async function delNews(id){ if(!confirm('Apagar notícia?')) return; try{ await api(`/api/admin/news/${id}`,{method:'DELETE'}); showMsg('Notícia apagada.'); loadNews(); }catch(e){showMsg(e.message,'err');} }
$('#newNewsBtn').onclick=()=>openNewsForm({});

// Documents
function docForm(d={}) {
  return `<form id="docForm" class="form-grid" enctype="multipart/form-data">
    <input type="hidden" name="id" value="${d.id||''}">
    <label>Título <input name="title" required value="${esc(d.title||'')}"></label>
    <label>Descrição <textarea name="description">${esc(d.description||'')}</textarea></label>
    <div class="row">
      <label>Categoria <select name="category">${['Inventario','Aviso','Legislacao','Formulario','Documento'].map(c=>`<option value="${c}" ${d.category===c?'selected':''}>${c}</option>`).join('')}</select></label>
      <label>Ano <input name="year" type="number" value="${esc(d.year||new Date().getFullYear())}"></label>
    </div>
    <div class="row">
      <label>Entidade emissora <input name="issuer" value="${esc(d.issuer||'SNPE/MF')}"></label>
      <label>Referência <input name="reference" value="${esc(d.reference||'')}"></label>
    </div>
    <label>Estado <select name="status">${ [['draft','Rascunho'],['published','Publicado'],['archived','Arquivado']].map(([v,l])=>`<option value="${v}" ${d.status===v?'selected':''}>${l}</option>`).join('')}</select></label>
    <label>Ficheiro PDF ${d.id?'<small class="muted">(opcional para substituir)</small>':''} <input name="file" type="file" accept="application/pdf" ${d.id?'':'required'}></label>
    <div class="row"><button class="btn" type="submit">Guardar</button><button class="btn btn-muted" type="button" id="cancelDoc">Cancelar</button></div>
  </form>`;
}
async function loadDocs() {
  try { cache.documents = await api('/api/admin/documents'); } catch(e){ showMsg(e.message,'err'); return; }
  $('#docsTable').innerHTML = cache.documents.map(d => `<tr><td>${esc(d.title)}<div class="muted small">${esc(d.original_name||'')}</div></td><td>${esc(d.category)}</td><td><span class="badge-status badge-${esc(d.status)}">${esc(statusLabel(d.status))}</span></td><td>${d.version}</td><td class="row">
    <a class="btn btn-sm" href="${esc(d.file_path)}" target="_blank">Ver</a><button class="btn btn-sm" data-edit-doc="${d.id}">Editar</button><button class="btn btn-sm btn-danger" data-del-doc="${d.id}">Apagar</button></td></tr>`).join('') || '<tr><td colspan="5">Sem documentos.</td></tr>';
  $('#docsTable').querySelectorAll('[data-edit-doc]').forEach(b=>b.onclick=()=>openDocForm(cache.documents.find(x=>x.id==b.dataset.editDoc)));
  $('#docsTable').querySelectorAll('[data-del-doc]').forEach(b=>b.onclick=()=>delDoc(b.dataset.delDoc));
}
function openDocForm(d={}) {
  const w=$('#docFormWrap'); w.classList.remove('hidden'); w.innerHTML=docForm(d);
  $('#cancelDoc').onclick=()=>w.classList.add('hidden');
  $('#docForm').onsubmit=async (e)=>{ e.preventDefault(); const fd=new FormData(e.target); const id=fd.get('id'); fd.delete('id');
    try {
      const res = await fetch(id?`/api/admin/documents/${id}`:'/api/admin/documents', { method: id?'PUT':'POST', body: fd });
      const data = await res.json().catch(()=>({}));
      if (!res.ok) throw new Error(data.error || 'Erro ao guardar.');
      showMsg('Documento guardado.'); w.classList.add('hidden'); loadDocs();
    } catch(err){ showMsg(err.message,'err'); }
  };
}
async function delDoc(id){ if(!confirm('Apagar documento?')) return; try{ await api(`/api/admin/documents/${id}`,{method:'DELETE'}); showMsg('Documento apagado.'); loadDocs(); }catch(e){showMsg(e.message,'err');} }
$('#newDocBtn').onclick=()=>openDocForm({});

// Requests
async function loadRequests() {
  try { cache.requests = await api('/api/admin/requests'); } catch(e){ showMsg(e.message,'err'); return; }
  $('#reqTable').innerHTML = cache.requests.map(r => `<tr><td><code>${esc(r.protocol)}</code></td><td>${esc(r.name)}<div class="muted small">${esc(r.phone)} ${esc(r.email||'')}</div></td><td>${esc(r.subject)}</td><td><span class="badge-status badge-${esc(r.status)}">${esc(statusLabel(r.status))}</span></td><td>${esc((r.created_at||'').slice(0,16).replace('T',' '))}</td><td><button class="btn btn-sm" data-edit-req="${r.id}">Tratar</button></td></tr>`).join('') || '<tr><td colspan="6">Sem pedidos.</td></tr>';
  $('#reqTable').querySelectorAll('[data-edit-req]').forEach(b=>b.onclick=()=>openReqForm(cache.requests.find(x=>x.id==b.dataset.editReq)));
}
function openReqForm(r) {
  const w=$('#reqFormWrap'); w.classList.remove('hidden');
  w.innerHTML = `<form id="reqForm" class="form-grid">
    <div><strong>${esc(r.protocol)}</strong> — ${esc(r.name)} (${esc(r.phone)})</div>
    <div class="muted small">${esc(r.email||'')} | ${esc(r.subject)}</div>
    <div class="card" style="background:#f9fafb"><strong>Mensagem:</strong><div>${esc(r.message)}</div></div>
    <label>Estado <select name="status">${ [['novo','Novo'],['em_analise','Em an?lise'],['respondido','Respondido'],['encerrado','Encerrado']].map(([v,l])=>`<option value="${v}" ${r.status===v?'selected':''}>${l}</option>`).join('')}</select></label>
    <label>Notas internas <textarea name="internal_notes">${esc(r.internal_notes||'')}</textarea></label>
    <label>Resposta ao requerente <textarea name="response">${esc(r.response||'')}</textarea></label>
    <div class="row"><button class="btn" type="submit">Guardar</button><button type="button" class="btn btn-muted" id="cancelReq">Cancelar</button></div>
  </form>`;
  $('#cancelReq').onclick=()=>w.classList.add('hidden');
  $('#reqForm').onsubmit=async (e)=>{ e.preventDefault(); const body=Object.fromEntries(new FormData(e.target).entries());
    try { await api(`/api/admin/requests/${r.id}`, {method:'PUT', body:JSON.stringify(body)}); showMsg('Pedido atualizado.'); w.classList.add('hidden'); loadRequests(); } catch(err){ showMsg(err.message,'err'); }
  };
}

// Users
function userForm(u={}) {
  const roles=[['superadmin','Superadministrador'],['admin','Administrador'],['editor','Editor / Comunica??o'],['gestor_documental','Gestor Documental'],['atendimento','Atendimento / Secretaria'],['leitor','Leitor / Dire??o']];
  return `<form id="userForm" class="form-grid">
    <input type="hidden" name="id" value="${u.id||''}">
    <label>Nome <input name="name" required value="${esc(u.name||'')}"></label>
    <label>E-mail <input name="email" type="email" required value="${esc(u.email||'')}"></label>
    <label>Perfil <select name="role">${roles.map(([v,l])=>`<option value="${v}" ${u.role===v?'selected':''}>${l}</option>`).join('')}</select></label>
    <label><span><input type="checkbox" name="active" ${u.active===0?'':'checked'}> Ativo</span></label>
    <label>Palavra-passe ${u.id?'<small class="muted">(deixe vazio para manter)</small>':''} <input name="password" type="password" ${u.id?'':'required'} minlength="8"></label>
    <div class="row"><button class="btn" type="submit">Guardar</button><button type="button" class="btn btn-muted" id="cancelUser">Cancelar</button></div>
  </form>`;
}
async function loadUsers() {
  try { cache.users = await api('/api/admin/users'); } catch(e){ showMsg(e.message,'err'); return; }
  $('#usersTable').innerHTML = cache.users.map(u => `<tr><td>${esc(u.name)}</td><td>${esc(u.email)}</td><td>${esc(roleLabel(u.role))}</td><td>${u.active?'Sim':'Não'}</td><td><button class="btn btn-sm" data-edit-user="${u.id}">Editar</button></td></tr>`).join('') || '<tr><td colspan="5">Sem utilizadores.</td></tr>';
  $('#usersTable').querySelectorAll('[data-edit-user]').forEach(b=>b.onclick=()=>openUserForm(cache.users.find(x=>x.id==b.dataset.editUser)));
}
function openUserForm(u={}) {
  const w=$('#userFormWrap'); w.classList.remove('hidden'); w.innerHTML=userForm(u);
  $('#cancelUser').onclick=()=>w.classList.add('hidden');
  $('#userForm').onsubmit=async (e)=>{ e.preventDefault(); const fd=new FormData(e.target); const body=Object.fromEntries(fd.entries()); body.active = fd.get('active') ? 1 : 0; if(!body.password) delete body.password;
    try {
      if (body.id) await api(`/api/admin/users/${body.id}`, {method:'PUT', body:JSON.stringify(body)});
      else await api('/api/admin/users', {method:'POST', body:JSON.stringify(body)});
      showMsg('Utilizador guardado.'); w.classList.add('hidden'); loadUsers();
    } catch(err){ showMsg(err.message,'err'); }
  };
}
$('#newUserBtn').onclick=()=>openUserForm({});

// Settings
async function loadSettings() {
  try { cache.settings = await api('/api/admin/settings'); } catch(e){ showMsg(e.message,'err'); return; }
  const textFields=[
    ['org_name','Nome da organização'],['tutela','Tutela'],['address','Endereço'],['phone','Telefone'],['email','E-mail'],['hours','Horário'],['facebook','Facebook'],
    ['hero_badge','Badge do início'],['hero_title','Título do início'],['hero_text','Texto do início'],
    ['about_title','Título Sobre o SNPE'],['about_text','Texto Sobre o SNPE'],['validation_notice','Aviso de validação']
  ];
  const imageFields=[['logo_image','Logótipo'],['hero_bg_image','Fundo do hero (início)'],['home_banner_image','Banner abaixo do hero'],['about_image','Imagem página Sobre'],['contact_image','Imagem página Contactos']];
  $('#settingsForm').innerHTML = `
    <div class="card" style="margin:0"><h3>Textos e contactos</h3><div class="form-grid">${textFields.map(([k,l])=>`<label>${l}${k.includes('text')||k.includes('notice')?'<textarea name="'+k+'">'+esc(cache.settings[k]||'')+'</textarea>':'<input name="'+k+'" value="'+esc(cache.settings[k]||'')+'">'}</label>`).join('')}</div><div style="margin-top:10px"><button class="btn" type="submit">Guardar textos</button></div></div>
    <div class="card" style="margin:0"><h3>Imagens do site</h3><div class="form-grid">${imageFields.map(([k,l])=>`
      <div class="setting-image-row"><label>${l}</label><div class="row" style="align-items:center"><img src="${esc(cache.settings[k]||'')}" style="width:120px;height:72px;object-fit:cover;border-radius:8px;border:1px solid var(--border);background:#f3f4f6"><input type="file" accept="image/*" data-setting-img="${k}"><button type="button" class="btn btn-sm" data-upload-setting="${k}">Carregar</button></div></div>`).join('')}</div></div>`;
  $('#settingsForm').onsubmit=async (e)=>{ e.preventDefault(); const body=Object.fromEntries(new FormData(e.target).entries()); try{ await api('/api/admin/settings',{method:'PUT',body:JSON.stringify(body)}); showMsg('Configurações guardadas.'); }catch(err){ showMsg(err.message,'err'); } };
  $('#settingsForm').querySelectorAll('[data-upload-setting]').forEach(btn=>btn.onclick=async()=>{
    const key=btn.dataset.uploadSetting;
    const input=$('#settingsForm').querySelector('[data-setting-img="'+key+'"]');
    if(!input.files[0]) return showMsg('Selecione uma imagem.','err');
    const fd=new FormData(); fd.append('key',key); fd.append('image',input.files[0]);
    try{
      const res=await fetch('/api/admin/settings/upload',{method:'POST',body:fd});
      const data=await res.json().catch(()=>({}));
      if(!res.ok) throw new Error(data.error||'Erro no upload.');
      showMsg('Imagem atualizada.'); loadSettings();
    }catch(err){ showMsg(err.message,'err'); }
  });
}

// Audit
async function loadAudit() {
  try { cache.audit = await api('/api/admin/audit'); } catch(e){ showMsg(e.message,'err'); return; }
  $('#auditTable').innerHTML = cache.audit.map(a=>`<tr><td>${esc((a.created_at||'').replace('T',' ').slice(0,16))}</td><td>${esc(a.user_name||a.user_email||'-')}</td><td>${esc(a.action)}</td><td>${esc(a.entity)} ${esc(a.entity_id||'')}</td><td>${esc(a.details||'')}</td></tr>`).join('') || '<tr><td colspan="5">Sem registos.</td></tr>';
}

checkMe();