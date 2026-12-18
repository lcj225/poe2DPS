import { z } from "zod";
const id = z.string().min(1).max(300);
const positive = z.int().positive();
export const buildSchema = z.strictObject({
  character: z.object({
    name: z.string().max(100),
    level: positive.max(100),
    classId: positive.optional(),
    ascendancy: id.optional(),
  }),
  passiveNodeIds: z
    .array(positive)
    .max(500)
    .refine((a) => new Set(a).size === a.length),
  skillGroups: z
    .array(
      z.object({
        skillId: id,
        level: positive.max(40),
        quality: z.int().min(0).max(23).optional(),
        supports: z
          .array(id)
          .max(5)
          .refine((a) => new Set(a).size === a.length),
        minionCount: positive.max(100),
      }),
    )
    .max(20),
  equipment: z
    .array(z.object({ slot: id, itemText: z.string().trim().min(1).max(8192) }))
    .max(16)
    .refine((a) => new Set(a.map((i) => i.slot)).size === a.length),
});
export type Build = z.infer<typeof buildSchema>;
export const resultSchema = z
  .object({
    status: z.enum(["success", "unsupported", "error"]),
    totalDps: z.number().positive().nullable(),
    warnings: z.array(z.string()),
    stats: z.record(z.string(), z.number()).optional(),
    skills: z
      .array(
        z.object({
          name: id,
          skill: id,
          skillId: id,
          minion: id,
          contribution: z.number().positive(),
          spirit: z.number().nonnegative().optional(),
          components: z.array(
            z.object({ name: id, dps: z.number().positive() }),
          ),
          dps: z.number().positive(),
          count: positive,
        }),
      )
      .optional(),
  })
  .refine((r) =>
    r.status === "success"
      ? r.totalDps !== null &&
        !!r.skills?.length &&
        new Set(r.skills.map((s) => s.skillId)).size === r.skills.length &&
        r.skills.every(
          (s) =>
            Math.abs(
              s.contribution -
                s.dps * s.count -
                s.components.reduce((sum, c) => sum + c.dps, 0),
            ) <=
            s.contribution * 1e-8,
        ) &&
        Math.abs(
          r.skills.reduce((sum, s) => sum + s.contribution, 0) - r.totalDps,
        ) <=
          r.totalDps * 1e-8
      : r.totalDps === null && !r.skills?.length,
  );
export type CalculationResult = z.infer<typeof resultSchema>;
export const catalogSchema = z.object({
  classes: z.array(z.object({ id: positive, name: id })).nonempty(),
  gems: z
    .array(
      z.object({
        id,
        name: id,
        kind: z.enum(["skill", "support", "minion"]),
        max: positive,
      }),
    )
    .nonempty(),
  items: z.array(z.object({ id, name: id, type: id })).nonempty(),
  nodes: z.record(z.string(), z.string()),
  tree: id,
});
export type Catalog = z.infer<typeof catalogSchema>;
const frame = z
  .object({
    x: z.int().nonnegative(),
    y: z.int().nonnegative(),
    w: positive,
    h: positive,
  })
  .nullable();
export const passiveSchema = z
  .array(
    z.object({
      id: positive,
      name: z.string(),
      stats: z.array(z.string()),
      neighbors: z.array(positive),
      x: z.number(),
      y: z.number(),
      start: z.boolean(),
      mastery: z.boolean(),
      classes: z.array(z.int()),
      ascendancyId: z.string().nullable(),
      active: frame,
      inactive: frame,
    }),
  )
  .nonempty()
  .refine((nodes) => {
    const ids = new Set(nodes.map((n) => n.id));
    return (
      ids.size === nodes.length &&
      nodes.every((n) => n.neighbors.every((k) => ids.has(k)))
    );
  });
export type Passive = z.infer<typeof passiveSchema>[number];

