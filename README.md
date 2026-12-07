# Portal Institucional SNPE / MF

Portal institucional do **Secretariado Nacional do Património de Estado da Guiné-Bissau (SNPE / MF)**, com **portal público**, **API**, **base de dados SQLite** e **painel administrativo**.

> **Estado:** MVP funcional para desenvolvimento/piloto. Conteúdos institucionais devem ser validados pelo SNPE/MF antes da publicação oficial.

## Funcionalidades

### Portal público
- Página institucional: início, sobre, áreas do património, documentos, pedidos, notícias e contactos.
- Notícias e documentos carregados dinamicamente da base de dados.
- Pesquisa/filtro de documentos por texto e categoria.
- Formulário de pedidos com registo no servidor, **protocolo único** e **token de consulta**.
- Consulta de estado do pedido por token.
- Layout responsivo (mobile-first).

### Painel administrativo (`/admin`)
- Login por sessão com perfis/permissões (RBAC).
- Dashboard com contagens reais.
- CRUD de notícias (rascunho/publicado/arquivado).
- CRUD de documentos com upload de PDF, metadados e versionamento básico.
- Gestão de pedidos: estado, notas internas, resposta, histórico.
- Gestão de utilizadores e perfis.
- Configurações do site.
- Registo de auditoria.

## Estrutura

```text
.
├── admin/                 # Painel administrativo (HTML/CSS/JS)
├── public/                # Portal público (HTML/CSS/JS/PDFs de exemplo)
├── server/
│   ├── index.js           # API Express + servir estáticos
│   ├── db.js              # SQLite (node:sqlite), esquema e seed
│   └── auth.js            # Autenticação e permissões
├── data/                  # Base de dados SQLite (gerada em runtime)
├── uploads/documents/     # Uploads de documentos (gerados em runtime)
├── .env.example
├── package.json
└── README.md
```

## Requisitos

- Node.js 24+ (usa `node:sqlite` integrado)
- npm

## Instalação e execução

```bash
npm install
npm start
```

Abrir:
- Portal público: `http://localhost:3000`
- Administração: `http://localhost:3000/admin`

## Credenciais iniciais (seed)

- **E-mail:** `admin@snpe.gov.gw`
- **Palavra-passe:** `Admin@12345`

> Altere a palavra-passe após o primeiro acesso. Em produção, defina `SESSION_SECRET` forte no `.env`.

## Configuração

Copie `.env.example` para `.env` e ajuste:

```env
PORT=3000
SESSION_SECRET=uma-chave-secreta-forte
NODE_ENV=development
```

## Notas importantes

- **Dados de demonstração**: notícias, documentos e contactos iniciais são seed de exemplo/piloto e devem ser validados antes de publicação oficial.
- **Uploads**: apenas PDF, máximo 10MB, nome interno aleatório; documentos não publicados não são públicos.
- **Pedidos**: protocolo gerado no servidor com verificação de unicidade; token separado para consulta de estado.
- **Produção**: colocar atrás de HTTPS, definir `SESSION_SECRET`, configurar backup da pasta `data/` e `uploads/`, e rever políticas de privacidade/retenção/monitorização.