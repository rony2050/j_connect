require('dotenv').config();

module.exports = {
  // Domínio base para os túneis
  domain: process.env.TUNNEL_DOMAIN || 't.jcode.com.br',

  // Porta do servidor (default: 8080 ou PORT da hospedagem para evitar conflito com apps na 3000)
  port: parseInt(process.env.PORT || '8080', 10),

  // Protocolo público (http ou https)
  protocol: process.env.TUNNEL_PROTOCOL || 'https',

  // Duração máxima de um túnel inativo em segundos (padrão: 1 hora)
  maxTunnelDuration: parseInt(process.env.MAX_TUNNEL_DURATION || '3600', 10),

  // Intervalo de Heartbeat / Ping-Pong em ms (30 segundos)
  heartbeatInterval: parseInt(process.env.HEARTBEAT_INTERVAL || '30000', 10),

  // Timeout para conexão sem resposta de ping em ms (60 segundos)
  heartbeatTimeout: parseInt(process.env.HEARTBEAT_TIMEOUT || '60000', 10),

  // Timeout padrão para resposta de requisição HTTP repassada (30 segundos)
  requestTimeout: parseInt(process.env.REQUEST_TIMEOUT || '30000', 10),

  // Rate limit padrão: máximo de requisições por janela de tempo
  rateLimit: {
    windowMs: 60 * 1000, // 1 minuto
    maxRequests: parseInt(process.env.RATE_LIMIT || '120', 10), // máx 120 reqs/min por IP
  },

  // Limite máximo de tamanho de payload (em bytes, default 10MB)
  maxPayloadSize: parseInt(process.env.MAX_PAYLOAD_SIZE || '10485760', 10),

  // Chave secreta de autenticação para criação de túneis (opcional)
  authSecret: process.env.TUNNEL_AUTH_SECRET || '',

  // Lista de IPs bloqueados
  ipBlacklist: (process.env.IP_BLACKLIST || '').split(',').map(s => s.trim()).filter(Boolean)
};
