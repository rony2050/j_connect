const crypto = require('crypto');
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
   * Compara duas strings de forma resistente a ataques de tempo (timing attacks)
   * @param {string} a 
   * @param {string} b 
   * @returns {boolean}
   */
  safeCompare(a, b) {
    if (typeof a !== 'string' || typeof b !== 'string') return false;
    const bufA = Buffer.from(a);
    const bufB = Buffer.from(b);
    if (bufA.length !== bufB.length) {
      // Previne timing leak de tamanho executando comparação constante
      crypto.timingSafeEqual(bufA, bufA);
      return false;
    }
    return crypto.timingSafeEqual(bufA, bufB);
  }

  /**
   * Valida o token de autenticação fornecido pelo cliente contra a configuração do servidor
   * Suporta segredo único (TUNNEL_AUTH_SECRET) ou múltiplos tokens (AUTH_TOKENS)
   * @param {string|undefined} token 
   * @returns {{ valid: boolean, user?: string }}
   */
  validateAuthToken(token) {
    const hasSecret = Boolean(config.authSecret);
    const hasTokenList = Array.isArray(config.authTokens) && config.authTokens.length > 0;

    // Se nenhuma autenticação estiver configurada no servidor, acesso é liberado
    if (!hasSecret && !hasTokenList) {
      return { valid: true, user: 'anonymous' };
    }

    if (!token || typeof token !== 'string') {
      return { valid: false };
    }

    const cleanToken = token.trim();

    // 1. Checa contra o segredo mestre configurado
    if (hasSecret && this.safeCompare(cleanToken, config.authSecret)) {
      return { valid: true, user: 'admin' };
    }

    // 2. Checa contra a lista de tokens multi-usuário
    if (hasTokenList) {
      for (const entry of config.authTokens) {
        if (this.safeCompare(cleanToken, entry.token)) {
          return { valid: true, user: entry.user };
        }
      }
    }

    return { valid: false };
  }

  /**
   * Mantém retrocompatibilidade para chamadas antigas
   * @param {string|undefined} secret 
   * @returns {boolean}
   */
  validateAuthSecret(secret) {
    return this.validateAuthToken(secret).valid;
  }

  /**
   * Faz o parse do cabeçalho de autenticação HTTP Basic
   * @param {string|undefined} authHeader 
   * @returns {{ user: string, pass: string } | null}
   */
  parseBasicAuth(authHeader) {
    if (!authHeader || typeof authHeader !== 'string') return null;
    const match = authHeader.match(/^Basic\s+(.*)$/i);
    if (!match) return null;

    try {
      const decoded = Buffer.from(match[1], 'base64').toString('utf8');
      const colonIdx = decoded.indexOf(':');
      if (colonIdx === -1) return null;
      return {
        user: decoded.slice(0, colonIdx),
        pass: decoded.slice(colonIdx + 1)
      };
    } catch {
      return null;
    }
  }

  /**
   * Valida as credenciais Basic Auth de uma requisição contra a lista de credenciais permitidas no túnel
   * @param {string|undefined} authHeader 
   * @param {Array<{ user: string, pass: string }>|string} allowedCredentials 
   * @returns {boolean}
   */
  validateBasicAuth(authHeader, allowedCredentials) {
    if (!allowedCredentials) return true; // Sem proteção configurada
    const parsed = this.parseBasicAuth(authHeader);
    if (!parsed) return false;

    // Normaliza credenciais permitidas
    let credList = [];
    if (typeof allowedCredentials === 'string') {
      credList = allowedCredentials.split(',').map(s => {
        const parts = s.trim().split(':');
        return { user: parts[0], pass: parts.slice(1).join(':') };
      });
    } else if (Array.isArray(allowedCredentials)) {
      credList = allowedCredentials;
    }

    for (const cred of credList) {
      if (this.safeCompare(parsed.user, cred.user) && this.safeCompare(parsed.pass, cred.pass)) {
        return true;
      }
    }
    return false;
  }

  /**
   * Verifica se o IP está em uma lista de IPs/CIDRs permitidos
   * @param {string} ip 
   * @param {string[]|string|undefined} allowList 
   * @returns {boolean}
   */
  isIpInAllowlist(ip, allowList) {
    if (!allowList) return true;
    const list = typeof allowList === 'string'
      ? allowList.split(',').map(s => s.trim()).filter(Boolean)
      : allowList;

    if (!list || list.length === 0) return true;
    return list.includes(ip) || list.includes('*');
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