export const characterSummary = z.object({
  name: z.string().min(1).max(100),
  class: id,
  level: positive.max(100),
  league: id.optional(),
});
const apiItem = z.looseObject({
  typeLine: z.string().max(500),
  properties: z.array(z.unknown()).default([]),
});
export const apiCharacter = characterSummary.extend({
  passives: z.object({
    hashes: z.array(positive).max(500),
    specialisations: z.record(z.string(), z.array(positive)).optional(),
    skill_overrides: z.unknown().optional(),
    mastery_effects: z.unknown().optional(),
    quest_stats: z.unknown().optional(),
  }),
  equipment: z
    .array(
      apiItem.extend({
        inventoryId: id,
        name: z.string().default(""),
        ilvl: z.int().nonnegative().default(0),
        frameType: z.int(),
      }),
    )
    .max(100),
  skills: z
    .array(apiItem.extend({ socketedItems: z.array(apiItem).optional() }))
    .max(100),
  jewels: z.array(z.unknown()).optional(),
});
export const importRequest = z.discriminatedUnion("source", [
  z.strictObject({
    source: z.literal("ggg"),
    name: characterSummary.shape.name,
  }),
  z.strictObject({
    source: z.literal("local"),
    text: z.string().trim().min(1).max(4_000_000),
  }),
]);
export const importResult = z.object({
  build: buildSchema,
  baseClass: id,
  ascendancy: id.optional(),
  league: id.optional(),
  warnings: z.array(z.string()),
  source: z.enum(["ggg", "json", "pob"]),
});
export type Imported = z.infer<typeof importResult>;
export const characterList = z.object({
  characters: z.array(characterSummary),
});

export const originalRequest = z.strictObject({
  enemyStates: z
    .array(z.enum(["Shocked", "Ignited", "ArmourBroken", "FireExposure"]))
    .max(4)
    .default([]),
  grenadeHits: z.int().min(1).max(3).default(1),
  spiritQuests: z.boolean().default(false),
  baseCosts: z
    .record(z.string().regex(/^[1-9]\d{0,2}$/), positive.max(999))
    .default({}),
  spectres: z.record(z.string().regex(/^[1-9]\d{0,2}$/), id).default({}),
  text: z.string().trim().min(1).max(4_000_000),
  counts: z.record(z.string().regex(/^[1-9]\d{0,2}$/), z.int().min(0).max(100)),
});
export const originalResult = z
  .object({
    className: id,
    ascendancy: id,
    level: positive,
    weaponSet: positive,
    ascendancyNodes: z.array(positive),
    spiritQuests: z.boolean(),
    persistentTypes: z.int().nonnegative().optional(),
    undeadTypes: z.int().nonnegative().optional(),
    magusSpells: z.array(z.string()).optional(),
    fireExposureBase: z.number().nonnegative().optional(),
    commandFix: z.boolean().optional(),
    rotationDps: z.number().positive().optional(),
    gas: z
      .object({
        created: z.int().positive(),
        hits: z.int().nonnegative(),
        dps: z.number().nonnegative(),
      })
      .refine((g) => g.hits <= g.created)
      .optional(),
    rotationFailed: z.boolean().optional(),
    spectres: z.array(z.object({ id, name: id, cost: z.number().positive() })),
    stats: z.record(z.string(), z.number()),
    totalDps: z.number().positive().nullable(),
    warnings: z.array(id),
    groups: z.array(
      z.object({
        index: positive,
        name: id,
        count: z.int().nonnegative(),
        spirit: z.number().nonnegative().optional(),
        skill: z.string().optional(),
        dps: z.number().positive().optional(),
        contribution: z.number().positive().optional(),
        extra: z.number().nonnegative(),
        unresolved: z.boolean(),
        rotation: z
          .array(
            z.object({
              name: id,
              time: z.number().positive(),
              cooldown: z.number().nonnegative(),
              damage: z.number().positive(),
              hits: z.int().positive().optional(),
              projectiles: z.number().optional(),
              uses: z.int().nonnegative(),
              dps: z.number().nonnegative(),
            }),
          )
          .optional(),
        limit: z.int().nonnegative().optional(),
        originalCount: z.int().nonnegative(),
        baseCost: positive.optional(),
        spectre: z.boolean().optional(),
        override: id.optional(),
        selected: z.string().optional(),
      }),
    ),
  })
  .refine((r) =>
    r.totalDps === null
      ? r.warnings.length > 0
      : !r.warnings.length &&
        r.stats.SpiritUnreserved >= 0 &&
        Math.abs(
          r.groups.reduce((sum, g) => sum + (g.contribution ?? 0), 0) -
            r.totalDps,
        ) <
          r.totalDps * 1e-8,
  );
export type OriginalResult = z.infer<typeof originalResult>;
