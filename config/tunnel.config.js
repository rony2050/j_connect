require('dotenv').config();

module.exports = {
  // Domínio base para os túneis
  domain: process.env.TUNNEL_DOMAIN || 'xingunacop30.com.br',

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

  // Chave secreta única de autenticação para criação de túneis (opcional)
  authSecret: process.env.TUNNEL_AUTH_SECRET || '',

  // Lista de authtokens multi-usuário (formato: "usuario1:token_abc,usuario2:token_xyz" ou apenas "token1,token2")
  authTokens: (process.env.AUTH_TOKENS || '')
    .split(',')
    .map(s => s.trim())
    .filter(Boolean)
    .map((entry, idx) => {
      const colonIdx = entry.indexOf(':');
      if (colonIdx !== -1) {
        return { user: entry.slice(0, colonIdx), token: entry.slice(colonIdx + 1) };
      }
      return { user: `user_${idx + 1}`, token: entry };
    }),

  // Credenciais do Administrador para acesso ao Dashboard Web
  adminUser: process.env.ADMIN_USER || 'admin',
  adminPassword: process.env.ADMIN_PASSWORD || 'Jc!98#vKx@2026$Tunnel%Secure',

  // Segredo criptográfico para assinatura de cookies de sessão
  sessionSecret: process.env.SESSION_SECRET || 'jc_sess_7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d3e4f',

  // Duração da sessão web em ms (24 horas)
  sessionDuration: 24 * 60 * 60 * 1000,

  // Lista de IPs bloqueados
  ipBlacklist: (process.env.IP_BLACKLIST || '').split(',').map(s => s.trim()).filter(Boolean)
};


