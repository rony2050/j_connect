const WebSocket = require('ws');
const http = require('http');
const logger = require('./logger');

class TunnelClient {
  constructor(options = {}) {
    this.serverUrl = options.serverUrl || 'ws://localhost:3000';
    this.localPort = options.localPort || 3000;
    this.localHost = options.localHost || '127.0.0.1';
    this.customTunnelId = options.customTunnelId || '';
    this.authToken = options.authToken || '';
    this.basicAuth = options.basicAuth || '';
    this.allowIps = options.allowIps || '';
    
    this.ws = null;
    this.tunnelInfo = null;
    this.reconnectAttempts = 0;
    this.isManuallyClosed = false;
    this.reconnectTimer = null;

    this.stats = {
      connectedAt: null,
      totalRequests: 0,
      successfulRequests: 0,
      failedRequests: 0,
      totalLatency: 0
    };
  }

  /**
   * Conecta ao servidor de túnel via WebSocket
   */
  connect() {
    if (this.isManuallyClosed) return;

    // Normaliza URL do WebSocket
    let wsUrl = this.serverUrl;
    if (wsUrl.startsWith('http://')) wsUrl = wsUrl.replace('http://', 'ws://');
    if (wsUrl.startsWith('https://')) wsUrl = wsUrl.replace('https://', 'wss://');
    if (!wsUrl.includes('/ws') && !wsUrl.includes('/api/tunnel')) {
      wsUrl = wsUrl.replace(/\/+$/, '') + '/ws';
    }

    const urlObj = new URL(wsUrl);
    if (this.customTunnelId) {
      urlObj.searchParams.set('id', this.customTunnelId);
    }
    if (this.authToken) {
      urlObj.searchParams.set('token', this.authToken);
    }
    if (this.basicAuth) {
      urlObj.searchParams.set('auth', this.basicAuth);
    }
    if (this.allowIps) {
      urlObj.searchParams.set('allow_ips', this.allowIps);
    }

    logger.info(`Conectando ao servidor em ${urlObj.origin}...`);

    try {
      this.ws = new WebSocket(urlObj.toString());

      this.ws.on('open', () => {
        this.reconnectAttempts = 0;
        logger.success('Conexão WebSocket estabelecida com o servidor!');
      });

      this.ws.on('message', (data) => {
        this.handleServerMessage(data);
      });

      this.ws.on('close', (code, reason) => {
        const reasonStr = reason ? reason.toString() : '';
        if (!this.isManuallyClosed) {
          logger.warn(`Conexão com o servidor fechada (${code} ${reasonStr}). Tentando reconectar...`);
          this.scheduleReconnect();
        }
      });

      this.ws.on('error', (err) => {
        if (err.message && err.message.includes('401')) {
          logger.error(`🔒 Autenticação Recusada (401): O servidor exige um Authtoken válido.`);
          logger.info(`💡 Configure seu token usando: meu-tunnel config add-authtoken <seu_token> ou passe --token <token>`);
          this.close();
          return;
        }
        logger.error(`Erro no socket do cliente: ${err.message}`);
      });
    } catch (err) {
      logger.error(`Falha ao instanciar conexão WebSocket: ${err.message}`);
      this.scheduleReconnect();
    }
  }

  /**
   * Trata mensagens recebidas do servidor
   * @param {Buffer|string} rawMessage 
   */
  handleServerMessage(rawMessage) {
    try {
      const message = JSON.parse(rawMessage.toString());

      switch (message.type) {
        case 'INIT_SUCCESS':
          this.tunnelInfo = message;
          this.stats.connectedAt = new Date();
          logger.success(`Túnel ativo com sucesso!`);
          logger.info(`URL Pública: ${message.publicUrl}`);
          break;

        case 'HTTP_REQUEST':
          this.handleForwardRequest(message);
          break;

        case 'PONG':
          break;

        default:
          logger.warn(`Mensagem desconhecida recebida do servidor: ${message.type}`);
      }
    } catch (err) {
      logger.error(`Erro ao decodificar mensagem do servidor: ${err.message}`);
    }
  }

