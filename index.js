import express from "express";
import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { isInitializeRequest } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, "..", "data");
const DB_FILE = path.join(DATA_DIR, "queue.json");
const PORT = Number(process.env.PORT || 3000);
const API_KEY = process.env.MCP_API_KEY || "";

await fs.mkdir(DATA_DIR, { recursive: true });

async function loadDb() {
  try {
    return JSON.parse(await fs.readFile(DB_FILE, "utf8"));
  } catch {
    return { videos: [], createdAt: new Date().toISOString() };
  }
}
async function saveDb(db) {
  await fs.writeFile(DB_FILE, JSON.stringify(db, null, 2), "utf8");
}
function result(data) {
  return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
}
function makeServer() {
  const server = new McpServer({ name: "shopee-video-affiliate", version: "0.1.0" });

  server.tool(
    "status",
    "Verifica o estado do conector MCP e explica quais integrações ainda não estão configuradas.",
    {},
    async () => result({
      status: "online",
      connector: "Shopee Video Affiliate MCP",
      features: ["fila diária", "controle de repetição", "legendas", "descrições", "hashtags"],
      notConfigured: [
        "busca automática no catálogo de afiliados Shopee",
        "geração automática de arquivos de vídeo",
        "publicação e marcação oficial de produtos na Shopee"
      ],
      note: "Não simula publicação. A publicação só será habilitada com integração oficialmente autorizada."
    })
  );

  server.tool(
    "plan_daily_batch",
    "Cria uma programação diária. Padrão: 18 vídeos, 6 às 08h, 6 às 12h e 6 às 18h. Não publica nada.",
    {
      date: z.string().describe("Data no formato AAAA-MM-DD"),
      total: z.number().int().min(1).max(60).default(18),
      times: z.array(z.string()).default(["08:00", "12:00", "18:00"]),
      perTime: z.number().int().min(1).max(20).default(6)
    },
    async ({ date, total, times, perTime }) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        return result({ error: "Use a data no formato AAAA-MM-DD." });
      }
      const db = await loadDb();
      const existing = db.videos.filter(v => v.date === date);
      const slots = [];
      for (const time of times) {
        for (let i = 0; i < perTime; i++) {
          if (slots.length >= total) break;
          slots.push({ date, time, slot: i + 1 });
        }
      }
      const added = [];
      for (const slot of slots) {
        const already = existing.some(v => v.time === slot.time && v.slot === slot.slot);
        if (!already) {
          const item = {
            id: randomUUID(),
            ...slot,
            productName: null,
            productUrl: null,
            videoPath: null,
            caption: null,
            description: null,
            hashtags: [],
            status: "aguardando_produto",
            createdAt: new Date().toISOString()
          };
          db.videos.push(item);
          added.push(item);
        }
      }
      await saveDb(db);
      return result({ date, requested: total, created: added.length, schedule: times, perTime, items: added });
    }
  );

  server.tool(
    "register_video",
    "Registra um vídeo preparado e associa-o a um produto específico. Bloqueia repetição do mesmo produto no histórico salvo.",
    {
      date: z.string(),
      time: z.string(),
      slot: z.number().int().min(1),
      productName: z.string().min(2),
      productUrl: z.string().url().optional(),
      videoPath: z.string().optional(),
      caption: z.string().min(2),
      description: z.string().optional(),
      hashtags: z.array(z.string()).default([])
    },
    async (input) => {
      const db = await loadDb();
      const duplicate = db.videos.find(v =>
        v.productName?.trim().toLowerCase() === input.productName.trim().toLowerCase()
      );
      if (duplicate) {
        return result({ error: "Produto já registrado; escolha outro para evitar repetição.", previous: duplicate });
      }
      let item = db.videos.find(v => v.date === input.date && v.time === input.time && v.slot === input.slot);
      if (!item) {
        item = { id: randomUUID(), date: input.date, time: input.time, slot: input.slot };
        db.videos.push(item);
      }
      Object.assign(item, input, { status: "pronto_para_revisao", updatedAt: new Date().toISOString() });
      await saveDb(db);
      return result({ saved: true, item, publication: "Pendente de publicação manual/oficial autorizada." });
    }
  );

  server.tool(
    "create_copy",
    "Cria uma legenda, descrição e hashtags em português brasileiro para um produto. Não inventa preço, desconto ou avaliações.",
    {
      productName: z.string(),
      benefits: z.array(z.string()).default([]),
      audience: z.string().optional(),
      tone: z.enum(["curioso", "direto", "amigavel", "demonstrativo"]).default("curioso")
    },
    async ({ productName, benefits, audience, tone }) => {
      const hooks = {
        curioso: `Olha só esse produto: ${productName}!`,
        direto: `Conheça ${productName}.`,
        amigavel: `Uma dica que pode facilitar sua rotina: ${productName}.`,
        demonstrativo: `Veja como ${productName} pode ser útil no dia a dia.`
      };
      const benefitText = benefits.length ? ` Destaques: ${benefits.join("; ")}.` : "";
      const caption = `${hooks[tone]}${benefitText} Confira os detalhes e veja se combina com você.`;
      const tags = ["#Shopee", "#Achadinhos", "#ShopeeAfiliados", "#Ofertas"];
      const safeNameTag = "#" + productName.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9]/g, "");
      if (safeNameTag.length > 1) tags.push(safeNameTag);
      return result({
        productName, audience: audience || "público geral",
        caption,
        description: `${productName}. Confira as características, avaliações e condições atuais na página do produto.`,
        hashtags: [...new Set(tags)],
        reminder: "Confirme todos os benefícios na página oficial do produto antes de publicar."
      });
    }
  );

  server.tool(
    "get_queue",
    "Mostra a fila de vídeos por data e status.",
    {
      date: z.string().optional(),
      status: z.string().optional()
    },
    async ({ date, status }) => {
      const db = await loadDb();
      let items = db.videos;
      if (date) items = items.filter(v => v.date === date);
      if (status) items = items.filter(v => v.status === status);
      items.sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));
      return result({ count: items.length, items });
    }
  );

  server.tool(
    "mark_published",
    "Marca um vídeo como publicado somente depois que o usuário confirmar que publicou na Shopee.",
    {
      id: z.string(),
      confirmation: z.literal("EU_CONFIRMO_QUE_PUBLIQUEI")
    },
    async ({ id }) => {
      const db = await loadDb();
      const item = db.videos.find(v => v.id === id);
      if (!item) return result({ error: "Vídeo não encontrado." });
      item.status = "publicado_confirmado_pelo_usuario";
      item.publishedAt = new Date().toISOString();
      await saveDb(db);
      return result({ updated: true, item });
    }
  );

  return server;
}

const app = express();
app.use(express.json({ limit: "2mb" }));

app.get("/", (_req, res) => res.json({
  name: "Shopee Video Affiliate MCP",
  status: "online",
  mcp: "/mcp",
  note: "MCP de organização. Não acessa nem publica na Shopee sem integração autorizada."
}));

app.post("/mcp", async (req, res) => {
  if (API_KEY && req.headers.authorization !== `Bearer ${API_KEY}`) {
    return res.status(401).json({ error: "Unauthorized" });
  }
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined
  });
  const server = makeServer();
  res.on("close", () => {
    transport.close();
    server.close();
  });
  try {
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (err) {
    console.error("MCP request error:", err);
    if (!res.headersSent) res.status(500).json({ error: "MCP request failed" });
  }
});

app.get("/mcp", async (_req, res) => {
  res.status(405).json({ error: "Use POST for stateless Streamable HTTP MCP." });
});
app.delete("/mcp", async (_req, res) => res.status(405).end());

app.listen(PORT, "0.0.0.0", () => {
  console.log(`Shopee Video Affiliate MCP listening on port ${PORT}`);
});
