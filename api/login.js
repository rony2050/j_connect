const authSession = require('../lib/auth-session');
const security = require('../lib/security');
const config = require('../config/tunnel.config');

/**
 * Lê o corpo da requisição
 * @param {import('http').IncomingMessage} req 
 * @returns {Promise<string>}
 */
function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', chunk => {
      body += chunk;
      if (body.length > 64 * 1024) { // 64KB max para login
        req.pause();
        resolve(body);
      }
    });
    req.on('end', () => resolve(body));
    req.on('error', reject);
  });
}

/**
 * Renderiza a página HTML de Login
 * @param {import('http').IncomingMessage} req 
 * @param {import('http').ServerResponse} res 
 * @param {string} [errorMessage] 
 */
function renderLoginPage(req, res, errorMessage = '') {
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(`
    <!DOCTYPE html>
    <html lang="pt-BR">
    <head>
      <meta charset="UTF-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>Login - J-Connect Tunnel</title>
      <link rel="preconnect" href="https://fonts.googleapis.com">
      <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
      <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">
      <style>
        * { box-sizing: border-box; margin: 0; padding: 0; }
        :root {
          --bg-dark: #070b14;
          --card-bg: rgba(17, 24, 39, 0.75);
          --border: rgba(59, 130, 246, 0.2);
          --primary: #3b82f6;
          --primary-hover: #2563eb;
          --accent: #10b981;
          --danger: #ef4444;
          --text: #f9fafb;
          --text-muted: #9ca3af;
        }
        body {
          font-family: 'Inter', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
          background: radial-gradient(circle at 50% 20%, #1e1b4b 0%, var(--bg-dark) 70%);
          color: var(--text);
          min-height: 100vh;
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 20px;
        }
        .login-card {
          width: 100%;
          max-width: 420px;
          background: var(--card-bg);
          backdrop-filter: blur(16px);
          -webkit-backdrop-filter: blur(16px);
          border: 1px solid var(--border);
          border-radius: 20px;
          padding: 40px 32px;
          box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.7), 0 0 30px rgba(59, 130, 246, 0.15);
          animation: fadeIn 0.4s ease-out;
        }
        @keyframes fadeIn {
          from { opacity: 0; transform: translateY(12px); }
          to { opacity: 1; transform: translateY(0); }
        }
        .brand {
          text-align: center;
          margin-bottom: 32px;
        }
        .brand-icon {
          font-size: 40px;
          display: inline-block;
          margin-bottom: 8px;
          filter: drop-shadow(0 4px 12px rgba(59, 130, 246, 0.4));
        }
        .brand h1 {
          font-size: 24px;
          font-weight: 700;
          letter-spacing: -0.5px;
          color: #ffffff;
        }
        .brand p {
          color: var(--text-muted);
          font-size: 14px;
          margin-top: 6px;
        }
        .form-group {
          margin-bottom: 20px;
        }
        label {
          display: block;
          font-size: 13px;
          font-weight: 600;
          color: #d1d5db;
          margin-bottom: 8px;
          text-transform: uppercase;
          letter-spacing: 0.5px;
        }
        .input-wrapper {
          position: relative;
        }
        input {
          width: 100%;
          background: rgba(15, 23, 42, 0.8);
          border: 1px solid #334155;
          border-radius: 10px;
          padding: 12px 16px;
          color: #ffffff;
          font-size: 15px;
          font-family: inherit;
          transition: all 0.2s ease;
          outline: none;
        }
        input:focus {
          border-color: var(--primary);
          box-shadow: 0 0 0 3px rgba(59, 130, 246, 0.3);
          background: rgba(15, 23, 42, 1);
        }
        .btn-submit {
          width: 100%;
          background: linear-gradient(135deg, #3b82f6 0%, #1d4ed8 100%);
          color: #ffffff;
          border: none;
          border-radius: 10px;
          padding: 14px;
          font-size: 15px;
          font-weight: 600;
          font-family: inherit;
          cursor: pointer;
          transition: all 0.2s ease;
          margin-top: 8px;
          box-shadow: 0 10px 20px -5px rgba(59, 130, 246, 0.4);
        }
        .btn-submit:hover {
          transform: translateY(-1px);
          box-shadow: 0 12px 24px -5px rgba(59, 130, 246, 0.6);
        }
        .btn-submit:active {
          transform: translateY(0);
        }
        .error-alert {
          background: rgba(239, 68, 68, 0.15);
          border: 1px solid rgba(239, 68, 68, 0.4);
          color: #fca5a5;
          padding: 12px 14px;
          border-radius: 10px;
          font-size: 14px;
          margin-bottom: 20px;
          display: flex;
          align-items: center;
          gap: 10px;
        }
        .footer-note {
          margin-top: 28px;
          text-align: center;
          font-size: 12px;
          color: var(--text-muted);
        }
        .footer-note a {
          color: var(--primary);
          text-decoration: none;
        }
      </style>
    </head>
    <body>
      <div class="login-card">
        <div class="brand">
          <div class="brand-icon">🚀</div>
          <h1>J-Connect Server</h1>
          <p>Acesse o painel administrativo do servidor</p>
        </div>

        ${errorMessage ? `<div class="error-alert">⚠️ ${errorMessage}</div>` : ''}

        <form action="/login" method="POST" autocomplete="off">
          <div class="form-group">
            <label for="username">Usuário</label>
            <div class="input-wrapper">
              <input type="text" id="username" name="username" placeholder="Digite seu usuário" required autofocus>
            </div>
          </div>

          <div class="form-group">
            <label for="password">Senha</label>
            <div class="input-wrapper">
              <input type="password" id="password" name="password" placeholder="••••••••••••" required>
            </div>
          </div>

          <button type="submit" class="btn-submit">Entrar no Sistema →</button>
        </form>

        <div class="footer-note">
          J-Connect Tunnel • Protegido por Sessão Criptográfica
        </div>
      </div>
    </body>
    </html>
  `);
}

