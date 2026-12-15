import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { mkdirSync } from "node:fs";
const out = resolve("data/local");
mkdirSync(out, { recursive: true });
const compiler = resolve(
  process.env.SystemRoot,
  "Microsoft.NET/Framework64/v4.0.30319/csc.exe",
);
execFileSync(
  compiler,
  [
    "/nologo",
    "/platform:x64",
    "/out:" + resolve(out, "lua-host.exe"),
    resolve("engine/LuaHost.cs"),
  ],
  { stdio: "inherit" },
);