  /**
   * Encaminha requisição HTTP externa para o servidor local (ex: http://127.0.0.1:3000)
   * @param {object} requestData 
   */
  async handleForwardRequest(requestData) {
    const { requestId, method, path, headers, body, isBase64 } = requestData;
    const startTime = Date.now();
    this.stats.totalRequests++;

    // Prepara corpo
    let payloadBuffer = null;
    if (body) {
      payloadBuffer = isBase64 ? Buffer.from(body, 'base64') : Buffer.from(body);
    }

    // Ajusta headers para o servidor local
    const forwardHeaders = { ...headers };
    forwardHeaders.host = `${this.localHost}:${this.localPort}`;
    if (payloadBuffer) {
      forwardHeaders['content-length'] = payloadBuffer.length;
    } else {
      delete forwardHeaders['content-length'];
    }

    const requestOptions = {
      hostname: this.localHost,
      port: this.localPort,
      path: path,
      method: method,
      headers: forwardHeaders
    };

    const req = http.request(requestOptions, (localRes) => {
      const chunks = [];

      localRes.on('data', (chunk) => {
        chunks.push(chunk);
      });

      localRes.on('end', () => {
        const responseBodyBuffer = Buffer.concat(chunks);
        const duration = Date.now() - startTime;
        this.stats.successfulRequests++;
        this.stats.totalLatency += duration;

        logger.request(method, path, localRes.statusCode, duration);

        // Envia resposta de volta para o servidor de túnel via WebSocket
        if (this.ws && this.ws.readyState === WebSocket.OPEN) {
          this.ws.send(JSON.stringify({
            type: 'HTTP_RESPONSE',
            requestId,
            statusCode: localRes.statusCode,
            headers: localRes.headers,
            body: responseBodyBuffer.toString('base64'),
            isBase64: true
          }));
        }
      });
    });

    req.on('error', (err) => {
      const duration = Date.now() - startTime;
      this.stats.failedRequests++;
      logger.error(`Servidor local offline ou erro em ${method} ${path}: ${err.message}`);

      // Responde com 502 Bad Gateway indicando que o servidor local está inacessível
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify({
          type: 'HTTP_RESPONSE',
          requestId,
          statusCode: 502,
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            error: 'Local Server Error',
            message: `Não foi possível conectar ao servidor local na porta ${this.localPort}. Certifique-se de que ele está rodando.`,
            details: err.message
          }),
          isBase64: false
        }));
      }
    });

    req.setTimeout(30000, () => {
      req.destroy(new Error('Timeout de 30s aguardando o servidor local'));
    });

    if (payloadBuffer) {
      req.write(payloadBuffer);
    }
    req.end();
  }

  /**
   * Agenda reconexão com backoff exponencial
   */
  scheduleReconnect() {
    if (this.isManuallyClosed) return;

    this.reconnectAttempts++;
    // Backoff exponencial: 1s, 2s, 4s, 8s ... máx 30s
    const delay = Math.min(1000 * Math.pow(2, this.reconnectAttempts - 1), 30000);
    logger.warn(`Tentativa de reconexão #${this.reconnectAttempts} em ${Math.round(delay / 1000)}s...`);

    clearTimeout(this.reconnectTimer);
    this.reconnectTimer = setTimeout(() => {
      this.connect();
    }, delay);
  }

  /**
   * Encerra o cliente
   */
  close() {
    this.isManuallyClosed = true;
    clearTimeout(this.reconnectTimer);
    if (this.ws) {
      this.ws.close(1000, 'Client closed');
    }
    logger.info('Cliente de túnel finalizado com sucesso.');
  }

  /**
   * Retorna estatísticas de uso do cliente
   */
  getInfo() {
    const avgLatency = this.stats.successfulRequests > 0
      ? Math.round(this.stats.totalLatency / this.stats.successfulRequests)
      : 0;

    return {
      status: (this.ws && this.ws.readyState === WebSocket.OPEN) ? 'Conectado' : 'Desconectado',
      serverUrl: this.serverUrl,
      localTarget: `http://${this.localHost}:${this.localPort}`,
      tunnelId: this.tunnelInfo ? this.tunnelInfo.tunnelId : 'Nenhum',
      user: this.tunnelInfo && this.tunnelInfo.user ? this.tunnelInfo.user : (this.authToken ? 'autenticado' : 'anônimo'),
      hasBasicAuth: Boolean(this.basicAuth || (this.tunnelInfo && this.tunnelInfo.security && this.tunnelInfo.security.hasBasicAuth)),
      hasIpAllowlist: Boolean(this.allowIps || (this.tunnelInfo && this.tunnelInfo.security && this.tunnelInfo.security.hasIpAllowlist)),
      publicUrl: this.tunnelInfo ? this.tunnelInfo.publicUrl : 'Nenhum',
      uptime: this.stats.connectedAt ? `${Math.floor((Date.now() - this.stats.connectedAt) / 1000)}s` : '0s',
      requests: {
        total: this.stats.totalRequests,
        success: this.stats.successfulRequests,
        failed: this.stats.failedRequests,
        avgLatencyMs: avgLatency
      }
    };
  }
}

module.exports = TunnelClient;
