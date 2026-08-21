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

## 💻 Como Usar o Cliente Local

Inicie o cliente apontando para a porta da sua aplicação local (ex: porta `3000` ou `8080`):

```bash
# Expor a porta 3000 local
node client/cli.js --port 3000

# Conectar a um servidor remoto de túnel
node client/cli.js --port 3000 --server wss://tunnel.meudominio.com

# Definir um ID fixo e personalizado
node client/cli.js --port 3000 --server wss://tunnel.meudominio.com --id meu-projeto
```

### Interface CLI Interativa:

```text
🚀 Meu Tunnel - Sistema de Túnel Reverso
==================================================
🌐 Servidor:     ws://localhost:3000
🔌 Porta Local:  3000
📡 Status:       Conectado

🎉 Túnel criado com sucesso!
📍 URL: http://localhost:3000/t/test1234

📋 Comandos disponíveis:
  info   - Mostrar informações e métricas
  logs   - Ver histórico de requisições
  clear  - Limpar tela e banner
  quit   - Encerrar túnel
==================================================

meu-tunnel> info

--- Informações do Túnel ---
📡 Status:           Conectado
🔌 Destino Local:    http://127.0.0.1:3000
🔑 ID do Túnel:      test1234
📍 URL Pública:      http://localhost:3000/t/test1234
⏱️  Tempo Ativo:      45s
📊 Requisições:      12 (Sucesso: 12, Falhas: 0)
⚡ Latência Média:   18ms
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
- Inicialização de servidor HTTP e WebSocket.
- Handshake e registro de túnel.
- Roteamento e forward de requisições `GET` e `POST` com body JSON e headers personalizados.
- Retorno de métricas e healthcheck.
- Limpeza e desconexão graciosa.

---

## 📡 Endpoints da API

| Endpoint | Método | Descrição |
| :--- | :--- | :--- |
| `/` | `GET` | Dashboard web de status do servidor |
| `/health` | `GET` | Verificação de integridade do serviço |
| `/stats` | `GET` | Métricas operacionais em tempo real |
| `/ws` ou `/api/tunnel` | `GET (Upgrade)` | Ponto de conexão WebSocket para o cliente |
| `/t/:tunnelId/*` | `TODOS` | Proxy reverso que encaminha para o servidor local |

---

## 🔒 Segurança

1. **Rate Limiting**: Bloqueio de abusos e ataques DoS por IP.
2. **Sanitização de Headers**: Remoção de cabeçalhos de conexão e controle direto para integridade HTTP.
3. **Payload Limit**: Bloqueio automático de requisições acima de 10MB para evitar estouro de memória.
4. **Token de Autenticação**: Opcionalmente exija `--token` para clientes que queiram abrir túneis.
5. **Backoff Exponencial**: Evita tempestades de reconexão sobre o servidor em caso de oscilação de rede.
