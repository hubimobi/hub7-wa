# HUB7 — API oficial do WhatsApp (Meta Cloud API)

Conector que deixa o HUB7 mandar e receber mensagens pelo número **oficial** de um cliente, sem
WhatsApp Web e sem QR Code. Base: [whatsapp-api-js](https://github.com/Secreto31126/whatsapp-api-js)
6.4.1 (MIT, sem dependências, versão fixada).

Fica **desligado** até `CLOUD_API_ENABLED=true`. Sem isso o HUB7 funciona exatamente como antes.

## O que faz

| Rota (com a chave de API do HUB7)       | Para quê                                                            |
| --------------------------------------- | ------------------------------------------------------------------- |
| `GET /api/cloud-api/status`             | Mostra qual número está ligado (sem mostrar segredos)               |
| `POST /api/cloud-api/messages/template` | Manda um modelo aprovado. É o único jeito de **puxar** conversa     |
| `POST /api/cloud-api/messages/text`     | Manda texto livre, só dentro das 24 h depois que o contato escreveu |
| `GET /api/cloud-api/templates`          | Lista os modelos da conta e o status de cada um                     |
| `GET /api/cloud-api/inbox?limit=50`     | Últimas mensagens e confirmações de entrega recebidas               |

A Meta chama `GET/POST /api/cloud-api/webhook` (rota pública). O GET só responde com o token de
verificação certo; o POST só aceita entrega assinada com o segredo do app (X-Hub-Signature-256).
Se `CLOUD_API_FORWARD_URL` estiver preenchido, cada mensagem recebida também é enviada em JSON para
esse endereço (por exemplo, um fluxo do n8n).

## Onde fica tudo: no portfólio do **cliente**

O app, o token e o número ficam no portfólio do próprio cliente. Pela documentação
da Meta, um app do próprio portfólio não precisa de Tech Provider nem de análise do app.

1. **App**: developers.facebook.com > Criar app > tipo Empresa > escolher o portfólio do cliente >
   adicionar o produto WhatsApp.
2. **Número**: no app, WhatsApp > Configuração da API > escolher a conta de WhatsApp do cliente e o
   número. Copiar o **ID do número de telefone** e o **ID da conta do WhatsApp Business**.
3. **Token permanente**: business.facebook.com > Configurações > Usuários do sistema > criar um
   usuário do sistema (Admin) > Atribuir ativos: o app e a conta de WhatsApp > Gerar token com
   `whatsapp_business_messaging` e `whatsapp_business_management`, sem expiração.
4. **Segredo do app**: no app, Configurações do app > Básico > Chave secreta do app.
5. **Forma de pagamento** na conta de WhatsApp do cliente: a Meta cobra por modelo enviado. Essa
   cobrança é da Meta para o cliente, não do HUB7.
6. **Webhook**: no app, WhatsApp > Configuração > Webhook. URL:
   `https://<domínio do HUB7>/api/cloud-api/webhook`, token de verificação = o mesmo de
   `CLOUD_API_WEBHOOK_VERIFY_TOKEN`. Assinar o campo `messages`.

## Ligar no servidor

No `.env` (ou no compose) do HUB7:

```
CLOUD_API_ENABLED=true
CLOUD_API_TOKEN=...
CLOUD_API_PHONE_NUMBER_ID=...
CLOUD_API_WABA_ID=...
CLOUD_API_APP_SECRET=...
CLOUD_API_WEBHOOK_VERIFY_TOKEN=uma-frase-qualquer
# opcional
CLOUD_API_FORWARD_URL=https://n8n.seudominio/webhook/whatsapp-oficial
```

Se faltar um valor obrigatório, o HUB7 não sobe e o log diz qual falta.

## Primeiro teste

```
curl -X POST https://<domínio do HUB7>/api/cloud-api/messages/template \
  -H "X-API-Key: <chave do HUB7>" -H "Content-Type: application/json" \
  -d '{"to":"5511900000001","name":"hello_world","language":"en_US"}'
```

Depois, responda pelo WhatsApp e veja a resposta em `GET /api/cloud-api/inbox`.

## Testes

- `npx jest cloud-api` — validação da configuração.
- `npm run build && node --test test/cloud-api-simulation.spec.mjs` — sobe o HUB7 inteiro com o
  conector ligado e a Meta simulada (`scripts/cloud-api-fake-meta.cjs`). Cobre envio de texto,
  modelo com variáveis, recusa da Meta, lista de modelos, verificação do webhook, entrega sem
  assinatura recusada, mensagem e status recebidos e repassados. Nenhuma chamada sai para a Meta.

## Limites desta versão

- Um número oficial por instalação do HUB7 (um cliente por vez). Vários clientes ao mesmo tempo
  pedem guardar as credenciais no banco por cliente: próxima etapa.
- Texto e modelos com variáveis no corpo. Mídia, botões e listas ainda não têm rota própria.
- A caixa de entrada fica na memória (some se o HUB7 reiniciar). Para guardar, use
  `CLOUD_API_FORWARD_URL`.
