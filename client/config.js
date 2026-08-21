require('dotenv').config();

module.exports = {
  // Endereço do servidor de túnel (ex: wss://tunnel.meudominio.com ou ws://localhost:3000)
  serverUrl: process.env.TUNNEL_SERVER || 'ws://localhost:3000',

  // Porta do servidor local a ser exposta (default: 3000)
  localPort: parseInt(process.env.LOCAL_PORT || '3000', 10),

  // Host local (default: 127.0.0.1 ou localhost)
  localHost: process.env.LOCAL_HOST || '127.0.0.1',

  // ID do túnel customizado desejado (opcional)
  customTunnelId: process.env.CUSTOM_TUNNEL_ID || '',

  // Chave de autenticação (opcional)
  authToken: process.env.TUNNEL_AUTH_SECRET || '',

  // Intervalo inicial de reconexão em ms
  reconnectBaseDelay: 1000,

  // Intervalo máximo de reconexão em ms (30 segundos)
  reconnectMaxDelay: 30000,

  // Máximo de tentativas de reconexão consecutivas (0 = infinito)
  maxReconnectAttempts: 0
};
