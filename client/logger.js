const { getTimestamp } = require('../lib/utils');

// Cores ANSI nativas sem dependências pesadas
const colors = {
  reset: '\x1b[0m',
  bright: '\x1b[1m',
  dim: '\x1b[2m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  magenta: '\x1b[35m',
  cyan: '\x1b[36m',
  red: '\x1b[31m',
  white: '\x1b[37m',
  bgBlue: '\x1b[44m',
  bgGreen: '\x1b[42m'
};

class ClientLogger {
  constructor(maxHistory = 100) {
    this.logsHistory = [];
    this.maxHistory = maxHistory;
  }

  _addHistory(level, message) {
    const entry = `${getTimestamp()} [${level.padEnd(5)}] ${message}`;
    this.logsHistory.push(entry);
    if (this.logsHistory.length > this.maxHistory) {
      this.logsHistory.shift();
    }
  }

  info(msg, ...args) {
    this._addHistory('INFO', msg);
    console.log(`${colors.dim}${getTimestamp()}${colors.reset} ${colors.cyan}INFO ${colors.reset} ${msg}`, ...args);
  }

  success(msg, ...args) {
    this._addHistory('SUCC', msg);
    console.log(`${colors.dim}${getTimestamp()}${colors.reset} ${colors.green}✓ ${msg}${colors.reset}`, ...args);
  }

  warn(msg, ...args) {
    this._addHistory('WARN', msg);
    console.log(`${colors.dim}${getTimestamp()}${colors.reset} ${colors.yellow}WARN ${colors.reset} ${msg}`, ...args);
  }

  error(msg, ...args) {
    this._addHistory('ERROR', msg);
    console.log(`${colors.dim}${getTimestamp()}${colors.reset} ${colors.red}ERROR${colors.reset} ${msg}`, ...args);
  }

  request(method, path, status, latency) {
    const statusColor = status < 400 ? colors.green : status < 500 ? colors.yellow : colors.red;
    const msg = `${method.padEnd(6)} ${path} -> ${statusColor}${status}${colors.reset} (${latency}ms)`;
    this._addHistory('REQ', `${method} ${path} -> ${status} (${latency}ms)`);
    console.log(`${colors.dim}${getTimestamp()}${colors.reset} ${colors.magenta}HTTP ${colors.reset} ${msg}`);
  }

  getLogs() {
    return this.logsHistory;
  }

  clear() {
    this.logsHistory = [];
    console.clear();
  }
}

module.exports = new ClientLogger();
