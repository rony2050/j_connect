const fs = require('fs');
const path = require('path');
const os = require('os');
require('dotenv').config();

const CONFIG_DIR = path.join(os.homedir(), '.jconnect');
const CONFIG_FILE = path.join(CONFIG_DIR, 'config.json');

/**
 * Lê o arquivo de configuração persistente do usuário
 * @returns {object}
 */
function loadUserConfig() {
  try {
    if (fs.existsSync(CONFIG_FILE)) {
      const data = fs.readFileSync(CONFIG_FILE, 'utf8');
      return JSON.parse(data);
    }
  } catch (err) {
    // Ignora erro de leitura
  }
  return {};
}

/**
 * Salva ou atualiza configurações no arquivo do usuário (~/.jconnect/config.json)
 * @param {object} newValues 
 * @returns {string} Caminho do arquivo de configuração
 */
function saveUserConfig(newValues) {
  try {
    if (!fs.existsSync(CONFIG_DIR)) {
      fs.mkdirSync(CONFIG_DIR, { recursive: true });
    }
    const current = loadUserConfig();
    const updated = { ...current, ...newValues };
    fs.writeFileSync(CONFIG_FILE, JSON.stringify(updated, null, 2), 'utf8');
    return CONFIG_FILE;
  } catch (err) {
    throw new Error(`Falha ao salvar configuração em ${CONFIG_FILE}: ${err.message}`);
  }
}

const userConfig = loadUserConfig();

// Sanitiza e migra serverUrl antigo caso ainda esteja salvo no perfil
let activeServerUrl = userConfig.serverUrl || process.env.TUNNEL_SERVER || 'ws://localhost:8080';
if (activeServerUrl.includes('jcode.com.br')) {
  activeServerUrl = 'wss://xingunacop30.com.br';
  try {
    saveUserConfig({ serverUrl: activeServerUrl });
  } catch {}
}

module.exports = {
  // Funções de gerenciamento de arquivo de configuração
  loadUserConfig,
  saveUserConfig,
  getConfigFilePath: () => CONFIG_FILE,

  // Endereço do servidor de túnel (ex: wss://xingunacop30.com.br ou ws://localhost:8080)
  serverUrl: activeServerUrl,

  // Porta do servidor local a ser exposta (default: 3000)
  localPort: parseInt(process.env.LOCAL_PORT || userConfig.localPort || '3000', 10),

  // Host local (default: 127.0.0.1 ou localhost)
  localHost: process.env.LOCAL_HOST || userConfig.localHost || '127.0.0.1',

  // ID do túnel customizado desejado (opcional)
  customTunnelId: process.env.CUSTOM_TUNNEL_ID || userConfig.customTunnelId || '',

  // Authtoken de autenticação do cliente (persistido, .env ou flag)
  authToken: userConfig.authtoken || userConfig.authToken || process.env.TUNNEL_AUTH_TOKEN || process.env.TUNNEL_AUTH_SECRET || '',

  // Credenciais padrão de Basic Auth (opcional)
  basicAuth: userConfig.basicAuth || process.env.BASIC_AUTH || '',

  // IPs permitidos por padrão (opcional)
  allowIps: userConfig.allowIps || process.env.ALLOW_IPS || '',

  // Intervalo inicial de reconexão em ms
  reconnectBaseDelay: 1000,

  // Intervalo máximo de reconexão em ms (30 segundos)
  reconnectMaxDelay: 30000,

  // Máximo de tentativas de reconexão consecutivas (0 = infinito)
  maxReconnectAttempts: 0
};

