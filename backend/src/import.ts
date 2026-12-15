import { mkdir, writeFile } from "node:fs/promises";
import { catalogSchema } from "@poe2dps/shared";
import { invoke } from "./engine.js";
const data = catalogSchema.parse(await invoke({ catalog: true }));
const dir = new URL("../../data/local/", import.meta.url);
await mkdir(dir, { recursive: true });
await writeFile(new URL("catalog.json", dir), JSON.stringify(data));
console.log(data.tree, data.gems.length, data.items.length);
