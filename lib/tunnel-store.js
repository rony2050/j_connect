const config = require('../config/tunnel.config');
const { getTimestamp } = require('./utils');

class TunnelStore {
  constructor() {
    /**
     * Mapa de túneis ativos
     * tunnelId -> {
     *   id: string,
     *   ws: WebSocket,
     *   createdAt: Date,
     *   lastPing: Date,
     *   ip: string,
     *   totalRequests: number,
     *   bytesTransferred: number
     * }
     */
    this.tunnels = new Map();

    /**
     * Mapa de requisições pendentes aguardando resposta do cliente
     * requestId -> {
     *   tunnelId: string,
     *   resolve: Function,
     *   reject: Function,
     *   timeoutTimer: NodeJS.Timeout,
     *   startTime: number
     * }
     */
    this.pendingRequests = new Map();

    /**
     * Estatísticas globais do servidor
     */
    this.stats = {
      startTime: Date.now(),
      totalCreatedTunnels: 0,
      totalServedRequests: 0,
      totalErrors: 0,
      totalBytesTransferred: 0
    };

    // Inicia rotina de limpeza periódica de túneis inativos
    setInterval(() => this.cleanupExpiredTunnels(), 60 * 1000).unref();
  }

  /**
   * Registra um novo túnel ativo
   * @param {string} tunnelId 
   * @param {import('ws').WebSocket} ws 
   * @param {string} ip 
   * @param {object} [options]
   * @param {string} [options.user] Usuário autenticado pelo authtoken
   * @param {string} [options.basicAuth] Credenciais de Basic Auth exigidas no túnel (ex: "user:pass")
   * @param {string[]} [options.allowedIps] Lista de IPs autorizados a acessar o túnel
   * @returns {object}
   */
  registerTunnel(tunnelId, ws, ip, options = {}) {
    // Se já existia túnel com este ID, encerra a conexão antiga
    if (this.tunnels.has(tunnelId)) {
      const old = this.tunnels.get(tunnelId);
      try {
        old.ws.close(1000, 'Replaced by new connection');
      } catch (err) {
        // Ignora erro de socket antigo já fechado
      }
    }

    const tunnel = {
      id: tunnelId,
      ws,
      createdAt: new Date(),
      lastPing: new Date(),
      ip,
      user: options.user || 'anonymous',
      basicAuth: options.basicAuth || null,
      allowedIps: options.allowedIps || null,
      totalRequests: 0,
      bytesTransferred: 0
    };

    this.tunnels.set(tunnelId, tunnel);
    this.stats.totalCreatedTunnels++;
    return tunnel;
  }

  /**
   * Obtém o túnel pelo ID
   * @param {string} tunnelId 
   * @returns {object|undefined}
   */
  getTunnel(tunnelId) {
    return this.tunnels.get(tunnelId);
  }

  /**
   * Remove o túnel
   * @param {string} tunnelId 
   */
  removeTunnel(tunnelId) {
    const tunnel = this.tunnels.get(tunnelId);
    if (tunnel) {
      this.tunnels.delete(tunnelId);
      
      // Rejeita requisições pendentes associadas
      for (const [reqId, pending] of this.pendingRequests.entries()) {
        if (pending.tunnelId === tunnelId) {
          clearTimeout(pending.timeoutTimer);
          pending.reject(new Error('Tunnel closed unexpectedly'));
          this.pendingRequests.delete(reqId);
        }
      }
    }
  }

  /**
   * Atualiza o timestamp de heartbeat (Ping/Pong)
   * @param {string} tunnelId 
   */
  touchTunnel(tunnelId) {
    const tunnel = this.tunnels.get(tunnelId);
    if (tunnel) {
      tunnel.lastPing = new Date();
    }
  }

  /**
   * Registra uma requisição pendente aguardando resposta do cliente local
   * @param {string} requestId 
   * @param {string} tunnelId 
   * @param {number} timeoutMs 
   * @returns {Promise<any>}
   */
  createPendingRequest(requestId, tunnelId, timeoutMs = config.requestTimeout) {
    return new Promise((resolve, reject) => {
      const timeoutTimer = setTimeout(() => {
        if (this.pendingRequests.has(requestId)) {
          this.pendingRequests.delete(requestId);
          this.stats.totalErrors++;
          reject(new Error(`Timeout de ${Math.round(timeoutMs / 1000)}s aguardando resposta do servidor local`));
        }
      }, timeoutMs);

      this.pendingRequests.set(requestId, {
        tunnelId,
        resolve,
        reject,
        timeoutTimer,
        startTime: Date.now()
      });
    });
  }

  /**
   * Resolve uma requisição pendente quando a resposta chega do cliente local
   * @param {string} requestId 
   * @param {object} responseData 
   * @returns {boolean}
   */
  resolvePendingRequest(requestId, responseData) {
    const pending = this.pendingRequests.get(requestId);
    if (!pending) return false;

    clearTimeout(pending.timeoutTimer);
    this.pendingRequests.delete(requestId);

    const tunnel = this.tunnels.get(pending.tunnelId);
    if (tunnel) {
      tunnel.totalRequests++;
      const payloadSize = JSON.stringify(responseData).length;
      tunnel.bytesTransferred += payloadSize;
      this.stats.totalBytesTransferred += payloadSize;
    }

    this.stats.totalServedRequests++;
    pending.resolve(responseData);
    return true;
  }

  /**
   * Limpa túneis inativos expirados
   */
  cleanupExpiredTunnels() {
    const now = Date.now();
    const maxAgeMs = config.maxTunnelDuration * 1000;

    for (const [id, tunnel] of this.tunnels.entries()) {
      const isDead = (now - tunnel.lastPing.getTime()) > config.heartbeatTimeout;
      const isExpired = (now - tunnel.createdAt.getTime()) > maxAgeMs;

      if (isDead || isExpired) {
        try {
          tunnel.ws.close(1000, isExpired ? 'Tunnel lifetime expired' : 'Heartbeat timeout');
        } catch (e) {}
        this.removeTunnel(id);
      }
    }
  }

  /**
   * Retorna resumo de métricas do sistema
   */
  getMetrics() {
    const activeList = [];
    for (const [id, t] of this.tunnels.entries()) {
      activeList.push({
        id,
        user: t.user || 'anonymous',
        hasBasicAuth: Boolean(t.basicAuth),
        createdAt: t.createdAt,
        lastPing: t.lastPing,
        totalRequests: t.totalRequests,
        bytesTransferred: t.bytesTransferred,
        ip: t.ip
      });
    }

    return {
      activeTunnelsCount: this.tunnels.size,
      pendingRequestsCount: this.pendingRequests.size,
      uptimeSeconds: Math.floor((Date.now() - this.stats.startTime) / 1000),
      stats: this.stats,
      activeTunnels: activeList
    };
  }
}

module.exports = new TunnelStore();
