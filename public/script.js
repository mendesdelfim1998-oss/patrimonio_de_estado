async function loadPartials() {
  const h = document.getElementById('site-header');
  const f = document.getElementById('site-footer');
  if (h) { const r = await fetch('/partials/header.html'); if (r.ok) h.innerHTML = await r.text(); }
  if (f) { const r = await fetch('/partials/footer.html'); if (r.ok) f.innerHTML = await r.text(); }
  const page = (location.pathname.split('/').pop() || 'index.html').toLowerCase();
  document.querySelectorAll('.main-nav a').forEach(a => { const href=(a.getAttribute('href')||'').toLowerCase(); a.classList.toggle('active', href===page || (page==='' && href==='index.html')); });
}

(async function init(){ await loadPartials();
// Utilitários
const $ = (s) => document.querySelector(s);
const STATUS_LABEL = {draft:'Rascunho',published:'Publicado',archived:'Arquivado',novo:'Novo',em_analise:'Em an?lise',respondido:'Respondido',encerrado:'Encerrado'};
const statusLabel = (s)=>STATUS_LABEL[s]||s;
const escapeHtml = (str = '') => String(str)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

// Menu Mobile
const menuToggle = $('#menuToggle');
const mainNav = $('#mainNav');
if (menuToggle && mainNav) {
  menuToggle.addEventListener('click', () => mainNav.classList.toggle('open'));
  mainNav.querySelectorAll('a').forEach(a => a.addEventListener('click', () => mainNav.classList.remove('open')));
}

// Modal notícias
const newsModal = $('#newsModal');
const modalTitle = $('#modalTitle');
const modalDate = $('#modalDate');
const modalBody = $('#modalBody');
function abrirNoticia(titulo, data, texto) {
  modalTitle.textContent = titulo;
  modalDate.textContent = data;
  modalBody.textContent = texto;
  newsModal.classList.remove('hidden');
}
function fecharNoticia() { newsModal.classList.add('hidden'); }
window.abrirNoticia = abrirNoticia;
window.fecharNoticia = fecharNoticia;
window.addEventListener('click', (e) => { if (e.target === newsModal) fecharNoticia(); });

// Carregar definições públicas
async function carregarSettings() {
  try {
    const r = await fetch('/api/public/settings');
    if (!r.ok) return;
    const s = await r.json();
    document.querySelectorAll('[data-setting]').forEach(el => {
      const k = el.getAttribute('data-setting');
      const val = s[k];
      if (val === undefined || val === null) return;
      if (el.tagName === 'A') { if (k === 'facebook' || k.startsWith('http')) el.href = val; if (el.textContent.trim() && !el.querySelector('img')) el.textContent = k === 'facebook' ? 'Página oficial' : val; if(k==='facebook'){ el.href = val; } }
      else el.textContent = val;
    });
    document.querySelectorAll('[data-setting-href]').forEach(el => { const k=el.getAttribute('data-setting-href'); if(s[k]) el.href=s[k]; });
    document.querySelectorAll('[data-setting-src]').forEach(el => { const k=el.getAttribute('data-setting-src'); if(s[k]) el.src=s[k]; });
    document.querySelectorAll('[data-setting-bg]').forEach(el => { const k=el.getAttribute('data-setting-bg'); if(s[k]) el.style.backgroundImage = `linear-gradient(rgba(14,77,45,.88), rgba(22,105,62,.72)), url('${s[k]}')`; });
    // specific
    if (s.facebook) document.querySelectorAll('a[data-setting="facebook"]').forEach(a => { a.href = s.facebook; if(a.classList.contains('admin-link')) return; if(a.textContent.includes('Facebook') || a.textContent.includes('Página')) a.textContent = a.textContent.includes('Oficial') ? a.textContent : 'Página oficial'; });
  } catch {}
}

// Documentos
let documentos = [];
function categoriaLabel(cat) {
  return ({ Inventario: 'Inventário', Aviso: 'Aviso', Legislacao: 'Legislação', Formulario: 'Formulário' })[cat] || cat;
}
function categoriaTag(cat) {
  const cls = ({ Inventario: 'tag-green', Aviso: 'tag-gold', Legislacao: 'tag-slate', Formulario: 'tag-green' })[cat] || 'tag-slate';
  return `<span class="tag ${cls}">${escapeHtml(categoriaLabel(cat))}</span>`;
}
function renderDocumentos() {
  const tbody = $('#docTableBody');
  const termo = ($('#docSearch')?.value || '').toLowerCase();
  const categoria = $('#docCategory')?.value || 'todos';
  const filtrados = documentos.filter(d => {
    const txt = `${d.title} ${d.description || ''} ${d.reference || ''}`.toLowerCase();
    const okTxt = !termo || txt.includes(termo);
    const okCat = categoria === 'todos' || d.category === categoria;
    return okTxt && okCat;
  });
  if (!filtrados.length) {
    tbody.innerHTML = '<tr><td colspan="4">Nenhum documento encontrado.</td></tr>';
    return;
  }
  tbody.innerHTML = filtrados.map(d => {
    const data = d.published_at ? new Date(d.published_at).toLocaleDateString('pt-PT') : '';
    return `<tr>
      <td>${escapeHtml(data)}</td>
      <td>${escapeHtml(d.title)}</td>
      <td>${categoriaTag(d.category)}</td>
      <td><a href="${escapeHtml(d.file_path)}" class="btn-small" target="_blank" rel="noopener">Baixar PDF</a></td>
    </tr>`;
  }).join('');
}
async function carregarDocumentos() {
  try {
    const r = await fetch('/api/public/documents');
    documentos = r.ok ? await r.json() : [];
  } catch { documentos = []; }
  renderDocumentos();
}
$('#docSearch')?.addEventListener('input', renderDocumentos);
$('#docCategory')?.addEventListener('change', renderDocumentos);

// Notícias
async function carregarNoticias() {
  const grid = $('#newsGrid');
  if (!grid) return;
  try {
    const r = await fetch('/api/public/news');
    const items = r.ok ? await r.json() : [];
    if (!items.length) { grid.innerHTML = '<p>Nenhuma notícia publicada.</p>'; return; }
    const newsImages = ['/images/noticia-1.jpg','/images/noticia-2.jpg','/images/noticia-3.jpg'];
    grid.innerHTML = items.map((n, i) => {
      const data = n.published_at ? new Date(n.published_at).toLocaleDateString('pt-PT', { day:'2-digit', month:'long', year:'numeric' }) : '';
      const resumo = escapeHtml(n.summary || '').slice(0, 220);
      const titulo = escapeHtml(n.title);
      const body = escapeHtml(n.body || n.summary || '');
      const dataEsc = escapeHtml(data);
      const img = n.image_path || newsImages[i % newsImages.length];
      return `<article class="news-card">
        <div class="news-media"><img src="${escapeHtml(img)}" alt="${titulo}" loading="lazy"></div>
        <div class="news-body">
          <span class="news-date">${dataEsc}</span>
          <h3>${titulo}</h3>
          <p>${resumo}</p>
          <button class="btn-link" data-title="${titulo}" data-date="${dataEsc}" data-body="${body}">Ler comunicado completo →</button>
        </div>
      </article>`;
    }).join('');
    grid.querySelectorAll('.btn-link').forEach(btn => {
      btn.addEventListener('click', () => abrirNoticia(btn.dataset.title, btn.dataset.date, btn.dataset.body));
    });
  } catch {
    grid.innerHTML = '<p>Não foi possível carregar as notícias.</p>';
  }
}

// Pedidos
const requestForm = $('#requestForm');
const protocoloBox = $('#protocoloBox');
if (requestForm) {
  requestForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    protocoloBox.classList.remove('hidden');
    protocoloBox.textContent = 'A submeter pedido...';
    const payload = {
      name: $('#reqNome').value.trim(),
      phone: $('#reqTelefone').value.trim(),
      email: $('#reqEmail').value.trim(),
      subject: $('#reqTipo').value,
      message: $('#reqMensagem').value.trim(),
    };
    try {
      const r = await fetch('/api/public/requests', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error || 'Erro ao submeter pedido.');
      protocoloBox.innerHTML = `
        <strong>✓ Pedido Registado com Sucesso!</strong><br>
        <strong>Protocolo:</strong> ${escapeHtml(data.protocol)}<br>
        <strong>Token de consulta:</strong> <code>${escapeHtml(data.token)}</code><br>
        <strong>Assunto:</strong> ${escapeHtml(payload.subject)}<br>
        <em>Guarde o protocolo e o token. O pedido foi registado no sistema.</em>`;
      requestForm.reset();
    } catch (err) {
      protocoloBox.innerHTML = `<strong>Erro:</strong> ${escapeHtml(err.message)}`;
    }
  });
}

