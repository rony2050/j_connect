#!/usr/bin/env node

const readline = require('readline');
const TunnelClient = require('./client');
const clientConfig = require('./config');
const logger = require('./logger');

// Parser avançado de comandos e argumentos CLI estilo ngrok
function handleCli() {
  const args = process.argv.slice(2);

  // 1. Comando: config add-authtoken <token> ou authtoken <token>
  if (args[0] === 'authtoken' || (args[0] === 'config' && (args[1] === 'add-authtoken' || args[1] === 'add-token'))) {
    const token = args[0] === 'authtoken' ? args[1] : args[2];
    if (!token) {
      console.error('\x1b[31m❌ Erro: Você deve fornecer um token válido.\x1b[0m');
      console.log('Exemplo: meu-tunnel config add-authtoken 123456abcdef');
      process.exit(1);
    }
    const savedPath = clientConfig.saveUserConfig({ authtoken: token.trim() });
    console.log(`\n\x1b[32m✔ Authtoken salvo com sucesso!\x1b[0m`);
    console.log(`Arquivo de configuração: \x1b[36m${savedPath}\x1b[0m`);
    console.log(`Agora você pode iniciar túneis sem precisar passar a flag --token a cada comando.\n`);
    process.exit(0);
  }

  // 2. Comando: config set-server <url>
  if (args[0] === 'config' && (args[1] === 'set-server' || args[1] === 'server')) {
    const url = args[2];
    if (!url) {
      console.error('\x1b[31m❌ Erro: Forneça a URL do servidor. Ex: meu-tunnel config set-server wss://xingunacop30.com.br\x1b[0m');
      process.exit(1);
    }
    clientConfig.saveUserConfig({ serverUrl: url.trim() });
    console.log(`\n\x1b[32m✔ Servidor padrão atualizado para: \x1b[36m${url.trim()}\x1b[0m\n`);
    process.exit(0);
  }

  // 3. Comando: config reset
  if (args[0] === 'config' && args[1] === 'reset') {
    clientConfig.saveUserConfig({ serverUrl: 'wss://xingunacop30.com.br', authtoken: '' });
    console.log(`\n\x1b[32m✔ Configurações locais resetadas para o padrão (xingunacop30.com.br)!\x1b[0m\n`);
    process.exit(0);
  }

  // 4. Comando: config check
  if (args[0] === 'config' && (args[1] === 'check' || args[1] === 'show')) {
    const cfg = clientConfig.loadUserConfig();
    console.log(`\n\x1b[1m--- Configurações Atuais do J-Connect ---\x1b[0m`);
    console.log(`Arquivo de Configuração: \x1b[36m${clientConfig.getConfigFilePath()}\x1b[0m`);
    console.log(`Authtoken Salvo:         ${cfg.authtoken ? `\x1b[32m${cfg.authtoken.slice(0, 4)}***${cfg.authtoken.slice(-3)}\x1b[0m` : '\x1b[33m(Nenhum token configurado)\x1b[0m'}`);
    console.log(`Servidor Padrão:         ${clientConfig.serverUrl}`);
    console.log(`Porta Padrão:            ${clientConfig.localPort}\n`);
    process.exit(0);
  }

  const options = {
    localPort: clientConfig.localPort,
    serverUrl: clientConfig.serverUrl,
    customTunnelId: clientConfig.customTunnelId,
    authToken: clientConfig.authToken,
    basicAuth: clientConfig.basicAuth,
    allowIps: clientConfig.allowIps
  };

  // Suporte a sintaxe posicional estilo ngrok: "meu-tunnel http 3000" ou "meu-tunnel 3000"
  let startIndex = 0;
  if (args[0] === 'http') {
    startIndex = 1;
    if (args[1] && !args[1].startsWith('-')) {
      options.localPort = parseInt(args[1], 10);
      startIndex = 2;
    }
  } else if (args[0] && /^\d+$/.test(args[0])) {
    options.localPort = parseInt(args[0], 10);
    startIndex = 1;
  }

  for (let i = startIndex; i < args.length; i++) {
    const arg = args[i];
    if (arg === '-p' || arg === '--port') {
      options.localPort = parseInt(args[++i], 10);
    } else if (arg === '-s' || arg === '--server') {
      options.serverUrl = args[++i];
    } else if (arg === '--id') {
      options.customTunnelId = args[++i];
    } else if (arg === '-t' || arg === '--token' || arg === '--authtoken') {
      options.authToken = args[++i];
    } else if (arg === '-a' || arg === '--auth' || arg === '--basic-auth') {
      options.basicAuth = args[++i];
    } else if (arg === '--allow-ips' || arg === '--cidr-allow') {
      options.allowIps = args[++i];
    } else if (arg === '-h' || arg === '--help') {
      console.log(`
\x1b[36m\x1b[1mJ-Connect Tunnel — CLI de Túnel Reverso (Estilo Ngrok)\x1b[0m

\x1b[1mUso:\x1b[0m
  meu-tunnel http <porta> [opções]
  meu-tunnel [opções]

\x1b[1mComandos de Autenticação:\x1b[0m
  config add-authtoken <token>  Salva seu authtoken permanentemente no perfil (~/.jconnect)
  authtoken <token>             Atalho para salvar seu authtoken
  config check                  Exibe a configuração atual e o authtoken salvo

\x1b[1mOpções do Túnel:\x1b[0m
  -p, --port <número>          Porta local a ser exposta (padrão: 3000)
  -s, --server <url>           URL do servidor de túnel (padrão: ${clientConfig.serverUrl})
  --id <nome>                  ID personalizado desejado para o túnel
  -t, --authtoken <token>      Authtoken para autenticar no servidor de túneis
  -a, --basic-auth <user:pass> Protege o endpoint público do túnel com HTTP Basic Auth
  --allow-ips <ip1,ip2>        Restringe o acesso ao túnel apenas aos IPs especificados
  -h, --help                   Exibe esta ajuda

\x1b[1mExemplos:\x1b[0m
  meu-tunnel config add-authtoken meutoken123
  meu-tunnel http 3000
  meu-tunnel http 8080 --basic-auth "admin:senhaSegura123"
  meu-tunnel 3000 --id meu-projeto --basic-auth "dev:123"
  meu-tunnel --port 5000 --allow-ips "177.12.34.56,127.0.0.1"
      `);
      process.exit(0);
    }
  }

  return options;
}

const options = handleCli();

function printBanner(client) {
  console.clear();
  const tokenDisplay = options.authToken
    ? `\x1b[32mConfigurado (${options.authToken.slice(0, 4)}***)\x1b[0m`
    : `\x1b[33mNão informado (anônimo)\x1b[0m`;

  const basicAuthDisplay = options.basicAuth
    ? `\x1b[32mAtivo (${options.basicAuth.split(':')[0]}:***)\x1b[0m`
    : `\x1b[90mDesativado\x1b[0m`;

  console.log(`
\x1b[36m\x1b[1m🚀 J-Connect Tunnel — Sistema de Túnel Reverso\x1b[0m
==================================================
🌐 Servidor:       \x1b[33m${options.serverUrl}\x1b[0m
🔌 Porta Local:    \x1b[32m${options.localPort}\x1b[0m
🔑 Authtoken:      ${tokenDisplay}
🔐 HTTP Basic Auth: ${basicAuthDisplay}
📡 Status:         \x1b[32mConectando...\x1b[0m

📋 \x1b[1mComandos disponíveis:\x1b[0m
  \x1b[36minfo\x1b[0m   - Mostrar informações, métricas e segurança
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
      console.log(`👤 Usuário/Conta:    ${info.user}`);
      console.log(`🔌 Destino Local:    ${info.localTarget}`);
      console.log(`🔑 ID do Túnel:      ${info.tunnelId}`);
      console.log(`📍 URL Pública:      \x1b[32m\x1b[1m${info.publicUrl}\x1b[0m`);
      console.log(`🔐 HTTP Basic Auth:  ${info.hasBasicAuth ? '\x1b[32mAtivo\x1b[0m' : '\x1b[90mDesativado\x1b[0m'}`);
      console.log(`🛡️  IP Allowlist:     ${info.hasIpAllowlist ? '\x1b[32mAtivo\x1b[0m' : '\x1b[90mDesativado\x1b[0m'}`);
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

