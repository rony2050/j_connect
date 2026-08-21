const config = require('../config/tunnel.config');

class SecurityManager {
  constructor() {
    this.rateLimitMap = new Map(); // IP -> { count, resetTime }
    this.ipBlacklist = new Set(config.ipBlacklist || []);
    
    // Limpa registros de rate limit antigos a cada 5 minutos
    setInterval(() => this.cleanupRateLimits(), 5 * 60 * 1000).unref();
  }

  /**
   * Extrai o IP real do cliente considerando proxies e headers comuns
   * @param {import('http').IncomingMessage} req 
   * @returns {string}
   */
  getClientIp(req) {
    const forwarded = req.headers['x-forwarded-for'];
    if (forwarded) {
      return forwarded.split(',')[0].trim();
    }
    return req.socket.remoteAddress || '127.0.0.1';
  }

  /**
   * Verifica se o IP está bloqueado
   * @param {string} ip 
   * @returns {boolean}
   */
  isIpBlocked(ip) {
    return this.ipBlacklist.has(ip);
  }

  /**
   * Aplica verificação de rate limit
   * @param {string} ip 
   * @returns {{ allowed: boolean, remaining: number, resetInSeconds: number }}
   */
  checkRateLimit(ip) {
    const now = Date.now();
    const windowMs = config.rateLimit.windowMs;
    const max = config.rateLimit.maxRequests;

    let record = this.rateLimitMap.get(ip);
    if (!record || now > record.resetTime) {
      record = { count: 1, resetTime: now + windowMs };
      this.rateLimitMap.set(ip, record);
      return { allowed: true, remaining: max - 1, resetInSeconds: Math.ceil(windowMs / 1000) };
    }

    record.count++;
    const remaining = Math.max(0, max - record.count);
    const resetInSeconds = Math.ceil((record.resetTime - now) / 1000);

    return {
      allowed: record.count <= max,
      remaining,
      resetInSeconds
    };
  }

  /**
   * Remove headers hop-by-hop e headers potencialmente perigosos
   * @param {Record<string, any>} headers 
   * @returns {Record<string, any>}
   */
  sanitizeHeaders(headers) {
    const disallowed = [
      'connection',
      'upgrade',
      'keep-alive',
      'proxy-authenticate',
      'proxy-authorization',
      'te',
      'trailers',
      'transfer-encoding',
      'http2-settings'
    ];

    const clean = {};
    for (const [key, value] of Object.entries(headers)) {
      const lower = key.toLowerCase();
      if (!disallowed.includes(lower)) {
        clean[key] = value;
      }
    }
    return clean;
  }

  /**
   * Valida o formato do ID do túnel (apenas caracteres alfanuméricos seguros)
   * @param {string} tunnelId 
   * @returns {boolean}
   */
  isValidTunnelId(tunnelId) {
    if (!tunnelId || typeof tunnelId !== 'string') return false;
    return /^[a-zA-Z0-9_-]{3,64}$/.test(tunnelId);
  }

  /**
   * Valida a chave de autorização caso esteja configurada
   * @param {string|undefined} secret 
   * @returns {boolean}
   */
  validateAuthSecret(secret) {
    if (!config.authSecret) return true; // Autenticação desativada
    return config.authSecret === secret;
  }

  /**
   * Limpa cache de rate limit expirado
   */
  cleanupRateLimits() {
    const now = Date.now();
    for (const [ip, record] of this.rateLimitMap.entries()) {
      if (now > record.resetTime) {
        this.rateLimitMap.delete(ip);
      }
    }
  }
}

module.exports = new SecurityManager();
