import { execFile } from "node:child_process";
import { resolve } from "node:path";
import { resultSchema, type Build } from "@poe2dps/shared";
export function invoke(
  input:
    | Build
    | { catalog: true }
    | { api: unknown }
    | { xml: string }
    | {
        original: string;
        counts: Record<string, number>;
        enemyStates: string[];
        grenadeHits: number;
        spiritQuests: boolean;
        baseCosts: Record<string, number>;
        spectres: Record<string, string>;
      },
): Promise<unknown> {
  return new Promise((accept, reject) => {
    const child = execFile(
      resolve(import.meta.dirname, "../../data/local/lua-host.exe"),
      [],
      {
        cwd: resolve(import.meta.dirname, "../../engine/pob2/src"),
        env: {
          SystemRoot: process.env.SystemRoot,
          Path: resolve(import.meta.dirname, "../../engine/pob2/runtime"),
        },
        windowsHide: true,
        timeout: 30000,
        maxBuffer: 8 * 1024 * 1024,
      },
      (err, out) => {
        if (err) return reject(err);
        try {
          accept(JSON.parse(out));
        } catch {
          reject(Error("Engine output"));
        }
      },
    );
    child.stdin?.on("error", reject);
    child.stdin?.end(JSON.stringify(input));
  });
}
export async function calculate(input: Build) {
  const { name, ...character } = input.character;
  return resultSchema.parse(
    await invoke({ ...input, character: { ...character, name: "" } }),
  );
}
