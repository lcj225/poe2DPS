import { registerCharacters } from "./characters.js";
import Fastify from "fastify";
import { buildSchema } from "@poe2dps/shared";
import { registerData, repository } from "./passives.js";
import { calculate } from "./engine.js";
export async function createApp(
  config?: Parameters<typeof registerCharacters>[2],
) {
  const app = Fastify({ bodyLimit: 200000 });
  const repo = await repository();
  registerData(app, repo);
  registerCharacters(app, repo, config);
  app.get("/api/v1/health", async () => ({
    status: "ok",
    tree: repo.catalog?.tree ?? null,
    passives: repo.byId.size,
  }));
  let running = 0;
  app.post("/api/v1/calculations", async (req, reply) => {
    const parsed = buildSchema.safeParse(req.body);
    if (!parsed.success)
      return reply.code(400).send({ error: "INVALID_BUILD" });
    const b = parsed.data;
    if (!repo.catalog)
      return reply.code(503).send({ error: "DATA_UNAVAILABLE" });
    for (const id of b.passiveNodeIds) {
      const n = repo.byId.get(id);
      if (
        !n ||
        n.start ||
        n.mastery ||
        (n.ascendancyId && !b.character.ascendancy) ||
        !n.name ||
        repo.catalog.nodes[id] !== n.name
      )
        return { status: "unsupported", totalDps: null, warnings: ["PASSIVE"] };
    }
    if (running >= 2) return reply.code(429).send({ error: "BUSY" });
    running++;
    try {
      return await calculate(b);
    } catch {
      return reply
        .code(502)
        .send({ status: "error", totalDps: null, warnings: ["ENGINE"] });
    } finally {
      running--;
    }
  });
  return app;
}
