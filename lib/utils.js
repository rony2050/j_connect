const crypto = require('crypto');

/**
 * Gera um ID único e legível para o túnel
 * Ex: abc123xyz
 * @param {number} length 
 * @returns {string}
 */
function generateTunnelId(length = 8) {
  const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
  let id = '';
  const randomBytes = crypto.randomBytes(length);
  for (let i = 0; i < length; i++) {
    id += chars[randomBytes[i] % chars.length];
  }
  return id;
}

/**
 * Gera ID único para cada requisição HTTP tratada
 * @returns {string}
 */
function generateRequestId() {
  return crypto.randomUUID ? crypto.randomUUID() : crypto.randomBytes(16).toString('hex');
}

/**
 * Retorna timestamp formatado para logs no formato [YYYY-MM-DD HH:mm:ss]
 * @returns {string}
 */
function getTimestamp() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const year = now.getFullYear();
  const month = pad(now.getMonth() + 1);
  const day = pad(now.getDate());
  const hours = pad(now.getHours());
  const minutes = pad(now.getMinutes());
  const seconds = pad(now.getSeconds());
  return `[${year}-${month}-${day} ${hours}:${minutes}:${seconds}]`;
}

/**
 * Formata bytes para exibição humana (KB, MB, etc)
 * @param {number} bytes 
 * @returns {string}
 */
function formatBytes(bytes) {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

/**
 * Normaliza e sanitiza caminhos de URL
 * @param {string} path 
 * @returns {string}
 */
function normalizePath(path) {
  if (!path || path === '') return '/';
  if (!path.startsWith('/')) return '/' + path;
  return path;
}

module.exports = {
  generateTunnelId,
  generateRequestId,
  getTimestamp,
  formatBytes,
  normalizePath
};
