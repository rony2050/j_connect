const http = require('http');
const assert = require('assert');
const TunnelClient = require('../client/client');
const TunnelWebSocketHandler = require('../api/tunnel');
const forwardHandler = require('../api/forward');
const healthHandler = require('../api/health');
const statsHandler = require('../api/stats');
const config = require('../config/tunnel.config');
const clientConfig = require('../client/config');

async function runTests() {
  console.log('🧪 Iniciando suíte de testes do Meu Tunnel com Autenticação...\n');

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
      if (req.url === '/api/secret') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ secretData: 'informacao-protegida' }));
      }
      res.writeHead(200, { 'Content-Type': 'text/plain' });
      res.end('OK Local');
    });
  });

  await new Promise(r => localTargetApp.listen(LOCAL_APP_PORT, r));
  console.log(`✓ Servidor local de teste ativo na porta ${LOCAL_APP_PORT}`);

  // Configura tokens no servidor para o teste
  config.authSecret = 'admin_secret_token_123';
  config.authTokens = [
    { user: 'rony', token: 'user_token_abc' },
    { user: 'equipe_dev', token: 'dev_token_xyz' }
  ];

  // 2. Inicia o Servidor Meu Tunnel na porta 3456
  const serverInstance = require('../server');
  // Se já estiver escutando ou precisar de escuta na porta de teste
  const tunnelServer = http.createServer(serverInstance.listeners('request')[0]);
  new TunnelWebSocketHandler(tunnelServer);
  await new Promise(r => tunnelServer.listen(TEST_PORT, r));
  console.log(`✓ Servidor Meu Tunnel ativo na porta ${TEST_PORT} com Autenticação e Login Web Ativos`);

  // 3. Testa Login Web do Servidor
  // 3.1. Acesso à raiz sem login deve redirecionar (302) para /login
  const unauthHomeRes = await makeHttpRequest({
    hostname: 'localhost',
    port: TEST_PORT,
    path: '/',
    method: 'GET'
  });
  assert.strictEqual(unauthHomeRes.statusCode, 302);
  assert.strictEqual(unauthHomeRes.headers['location'], '/login');
  console.log('✓ Redirecionamento de dashboard não autenticado para /login validado');

  // 3.2. Tela de login GET /login
  const loginPageRes = await makeHttpRequest({
    hostname: 'localhost',
    port: TEST_PORT,
    path: '/login',
    method: 'GET'
  });
  assert.strictEqual(loginPageRes.statusCode, 200);
  assert(loginPageRes.body.includes('J-Connect Server'));
  console.log('✓ Renderização da página de login (/login) validada');

  // 3.3. Tentativa de login com senha incorreta
  const badLoginRes = await makeHttpRequest({
    hostname: 'localhost',
    port: TEST_PORT,
    path: '/api/login',
    method: 'POST',
    headers: { 'Content-Type': 'application/json' }
  }, JSON.stringify({ username: 'admin', password: 'senha_errada_123' }));
  assert.strictEqual(badLoginRes.statusCode, 401);
  console.log('✓ Bloqueio de senha incorreta no login web validado');

  // 3.4. Login com credenciais corretas
  const goodLoginRes = await makeHttpRequest({
    hostname: 'localhost',
    port: TEST_PORT,
    path: '/api/login',
    method: 'POST',
    headers: { 'Content-Type': 'application/json' }
  }, JSON.stringify({ username: config.adminUser, password: config.adminPassword }));
  assert.strictEqual(goodLoginRes.statusCode, 200);
  const sessionCookieHeader = goodLoginRes.headers['set-cookie'] ? goodLoginRes.headers['set-cookie'][0] : '';
  assert(sessionCookieHeader.includes('jconnect_session='), 'Deve retornar cookie de sessão assinado');
  const sessionCookie = sessionCookieHeader.split(';')[0];
  console.log('✓ Login de administrador e emissão de cookie de sessão validados');

  // 3.5. Acesso ao Dashboard com cookie de sessão
  const authHomeRes = await makeHttpRequest({
    hostname: 'localhost',
    port: TEST_PORT,
    path: '/',
    method: 'GET',
    headers: { 'Cookie': sessionCookie }
  });
  assert.strictEqual(authHomeRes.statusCode, 200);
  assert(authHomeRes.body.includes('J-Connect Server'));
  console.log('✓ Acesso ao Dashboard Administrativo autenticado validado');

  // 3.6. Testa Gestão de Tokens via /api/tokens
  const tokensListRes = await makeHttpRequest({
    hostname: 'localhost',
    port: TEST_PORT,
    path: '/api/tokens',
    method: 'GET',
    headers: { 'Cookie': sessionCookie }
  });
  assert.strictEqual(tokensListRes.statusCode, 200);
  const initialTokens = JSON.parse(tokensListRes.body);
  assert(Array.isArray(initialTokens.tokens));
  console.log('✓ Listagem de authtokens via API validada');

  // 3.7. Criação de novo token via API
  const createTokenRes = await makeHttpRequest({
    hostname: 'localhost',
    port: TEST_PORT,
    path: '/api/tokens',
    method: 'POST',
    headers: {
      'Cookie': sessionCookie,
      'Content-Type': 'application/json'
    }
  }, JSON.stringify({ user: 'dev_test_user' }));
  assert.strictEqual(createTokenRes.statusCode, 201);
  const createdJson = JSON.parse(createTokenRes.body);
  assert(createdJson.token.token.startsWith('jc_sec_'));
  assert.strictEqual(createdJson.token.user, 'dev_test_user');
  console.log('✓ Criação de novo authtoken via API validada');

  // 3.8. Revogação do token recém-criado
  const deleteTokenRes = await makeHttpRequest({
    hostname: 'localhost',
    port: TEST_PORT,
    path: `/api/tokens?id=${createdJson.token.id}`,
    method: 'DELETE',
    headers: {
      'Cookie': sessionCookie
    }
  });
  assert.strictEqual(deleteTokenRes.statusCode, 200);
  console.log('✓ Revogação de authtoken via API validada');

  // 3.9. Testa Consulta de Configurações via /api/settings
  const getSettingsRes = await makeHttpRequest({
    hostname: 'localhost',
    port: TEST_PORT,
    path: '/api/settings',
    method: 'GET',
    headers: { 'Cookie': sessionCookie }
  });
  assert.strictEqual(getSettingsRes.statusCode, 200);
  const settingsJson = JSON.parse(getSettingsRes.body);
  assert.strictEqual(settingsJson.settings.domain, config.domain);
  console.log('✓ Leitura de configurações do servidor via API validada');

  // 3.10. Testa Alteração Dinâmica de Configurações via /api/settings
  const updateSettingsRes = await makeHttpRequest({
    hostname: 'localhost',
    port: TEST_PORT,
    path: '/api/settings',
    method: 'POST',
    headers: {
      'Cookie': sessionCookie,
      'Content-Type': 'application/json'
    }
  }, JSON.stringify({
    domain: 'xingunacop30.com.br',
    rateLimit: 150
  }));
  assert.strictEqual(updateSettingsRes.statusCode, 200);
  const updatedSettings = JSON.parse(updateSettingsRes.body);
  assert.strictEqual(updatedSettings.settings.domain, 'xingunacop30.com.br');
  assert.strictEqual(updatedSettings.settings.rateLimit, 150);
  console.log('✓ Alteração dinâmica de domínio e configurações do servidor validada');


  // 3. Testa Healthcheck
  await testHealthEndpoint(TEST_PORT);
  console.log('✓ Endpoint /health validado com sucesso');

  // 4. Testa persistência de Authtoken no perfil do cliente
  clientConfig.saveUserConfig({ authtoken: 'user_token_abc' });
  const loadedCfg = clientConfig.loadUserConfig();
  assert.strictEqual(loadedCfg.authtoken, 'user_token_abc', 'O authtoken deve ser salvo e lido corretamente');
  console.log('✓ Persistência de configuração ~/.jconnect validada');

  // 5. Conecta Cliente sem Authtoken -> Deve falhar (401)
  const unauthorizedClient = new TunnelClient({
    serverUrl: `ws://localhost:${TEST_PORT}`,
    localPort: LOCAL_APP_PORT,
    customTunnelId: 'unauthorized-tunnel',
    authToken: 'token_invalido_qualquer'
  });
  unauthorizedClient.connect();
  await new Promise(r => setTimeout(r, 400));
  assert.strictEqual(unauthorizedClient.tunnelInfo, null, 'Cliente não autorizado não deve obter INIT_SUCCESS');
  unauthorizedClient.close();
  console.log('✓ Bloqueio de cliente com Authtoken inválido (401) validado');

  // 6. Conecta Cliente Válido com Basic Auth no Túnel
  const authClient = new TunnelClient({
    serverUrl: `ws://localhost:${TEST_PORT}`,
    localPort: LOCAL_APP_PORT,
    customTunnelId: 'test-tunnel-123',
    authToken: 'user_token_abc',
    basicAuth: 'admin:senhaSecreta123'
  });
  authClient.connect();

  // Aguarda handshake do túnel
  await new Promise(r => setTimeout(r, 600));
  assert.strictEqual(authClient.tunnelInfo.tunnelId, 'test-tunnel-123', 'ID do túnel deve ser test-tunnel-123');
  assert.strictEqual(authClient.tunnelInfo.user, 'rony', 'Usuário autenticado deve ser rony');
  assert.strictEqual(authClient.tunnelInfo.security.hasBasicAuth, true, 'Basic Auth deve estar registrado como ativo');
  console.log('✓ Conexão WebSocket com Authtoken e registro de Basic Auth concluídos');

  // 7. Testa Proxy HTTP GET sem credenciais Basic Auth -> Deve retornar 401 Unauthorized
  const unauthGetResponse = await makeHttpRequest({
    hostname: 'localhost',
    port: TEST_PORT,
    path: '/api/secret',
    method: 'GET',
    headers: {
      'Host': 'test-tunnel-123.localhost'
    }
  });
  assert.strictEqual(unauthGetResponse.statusCode, 401, 'Requisição sem Basic Auth deve retornar 401');
  assert.strictEqual(unauthGetResponse.headers['www-authenticate'], 'Basic realm="J-Connect Protected Tunnel"');
  console.log('✓ Proteção de túnel: 401 Unauthorized e header WWW-Authenticate validados');

  // 8. Testa Proxy HTTP GET com credenciais Basic Auth incorretas -> Deve retornar 401
  const wrongAuthResponse = await makeHttpRequest({
    hostname: 'localhost',
    port: TEST_PORT,
    path: '/api/secret',
    method: 'GET',
    headers: {
      'Host': 'test-tunnel-123.localhost',
      'Authorization': 'Basic ' + Buffer.from('admin:senhaErrada').toString('base64')
    }
  });
  assert.strictEqual(wrongAuthResponse.statusCode, 401, 'Credencial errada deve retornar 401');
  console.log('✓ Proteção de túnel: Rejeição de senha inválida validada');

  // 9. Testa Proxy HTTP GET com credenciais Basic Auth CORRETAS no subdomínio -> Deve retornar 200 OK
  const validAuthHeader = 'Basic ' + Buffer.from('admin:senhaSecreta123').toString('base64');
  const getResponse = await makeHttpRequest({
    hostname: 'localhost',
    port: TEST_PORT,
    path: '/api/secret',
    method: 'GET',
    headers: {
      'Host': 'test-tunnel-123.localhost',
      'Authorization': validAuthHeader
    }
  });
  assert.strictEqual(getResponse.statusCode, 200);
  const getJson = JSON.parse(getResponse.body);
  assert.strictEqual(getJson.secretData, 'informacao-protegida');
  console.log('✓ Proxy HTTP GET por subdomínio com Basic Auth válida funcionando perfeitamente');

  // 10. Testa Proxy HTTP POST com Body através do subdomínio autenticado
  const postPayload = JSON.stringify({ name: 'Maria Silva', role: 'Developer' });
  const postResponse = await makeHttpRequest({
    hostname: 'localhost',
    port: TEST_PORT,
    path: '/api/user',
    method: 'POST',
    headers: {
      'Host': 'test-tunnel-123.localhost',
      'Authorization': validAuthHeader,
      'Content-Type': 'application/json',
      'Content-Length': Buffer.byteLength(postPayload)
    }
  }, postPayload);

  assert.strictEqual(postResponse.statusCode, 201);
  const postJson = JSON.parse(postResponse.body);
  assert.strictEqual(postJson.success, true);
  assert.strictEqual(postJson.received.name, 'Maria Silva');
  console.log('✓ Proxy HTTP POST forward por subdomínio com headers e body funcionando perfeitamente');

  // 11. Testa Endpoint /stats
  const statsRes = await makeHttpRequest({
    hostname: 'localhost',
    port: TEST_PORT,
    path: '/stats',
    method: 'GET'
  });
  assert.strictEqual(statsRes.statusCode, 200);
  const statsJson = JSON.parse(statsRes.body);
  assert.strictEqual(statsJson.activeTunnelsCount, 1);
  assert.strictEqual(statsJson.activeTunnels[0].user, 'rony');
  assert.strictEqual(statsJson.activeTunnels[0].hasBasicAuth, true);
  console.log('✓ Métricas e /stats validadas com detalhes de usuário e segurança');

  // 12. Limpeza e encerramento
  authClient.close();
  await new Promise(r => tunnelServer.close(r));
  await new Promise(r => localTargetApp.close(r));

  console.log('\n🎉 TODOS OS TESTES DE AUTENTICAÇÃO PASSARAM COM SUCESSO!\n');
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

