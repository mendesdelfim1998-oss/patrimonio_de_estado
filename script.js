// 1. Menu Mobile (Telemóveis)
const menuToggle = document.getElementById("menuToggle");
const mainNav = document.getElementById("mainNav");

if (menuToggle && mainNav) {
  menuToggle.addEventListener("click", () => {
    mainNav.classList.toggle("open");
  });
}

// 2. Filtro e Pesquisa Instantânea de Inventários e Documentos
const docSearch = document.getElementById("docSearch");
const docCategory = document.getElementById("docCategory");
const docRows = document.querySelectorAll("#docTable tbody tr");

function filtrarDocumentos() {
  const termo = docSearch.value.toLowerCase();
  const categoria = docCategory.value;

  docRows.forEach((row) => {
    const textoLinha = row.textContent.toLowerCase();
    const catLinha = row.getAttribute("data-category");
    const correspondeTexto = textoLinha.includes(termo);
    const correspondeCat = categoria === "todos" || catLinha === categoria;
    row.style.display = correspondeTexto && correspondeCat ? "" : "none";
  });
}

if (docSearch && docCategory) {
  docSearch.addEventListener("input", filtrarDocumentos);
  docCategory.addEventListener("change", filtrarDocumentos);
}

// 3. Formulário de Pedidos com Geração Automática de Protocolo
const requestForm = document.getElementById("requestForm");
const protocoloBox = document.getElementById("protocoloBox");
const localRecordsList = document.getElementById("localRecordsList");
const clearRecordsBtn = document.getElementById("clearRecordsBtn");
const STORAGE_KEY = "snpe_pedidos";

function carregarPedidos() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY)) || [];
  } catch {
    return [];
  }
}

function guardarPedidos(pedidos) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(pedidos));
}

function renderPedidos() {
  if (!localRecordsList) return;
  const pedidos = carregarPedidos();
  if (pedidos.length === 0) {
    localRecordsList.innerHTML = '<p class="local-records-empty">Nenhum pedido registado neste navegador.</p>';
    return;
  }
  localRecordsList.innerHTML = pedidos.map((p) => `
    <div class="local-record-item">
      <div><strong>${p.protocolo}</strong> — ${p.tipo}</div>
      <div class="local-record-meta">${p.nome} • ${p.telefone} • ${p.data}</div>
    </div>
  `).join("");
}

if (clearRecordsBtn) {
  clearRecordsBtn.addEventListener("click", () => {
    if (confirm("Limpar todos os pedidos registados neste navegador?")) {
      localStorage.removeItem(STORAGE_KEY);
      renderPedidos();
    }
  });
}

renderPedidos();

if (requestForm) {
  requestForm.addEventListener("submit", function (e) {
    e.preventDefault();

    const nome = document.getElementById("reqNome").value.trim();
    const telefone = document.getElementById("reqTelefone").value.trim();
    const email = document.getElementById("reqEmail").value.trim();
    const tipo = document.getElementById("reqTipo").value;
    const mensagem = document.getElementById("reqMensagem").value.trim();

    // Gera número de protocolo institucional (Ex: SNPE-2026-4821)
    const ano = new Date().getFullYear();
    const numeroAleatorio = Math.floor(1000 + Math.random() * 9000);
    const protocolo = `SNPE-${ano}-${numeroAleatorio}`;
    const data = new Date().toLocaleString("pt-PT");

    const pedido = { protocolo, nome, telefone, email, tipo, mensagem, data };
    const pedidos = carregarPedidos();
    pedidos.unshift(pedido);
    guardarPedidos(pedidos);
    renderPedidos();

    protocoloBox.innerHTML = `
      <strong>✓ Pedido Registado com Sucesso!</strong><br>
      <strong>Protocolo:</strong> ${protocolo}<br>
      <strong>Requerente:</strong> ${nome} (${telefone})<br>
      <strong>Assunto:</strong> ${tipo}<br>
      <em>Guarde este número de protocolo. A equipa do SNPE entrará em contacto pelo telefone informado.</em>
    `;
    protocoloBox.classList.remove("hidden");

    // Prepara abertura opcional no cliente de e-mail do utilizador para sabinamendes088@gmail.com
    const assuntoMail = encodeURIComponent(`[${protocolo}] ${tipo} - ${nome}`);
    const corpoMail = encodeURIComponent(
      `Protocolo: ${protocolo}\nRequerente: ${nome}\nTelefone: ${telefone}\nE-mail: ${email || "Não informado"}\nTipo de Pedido: ${tipo}\n\nDetalhes:\n${mensagem}`
    );
    window.location.href = `mailto:sabinamendes088@gmail.com?subject=${assuntoMail}&body=${corpoMail}`;

    requestForm.reset();
  });
}

// 4. Janela Modal para Ler Notícia Completa
const newsModal = document.getElementById("newsModal");
const modalTitle = document.getElementById("modalTitle");
const modalDate = document.getElementById("modalDate");
const modalBody = document.getElementById("modalBody");

function abrirNoticia(titulo, data, texto) {
  modalTitle.textContent = titulo;
  modalDate.textContent = data;
  modalBody.textContent = texto;
  newsModal.classList.remove("hidden");
}

function fecharNoticia() {
  newsModal.classList.add("hidden");
}

window.addEventListener("click", (e) => {
  if (e.target === newsModal) {
    fecharNoticia();
  }
});