// Consulta de estado
const statusForm = $('#statusForm');
const statusBox = $('#statusBox');
if (statusForm) {
  statusForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const token = $('#statusToken').value.trim();
    statusBox.classList.remove('hidden');
    statusBox.textContent = 'A consultar...';
    try {
      const r = await fetch(`/api/public/requests/${encodeURIComponent(token)}`);
      const data = await r.json();
      if (!r.ok) throw new Error(data.error || 'Não encontrado.');
      statusBox.innerHTML = `
        <strong>Protocolo:</strong> ${escapeHtml(data.protocol)}<br>
        <strong>Estado:</strong> ${escapeHtml(statusLabel(data.status))}<br>
        <strong>Assunto:</strong> ${escapeHtml(data.subject)}<br>
        <strong>Atualizado:</strong> ${escapeHtml(new Date(data.updated_at).toLocaleString('pt-PT'))}<br>
        ${data.response ? `<strong>Resposta:</strong> ${escapeHtml(data.response)}` : ''}`;
    } catch (err) {
      statusBox.innerHTML = `<strong>Erro:</strong> ${escapeHtml(err.message)}`;
    }
  });
}

carregarSettings();
carregarDocumentos();
carregarNoticias();

// Publica??o r?pida na p?gina de not?cias (requer sess?o admin)
const publicNewsForm = $('#publicNewsForm');
const pubNewsMsg = $('#pubNewsMsg');
if (publicNewsForm) {
  publicNewsForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    pubNewsMsg.classList.remove('hidden');
    pubNewsMsg.textContent = 'A publicar...';
    const payload = {
      title: $('#pubTitle').value.trim(),
      summary: $('#pubSummary').value.trim(),
      body: $('#pubBody').value.trim(),
      status: $('#pubStatus').value
    };
    try {
      const r = await fetch('/api/admin/news', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify(payload) });
      const data = await r.json().catch(()=>({}));
      if (!r.ok) throw new Error(data.error || 'Erro ao publicar. Inicie sess?o no painel admin.');
      pubNewsMsg.innerHTML = '<strong>? Not?cia guardada com sucesso.</strong>';
      publicNewsForm.reset();
      carregarNoticias();
    } catch (err) {
      pubNewsMsg.innerHTML = '<strong>Erro:</strong> ' + escapeHtml(err.message);
    }
  });
}


