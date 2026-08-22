const http = require('http');
const config = require('./config/tunnel.config');
const TunnelWebSocketHandler = require('./api/tunnel');
const forwardHandler = require('./api/forward');
const { extractTunnelTarget } = forwardHandler;
const healthHandler = require('./api/health');
const statsHandler = require('./api/stats');
const { getTimestamp } = require('./lib/utils');

const authSession = require('./lib/auth-session');
const { handleLoginRequest } = require('./api/login');
const tunnelStore = require('./lib/tunnel-store');
const { formatBytes } = require('./lib/utils');

const tokenApiHandler = require('./api/token-api');
const tokenManager = require('./lib/token-manager');
const settingsApiHandler = require('./api/settings-api');
const settingsManager = require('./lib/settings-manager');

const server = http.createServer(async (req, res) => {
  const urlObj = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = urlObj.pathname;

  // CORS Headers padrão
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, PATCH, OPTIONS, HEAD');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With, X-Auth-Token');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    return res.end();
  }

  // 0. Se a requisição for para um subdomínio de túnel (ex: afp.xingunacop30.com.br) ou tiver header X-Tunnel-Id,
  // repassa diretamente para o túnel do cliente sem interceptar nas rotas do painel/login
  const tunnelTarget = extractTunnelTarget(req);
  if (tunnelTarget && tunnelTarget.tunnelId) {
    return forwardHandler(req, res);
  }

  // 1. Rotas de Autenticação Web (Login / Logout)
  if (pathname === '/login' || pathname === '/logout' || pathname === '/api/login' || pathname === '/api/logout') {
    return handleLoginRequest(req, res);
  }

  // 2. Rotas de Gestão de Authtokens via API
  if (pathname === '/api/tokens') {
    return tokenApiHandler(req, res);
  }

  // 3. Rotas de Configurações Gerais do Servidor
  if (pathname === '/api/settings') {
    return settingsApiHandler(req, res);
  }

  // 4. Healthcheck Endpoint
  if (pathname === '/health' || pathname === '/api/health') {
    return healthHandler(req, res);
  }

  // 5. Stats Endpoint
  if (pathname === '/stats' || pathname === '/api/stats') {
    return statsHandler(req, res);
  }

  // 6. Rota principal / Home Dashboard Administrativo com Gerador de Links, Tokens e Configurações
  if (pathname === '/' || pathname === '/index.html') {
    const currentUser = authSession.getSessionUser(req);

    // Se o usuário não estiver autenticado, redireciona para o login
    if (!currentUser) {
      res.writeHead(302, { 'Location': '/login' });
      return res.end();
    }

    const metrics = tunnelStore.getMetrics();
    const tokenList = tokenManager.listTokens();
    const currentSettings = settingsManager.getSettings();

    const activeTunnelsHtml = metrics.activeTunnels.length > 0
      ? metrics.activeTunnels.map(t => `
          <tr style="border-bottom: 1px solid rgba(255,255,255,0.05);">
            <td style="padding: 12px 16px; font-weight: 600; color: #38bdf8;">${t.id}</td>
            <td style="padding: 12px 16px;"><a href="${config.protocol}://${t.id}.${config.domain}/" target="_blank" style="color: #60a5fa; text-decoration: none;">https://${t.id}.${config.domain}/ ↗</a></td>
            <td style="padding: 12px 16px; color: #9ca3af;">${t.user || 'anonymous'}</td>
            <td style="padding: 12px 16px;">${t.hasBasicAuth ? '<span style="background: rgba(245,158,11,0.2); color: #f59e0b; padding: 2px 8px; border-radius: 999px; font-size: 11px;">Protegido</span>' : '<span style="color: #6b7280; font-size: 11px;">Público</span>'}</td>
            <td style="padding: 12px 16px; color: #34d399;">${t.totalRequests} reqs</td>
            <td style="padding: 12px 16px; color: #9ca3af;">${formatBytes(t.bytesTransferred)}</td>
          </tr>
        `).join('')
      : `<tr><td colspan="6" style="padding: 24px; text-align: center; color: #9ca3af;">Nenhum túnel ativo no momento. Inicie um cliente em sua máquina!</td></tr>`;

    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(`
      <!DOCTYPE html>
      <html lang="pt-BR">
      <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>Dashboard & Gerador - J-Connect Server</title>
        <link rel="preconnect" href="https://fonts.googleapis.com">
        <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
        <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;600&display=swap" rel="stylesheet">
        <style>
          * { box-sizing: border-box; margin: 0; padding: 0; }
          :root {
            --bg: #070b14;
            --card-bg: rgba(17, 24, 39, 0.8);
            --border: #1e293b;
            --primary: #3b82f6;
            --primary-hover: #2563eb;
            --accent: #10b981;
            --text: #f9fafb;
            --text-dim: #9ca3af;
          }
          body {
            font-family: 'Inter', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
            background: radial-gradient(circle at 50% 0%, #1e1b4b 0%, var(--bg) 70%);
            color: var(--text);
            min-height: 100vh;
            padding: 32px 20px;
          }
          .container {
            max-width: 1040px;
            margin: 0 auto;
          }
          .header {
            display: flex;
            justify-content: space-between;
            align-items: center;
            margin-bottom: 24px;
            background: var(--card-bg);
            border: 1px solid var(--border);
            padding: 16px 24px;
            border-radius: 16px;
            backdrop-filter: blur(12px);
          }
          .header-left {
            display: flex;
            align-items: center;
            gap: 12px;
          }
          .header-left h1 {
            font-size: 20px;
            font-weight: 700;
            color: #fff;
          }
          .header-right {
            display: flex;
            align-items: center;
            gap: 16px;
          }
          .user-badge {
            background: rgba(59, 130, 246, 0.15);
            color: var(--primary);
            padding: 6px 12px;
            border-radius: 9999px;
            font-size: 13px;
            font-weight: 600;
            border: 1px solid rgba(59, 130, 246, 0.3);
          }
          .btn-logout {
            background: rgba(239, 68, 68, 0.15);
            color: #f87171;
            border: 1px solid rgba(239, 68, 68, 0.3);
            padding: 6px 14px;
            border-radius: 8px;
            font-size: 13px;
            font-weight: 600;
            text-decoration: none;
            transition: all 0.2s ease;
          }
          .btn-logout:hover {
            background: rgba(239, 68, 68, 0.25);
          }
          .badge-online {
            background: rgba(16, 185, 129, 0.2);
            color: var(--accent);
            padding: 4px 10px;
            border-radius: 9999px;
            font-size: 12px;
            font-weight: 600;
            border: 1px solid var(--accent);
          }
          .grid-stats {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
            gap: 16px;
            margin-bottom: 24px;
          }
          .card {
            background: var(--card-bg);
            border: 1px solid var(--border);
            border-radius: 14px;
            padding: 20px;
            backdrop-filter: blur(12px);
            margin-bottom: 24px;
          }
          .card-title {
            font-size: 13px;
            color: var(--text-dim);
            text-transform: uppercase;
            letter-spacing: 0.5px;
            font-weight: 600;
            display: flex;
            align-items: center;
            gap: 8px;
          }
          .card-value {
            font-size: 24px;
            font-weight: 700;
            color: #fff;
            margin-top: 8px;
          }
          .generator-grid {
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 20px;
            margin-top: 16px;
          }
          @media (max-width: 768px) {
            .generator-grid { grid-template-columns: 1fr; }
          }
          .form-group {
            margin-bottom: 14px;
          }
          .form-group label {
            display: block;
            font-size: 12px;
            font-weight: 600;
            color: var(--text-dim);
            margin-bottom: 6px;
            text-transform: uppercase;
          }
          .input-row {
            display: flex;
            gap: 8px;
          }
          input[type="text"], input[type="number"], select {
            width: 100%;
            background: #0f172a;
            border: 1px solid var(--border);
            border-radius: 8px;
            padding: 10px 14px;
            color: #fff;
            font-size: 14px;
            outline: none;
            transition: border-color 0.2s;
          }
          input:focus {
            border-color: var(--primary);
          }
          .btn-action {
            background: var(--primary);
            color: #fff;
            border: none;
            border-radius: 8px;
            padding: 10px 16px;
            font-weight: 600;
            font-size: 13px;
            cursor: pointer;
            display: inline-flex;
            align-items: center;
            gap: 6px;
            transition: all 0.2s;
            white-space: nowrap;
          }
          .btn-action:hover {
            background: var(--primary-hover);
          }
          .btn-secondary {
            background: #1e293b;
            color: #38bdf8;
            border: 1px solid #334155;
          }
          .btn-secondary:hover {
            background: #334155;
          }
          .btn-danger {
            background: rgba(239, 68, 68, 0.2);
            color: #f87171;
            border: 1px solid rgba(239, 68, 68, 0.3);
            padding: 4px 8px;
            border-radius: 6px;
            font-size: 11px;
            cursor: pointer;
          }
          .btn-danger:hover {
            background: rgba(239, 68, 68, 0.35);
          }
          .preview-box {
            background: #090d16;
            border: 1px solid #1e293b;
            border-radius: 10px;
            padding: 14px;
            margin-top: 10px;
            font-family: 'JetBrains Mono', Consolas, monospace;
            font-size: 13px;
            color: #38bdf8;
            display: flex;
            justify-content: space-between;
            align-items: center;
            word-break: break-all;
          }
          .preview-box code {
            user-select: all;
          }
          .btn-copy {
            background: #1e293b;
            border: 1px solid #334155;
            color: #cbd5e1;
            padding: 6px 12px;
            border-radius: 6px;
            font-size: 12px;
            cursor: pointer;
            display: flex;
            align-items: center;
            gap: 4px;
            transition: all 0.2s;
            margin-left: 12px;
            flex-shrink: 0;
          }
          .btn-copy:hover {
            background: var(--primary);
            color: #fff;
          }
          table {
            width: 100%;
            border-collapse: collapse;
            text-align: left;
            font-size: 14px;
            margin-top: 14px;
          }
          th {
            padding: 12px 16px;
            background: rgba(15, 23, 42, 0.6);
            color: var(--text-dim);
            font-weight: 600;
            font-size: 12px;
            text-transform: uppercase;
          }
          .footer {
            margin-top: 32px;
            text-align: center;
            font-size: 13px;
            color: var(--text-dim);
          }
          .toast {
            position: fixed;
            bottom: 24px;
            right: 24px;
            background: #10b981;
            color: #fff;
            padding: 12px 20px;
            border-radius: 8px;
            font-weight: 600;
            font-size: 14px;
            box-shadow: 0 10px 25px rgba(0,0,0,0.5);
            display: none;
            z-index: 1000;
            animation: slideUp 0.3s ease;
          }
          @keyframes slideUp {
            from { transform: translateY(100%); opacity: 0; }
            to { transform: translateY(0); opacity: 1; }
          }
        </style>
      </head>
      <body>
        <div class="container">
          <!-- Header -->
          <div class="header">
            <div class="header-left">
              <span style="font-size: 24px;">🚀</span>
              <h1>J-Connect Tunnel Server</h1>
              <span class="badge-online">Online</span>
            </div>
            <div class="header-right">
              <span class="user-badge">👤 ${currentUser}</span>
              <a href="/logout" class="btn-logout">Sair</a>
            </div>
          </div>

          <!-- Métricas Rápidas -->
          <div class="grid-stats">
            <div class="card" style="margin-bottom: 0;">
              <div class="card-title">📡 Túneis Ativos</div>
              <div class="card-value" style="color: #38bdf8;">${metrics.activeTunnelsCount}</div>
            </div>
            <div class="card" style="margin-bottom: 0;">
              <div class="card-title">🔄 Total de Requisições</div>
              <div class="card-value" style="color: #34d399;">${metrics.stats.totalServedRequests}</div>
            </div>
            <div class="card" style="margin-bottom: 0;">
              <div class="card-title">📊 Dados Transferidos</div>
              <div class="card-value" style="color: #a78bfa;">${formatBytes(metrics.stats.totalBytesTransferred)}</div>
            </div>
            <div class="card" style="margin-bottom: 0;">
              <div class="card-title">⏱️ Tempo Online</div>
              <div class="card-value">${Math.floor(metrics.uptimeSeconds / 60)} min</div>
            </div>
          </div>

          <!-- 1. GERADOR DE LINK E COMANDO DO TÚNEL -->
          <div class="card" style="margin-top: 24px;">
            <div class="card-title" style="color: #38bdf8; font-size: 15px;">
              <span>🛠️</span> Gerador de Links & Comandos do Túnel
            </div>
            <p style="color: var(--text-dim); font-size: 13px; margin-top: 6px;">
              Personalize sua porta local e subdomínio para obter a URL pública e o comando CLI prontos para execução.
            </p>

            <div class="generator-grid">
              <div>
                <div class="form-group">
                  <label>Porta da Aplicação Local</label>
                  <input type="number" id="genPort" value="3000" placeholder="Ex: 3000, 8080, 5173" oninput="updateGenerator()">
                </div>
                <div class="form-group">
                  <label>Subdomínio / ID do Túnel</label>
                  <div class="input-row">
                    <input type="text" id="genSubdomain" value="meu-app" placeholder="ex: meu-app" oninput="updateGenerator()">
                    <button class="btn-action btn-secondary" onclick="generateRandomSubdomain()">🎲 Aleatório</button>
                  </div>
                </div>
              </div>

              <div>
                <div class="form-group">
                  <label>HTTP Basic Auth (Opcional - formato usuario:senha)</label>
                  <input type="text" id="genAuth" placeholder="ex: admin:minhasenha123" oninput="updateGenerator()">
                </div>
                <div class="form-group">
                  <label>IPs Permitidos (Opcional - separados por vírgula)</label>
                  <input type="text" id="genIps" placeholder="ex: 189.45.12.34, 127.0.0.1" oninput="updateGenerator()">
                </div>
              </div>
            </div>

            <!-- Preview da URL Pública -->
            <div style="margin-top: 16px;">
              <label style="font-size: 12px; font-weight: 600; color: var(--text-dim); text-transform: uppercase;">🌐 URL Pública Gerada</label>
              <div class="preview-box">
                <code id="previewUrl">https://meu-app.${config.domain}</code>
                <button class="btn-copy" onclick="copyText(document.getElementById('previewUrl').innerText)">📋 Copiar Link</button>
              </div>
            </div>

            <!-- Preview do Comando CLI -->
            <div style="margin-top: 14px;">
              <label style="font-size: 12px; font-weight: 600; color: var(--text-dim); text-transform: uppercase;">💻 Comando CLI Pronto para Executar</label>
              <div class="preview-box">
                <code id="previewCommand">node client/cli.js http 3000 --id meu-app</code>
                <button class="btn-copy" onclick="copyText(document.getElementById('previewCommand').innerText)">📋 Copiar Comando</button>
              </div>
            </div>
          </div>

          <!-- 2. GERADOR E GESTOR DE AUTHTOKENS -->
          <div class="card">
            <div style="display: flex; justify-content: space-between; align-items: center;">
              <div class="card-title" style="color: #fbbf24; font-size: 15px;">
                <span>🔑</span> Gerador e Gestor de Authtokens
              </div>
            </div>
            <p style="color: var(--text-dim); font-size: 13px; margin-top: 6px;">
              Crie tokens para permitir que novos desenvolvedores ou computadores conectem seus túneis ao servidor.
            </p>

            <div style="display: flex; gap: 10px; margin-top: 16px;">
              <input type="text" id="newTokenUser" placeholder="Nome do Usuário / Projeto (ex: dev_joao)" style="max-width: 320px;">
              <button class="btn-action" onclick="createToken()">⚡ Gerar Novo Authtoken</button>
            </div>

            <!-- Tabela de Tokens -->
            <div style="overflow-x: auto;">
              <table>
                <thead>
                  <tr>
                    <th>Tipo / Usuário</th>
                    <th>Authtoken</th>
                    <th>Criado em</th>
                    <th>Ações</th>
                  </tr>
                </thead>
                <tbody id="tokenTableBody">
                  <!-- Preenchido via JavaScript -->
                </tbody>
              </table>
            </div>
          </div>

          <!-- 3. CONFIGURAÇÕES GERAIS DO SERVIDOR -->
          <div class="card">
            <div class="card-title" style="color: #a78bfa; font-size: 15px;">
              <span>⚙️</span> Configurações Gerais do Servidor & Domínio
            </div>
            <p style="color: var(--text-dim); font-size: 13px; margin-top: 6px;">
              Altere os parâmetros do servidor e domínio diretamente por aqui. As alterações são aplicadas em tempo real e salvas no seu arquivo <code>.env</code>.
            </p>

            <form id="settingsForm" onsubmit="event.preventDefault(); saveSettings();" style="margin-top: 16px;">
              <div class="generator-grid">
                <div>
                  <div class="form-group">
                    <label>🌐 Domínio Base dos Túneis</label>
                    <input type="text" id="cfgDomain" value="${currentSettings.domain}" placeholder="ex: xingunacop30.com.br" required>
                  </div>
                  <div class="form-group">
                    <label>🔒 Protocolo Público</label>
                    <select id="cfgProtocol">
                      <option value="https" ${currentSettings.protocol === 'https' ? 'selected' : ''}>HTTPS (Produção / SSL)</option>
                      <option value="http" ${currentSettings.protocol === 'http' ? 'selected' : ''}>HTTP (Desenvolvimento)</option>
                    </select>
                  </div>
                  <div class="form-group">
                    <label>🔌 Porta do Servidor (Node.js)</label>
                    <input type="number" id="cfgPort" value="${currentSettings.port}" placeholder="8080" required>
                  </div>
                  <div class="form-group">
                    <label>🔑 Authtoken Mestre (TUNNEL_AUTH_SECRET)</label>
                    <input type="text" id="cfgAuthSecret" value="${currentSettings.authSecret}" placeholder="jc_sec_..." required>
                  </div>
                </div>

                <div>
                  <div class="form-group">
                    <label>👤 Usuário do Painel Admin</label>
                    <input type="text" id="cfgAdminUser" value="${currentSettings.adminUser}" required>
                  </div>
                  <div class="form-group">
                    <label>🔐 Senha do Painel Admin</label>
                    <input type="text" id="cfgAdminPassword" value="${currentSettings.adminPassword}" required>
                  </div>
                  <div class="form-group">
                    <label>🛡️ Rate Limit (Requisições / minuto por IP)</label>
                    <input type="number" id="cfgRateLimit" value="${currentSettings.rateLimit}" required>
                  </div>
                  <div class="form-group">
                    <label>⏱️ Timeout de Requisições (ms)</label>
                    <input type="number" id="cfgRequestTimeout" value="${currentSettings.requestTimeout}" required>
                  </div>
                </div>
              </div>

              <div style="margin-top: 14px; display: flex; justify-content: flex-end;">
                <button type="submit" class="btn-action" style="background: #8b5cf6;">
                  💾 Salvar Configurações no Servidor & .env
                </button>
              </div>
            </form>
          </div>

          <!-- 4. TÚNEIS CONECTADOS EM TEMPO REAL -->
          <div class="card">
            <div style="display: flex; justify-content: space-between; align-items: center;">
              <div class="card-title">
                <span>📡</span> Túneis Conectados em Tempo Real
              </div>
              <a href="/stats" target="_blank" style="color: var(--primary); font-size: 12px; text-decoration: none;">Ver JSON /stats ↗</a>
            </div>
            <div style="overflow-x: auto;">
              <table>
                <thead>
                  <tr>
                    <th>ID do Túnel</th>
                    <th>URL Pública (Subdomínio)</th>
                    <th>Usuário</th>
                    <th>Proteção</th>
                    <th>Requisições</th>
                    <th>Tráfego</th>
                  </tr>
                </thead>
                <tbody>
                  ${activeTunnelsHtml}
                </tbody>
              </table>
            </div>
          </div>

          <div class="footer">
            J-Connect Tunnel Server • Domínio: <strong id="footerDomain">${config.domain}</strong> • Porta: <strong id="footerPort">${config.port}</strong>
          </div>
        </div>

        <!-- Toast de Notificação -->
        <div id="toast" class="toast">Copiado com sucesso!</div>

        <script>
          let BASE_DOMAIN = '${config.domain}';
          let PROTOCOL = '${config.protocol}';

          function updateGenerator() {
            const port = document.getElementById('genPort').value || '3000';
            const sub = (document.getElementById('genSubdomain').value || 'meu-app').toLowerCase().replace(/[^a-z0-9_-]/g, '');
            const auth = document.getElementById('genAuth').value.trim();
            const ips = document.getElementById('genIps').value.trim();

            const url = PROTOCOL + '://' + sub + '.' + BASE_DOMAIN;
            document.getElementById('previewUrl').innerText = url;

            let cmd = 'node client/cli.js http ' + port + ' --id ' + sub;
            if (auth) cmd += ' --basic-auth "' + auth + '"';
            if (ips) cmd += ' --allow-ips "' + ips + '"';

            document.getElementById('previewCommand').innerText = cmd;
          }

          function generateRandomSubdomain() {
            const adjectives = ['swift', 'hyper', 'apex', 'nova', 'cool', 'fast', 'pro', 'live', 'dark', 'epic'];
            const nouns = ['app', 'api', 'dev', 'web', 'node', 'lab', 'service', 'hub', 'core', 'tunnel'];
            const random = adjectives[Math.floor(Math.random() * adjectives.length)] + '-' + 
                           nouns[Math.floor(Math.random() * nouns.length)] + '-' + 
                           Math.floor(100 + Math.random() * 900);
            document.getElementById('genSubdomain').value = random;
            updateGenerator();
          }

          function copyText(text) {
            navigator.clipboard.writeText(text).then(() => {
              showToast('✓ Copiado para a área de transferência!');
            }).catch(() => {
              showToast('Erro ao copiar.');
            });
          }

          function showToast(msg) {
            const t = document.getElementById('toast');
            t.innerText = msg;
            t.style.display = 'block';
            setTimeout(() => { t.style.display = 'none'; }, 2500);
          }

          async function loadTokens() {
            try {
              const res = await fetch('/api/tokens');
              const data = await res.json();
              if (data.tokens) {
                renderTokenTable(data.tokens);
              }
            } catch (err) {
              console.error('Falha ao carregar tokens:', err);
            }
          }

          function renderTokenTable(tokens) {
            const tbody = document.getElementById('tokenTableBody');
            if (!tokens || tokens.length === 0) {
              tbody.innerHTML = '<tr><td colspan="4" style="padding: 16px; color: var(--text-dim); text-align: center;">Nenhum token encontrado.</td></tr>';
              return;
            }

            tbody.innerHTML = tokens.map(t => {
              const dateStr = new Date(t.createdAt).toLocaleString('pt-BR');
              const copyCliCmd = "node client/cli.js config add-authtoken " + t.token;
              return \`
                <tr style="border-bottom: 1px solid rgba(255,255,255,0.05);">
                  <td style="padding: 12px 16px;">
                    \${t.isMaster ? '<span style="background: rgba(251,191,36,0.2); color: #fbbf24; padding: 2px 8px; border-radius: 999px; font-size: 11px; font-weight: bold; margin-right: 6px;">Mestre</span>' : ''}
                    <strong style="color: #fff;">\${t.user}</strong>
                  </td>
                  <td style="padding: 12px 16px; font-family: monospace; color: #38bdf8;">
                    \${t.token}
                  </td>
                  <td style="padding: 12px 16px; color: var(--text-dim); font-size: 13px;">
                    \${dateStr}
                  </td>
                  <td style="padding: 12px 16px; display: flex; gap: 8px;">
                    <button class="btn-copy" style="margin: 0;" onclick="copyText('\${copyCliCmd}')" title="Copiar comando de configuração">📋 Copiar CLI</button>
                    <button class="btn-copy" style="margin: 0;" onclick="copyText('\${t.token}')" title="Copiar apenas o token">🔑 Token</button>
                    \${!t.isMaster ? \`<button class="btn-danger" onclick="deleteToken('\${t.id}')">Revogar</button>\` : ''}
                  </td>
                </tr>
              \`;
            }).join('');
          }

          async function createToken() {
            const user = document.getElementById('newTokenUser').value.trim() || 'dev';
            try {
              const res = await fetch('/api/tokens', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ user })
              });
              const data = await res.json();
              if (data.success) {
                showToast('✓ Token criado com sucesso para ' + user);
                document.getElementById('newTokenUser').value = '';
                loadTokens();
              } else {
                alert('Erro: ' + data.message);
              }
            } catch (err) {
              alert('Erro de conexão ao criar token');
            }
          }

          async function deleteToken(id) {
            if (!confirm('Deseja realmente revogar este token? Clientes usando ele não poderão mais se conectar.')) return;
            try {
              const res = await fetch('/api/tokens', {
                method: 'DELETE',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ id })
              });
              const data = await res.json();
              if (data.success) {
                showToast('✓ Token revogado com sucesso!');
                loadTokens();
              } else {
                alert('Erro: ' + data.message);
              }
            } catch (err) {
              alert('Erro ao revogar token');
            }
          }

          async function saveSettings() {
            const domain = document.getElementById('cfgDomain').value.trim();
            const protocol = document.getElementById('cfgProtocol').value;
            const port = document.getElementById('cfgPort').value;
            const adminUser = document.getElementById('cfgAdminUser').value.trim();
            const adminPassword = document.getElementById('cfgAdminPassword').value;
            const authSecret = document.getElementById('cfgAuthSecret').value.trim();
            const rateLimit = document.getElementById('cfgRateLimit').value;
            const requestTimeout = document.getElementById('cfgRequestTimeout').value;

            try {
              const res = await fetch('/api/settings', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  domain,
                  protocol,
                  port,
                  adminUser,
                  adminPassword,
                  authSecret,
                  rateLimit,
                  requestTimeout
                })
              });
              const data = await res.json();
              if (data.success) {
                BASE_DOMAIN = data.settings.domain;
                PROTOCOL = data.settings.protocol;
                document.getElementById('footerDomain').innerText = BASE_DOMAIN;
                document.getElementById('footerPort').innerText = data.settings.port;
                updateGenerator();
                showToast('✓ Configurações salvas e aplicadas!');
              } else {
                alert('Erro ao salvar configurações: ' + data.message);
              }
            } catch (err) {
              alert('Erro de rede ao salvar configurações.');
            }
          }

          // Inicialização
          updateGenerator();
          loadTokens();
        </script>
      </body>
      </html>
    `);
  }

  // 6. Todas as outras requisições são tratadas pelo Forward Handler (Proxy de Túneis)
  return forwardHandler(req, res);
});

// Inicializa WebSocket Server integrado
const wsHandler = new TunnelWebSocketHandler(server);

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`\n❌ ERRO: A porta ${config.port} já está em uso por outro processo (ex: sua aplicação local).`);
    console.log(`💡 Dica: Você pode definir outra porta no arquivo .env (PORT=8080) ou liberar a porta 3000.\n`);
  } else {
    console.error('❌ Erro no servidor:', err.message);
  }
});

// Inicia escuta da porta apenas em ambiente standalone/local quando executado diretamente
if (!process.env.VERCEL && require.main === module) {
  server.listen(config.port, () => {
    console.log(`\n==================================================`);
    console.log(`🚀 J-CONNECT TUNNEL SERVER INICIADO`);
    console.log(`==================================================`);
    console.log(`📡 Porta:       ${config.port}`);
    console.log(`🌐 Domínio:     ${config.domain}`);
    console.log(`🔌 WebSocket:   ws://localhost:${config.port}/ws`);
    console.log(`📊 Health:      http://localhost:${config.port}/health`);
    console.log(`📈 Stats:       http://localhost:${config.port}/stats`);
    console.log(`==================================================\n`);
  });
}

module.exports = server;
