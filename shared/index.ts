import { z } from "zod";
const id = z.string().min(1).max(300);
const positive = z.int().positive();
export const buildSchema = z.strictObject({
  character: z.object({
    name: z.string().max(100),
    level: positive.max(100),
    classId: positive.optional(),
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
