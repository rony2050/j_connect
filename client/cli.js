#!/usr/bin/env node

const readline = require('readline');
const TunnelClient = require('./client');
const clientConfig = require('./config');
const logger = require('./logger');

// Parser simples de argumentos CLI (ex: --port 8080 --server wss://tunnel.meudominio.com --id meu-app)
function parseArgs() {
  const args = process.argv.slice(2);
  const options = {
    localPort: clientConfig.localPort,
    serverUrl: clientConfig.serverUrl,
    customTunnelId: clientConfig.customTunnelId,
    authToken: clientConfig.authToken
  };

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '-p' || arg === '--port') {
      options.localPort = parseInt(args[++i], 10);
    } else if (arg === '-s' || arg === '--server') {
      options.serverUrl = args[++i];
    } else if (arg === '--id') {
      options.customTunnelId = args[++i];
    } else if (arg === '--token') {
      options.authToken = args[++i];
    } else if (arg === '-h' || arg === '--help') {
      console.log(`
Uso: meu-tunnel [opções]

Opções:
  -p, --port <número>    Porta local a ser exposta (padrão: 3000)
  -s, --server <url>     URL do servidor de túnel (padrão: ${clientConfig.serverUrl})
  --id <nome>            ID personalizado desejado para o túnel
  --token <segredo>      Token de autenticação (se exigido pelo servidor)
  -h, --help             Exibe esta ajuda

Exemplos:
  meu-tunnel --port 3000
  meu-tunnel --port 8080 --server wss://tunnel.meudominio.com
  meu-tunnel --port 5000 --id meu-site-dev
      `);
      process.exit(0);
    }
  }

  return options;
}

const options = parseArgs();

function printBanner(client) {
  console.clear();
  console.log(`
\x1b[36m\x1b[1m🚀 J-Connect Tunnel — Sistema de Túnel Reverso\x1b[0m
==================================================
🌐 Servidor:     \x1b[33m${options.serverUrl}\x1b[0m
🔌 Porta Local:  \x1b[32m${options.localPort}\x1b[0m
📡 Status:       \x1b[32mConectando...\x1b[0m

📋 \x1b[1mComandos disponíveis:\x1b[0m
  \x1b[36minfo\x1b[0m   - Mostrar informações e métricas
  \x1b[36mlogs\x1b[0m   - Ver histórico de requisições
  \x1b[36mclear\x1b[0m  - Limpar tela e banner
  \x1b[36mquit\x1b[0m   - Encerrar túnel
==================================================
`);
}

// Inicia o cliente
const client = new TunnelClient(options);
printBanner(client);
client.connect();

// Configura interface interativa CLI
const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
  prompt: '\x1b[35mj-connect>\x1b[0m '
});

rl.prompt();

rl.on('line', (line) => {
  const cmd = line.trim().toLowerCase();

  switch (cmd) {
    case 'info': {
      const info = client.getInfo();
      console.log('\n\x1b[1m--- Informações do Túnel ---\x1b[0m');
      console.log(`📡 Status:           ${info.status}`);
      console.log(`🔌 Destino Local:    ${info.localTarget}`);
      console.log(`🔑 ID do Túnel:      ${info.tunnelId}`);
      console.log(`📍 URL Pública:      \x1b[32m\x1b[1m${info.publicUrl}\x1b[0m`);
      console.log(`⏱️  Tempo Ativo:      ${info.uptime}`);
      console.log(`📊 Requisições:      ${info.requests.total} (Sucesso: ${info.requests.success}, Falhas: ${info.requests.failed})`);
      console.log(`⚡ Latência Média:   ${info.requests.avgLatencyMs}ms\n`);
      break;
    }

    case 'logs': {
      const logs = logger.getLogs();
      console.log('\n\x1b[1m--- Últimos Logs de Requisições ---\x1b[0m');
      if (logs.length === 0) {
        console.log('(Nenhuma requisição recebida até o momento)');
      } else {
        logs.forEach(log => console.log(log));
      }
      console.log('');
      break;
    }

    case 'clear':
      printBanner(client);
      break;

    case 'quit':
    case 'exit':
      logger.info('Encerrando...');
      client.close();
      process.exit(0);
      break;

    case '':
      break;

    default:
      console.log(`Comando desconhecido: "${cmd}". Digite info, logs, clear ou quit.`);
  }

  rl.prompt();
});

// Tratamento de encerramento
function gracefulShutdown() {
  console.log('\n');
  logger.info('Recebido sinal de interrupção. Fechando túnel...');
  client.close();
  process.exit(0);
}

process.on('SIGINT', gracefulShutdown);
process.on('SIGTERM', gracefulShutdown);
