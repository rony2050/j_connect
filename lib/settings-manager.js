const fs = require('fs');
const path = require('path');
const config = require('../config/tunnel.config');

class SettingsManager {
  /**
   * Retorna as configurações atuais do servidor
   */
  getSettings() {
    return {
      domain: config.domain,
      protocol: config.protocol,
      port: config.port,
      adminUser: config.adminUser,
      adminPassword: config.adminPassword,
      authSecret: config.authSecret,
      rateLimit: config.rateLimit.maxRequests,
      requestTimeout: config.requestTimeout,
      maxPayloadSize: Math.round(config.maxPayloadSize / 1024 / 1024)
    };
  }

  /**
   * Atualiza as configurações tanto em memória (live) quanto no arquivo .env
   * @param {object} newSettings 
   */
  updateSettings(newSettings) {
    if (!newSettings) return;

    if (newSettings.domain && typeof newSettings.domain === 'string') {
      config.domain = newSettings.domain.trim().toLowerCase();
    }
    if (newSettings.protocol && ['http', 'https'].includes(newSettings.protocol)) {
      config.protocol = newSettings.protocol;
    }
    if (newSettings.port && !isNaN(parseInt(newSettings.port, 10))) {
      config.port = parseInt(newSettings.port, 10);
    }
    if (newSettings.adminUser && typeof newSettings.adminUser === 'string') {
      config.adminUser = newSettings.adminUser.trim();
    }
    if (newSettings.adminPassword && typeof newSettings.adminPassword === 'string') {
      config.adminPassword = newSettings.adminPassword;
    }
    if (newSettings.authSecret && typeof newSettings.authSecret === 'string') {
      config.authSecret = newSettings.authSecret.trim();
    }
    if (newSettings.rateLimit && !isNaN(parseInt(newSettings.rateLimit, 10))) {
      config.rateLimit.maxRequests = parseInt(newSettings.rateLimit, 10);
    }
    if (newSettings.requestTimeout && !isNaN(parseInt(newSettings.requestTimeout, 10))) {
      config.requestTimeout = parseInt(newSettings.requestTimeout, 10);
    }
    if (newSettings.maxPayloadSize && !isNaN(parseInt(newSettings.maxPayloadSize, 10))) {
      config.maxPayloadSize = parseInt(newSettings.maxPayloadSize, 10) * 1024 * 1024;
    }

    this.saveToEnv();
    return this.getSettings();
  }

  /**
   * Persiste as configurações no arquivo .env
   */
  saveToEnv() {
    try {
      const envPath = path.join(process.cwd(), '.env');
      let envContent = '';
      if (fs.existsSync(envPath)) {
        envContent = fs.readFileSync(envPath, 'utf8');
      }

      const updateKey = (key, value) => {
        const regex = new RegExp(`^${key}=.*$`, 'm');
        if (regex.test(envContent)) {
          envContent = envContent.replace(regex, `${key}=${value}`);
        } else {
          envContent += `\n${key}=${value}`;
        }
      };

      updateKey('TUNNEL_DOMAIN', config.domain);
      updateKey('TUNNEL_PROTOCOL', config.protocol);
      updateKey('PORT', config.port);
      updateKey('ADMIN_USER', config.adminUser);
      updateKey('ADMIN_PASSWORD', config.adminPassword);
      updateKey('TUNNEL_AUTH_SECRET', config.authSecret);
      updateKey('RATE_LIMIT', config.rateLimit.maxRequests);
      updateKey('REQUEST_TIMEOUT', config.requestTimeout);
      updateKey('MAX_PAYLOAD_SIZE', config.maxPayloadSize);

      fs.writeFileSync(envPath, envContent.trim() + '\n', 'utf8');
    } catch (err) {
      console.warn('[SettingsManager] Falha ao salvar .env:', err.message);
    }
  }
}

module.exports = new SettingsManager();
