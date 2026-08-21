const tunnelStore = require('../lib/tunnel-store');
const security = require('../lib/security');
const { generateRequestId, getTimestamp, normalizePath } = require('../lib/utils');
const config = require('../config/tunnel.config');

/**
 * Lê o corpo da requisição HTTP como Buffer
 * @param {import('http').IncomingMessage} req 
 * @param {number} maxBytes 
 * @returns {Promise<{ buffer: Buffer, isTooLarge: boolean }>}
 */
function readRequestBody(req, maxBytes) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let totalSize = 0;

    req.on('data', (chunk) => {
      totalSize += chunk.length;
      if (totalSize > maxBytes) {
        // Encerra leitura se exceder tamanho máximo
        req.pause();
        return resolve({ buffer: Buffer.concat(chunks), isTooLarge: true });
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      resolve({ buffer: Buffer.concat(chunks), isTooLarge: false });
    });

    req.on('error', (err) => {
      reject(err);
    });
  });
}

/**
 * Identifica o tunnelId a partir da rota, subdomínio, cookie ou Referer
 * @param {import('http').IncomingMessage} req 
 * @returns {{ tunnelId: string|null, forwardPath: string }}
 */
function extractTunnelTarget(req) {
  const host = (req.headers.host || '').split(':')[0].toLowerCase();
  const urlObj = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  let pathname = urlObj.pathname;

  // 1. Roteamento por Path Explícito: /t/{tunnelId}/*
  const pathPrefixMatch = pathname.match(/^\/t\/([a-zA-Z0-9_-]+)(\/.*)?$/);
  if (pathPrefixMatch) {
    const tunnelId = pathPrefixMatch[1];
    const restPath = pathPrefixMatch[2] || '/';
    const queryString = urlObj.search || '';
    return {
      tunnelId,
      forwardPath: restPath + queryString
    };
  }

  // 2. Roteamento por Subdomínio: {tunnelId}.t.jcode.com.br
  const baseDomain = config.domain.split(':')[0].toLowerCase();
  if (host.endsWith('.' + baseDomain)) {
    const sub = host.slice(0, host.length - baseDomain.length - 1);
    if (sub && sub !== 'www' && sub !== 'api') {
      return {
        tunnelId: sub,
        forwardPath: pathname + (urlObj.search || '')
      };
    }
  }

  // 3. Fallback Inteligente por Referer (quando scripts JS, CSS ou links absolutos são requisitados)
  const referer = req.headers.referer || '';
  if (referer) {
    const refererMatch = referer.match(/\/t\/([a-zA-Z0-9_-]+)/);
    if (refererMatch && !pathname.startsWith('/health') && !pathname.startsWith('/stats') && !pathname.startsWith('/ws')) {
      const detectedTunnelId = refererMatch[1];
      if (tunnelStore.getTunnel(detectedTunnelId)) {
        return {
          tunnelId: detectedTunnelId,
          forwardPath: pathname + (urlObj.search || '')
        };
      }
    }
  }

  // 4. Fallback se houver apenas 1 túnel ativo e a rota não for do sistema
  if (!pathname.startsWith('/health') && !pathname.startsWith('/stats') && !pathname.startsWith('/ws') && pathname !== '/' && pathname !== '/index.html') {
    const metrics = tunnelStore.getMetrics();
    if (metrics.activeTunnelsCount === 1) {
      const singleTunnelId = metrics.activeTunnels[0].id;
      return {
        tunnelId: singleTunnelId,
        forwardPath: pathname + (urlObj.search || '')
      };
    }
  }

  return { tunnelId: null, forwardPath: pathname };
}

/**
 * Handler principal para repassar requisições HTTP externas para o túnel correspondente
 * @param {import('http').IncomingMessage} req 
 * @param {import('http').ServerResponse} res 
 */
