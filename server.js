const http = require('http');
const config = require('./config/tunnel.config');
const TunnelWebSocketHandler = require('./api/tunnel');
const forwardHandler = require('./api/forward');
const healthHandler = require('./api/health');
const statsHandler = require('./api/stats');
const { getTimestamp } = require('./lib/utils');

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

  // 1. Healthcheck Endpoint
  if (pathname === '/health' || pathname === '/api/health') {
    return healthHandler(req, res);
  }

  // 2. Stats Endpoint
  if (pathname === '/stats' || pathname === '/api/stats') {
    return statsHandler(req, res);
  }

  // 3. Rota principal / Home Dashboard
  if (pathname === '/' || pathname === '/index.html') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(`
      <!DOCTYPE html>
      <html lang="pt-BR">
      <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>Meu Tunnel - Sistema de Túnel Reverso</title>
        <style>
          :root {
            --bg: #090d16;
            --card-bg: rgba(22, 27, 46, 0.7);
            --border: #232d4b;
            --primary: #3b82f6;
            --accent: #10b981;
            --text: #f3f4f6;
            --text-dim: #9ca3af;
          }
          body {
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
            background: var(--bg);
            color: var(--text);
            margin: 0;
            padding: 40px 20px;
            display: flex;
            justify-content: center;
            align-items: center;
            min-height: 90vh;
          }
          .container {
            max-width: 720px;
            width: 100%;
            background: var(--card-bg);
            border: 1px solid var(--border);
            border-radius: 16px;
            padding: 32px;
            box-shadow: 0 20px 40px rgba(0,0,0,0.5);
            backdrop-filter: blur(12px);
          }
          h1 {
            color: #fff;
            margin-top: 0;
            display: flex;
            align-items: center;
            gap: 12px;
            font-size: 26px;
          }
          .badge {
            background: rgba(16, 185, 129, 0.2);
            color: var(--accent);
            padding: 4px 10px;
            border-radius: 9999px;
            font-size: 13px;
            font-weight: 600;
            border: 1px solid var(--accent);
          }
          pre {
            background: #0f172a;
            padding: 16px;
            border-radius: 8px;
            overflow-x: auto;
            color: #38bdf8;
            font-family: Consolas, monospace;
            border: 1px solid #1e293b;
          }
          .grid {
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 16px;
            margin: 20px 0;
          }
          .card {
            background: #0f172a;
            border: 1px solid #1e293b;
            padding: 16px;
            border-radius: 8px;
          }
          .card-title {
            font-size: 13px;
            color: var(--text-dim);
            text-transform: uppercase;
            letter-spacing: 0.5px;
          }
          .card-value {
            font-size: 20px;
            font-weight: bold;
            color: #fff;
            margin-top: 6px;
          }
          a {
            color: var(--primary);
            text-decoration: none;
          }
          a:hover { text-decoration: underline; }
          .footer {
            margin-top: 24px;
            font-size: 13px;
            color: var(--text-dim);
            border-top: 1px solid var(--border);
            padding-top: 16px;
          }
        </style>
      </head>
      <body>
        <div class="container">
          <h1>🚀 Meu Tunnel Server <span class="badge">Online</span></h1>
          <p style="color: var(--text-dim)">Servidor de túnel reverso de alto desempenho ativo e aguardando conexões.</p>
          
          <div class="grid">
            <div class="card">
              <div class="card-title">Domínio Configurado</div>
              <div class="card-value">${config.domain}</div>
            </div>
            <div class="card">
              <div class="card-title">Endpoints de Monitoramento</div>
              <div class="card-value"><a href="/health">/health</a> | <a href="/stats">/stats</a></div>
            </div>
          </div>

          <h3>Como Iniciar um Túnel no seu Computador</h3>
          <pre>node client/cli.js --port 3000 --server ws://${req.headers.host || config.domain}</pre>

          <div class="footer">
            Meu Tunnel • Protocolo WebSocket + Proxy HTTP Reverso • Node.js
          </div>
        </div>
      </body>
      </html>
    `);
  }

  // 4. Todas as outras requisições são tratadas pelo Forward Handler (Proxy de Túneis)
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

// Inicia escuta da porta apenas em ambiente standalone/local (não-Vercel)
if (!process.env.VERCEL) {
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
