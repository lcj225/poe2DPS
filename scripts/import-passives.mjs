import { readFile, mkdir, writeFile, copyFile } from "node:fs/promises";
import { resolve, join } from "node:path";
const source = process.argv[2];
if (!source)
  throw Error(
    "Usage: node scripts/import-passives.mjs <extracted GGG directory>",
  );
const root = resolve(import.meta.dirname, ".."),
  out = join(root, "data", "local");
const raw = JSON.parse(await readFile(join(source, "data.json"), "utf8"));
const active = JSON.parse(
  await readFile(join(source, "assets", "skills.json"), "utf8"),
).frames;
const inactive = JSON.parse(
  await readFile(join(source, "assets", "skills-disabled.json"), "utf8"),
).frames;
const ma = JSON.parse(
  await readFile(join(source, "assets", "mastery-effect-active.json"), "utf8"),
).frames;
const mi = JSON.parse(
  await readFile(
    join(source, "assets", "mastery-effect-disabled.json"),
    "utf8",
  ),
).frames;
function frame(atlas, icon) {
  return (
    Object.entries(atlas).find(([key]) => key.endsWith(":" + icon))?.[1]
      ?.frame ?? null
  );
}
const nodes = Object.entries(raw.nodes)
  .filter(
    ([id, n]) =>
      /^\d+$/.test(id) && Number.isFinite(n.x) && Number.isFinite(n.y),
  )
  .map(([id, n]) => ({
    id: Number(id),
    name: n.name || "",
    x: n.x,
    y: n.y,
    stats: n.stats || [],
    neighbors: [
      ...new Set(
        [...(n.in || []), ...(n.out || [])]
          .filter((x) => /^\d+$/.test(x))
          .map(Number),
      ),
    ],
    ascendancyId: n.ascendancyId ?? null,
    start: !!(n.isAscendancyStart || n.classStartIndex !== undefined),
    classes: n.classStartIndex ?? [],
    mastery: !!n.isMastery,
    active: n.isMastery
      ? frame(ma, n.activeEffectImage)
      : frame(active, n.icon),
    inactive: n.isMastery
      ? frame(mi, n.activeEffectImage)
      : frame(inactive, n.icon),
  }));
const ids = new Set(nodes.map((n) => n.id));
for (const n of nodes) n.neighbors = n.neighbors.filter((id) => ids.has(id));
await mkdir(out, { recursive: true });
await writeFile(join(out, "passives.json"), JSON.stringify(nodes));
for (const f of [
  "skills.webp",
  "skills-disabled.webp",
  "mastery-effect-active.webp",
  "mastery-effect-disabled.webp",
])
  await copyFile(join(source, "assets", f), join(out, f));
console.log({
  nodes: nodes.length,
  missingIcons: nodes.filter((n) => !n.active).length,
});
