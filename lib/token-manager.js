const crypto = require('crypto');
const config = require('../config/tunnel.config');
const fs = require('fs');
const path = require('path');

class TokenManager {
  constructor() {
    this.tokens = [];
    this.initTokens();
  }

  initTokens() {
    this.tokens = [];

    // Carrega authSecret mestre
    if (config.authSecret) {
      this.tokens.push({
        id: 'token_master',
        user: 'admin',
        token: config.authSecret,
        createdAt: new Date().toISOString(),
        isMaster: true
      });
    }

    // Carrega authTokens da config
    if (Array.isArray(config.authTokens)) {
      config.authTokens.forEach((t, idx) => {
        if (t.token !== config.authSecret) {
          this.tokens.push({
            id: `token_${idx + 1}`,
            user: t.user || `user_${idx + 1}`,
            token: t.token,
            createdAt: new Date().toISOString(),
            isMaster: false
          });
        }
      });
    }
  }

  /**
   * Gera um token seguro no formato jc_sec_<hex32>
   */
  generateSecureToken() {
    return 'jc_sec_' + crypto.randomBytes(16).toString('hex');
  }

  /**
   * Lista todos os tokens com dados para exibição
   */
  listTokens() {
    return this.tokens.map(t => ({
      id: t.id,
      user: t.user,
      token: t.token,
      tokenMasked: t.token.slice(0, 10) + '...' + t.token.slice(-4),
      createdAt: t.createdAt,
      isMaster: t.isMaster
    }));
  }

  /**
   * Adiciona um novo authtoken
   * @param {string} user 
   * @param {string} [customToken] 
   */
  createToken(user = 'dev', customToken = null) {
    const token = customToken || this.generateSecureToken();
    const cleanUser = (user || 'dev').trim().replace(/[^a-zA-Z0-9_-]/g, '');
    const entry = {
      id: 'token_' + Date.now(),
      user: cleanUser,
      token: token.trim(),
      createdAt: new Date().toISOString(),
      isMaster: false
    };

    this.tokens.push(entry);

    // Atualiza config em tempo real
    if (!config.authTokens) config.authTokens = [];
    config.authTokens.push({ user: entry.user, token: entry.token });

    this.persistToEnv();
    return entry;
  }

  /**
   * Revoga um token pelo ID ou valor
   * @param {string} tokenId 
   */
  deleteToken(tokenId) {
    if (!tokenId) return false;
    const searchId = String(tokenId).trim();
    const target = this.tokens.find(t => String(t.id) === searchId || t.token === searchId);
    if (!target) return false;
    if (target.isMaster) return false; // Protege o token mestre

    this.tokens = this.tokens.filter(t => t.id !== target.id);
    if (config.authTokens) {
      config.authTokens = config.authTokens.filter(t => t.token !== target.token);
    }

    this.persistToEnv();
    return true;
  }

  /**
   * Atualiza a variável AUTH_TOKENS no arquivo .env se ele existir
   */
  persistToEnv() {
    try {
      const envPath = path.join(process.cwd(), '.env');
      if (!fs.existsSync(envPath)) return;

      const nonMasterTokens = this.tokens.map(t => `${t.user}:${t.token}`).join(',');
      let envContent = fs.readFileSync(envPath, 'utf8');

      if (envContent.includes('AUTH_TOKENS=')) {
        envContent = envContent.replace(/^AUTH_TOKENS=.*$/m, `AUTH_TOKENS=${nonMasterTokens}`);
      } else {
        envContent += `\nAUTH_TOKENS=${nonMasterTokens}\n`;
      }

      fs.writeFileSync(envPath, envContent, 'utf8');
    } catch (err) {
      console.warn('[TokenManager] Aviso ao persistir no .env:', err.message);
    }
  }
}

module.exports = new TokenManager();
