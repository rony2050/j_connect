const { WebSocketServer } = require('ws');
const tunnelStore = require('../lib/tunnel-store');
const security = require('../lib/security');
const { generateTunnelId, getTimestamp } = require('../lib/utils');
const config = require('../config/tunnel.config');

class TunnelWebSocketHandler {
  constructor(serverInstance) {
    this.wss = null;
    if (serverInstance) {
      this.attachToServer(serverInstance);
    }
  }

  /**
   * Conecta o servidor WebSocket ao servidor HTTP principal
   * @param {import('http').Server} server 
   */
  attachToServer(server) {
    this.wss = new WebSocketServer({ noServer: true });

    server.on('upgrade', (request, socket, head) => {
      const { pathname, searchParams } = new URL(request.url, `http://${request.headers.host}`);

      // WebSocket endpoint para registro de túneis: /ws ou /api/tunnel
      if (pathname === '/ws' || pathname === '/api/tunnel' || pathname === '/tunnel') {
        const clientIp = security.getClientIp(request);

        // 1. Verifica blacklist
        if (security.isIpBlocked(clientIp)) {
          socket.write('HTTP/1.1 403 Forbidden\r\nContent-Type: text/plain\r\n\r\nForbidden: IP Bloqueado\r\n');
          socket.destroy();
          return;
        }

        // 2. Extrai e valida authtoken
        const token = searchParams.get('token') || 
                      searchParams.get('authtoken') || 
                      request.headers['x-auth-token'] || 
                      (request.headers['authorization'] && request.headers['authorization'].startsWith('Bearer ') 
                        ? request.headers['authorization'].slice(7) 
                        : null);

        const authResult = security.validateAuthToken(token);
        if (!authResult.valid) {
          socket.write('HTTP/1.1 401 Unauthorized\r\nContent-Type: text/plain\r\n\r\nUnauthorized: Authtoken invalido ou nao fornecido\r\n');
          socket.destroy();
          return;
        }

        // Armazena contexto de autenticação na requisição para uso no handleConnection
        request.authUser = authResult.user || 'anonymous';
        request.tunnelBasicAuth = searchParams.get('auth') || searchParams.get('basic_auth') || request.headers['x-tunnel-auth'] || null;
        request.tunnelAllowIps = searchParams.get('allow_ips') || request.headers['x-tunnel-allow-ips'] || null;

        this.wss.handleUpgrade(request, socket, head, (ws) => {
          this.wss.emit('connection', ws, request);
        });
      } else {
        socket.destroy();
      }
    });

    this.wss.on('connection', (ws, request) => {
      this.handleConnection(ws, request);
    });

    this.startHeartbeatCheck();
  }

  /**
   * Trata a nova conexão de um cliente de túnel
   * @param {import('ws').WebSocket} ws 
   * @param {import('http').IncomingMessage} request 
   */
  handleConnection(ws, request) {
    const clientIp = security.getClientIp(request);
    const urlObj = new URL(request.url, `http://${request.headers.host}`);
    
    // Cliente pode solicitar um ID específico ou deixar o servidor gerar
    const requestedId = urlObj.searchParams.get('id');
    let tunnelId = (requestedId && security.isValidTunnelId(requestedId))
      ? requestedId
      : generateTunnelId(8);

    const user = request.authUser || 'anonymous';
    const basicAuth = request.tunnelBasicAuth || null;
    const allowedIps = request.tunnelAllowIps || null;

    // Registra túnel no store com opções de segurança
    tunnelStore.registerTunnel(tunnelId, ws, clientIp, {
      user,
      basicAuth,
      allowedIps
    });
    ws.tunnelId = tunnelId;
    ws.isAlive = true;

    console.log(`${getTimestamp()} INFO  [Server] Novo túnel registrado: ${tunnelId} (User: ${user}, BasicAuth: ${Boolean(basicAuth)}, Origem: ${clientIp})`);

    // Notifica o cliente com as credenciais e URLs geradas (apenas formato de subdomínio)
    const protocol = config.protocol;
    const domain = config.domain;
    const publicUrl = `${protocol}://${tunnelId}.${domain}`;
    const directUrl = `${protocol}://${tunnelId}.${domain}`;

    ws.send(JSON.stringify({
      type: 'INIT_SUCCESS',
      tunnelId,
      user,
      publicUrl,
      directUrl,
      security: {
        authenticatedUser: user,
        hasBasicAuth: Boolean(basicAuth),
        hasIpAllowlist: Boolean(allowedIps)
      },
      config: {
        heartbeatInterval: config.heartbeatInterval,
        requestTimeout: config.requestTimeout,
        maxPayloadSize: config.maxPayloadSize
      }
    }));

    // Listener de mensagens recebidas do cliente local
    ws.on('message', (message) => {
      this.handleClientMessage(ws, message);
    });

    // Pong do heartbeat
    ws.on('pong', () => {
      ws.isAlive = true;
      tunnelStore.touchTunnel(tunnelId);
    });

    // Encerramento de conexão
    ws.on('close', (code, reason) => {
      console.log(`${getTimestamp()} WARN  [Server] Túnel desconectado: ${tunnelId} (${reason || code})`);
      tunnelStore.removeTunnel(tunnelId);
    });

    ws.on('error', (err) => {
      console.error(`${getTimestamp()} ERROR [Server] Erro no socket do túnel ${tunnelId}:`, err.message);
      tunnelStore.removeTunnel(tunnelId);
    });
  }

  /**
   * Processa mensagens do protocolo vindas do cliente
   * @param {import('ws').WebSocket} ws 
   * @param {Buffer|string} rawMessage 
   */
  handleClientMessage(ws, rawMessage) {
    try {
      const data = JSON.parse(rawMessage.toString());

      switch (data.type) {
        case 'HTTP_RESPONSE': {
          // Cliente respondeu a uma requisição repassada
          const { requestId, statusCode, headers, body, isBase64 } = data;
          tunnelStore.resolvePendingRequest(requestId, {
            statusCode: statusCode || 200,
            headers: headers || {},
            body: body || '',
            isBase64: Boolean(isBase64)
          });
          break;
        }

        case 'PING': {
          ws.isAlive = true;
          tunnelStore.touchTunnel(ws.tunnelId);
          ws.send(JSON.stringify({ type: 'PONG', timestamp: Date.now() }));
          break;
        }

        default:
          console.warn(`${getTimestamp()} WARN  [Server] Mensagem de tipo desconhecido recebida:`, data.type);
      }
    } catch (err) {
      console.error(`${getTimestamp()} ERROR [Server] Falha ao processar mensagem do cliente:`, err.message);
    }
  }

  /**
   * Inicia rotina de heartbeat a cada intervalo configurado
   */
  startHeartbeatCheck() {
    setInterval(() => {
      if (!this.wss) return;
      this.wss.clients.forEach((ws) => {
        if (ws.isAlive === false) {
          if (ws.tunnelId) {
            tunnelStore.removeTunnel(ws.tunnelId);
          }
          return ws.terminate();
        }
        ws.isAlive = false;
        ws.ping();
      });
    }, config.heartbeatInterval).unref();
  }
}

module.exports = TunnelWebSocketHandler;