/**
 * Handler para requisições de autenticação web (/login e /logout)
 * @param {import('http').IncomingMessage} req 
 * @param {import('http').ServerResponse} res 
 */
async function handleLoginRequest(req, res) {
  const urlObj = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const clientIp = security.getClientIp(req);

  // 1. GET /logout -> Encerra a sessão
  if (urlObj.pathname === '/logout' || urlObj.pathname === '/api/logout') {
    res.writeHead(302, {
      'Set-Cookie': authSession.clearSessionCookie(),
      'Location': '/login'
    });
    return res.end();
  }

  // 2. GET /login -> Renderiza a tela de login
  if (req.method === 'GET') {
    // Se já estiver logado, redireciona para a home
    const currentUser = authSession.getSessionUser(req);
    if (currentUser) {
      res.writeHead(302, { 'Location': '/' });
      return res.end();
    }
    return renderLoginPage(req, res);
  }

  // 3. POST /login ou /api/login -> Processa autenticação
  if (req.method === 'POST') {
    // Verifica rate limit de login
    if (authSession.isIpRateLimited(clientIp)) {
      if (req.headers['accept'] && req.headers['accept'].includes('application/json')) {
        res.writeHead(429, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ error: 'Muitas tentativas incorretas. Aguarde 5 minutos.' }));
      }
      return renderLoginPage(req, res, 'Muitas tentativas incorretas de login. Aguarde 5 minutos.');
    }

    const rawBody = await readBody(req);
    let username = '';
    let password = '';

    const contentType = req.headers['content-type'] || '';
    if (contentType.includes('application/json')) {
      try {
        const json = JSON.parse(rawBody || '{}');
        username = json.username;
        password = json.password;
      } catch {}
    } else {
      // Form URL-Encoded
      const params = new URLSearchParams(rawBody);
      username = params.get('username') || '';
      password = params.get('password') || '';
    }

    if (authSession.validateCredentials(username, password)) {
      authSession.clearFailedAttempts(clientIp);
      const sessionCookie = authSession.createSessionCookie(username);

      if (contentType.includes('application/json')) {
        res.writeHead(200, {
          'Content-Type': 'application/json',
          'Set-Cookie': sessionCookie
        });
        return res.end(JSON.stringify({ success: true, user: username }));
      }

      // Redireciona para o dashboard
      res.writeHead(302, {
        'Set-Cookie': sessionCookie,
        'Location': '/'
      });
      return res.end();
    }

    // Falha na autenticação
    authSession.recordFailedAttempt(clientIp);

    if (contentType.includes('application/json')) {
      res.writeHead(401, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ error: 'Usuário ou senha incorretos' }));
    }

    return renderLoginPage(req, res, 'Usuário ou senha incorretos.');
  }
}

module.exports = {
  handleLoginRequest,
  renderLoginPage
};
