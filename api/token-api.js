const tokenManager = require('../lib/token-manager');
const authSession = require('../lib/auth-session');

function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', chunk => {
      body += chunk;
      if (body.length > 64 * 1024) {
        req.pause();
        resolve(body);
      }
    });
    req.on('end', () => resolve(body));
    req.on('error', reject);
  });
}

/**
 * Handler para gerenciamento de tokens via API
 * @param {import('http').IncomingMessage} req 
 * @param {import('http').ServerResponse} res 
 */
module.exports = async function tokenApiHandler(req, res) {
  // 1. Verifica autenticação de sessão
  const currentUser = authSession.getSessionUser(req);
  if (!currentUser) {
    res.writeHead(401, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ error: 'Unauthorized', message: 'Sessão inválida ou expirada' }));
  }

  const method = req.method.toUpperCase();

  // GET /api/tokens - Listar tokens
  if (method === 'GET') {
    const tokens = tokenManager.listTokens();
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ success: true, tokens }));
  }

  // POST /api/tokens - Criar novo token
  if (method === 'POST') {
    try {
      const rawBody = await readBody(req);
      const data = JSON.parse(rawBody || '{}');
      const user = data.user || 'dev';
      const customToken = data.token || null;

      const newToken = tokenManager.createToken(user, customToken);
      res.writeHead(201, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({
        success: true,
        message: 'Token criado com sucesso',
        token: newToken
      }));
    } catch (err) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ error: 'Bad Request', message: err.message }));
    }
  }

  // DELETE /api/tokens - Revogar token
  if (method === 'DELETE') {
    try {
      const urlObj = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
      let tokenId = urlObj.searchParams.get('id');

      if (!tokenId) {
        const rawBody = await readBody(req);
        if (rawBody) {
          try {
            const data = JSON.parse(rawBody);
            tokenId = data.id;
          } catch {}
        }
      }

      if (!tokenId) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ error: 'ID do token obrigatório' }));
      }

      const deleted = tokenManager.deleteToken(tokenId);
      if (!deleted) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ error: 'Não foi possível revogar este token (token mestre ou não encontrado)' }));
      }

      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ success: true, message: 'Token revogado com sucesso' }));
    } catch (err) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ error: 'Bad Request', message: err.message }));
    }
  }

  res.writeHead(405, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ error: 'Method Not Allowed' }));
};
