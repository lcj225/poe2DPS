import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import type { FastifyInstance } from "fastify";
import {
  catalogSchema,
  passiveSchema,
  type Passive,
  type Catalog,
} from "@poe2dps/shared";
const dir = resolve(import.meta.dirname, "../../data/local");
export interface GameDataRepository {
  catalog?: Catalog;
  passives?: Passive[];
  byId: Map<number, Passive>;
}
async function load<T>(file: string, schema: { parse: (v: unknown) => T }) {
  try {
    return schema.parse(JSON.parse(await readFile(resolve(dir, file), "utf8")));
  } catch (e) {
    console.error(
      file,
      (e as NodeJS.ErrnoException).code === "ENOENT" ? "missing" : "invalid",
    );
  }
}
export async function repository(): Promise<GameDataRepository> {
  const catalog = await load("catalog.json", catalogSchema);
  const passives = await load("passives.json", passiveSchema);
  return { catalog, passives, byId: new Map(passives?.map((n) => [n.id, n])) };
}
export function registerData(app: FastifyInstance, repo: GameDataRepository) {
  const c = repo.catalog;
  for (const [path, data] of Object.entries({
    passives: repo.passives,
    classes: c?.classes,
    gems: c?.gems,
    items: c?.items,
    minions: c?.gems.filter((g) => g.kind === "minion"),
  })) {
    app.get(
      "/api/v1/game-data/" + path,
      async (_, reply) =>
        data ?? reply.code(503).send({ error: "DATA_UNAVAILABLE" }),
    );
  }
  app.get<{ Params: { file: string } }>(
    "/api/v1/game-data/assets/:file",
    async (req, reply) => {
      if (
        ![
          "skills.webp",
          "skills-disabled.webp",
          "mastery-effect-active.webp",
          "mastery-effect-disabled.webp",
        ].includes(req.params.file)
      )
        return reply.code(404).send();
      try {
        return reply
          .type("image/webp")
          .send(await readFile(resolve(dir, req.params.file)));
      } catch {
        return reply.code(404).send();
      }
    },
  );
}
