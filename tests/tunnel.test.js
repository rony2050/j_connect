const http = require('http');
const assert = require('assert');
const TunnelClient = require('../client/client');
const TunnelWebSocketHandler = require('../api/tunnel');
const forwardHandler = require('../api/forward');
const healthHandler = require('../api/health');
const statsHandler = require('../api/stats');
const config = require('../config/tunnel.config');

async function runTests() {
  console.log('🧪 Iniciando suíte de testes do Meu Tunnel...\n');

  const TEST_PORT = 3456;
  const LOCAL_APP_PORT = 3457;

  // 1. Inicia um servidor HTTP local simulando a aplicação do desenvolvedor (porta 3457)
  const localTargetApp = http.createServer((req, res) => {
    let body = '';
    req.on('data', chunk => body += chunk);
    req.on('end', () => {
      if (req.url === '/api/user' && req.method === 'POST') {
        res.writeHead(201, { 'Content-Type': 'application/json', 'X-Custom-Header': 'test-pass' });
        return res.end(JSON.stringify({ success: true, received: JSON.parse(body || '{}') }));
      }
      if (req.url === '/api/hello') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ message: 'Olá do Servidor Local!' }));
      }
      res.writeHead(200, { 'Content-Type': 'text/plain' });
      res.end('OK Local');
    });
  });

  await new Promise(r => localTargetApp.listen(LOCAL_APP_PORT, r));
  console.log(`✓ Servidor local de teste ativo na porta ${LOCAL_APP_PORT}`);

  // 2. Inicia o Servidor Meu Tunnel na porta 3456
  const tunnelServer = http.createServer((req, res) => {
    const url = new URL(req.url, `http://${req.headers.host}`);
    if (url.pathname === '/health') return healthHandler(req, res);
    if (url.pathname === '/stats') return statsHandler(req, res);
    return forwardHandler(req, res);
  });
  new TunnelWebSocketHandler(tunnelServer);
  await new Promise(r => tunnelServer.listen(TEST_PORT, r));
  console.log(`✓ Servidor Meu Tunnel ativo na porta ${TEST_PORT}`);

  // 3. Testa Healthcheck
  await testHealthEndpoint(TEST_PORT);
  console.log('✓ Endpoint /health validado com sucesso');

  // 4. Conecta o Cliente de Túnel
  const client = new TunnelClient({
    serverUrl: `ws://localhost:${TEST_PORT}`,
    localPort: LOCAL_APP_PORT,
    customTunnelId: 'test-tunnel-123'
  });
  client.connect();

  // Aguarda handshake do túnel
  await new Promise(r => setTimeout(r, 600));
  assert.strictEqual(client.tunnelInfo.tunnelId, 'test-tunnel-123', 'ID do túnel deve ser test-tunnel-123');
  console.log('✓ Conexão WebSocket e registro de túnel concluídos');

  // 5. Testa Proxy HTTP GET através do túnel
  const getResponse = await makeHttpRequest({
    hostname: 'localhost',
    port: TEST_PORT,
    path: '/t/test-tunnel-123/api/hello',
    method: 'GET'
  });
  assert.strictEqual(getResponse.statusCode, 200);
  const getJson = JSON.parse(getResponse.body);
  assert.strictEqual(getJson.message, 'Olá do Servidor Local!');
  console.log('✓ Proxy HTTP GET forward funcionando perfeitamente');

  // 6. Testa Proxy HTTP POST com Body através do túnel
  const postPayload = JSON.stringify({ name: 'Maria Silva', role: 'Developer' });
  const postResponse = await makeHttpRequest({
    hostname: 'localhost',
    port: TEST_PORT,
    path: '/t/test-tunnel-123/api/user',
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Content-Length': Buffer.byteLength(postPayload)
    }
  }, postPayload);

  assert.strictEqual(postResponse.statusCode, 201);
  const postJson = JSON.parse(postResponse.body);
  assert.strictEqual(postJson.success, true);
  assert.strictEqual(postJson.received.name, 'Maria Silva');
  assert.strictEqual(postResponse.headers['x-custom-header'], 'test-pass');
  console.log('✓ Proxy HTTP POST forward com headers e body funcionando perfeitamente');

  // 7. Testa Endpoint /stats
  const statsRes = await makeHttpRequest({
    hostname: 'localhost',
    port: TEST_PORT,
    path: '/stats',
    method: 'GET'
  });
  assert.strictEqual(statsRes.statusCode, 200);
  const statsJson = JSON.parse(statsRes.body);
  assert.strictEqual(statsJson.activeTunnelsCount, 1);
  assert(statsJson.totals.requestsServed >= 2);
  console.log('✓ Métricas e /stats validadas');

  // 8. Limpeza e encerramento
  client.close();
  await new Promise(r => tunnelServer.close(r));
  await new Promise(r => localTargetApp.close(r));

  console.log('\n🎉 TODOS OS TESTES PASSARAM COM SUCESSO!\n');
}

function makeHttpRequest(options, bodyData = null) {
  return new Promise((resolve, reject) => {
    const req = http.request(options, (res) => {
      let body = '';
      res.on('data', chunk => body += chunk);
      res.on('end', () => resolve({ statusCode: res.statusCode, headers: res.headers, body }));
    });
    req.on('error', reject);
    if (bodyData) req.write(bodyData);
    req.end();
  });
}

async function testHealthEndpoint(port) {
  const res = await makeHttpRequest({
    hostname: 'localhost',
    port: port,
    path: '/health',
    method: 'GET'
  });
  assert.strictEqual(res.statusCode, 200);
  const json = JSON.parse(res.body);
  assert.strictEqual(json.status, 'healthy');
}

runTests().catch(err => {
  console.error('❌ Erro na execução dos testes:', err);
  process.exit(1);
});
