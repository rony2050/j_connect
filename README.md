# 🚀 Meu Tunnel — Sistema de Túnel Reverso em Node.js

Um sistema completo de túnel reverso (similar ao ngrok / localtunnel) construído com **Node.js**, **WebSocket** e **HTTP Proxy**, permitindo expor servidores locais para a internet através de URLs públicas e seguras com seu **domínio próprio**.

---

## 📋 Sumário
- [Arquitetura](#-arquitetura)
- [Funcionalidades](#-funcionalidades)
- [Estrutura de Arquivos](#-estrutura-de-arquivos)
- [Instalação e Dependências](#-instalação-e-dependências)
- [Configuração de Ambiente](#-configuração-de-ambiente)
- [Como Executar o Servidor](#-como-executar-o-servidor)
- [Como Usar o Cliente Local](#-como-usar-o-cliente-local)
- [Configuração de Domínio Próprio](#-configuração-de-domínio-próprio)
- [Deploy na Vercel & Observações sobre WebSockets](#-deploy-na-vercel--opções-de-hospedagem)
- [Testes Automatizados](#-testes-automatizados)
- [Endpoints da API](#-endpoints-da-api)
- [Segurança](#-segurança)

---

## 🏗 Arquitetura

```mermaid
sequenceDiagram
    autonumber
    actor Dev as Usuário Externo / Webhook
    participant Srv as Servidor Meu Tunnel (HTTP + WS)
    participant Cli as Cliente Local (Node.js)
    participant App as Sua Aplicação Local (ex: :3000)

    Cli->>Srv: Conexão WebSocket (/ws) + Registro de ID
    Srv-->>Cli: INIT_SUCCESS (URL: https://tunnel.meudominio.com/t/ABC123XYZ)
    
    Note over Dev,Srv: Requisição Externa
    Dev->>Srv: HTTP POST /t/ABC123XYZ/api/webhooks
    Srv->>Cli: WS Mensagem HTTP_REQUEST (headers + payload base64)
    Cli->>App: HTTP POST http://localhost:3000/api/webhooks
    App-->>Cli: HTTP 200 OK + JSON Response
    Cli-->>Srv: WS Mensagem HTTP_RESPONSE (status, headers, body)
    Srv-->>Dev: HTTP 200 OK + JSON Response
```

---

## ✨ Funcionalidades

- **Identificadores Únicos e Seguros**: IDs alfanuméricos gerados com `crypto` ou personalizados via flag `--id`.
- **Proxy HTTP Completo**: Suporte a todos os métodos (`GET`, `POST`, `PUT`, `DELETE`, `PATCH`, `OPTIONS`, `HEAD`).
- **Preservação de Dados**: Preserva headers, status codes e bodies de qualquer tipo (JSON, Multipart, Text, Imagens e Buffers binários).
- **Interface CLI Interativa**:
  - `info`: Exibe status, URLs, latência média e contadores.
  - `logs`: Mostra o histórico recente de requisições.
  - `clear`: Limpa a tela e redesenha o banner.
  - `quit`: Encerra a conexão graciosamente.
- **Resiliência e Reconexão**: Backoff exponencial automático com reconexão suave e mecanismo de heartbeat (Ping/Pong) a cada 30s.
- **Segurança Nativa**:
  - Rate limiting baseado em IP e sliding window.
  - Sanitização de headers perigosos (hop-by-hop).
  - Limite configurável de payload (padrão 10MB).
  - Suporte a Token secreto (`TUNNEL_AUTH_SECRET`) para criação restrita de túneis.
- **Observabilidade**: Endpoints dedicados `/health` e `/stats` com dashboard HTML integrado na raiz.

---

## 📁 Estrutura de Arquivos

```
meu-tunnel/
├── api/
│   ├── tunnel.js          # Handler WebSocket (gerenciamento de conexões & mensagens)
│   ├── forward.js         # Handler HTTP Proxy (roteamento de requisições externas)
│   ├── health.js          # Healthcheck do sistema
│   └── stats.js           # Métricas e estatísticas em tempo real
├── client/
│   ├── client.js          # Classe do cliente de túnel com WebSocket & proxy local
│   ├── cli.js             # CLI interativa para linha de comando
│   ├── config.js          # Configurações do cliente
│   └── logger.js          # Sistema de logging colorido com histórico
├── lib/
│   ├── tunnel-store.js    # Gerenciamento de estado em memória & fila de requisições
│   ├── security.js        # Rate limiting, sanitização de headers e blacklist
│   └── utils.js           # Geradores de ID, formatação de bytes e tempo
├── config/
│   └── tunnel.config.js   # Configurações globais do servidor
├── tests/
│   └── tunnel.test.js     # Suíte de testes automatizados completa
├── .env.example           # Modelo de variáveis de ambiente
├── package.json           # Dependências e scripts npm
├── vercel.json            # Configuração de rotas para Vercel
├── Dockerfile             # Container para hospedagem persistente
└── README.md              # Documentação completa
```

---

## 🚀 Instalação e Dependências

Clone ou acesse a pasta do projeto e instale as dependências:

```bash
npm install
```

---

## ⚙️ Configuração de Ambiente

Crie seu arquivo `.env` a partir do `.env.example`:

```bash
cp .env.example .env
```

Principais variáveis:
- `TUNNEL_DOMAIN`: Seu domínio público (ex: `tunnel.meudominio.com`).
- `PORT`: Porta do servidor (padrão: `3000`).
- `TUNNEL_PROTOCOL`: `https` (produção) ou `http` (desenvolvimento).
- `RATE_LIMIT`: Máximo de requisições por minuto por IP (padrão: `120`).
- `REQUEST_TIMEOUT`: Timeout em milissegundos para requisições repassadas (padrão: `30000`).
- `TUNNEL_AUTH_SECRET`: Chave secreta opcional para proteger a criação de túneis.

---

## 🖥 Como Executar o Servidor

### Modo Desenvolvimento / Local
```bash
npm run dev
# ou
node server.js
```

O servidor iniciará exibindo:
```
==================================================
🚀 MEU TUNNEL SERVER INICIADO
==================================================
📡 Porta:       3000
🌐 Domínio:     tunnel.meudominio.com
🔌 WebSocket:   ws://localhost:3000/ws
📊 Health:      http://localhost:3000/health
📈 Stats:       http://localhost:3000/stats
==================================================
```

---

## 🔐 Autenticação Estilo Ngrok

O **J-Connect** implementa duas camadas completas de autenticação, exatamente como no ngrok:

### 1. Authtoken do Cliente (Autenticação Cliente ➔ Servidor)

Você pode salvar seu token de autenticação permanentemente na sua máquina. O cliente o salvará em `~/.jconnect/config.json`:

```bash
# Salvar seu authtoken permanentemente (estilo ngrok v3)
node client/cli.js config add-authtoken SEU_TOKEN_SECRETO

# Ou usando a sintaxe clássica
node client/cli.js authtoken SEU_TOKEN_SECRETO

# Verificar as configurações ativas e o token salvo
node client/cli.js config check
```

Ao iniciar túneis, o token será carregado automaticamente:
```bash
node client/cli.js http 3000
```

Se desejar passar um token temporário por linha de comando sem salvá-lo:
```bash
node client/cli.js http 3000 --authtoken OUTRO_TOKEN
```

#### Configurando Tokens no Servidor (`.env`):
- **Token Único Mestre**:
  ```env
  TUNNEL_AUTH_SECRET=meu_segredo_super_forte
  ```
- **Múltiplos Usuários / Tokens**:
  ```env
  AUTH_TOKENS=rony:token_abc123,equipe_frontend:token_xyz789,ci_cd:token_ci999
  ```
- *Se nenhuma variável de token for configurada no servidor, o túnel funcionará em modo aberto/público.*

---

### 2. HTTP Basic Auth em Túneis Públicos (Proteção de Endpoints)

Assim como a flag `--basic-auth` do ngrok, você pode proteger o seu endpoint público com usuário e senha para que apenas pessoas autorizadas consigam acessar:

```bash
# Expor porta 3000 exigindo login HTTP Basic Auth
node client/cli.js http 3000 --basic-auth "admin:senhaSegura123"

# Ou usando a flag curta --auth
node client/cli.js 3000 --auth "admin:senhaSegura123"
```

Quando qualquer pessoa acessar a URL pública (ex: `https://tunnel.meudominio.com/t/meu-app/`):
1. **Navegadores**: O navegador abrirá o pop-up nativo solicitando usuário e senha.
2. **APIs e cURL**: Receberão status `401 Unauthorized` com o cabeçalho padrão `WWW-Authenticate: Basic realm="J-Connect Protected Tunnel"`.
3. Para autenticar via cURL:
   ```bash
   curl -u admin:senhaSegura123 https://tunnel.meudominio.com/t/meu-app/api/dados
   ```

---

### 3. Restrição por IP / Allowlist (Estilo `--cidr-allow`)

Restrinja o acesso ao túnel público apenas para determinados IPs:

```bash
node client/cli.js http 3000 --allow-ips "189.45.12.34,127.0.0.1"
```

---

## 💻 Como Usar o Cliente Local

```bash
# Expor porta 3000 local
node client/cli.js http 3000

# Expor com ID customizado e Basic Auth
node client/cli.js http 3000 --id meu-projeto --basic-auth "dev:senha123"

# Conectar a um servidor remoto de túnel
node client/cli.js http 8080 --server wss://tunnel.meudominio.com
```

### Interface CLI Interativa:

```text
🚀 J-Connect Tunnel — Sistema de Túnel Reverso
==================================================
🌐 Servidor:        wss://tunnel.meudominio.com
🔌 Porta Local:     3000
🔑 Authtoken:       Configurado (user***)
🔐 HTTP Basic Auth: Ativo (admin:***)
📡 Status:          Conectado

🎉 Túnel ativo com sucesso!
📍 URL: https://tunnel.meudominio.com/t/meu-app

📋 Comandos disponíveis:
  info   - Mostrar informações, métricas e segurança
  logs   - Ver histórico de requisições
  clear  - Limpar tela e banner
  quit   - Encerrar túnel
==================================================
```

---

## 🌐 Configuração de Domínio Próprio

Para utilizar `tunnel.meudominio.com`:

1. No seu gerenciador de DNS (ex: Cloudflare, GoDaddy, Hostinger, Registro.br):
   - Adicione um registro do tipo **CNAME** ou **A**:
     - **Tipo**: `CNAME`
     - **Nome/Host**: `tunnel` (ou `*.tunnel` para suporte a subdomínios)
     - **Destino/Valor**: `cname.vercel-dns.com` (se Vercel) ou o IP/domínio do seu servidor (Render, Railway, VPS).
2. Na Vercel ou painel de hospedagem, adicione o domínio `tunnel.meudominio.com`.
3. Certifique-se de que o certificado SSL (HTTPS) está ativo.

---

## ☁️ Deploy na Vercel & Opções de Hospedagem

### 📌 Sobre a Vercel e Conexões WebSocket
> [!IMPORTANT]
> A Vercel é otimizada para Serverless Functions sem estado (Stateless). Conexões WebSocket bidirecionais de longa duração que necessitam de um socket TCP aberto 24 horas por dia possuem limites de timeout de execução serverless na Vercel.
>
> Para a melhor experiência de túnel reverso com WebSocket contínuo 24/7 de baixa latência, o projeto inclui suporte nativo para:
> 1. **Vercel** (através do `vercel.json` e Serverless Node runtime para endpoints e proxy).
> 2. **Hospedagem Dedicada/Containerizada** (Render, Railway, Fly.io, VPS com Docker):
>    ```bash
>    docker build -t meu-tunnel .
>    docker run -p 3000:3000 -e TUNNEL_DOMAIN=tunnel.meudominio.com meu-tunnel
>    ```

---

## 🧪 Testes Automatizados

O projeto inclui uma suíte completa de testes de integração ponta a ponta:

```bash
npm test
```

Os testes cobrem:
- Inicialização de servidor HTTP e WebSocket com autenticação.
- Handshake com Authtoken e rejeição de tokens não autorizados (401).
- Proteção de endpoints públicos com HTTP Basic Auth (`WWW-Authenticate`).
- Roteamento e forward de requisições `GET` e `POST` com body JSON e headers personalizados.
- Retorno de métricas, segurança e healthcheck.
- Limpeza e desconexão graciosa.

---

## 📡 Endpoints da API

| Endpoint | Método | Descrição |
| :--- | :--- | :--- |
| `/` | `GET` | Dashboard web de status do servidor |
| `/health` | `GET` | Verificação de integridade do serviço |
| `/stats` | `GET` | Métricas operacionais e status de segurança em tempo real |
| `/ws` ou `/api/tunnel` | `GET (Upgrade)` | Ponto de conexão WebSocket para o cliente |
| `/t/:tunnelId/*` | `TODOS` | Proxy reverso que encaminha para o servidor local |

---

## 🔒 Segurança

1. **Authtokens Criptograficamente Seguros**: Validação com `crypto.timingSafeEqual` resistente a *timing attacks*.
2. **HTTP Basic Auth em Túneis**: Proteção por login e senha nos endpoints públicos.
3. **Restrição por IP**: Allowlist de IPs autorizados por túnel.
4. **Rate Limiting**: Bloqueio de abusos e ataques DoS por IP.
5. **Sanitização de Headers**: Remoção de cabeçalhos de conexão e controle direto para integridade HTTP.
6. **Payload Limit**: Bloqueio automático de requisições acima de 10MB para evitar estouro de memória.
7. **Backoff Exponencial**: Evita tempestades de reconexão sobre o servidor em caso de oscilação de rede.

