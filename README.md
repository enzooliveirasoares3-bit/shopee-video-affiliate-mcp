# Shopee Video Affiliate MCP — versão inicial

Este projeto é um servidor MCP remoto para organizar a produção de vídeos de afiliados.
Ele **não** acessa a conta Shopee, não busca catálogo automaticamente e não publica vídeos.
Essas funções dependem de APIs/permissões oficiais e serão integradas somente após validação.

## Ferramentas MCP incluídas

- `status`: verifica o servidor e lista integrações pendentes.
- `plan_daily_batch`: cria a grade diária (padrão 18 vídeos; 08h, 12h e 18h).
- `register_video`: registra vídeo, produto, legenda e hashtags; bloqueia produto repetido.
- `create_copy`: cria legenda, descrição e hashtags.
- `get_queue`: consulta a fila.
- `mark_published`: registra publicação após confirmação manual do usuário.

## Executar localmente

Requer Node.js 20 ou superior.

```bash
npm install
cp .env.example .env
npm start
```

O servidor inicia em `http://localhost:3000`; endpoint MCP: `POST /mcp`.

## Hospedar

Use um serviço que aceite Docker e ofereça armazenamento persistente para `/app/data`.
Configure `MCP_API_KEY` como segredo e mantenha o volume de dados persistente.
Não publique o endpoint sem autenticação em um serviço acessível publicamente.

## Conectar ao Claude

O Claude precisa aceitar conectores MCP remotos na modalidade de conta/plano utilizada.
Cadastre a URL pública HTTPS terminada em `/mcp`. Se o cliente exigir OAuth ou não aceitar
Bearer API key, será necessário adaptar a autenticação ao método aceito pelo Claude.
Não cole chaves secretas em conversas.

## Próximas integrações

1. Validar acesso oficial ao catálogo/API de afiliados Shopee Brasil.
2. Integrar um provedor de geração de vídeo com autorização para os ativos usados.
3. Verificar se a Shopee oferece API oficial para publicar Shopee Vídeo e marcar produto.
4. Só então habilitar publicação automática.

## Segurança e conformidade

- Não automatiza cliques no aplicativo nem contorna bloqueios.
- Não armazena senha Shopee.
- Não inventa links de afiliado, preços, descontos ou métricas.
- A marcação do produto e a publicação permanecem manuais até existir integração oficial autorizada.