async function forwardHandler(req, res) {
  const clientIp = security.getClientIp(req);

  // 1. Verificação de IP Bloqueado
  if (security.isIpBlocked(clientIp)) {
    res.writeHead(403, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ error: 'Acesso Proibido: IP Bloqueado' }));
  }

  // 2. Verificação de Rate Limit
  const rateCheck = security.checkRateLimit(clientIp);
  res.setHeader('X-RateLimit-Limit', config.rateLimit.maxRequests);
  res.setHeader('X-RateLimit-Remaining', rateCheck.remaining);
  res.setHeader('X-RateLimit-Reset', rateCheck.resetInSeconds);

  if (!rateCheck.allowed) {
    res.writeHead(429, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({
      error: 'Too Many Requests',
      message: `Limite de requisições excedido. Tente novamente em ${rateCheck.resetInSeconds} segundos.`
    }));
  }

  // 3. Extração do ID do túnel
  const { tunnelId, forwardPath } = extractTunnelTarget(req);

  if (!tunnelId) {
    const activeMetrics = tunnelStore.getMetrics();
    const activeTunnelsList = activeMetrics.activeTunnels.map(t => ({
      tunnelId: t.id,
      url: `${config.protocol}://${config.domain}/t/${t.id}`
    }));

    // Se o cliente solicita HTML (navegador)
    if (req.headers.accept && req.headers.accept.includes('text/html')) {
      res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
      const tunnelsHtml = activeTunnelsList.length > 0
        ? activeTunnelsList.map(t => `<li style="margin: 8px 0;"><a href="/t/${t.tunnelId}/" style="color: #38bdf8; font-size: 16px; font-weight: bold;">/t/${t.tunnelId}</a> (Ativo)</li>`).join('')
        : '<p style="color: #9ca3af;">Nenhum túnel ativo no momento. Inicie um cliente com <code>node client/cli.js --port 3000</code></p>';

      return res.end(`
        <!DOCTYPE html>
        <html lang="pt-BR">
        <head>
          <meta charset="UTF-8">
          <title>Túnel Não Especificado - JConnect</title>
          <style>
            body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #090d16; color: #f3f4f6; padding: 40px 20px; display: flex; justify-content: center; align-items: center; min-height: 80vh; }
            .box { background: rgba(22, 27, 46, 0.85); border: 1px solid #232d4b; border-radius: 14px; padding: 28px; max-width: 620px; width: 100%; box-shadow: 0 10px 30px rgba(0,0,0,0.5); }
            h2 { color: #f87171; margin-top: 0; }
            code { background: #1e293b; color: #38bdf8; padding: 3px 8px; border-radius: 6px; font-family: Consolas, monospace; }
            ul { list-style: none; padding-left: 0; }
            a { text-decoration: none; }
            a:hover { text-decoration: underline; }
          </style>
        </head>
        <body>
          <div class="box">
            <h2>⚠️ ID do Túnel Não Especificado</h2>
            <p>Para acessar sua aplicação local através deste servidor, você precisa incluir o identificador do túnel no caminho da URL:</p>
            <p>Formato correto: <code>https://${config.domain}/t/{tunnelId}/</code></p>
            
            <h3 style="margin-top: 24px; border-top: 1px solid #232d4b; padding-top: 16px;">Túneis Conectados Agora:</h3>
            <ul>${tunnelsHtml}</ul>
          </div>
        </body>
        </html>
      `);
    }

    res.writeHead(404, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({
      error: 'Not Found',
      message: 'ID do túnel não especificado na URL. Use o formato /t/{tunnelId}/...',
      activeTunnels: activeTunnelsList
    }, null, 2));
  }

  // 4. Busca o túnel ativo
  const tunnel = tunnelStore.getTunnel(tunnelId);
  if (!tunnel || !tunnel.ws || tunnel.ws.readyState !== 1) { // 1 = OPEN
    res.writeHead(404, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({
      error: 'Tunnel Offline or Not Found',
      message: `Nenhum cliente local conectado no túnel '${tunnelId}'.`,
      tunnelId
    }));
  }

  // 4.1. Verificação de Restrição de IP específica do Túnel (se configurada)
  if (tunnel.allowedIps && !security.isIpInAllowlist(clientIp, tunnel.allowedIps)) {
    res.writeHead(403, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({
      error: 'Forbidden',
      message: `Acesso negado: Seu endereço IP (${clientIp}) não está autorizado a acessar este túnel.`,
      tunnelId
    }));
  }

  // 4.2. Verificação de HTTP Basic Auth do Túnel (estilo ngrok --basic-auth)
  if (tunnel.basicAuth) {
    const authHeader = req.headers['authorization'];
    if (!security.validateBasicAuth(authHeader, tunnel.basicAuth)) {
      res.setHeader('WWW-Authenticate', 'Basic realm="J-Connect Protected Tunnel"');
      
      // Se for navegador
      if (req.headers.accept && req.headers.accept.includes('text/html')) {
        res.writeHead(401, { 'Content-Type': 'text/html; charset=utf-8' });
        return res.end(`
          <!DOCTYPE html>
          <html lang="pt-BR">
          <head>
            <meta charset="UTF-8">
            <title>401 - Autenticação Necessária</title>
            <style>
              body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #090d16; color: #f3f4f6; padding: 40px 20px; display: flex; justify-content: center; align-items: center; min-height: 80vh; }
              .box { background: rgba(22, 27, 46, 0.85); border: 1px solid #232d4b; border-radius: 14px; padding: 28px; max-width: 540px; width: 100%; box-shadow: 0 10px 30px rgba(0,0,0,0.5); text-align: center; }
              h2 { color: #f59e0b; margin-top: 0; }
              p { color: #9ca3af; line-height: 1.6; }
            </style>
          </head>
          <body>
            <div class="box">
              <h2>🔒 Autenticação Obrigatória</h2>
              <p>Este túnel está protegido por <strong>HTTP Basic Auth</strong>. Forneça o usuário e senha corretos para prosseguir.</p>
            </div>
          </body>
          </html>
        `);
      }

      res.writeHead(401, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({
        error: 'Unauthorized',
        message: 'Autenticação HTTP Basic necessária para acessar este túnel protegido.',
        tunnelId
      }));
    }
  }

  // 5. Leitura e validação do corpo da requisição
  let bodyBuffer = Buffer.alloc(0);
  try {
    const bodyResult = await readRequestBody(req, config.maxPayloadSize);
    if (bodyResult.isTooLarge) {
      res.writeHead(413, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({
        error: 'Payload Too Large',
        message: `O corpo da requisição excede o limite máximo permitido de ${Math.round(config.maxPayloadSize / 1024 / 1024)}MB.`
      }));
    }
    bodyBuffer = bodyResult.buffer;
  } catch (readErr) {
    res.writeHead(400, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ error: 'Bad Request', message: 'Falha ao ler o corpo da requisição' }));
  }

  const requestId = generateRequestId();
  const startTime = Date.now();

  console.log(`${getTimestamp()} INFO  [Proxy -> ${tunnelId}] ${req.method} ${forwardPath} (ReqID: ${requestId})`);

  // Sanitiza headers recebidos antes de encaminhar
  const sanitizedHeaders = security.sanitizeHeaders(req.headers);
  sanitizedHeaders['x-forwarded-for'] = clientIp;
  sanitizedHeaders['x-forwarded-proto'] = config.protocol;
  sanitizedHeaders['x-forwarded-host'] = req.headers.host;
  sanitizedHeaders['x-tunnel-id'] = tunnelId;

  // Monta pacote para enviar via WebSocket ao cliente local
  const requestPayload = {
    type: 'HTTP_REQUEST',
    requestId,
    tunnelId,
    method: req.method,
    path: forwardPath,
    headers: sanitizedHeaders,
    body: bodyBuffer.toString('base64'),
    isBase64: true
  };

  try {
    // Registra Promise pendente
    const pendingPromise = tunnelStore.createPendingRequest(requestId, tunnelId, config.requestTimeout);

    // Envia ao cliente local
    tunnel.ws.send(JSON.stringify(requestPayload));

    // Aguarda resposta do cliente
    const responseData = await pendingPromise;
    const duration = Date.now() - startTime;

    console.log(`${getTimestamp()} INFO  [Proxy <- ${tunnelId}] ${responseData.statusCode} em ${duration}ms (ReqID: ${requestId})`);

    // Headers de resposta sanitizados
    const cleanResponseHeaders = security.sanitizeHeaders(responseData.headers || {});
    cleanResponseHeaders['x-tunnel-latency'] = `${duration}ms`;

    res.writeHead(responseData.statusCode || 200, cleanResponseHeaders);

    if (responseData.body) {
      if (responseData.isBase64) {
        res.end(Buffer.from(responseData.body, 'base64'));
      } else {
        res.end(responseData.body);
      }
    } else {
      res.end();
    }
  } catch (err) {
    const duration = Date.now() - startTime;
    console.error(`${getTimestamp()} ERROR [Proxy <- ${tunnelId}] Erro ao processar requisição: ${err.message} (${duration}ms)`);

    if (!res.headersSent) {
      const isTimeout = err.message.toLowerCase().includes('timeout');
      const statusCode = isTimeout ? 504 : 502;

      res.writeHead(statusCode, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        error: isTimeout ? 'Gateway Timeout' : 'Bad Gateway',
        message: err.message,
        tunnelId,
        requestId,
        latency: `${duration}ms`
      }));
    }
  }
}

module.exports = forwardHandler;
