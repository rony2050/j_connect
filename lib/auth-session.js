const crypto = require('crypto');
const config = require('../config/tunnel.config');
const security = require('./security');

class AuthSessionManager {
  constructor() {
    this.loginAttempts = new Map(); // IP -> { count, resetTime }
    // Limpeza a cada 5 minutos
    setInterval(() => this.cleanupAttempts(), 5 * 60 * 1000).unref();
  }

  /**
   * Faz o parse de cookies do cabeçalho HTTP
   * @param {import('http').IncomingMessage} req 
   * @returns {Record<string, string>}
   */
  parseCookies(req) {
    const list = {};
    const cookieHeader = req.headers && req.headers.cookie;
    if (!cookieHeader) return list;

    cookieHeader.split(';').forEach((cookie) => {
      let [name, ...rest] = cookie.split('=');
      name = name?.trim();
      if (!name) return;
      const value = rest.join('=').trim();
      list[name] = decodeURIComponent(value);
    });

    return list;
  }

  /**
   * Assina um payload com o segredo da sessão usando HMAC-SHA256
   * @param {string} data 
   * @returns {string}
   */
  sign(data) {
    return crypto
      .createHmac('sha256', config.sessionSecret)
      .update(data)
      .digest('hex');
  }

  /**
   * Cria o cookie assinado de sessão
   * @param {string} username 
   * @returns {string}
   */
  createSessionCookie(username) {
    const expiresAt = Date.now() + config.sessionDuration;
    const payload = `${username}:${expiresAt}`;
    const signature = this.sign(payload);
    const token = `${payload}:${signature}`;
    const maxAgeSeconds = Math.floor(config.sessionDuration / 1000);

    return `jconnect_session=${encodeURIComponent(token)}; Path=/; Max-Age=${maxAgeSeconds}; HttpOnly; SameSite=Lax`;
  }

  /**
   * Gera cookie de encerramento de sessão
   * @returns {string}
   */
  clearSessionCookie() {
    return `jconnect_session=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax; Expires=Thu, 01 Jan 1970 00:00:00 GMT`;
  }

  /**
   * Valida o cookie e retorna o nome de usuário autenticado, ou null
   * @param {import('http').IncomingMessage} req 
   * @returns {string | null}
   */
  getSessionUser(req) {
    const cookies = this.parseCookies(req);
    const sessionToken = cookies['jconnect_session'];
    if (!sessionToken) return null;

    try {
      const parts = sessionToken.split(':');
      if (parts.length !== 3) return null;

      const [username, expStr, signature] = parts;
      const expiresAt = parseInt(expStr, 10);
      if (isNaN(expiresAt) || Date.now() > expiresAt) {
        return null; // Sessão expirada
      }

      const payload = `${username}:${expStr}`;
      const expectedSignature = this.sign(payload);

      if (security.safeCompare(signature, expectedSignature)) {
        return username;
      }
    } catch {
      return null;
    }

    return null;
  }

  /**
   * Verifica se o IP está bloqueado por excesso de tentativas de login
   * @param {string} ip 
   * @returns {boolean}
   */
  isIpRateLimited(ip) {
    const record = this.loginAttempts.get(ip);
    if (!record) return false;
    if (Date.now() > record.resetTime) {
      this.loginAttempts.delete(ip);
      return false;
    }
    return record.count >= 5;
  }

  /**
   * Registra falha de login para o IP
   * @param {string} ip 
   */
  recordFailedAttempt(ip) {
    const now = Date.now();
    const windowMs = 5 * 60 * 1000; // 5 minutos
    let record = this.loginAttempts.get(ip);
    if (!record || now > record.resetTime) {
      record = { count: 1, resetTime: now + windowMs };
    } else {
      record.count++;
    }
    this.loginAttempts.set(ip, record);
  }

  /**
   * Limpa falhas após login bem-sucedido
   * @param {string} ip 
   */
  clearFailedAttempts(ip) {
    this.loginAttempts.delete(ip);
  }

  /**
   * Valida credenciais de login do administrador
   * @param {string} user 
   * @param {string} pass 
   * @returns {boolean}
   */
  validateCredentials(user, pass) {
    if (!user || !pass) return false;
    const isUserValid = security.safeCompare(user.trim(), config.adminUser);
    const isPassValid = security.safeCompare(pass, config.adminPassword);
    return isUserValid && isPassValid;
  }

  cleanupAttempts() {
    const now = Date.now();
    for (const [ip, record] of this.loginAttempts.entries()) {
      if (now > record.resetTime) {
        this.loginAttempts.delete(ip);
      }
    }
  }
}

module.exports = new AuthSessionManager();
