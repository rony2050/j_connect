const settingsManager = require('../lib/settings-manager');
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
 * Handler para consultar e alterar configurações do servidor via painel web
 * @param {import('http').IncomingMessage} req 
 * @param {import('http').ServerResponse} res 
 */
module.exports = async function settingsApiHandler(req, res) {
  // 1. Validação de Sessão Administrativa
  const currentUser = authSession.getSessionUser(req);
  if (!currentUser) {
    res.writeHead(401, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ error: 'Unauthorized', message: 'Faça login para acessar as configurações.' }));
  }

  const method = req.method.toUpperCase();

  // GET /api/settings - Obter configurações atuais
  if (method === 'GET') {
    const settings = settingsManager.getSettings();
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ success: true, settings }));
  }

  // POST /api/settings - Atualizar configurações
  if (method === 'POST' || method === 'PUT') {
    try {
      const rawBody = await readBody(req);
      const data = JSON.parse(rawBody || '{}');
      const updated = settingsManager.updateSettings(data);

      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({
        success: true,
        message: 'Configurações salvas e aplicadas com sucesso!',
        settings: updated
      }));
    } catch (err) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ error: 'Bad Request', message: err.message }));
    }
  }

  res.writeHead(405, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ error: 'Method Not Allowed' }));
};