// Gestão de publicações na página notícias
async function carregarGestaoNoticias() {
  const tbody = $('#pubManageTable');
  const msg = $('#pubManageMsg');
  if (!tbody) return;
  try {
    const r = await fetch('/api/admin/news');
    const data = await r.json().catch(()=>[]);
    if (!r.ok) throw new Error(data.error || 'Inicie sessão no painel admin para gerir publicações.');
    if (!data.length) { tbody.innerHTML = '<tr><td colspan="3">Sem notícias.</td></tr>'; return; }
    tbody.innerHTML = data.map(n => `
      <tr>
        <td>${escapeHtml(n.title)}</td>
        <td>${escapeHtml(statusLabel(n.status))}</td>
        <td>
          <div class="row" style="gap:6px;flex-wrap:wrap">
            <button class="btn-small" data-pub-set="${n.id}" data-status="published">Publicar</button>
            <button class="btn-small" data-pub-set="${n.id}" data-status="draft">Rascunho</button>
            <button class="btn-small" data-pub-set="${n.id}" data-status="archived">Arquivar</button>
          </div>
        </td>
      </tr>`).join('');
    tbody.querySelectorAll('[data-pub-set]').forEach(btn => btn.addEventListener('click', async () => {
      msg.classList.remove('hidden'); msg.textContent = 'A atualizar...';
      try {
        const id = btn.dataset.pubSet;
        const status = btn.dataset.status;
        const item = data.find(x => String(x.id) === String(id));
        const payload = { title: item.title, slug: item.slug, summary: item.summary || '', body: item.body || '', status };
        const rr = await fetch('/api/admin/news/' + id, { method:'PUT', headers:{'Content-Type':'application/json'}, body: JSON.stringify(payload) });
        const dd = await rr.json().catch(()=>({}));
        if (!rr.ok) throw new Error(dd.error || 'Erro ao atualizar.');
        msg.innerHTML = '<strong>✓ Estado atualizado.</strong>';
        carregarGestaoNoticias();
        carregarNoticias();
      } catch (err) { msg.innerHTML = '<strong>Erro:</strong> ' + escapeHtml(err.message); }
    }));
  } catch (err) {
    tbody.innerHTML = '<tr><td colspan="3">' + escapeHtml(err.message) + '</td></tr>';
  }
}
carregarGestaoNoticias();

})();
