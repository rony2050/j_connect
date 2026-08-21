const http = require('http');
const config = require('./config/tunnel.config');
const TunnelWebSocketHandler = require('./api/tunnel');
const forwardHandler = require('./api/forward');
const healthHandler = require('./api/health');
const statsHandler = require('./api/stats');
const { getTimestamp } = require('./lib/utils');

const authSession = require('./lib/auth-session');
const { handleLoginRequest } = require('./api/login');
const tunnelStore = require('./lib/tunnel-store');
const { formatBytes } = require('./lib/utils');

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

  // 1. Rotas de Autenticação Web (Login / Logout)
  if (pathname === '/login' || pathname === '/logout' || pathname === '/api/login' || pathname === '/api/logout') {
    return handleLoginRequest(req, res);
  }

  // 2. Healthcheck Endpoint
  if (pathname === '/health' || pathname === '/api/health') {
    return healthHandler(req, res);
  }

  // 3. Stats Endpoint
  if (pathname === '/stats' || pathname === '/api/stats') {
    return statsHandler(req, res);
  }

  // 4. Rota principal / Home Dashboard Administrativo
  if (pathname === '/' || pathname === '/index.html') {
    const currentUser = authSession.getSessionUser(req);

    // Se o usuário não estiver autenticado, redireciona para o login
    if (!currentUser) {
      res.writeHead(302, { 'Location': '/login' });
      return res.end();
    }

    const metrics = tunnelStore.getMetrics();
    const primaryToken = config.authSecret || (config.authTokens && config.authTokens[0] ? config.authTokens[0].token : 'token_padrao_123');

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
        <title>Dashboard - J-Connect Server</title>
        <link rel="preconnect" href="https://fonts.googleapis.com">
        <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
        <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">
        <style>
          * { box-sizing: border-box; margin: 0; padding: 0; }
          :root {
            --bg: #070b14;
            --card-bg: rgba(17, 24, 39, 0.75);
            --border: #1e293b;
            --primary: #3b82f6;
            --accent: #10b981;
            --text: #f9fafb;
            --text-dim: #9ca3af;
          }
          body {
            font-family: 'Inter', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
            background: radial-gradient(circle at 50% 0%, #1e1b4b 0%, var(--bg) 60%);
            color: var(--text);
            min-height: 100vh;
            padding: 32px 20px;
          }
          .container {
            max-width: 960px;
            margin: 0 auto;
          }
          .header {
            display: flex;
            justify-content: space-between;
            align-items: center;
            margin-bottom: 28px;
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
            grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
            gap: 16px;
            margin-bottom: 24px;
          }
          .card {
            background: var(--card-bg);
            border: 1px solid var(--border);
            border-radius: 14px;
            padding: 20px;
            backdrop-filter: blur(12px);
          }
          .card-title {
            font-size: 12px;
            color: var(--text-dim);
            text-transform: uppercase;
            letter-spacing: 0.5px;
            font-weight: 600;
          }
          .card-value {
            font-size: 24px;
            font-weight: 700;
            color: #fff;
            margin-top: 8px;
          }
          .token-box {
            background: #0f172a;
            border: 1px solid #1e293b;
            border-radius: 12px;
            padding: 16px;
            margin: 16px 0;
            display: flex;
            justify-content: space-between;
            align-items: center;
            font-family: Consolas, monospace;
            color: #38bdf8;
            font-size: 14px;
            overflow-x: auto;
          }
          .token-text {
            user-select: all;
          }
          table {
            width: 100%;
            border-collapse: collapse;
            text-align: left;
            font-size: 14px;
            margin-top: 12px;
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
        </style>
      </head>
      <body>
        <div class="container">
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

          <div class="grid-stats">
            <div class="card">
              <div class="card-title">Túneis Ativos</div>
              <div class="card-value" style="color: #38bdf8;">${metrics.activeTunnelsCount}</div>
            </div>
            <div class="card">
              <div class="card-title">Total de Requisições</div>
              <div class="card-value" style="color: #34d399;">${metrics.stats.totalServedRequests}</div>
            </div>
            <div class="card">
              <div class="card-title">Dados Transferidos</div>
              <div class="card-value" style="color: #a78bfa;">${formatBytes(metrics.stats.totalBytesTransferred)}</div>
            </div>
            <div class="card">
              <div class="card-title">Tempo Online</div>
              <div class="card-value">${Math.floor(metrics.uptimeSeconds / 60)} min</div>
            </div>
          </div>

          <div class="card" style="margin-bottom: 24px;">
            <div class="card-title" style="color: #fbbf24;">🔑 Seu Authtoken para Conectar o Cliente</div>
            <p style="color: var(--text-dim); font-size: 13px; margin-top: 6px;">Execute este comando no seu terminal para salvar o token permanentemente na sua máquina:</p>
            <div class="token-box">
              <span class="token-text">node client/cli.js config add-authtoken ${primaryToken}</span>
            </div>
          </div>

          <div class="card">
            <div style="display: flex; justify-content: space-between; align-items: center;">
              <div class="card-title">📡 Túneis Conectados em Tempo Real</div>
              <a href="/stats" target="_blank" style="color: var(--primary); font-size: 12px; text-decoration: none;">Ver JSON /stats ↗</a>
            </div>
            <div style="overflow-x: auto;">
              <table>
                <thead>
                  <tr>
                    <th>ID do Túnel</th>
                    <th>URL Pública</th>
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
            J-Connect Tunnel Server • Domínio: <strong>${config.domain}</strong> • Porta: <strong>${config.port}</strong>
          </div>
        </div>
      </body>
      </html>
    `);
  }

  // 5. Todas as outras requisições são tratadas pelo Forward Handler (Proxy de Túneis)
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
