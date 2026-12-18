import { createHash, randomBytes } from "node:crypto";
import { inflateSync } from "node:zlib";
import { existsSync, readFileSync } from "node:fs";
import type { FastifyInstance, FastifyRequest } from "fastify";
import {
  apiCharacter,
  originalRequest,
  originalResult,
  characterList,
  importRequest,
  importResult,
} from "@poe2dps/shared";
import { invoke } from "./engine.js";
import type { GameDataRepository } from "./passives.js";

const callback = "http://127.0.0.1:8080/api/v1/characters/callback";
const scope = "account:characters";
const path = "/api/v1/characters";
const nonce = () => randomBytes(32).toString("base64url");
type Session = {
  expires: number;
  state?: string;
  verifier?: string;
  token?: string;
};
type Config = { clientId?: string; contact?: string; http?: typeof fetch };
function settings(): Config {
  const file = new URL("../../data/local/ggg.json", import.meta.url);
  try {
    const local = existsSync(file)
      ? JSON.parse(readFileSync(file, "utf8"))
      : {};
    return {
      clientId: process.env.GGG_CLIENT_ID ?? local.clientId,
      contact: process.env.GGG_CONTACT ?? local.contact,
    };
  } catch {
    return {};
  }
}
class Failure extends Error {
  constructor(
    readonly status: number,
    readonly reason: string,
  ) {
    super(reason);
  }
}
function localSource(text: string) {
  if (text.startsWith("{")) {
    const raw = JSON.parse(text);
    return { api: apiCharacter.parse(raw.character ?? raw) };
  }
  if (!text.startsWith("<")) {
    const code = text.replace(/\s/g, "");
    if (!/^[a-zA-Z0-9_+\/-]+=*$/.test(code)) throw new Failure(400, "FORMAT");
    text = inflateSync(Buffer.from(code, "base64url"), {
      maxOutputLength: 4_000_000,
    })
      .toString("utf8")
      .trim();
  }
  if (
    !/^(<\?xml[^>]*>\s*)?<PathOfBuilding2[\s>]/.test(text) ||
    /<!DOCTYPE|<!ENTITY/i.test(text)
  )
    throw new Failure(400, "FORMAT");
  return { xml: text };
}
export function registerCharacters(
  app: FastifyInstance,
  repo: GameDataRepository,
  config: Config = settings(),
) {
  const { clientId, contact, http = fetch } = config;
  const configured =
    !!clientId &&
    !!contact &&
    /^[\w.-]+$/.test(clientId) &&
    /^[\x21-\x7e]+$/.test(contact);
  const sessions = new Map<string, Session>();
  const sessionId = (r: FastifyRequest) =>
    r.headers.cookie?.match(/(?:^|;\s*)poe_session=([\w-]{43})(?:;|$)/)?.[1] ??
    "";
  const cookie = (v: string) =>
    "poe_session=" + v + "; HttpOnly; SameSite=Lax; Path=" + path;
  let blockedUntil = 0,
    loading = false;
  function purge() {
    for (const [key, s] of sessions)
      if (Date.now() >= s.expires) sessions.delete(key);
  }
  const timer = setInterval(purge, 60000).unref();
  app.addHook("onClose", async () => {
    clearInterval(timer);
    sessions.clear();
  });
  async function remote(url: string, init: RequestInit) {
    if (Date.now() < blockedUntil) throw new Failure(429, "LIMIT");
    try {
      const response = await http(url, {
        ...init,
        redirect: "error",
        signal: AbortSignal.timeout(12000),
        headers: {
          "User-Agent":
            "OAuth " + clientId + "/1.0.0 (contact: " + contact + ")",
          ...init.headers,
        },
      });
      if (response.status === 429)
        blockedUntil =
          Date.now() +
          1000 * Math.max(1, Number(response.headers.get("retry-after")) || 60);
      if (!response.ok)
        throw new Failure(
          response.status,
          (
            {
              401: "LOGIN",
              403: "DENIED",
              404: "NOT_FOUND",
              429: "LIMIT",
            } as Record<number, string>
          )[response.status] ?? "GGG",
        );
      return await response.json();
    } catch (e) {
      if (e instanceof Failure) throw e;
      throw new Failure(502, "NETWORK");
    }
  }
  async function get(req: FastifyRequest, suffix = "") {
    const key = sessionId(req),
      s = sessions.get(key);
    if (!s?.token) throw new Failure(401, "LOGIN");
    try {
      return await remote(
        "https://api.pathofexile.com/character/poe2" + suffix,
        { headers: { Authorization: "Bearer " + s.token } },
      );
    } catch (e) {
      if (e instanceof Failure && e.status === 401) sessions.delete(key);
      throw e;
    }
  }
  app.register(
    async (api) => {
      api.addHook("onRequest", async (req, reply) => {
        reply
          .header("Cache-Control", "no-store")
          .header("Referrer-Policy", "no-referrer")
          .header("X-Frame-Options", "DENY");
        purge();
        if (
          !/^127\.0\.0\.1:(5173|8080)$/.test(req.headers.host ?? "") ||
          (req.routeOptions.url !== path + "/callback" &&
            (req.headers["sec-fetch-site"] === "cross-site" ||
              (req.headers.origin &&
                !/^http:\/\/127\.0\.0\.1:(5173|8080)$/.test(
                  req.headers.origin,
                ))))
        ) {
          return reply.code(403).send({ error: "DENIED" });
        }
      });
      api.setErrorHandler((e, _, reply) => {
        if (e instanceof Failure)
          return reply.code(e.status).send({ error: e.reason });
        return reply.code(400).send({ error: "FORMAT" });
      });
      api.get("/status", async (req) => ({
        configured,
        connected: !!sessions.get(sessionId(req))?.token,
      }));
      api.get("/login", async (req, reply) => {
        if (!configured) throw new Failure(503, "CONFIG");
        const id = nonce(),
          state = nonce(),
          verifier = nonce();
        sessions.delete(sessionId(req));
        sessions.set(id, { state, verifier, expires: Date.now() + 600000 });
        const query = new URLSearchParams({
          client_id: clientId!,
          response_type: "code",
          scope,
          state,
          redirect_uri: callback,
          code_challenge: createHash("sha256")
            .update(verifier)
            .digest("base64url"),
          code_challenge_method: "S256",
        });
        return reply
          .header("Set-Cookie", cookie(id))
          .redirect("https://www.pathofexile.com/oauth/authorize?" + query);
      });
      api.get<{ Querystring: { code?: string; state?: string } }>(
        "/callback",
        async (req, reply) => {
          const key = sessionId(req),
            s = sessions.get(key);
          if (!s?.verifier || s.state !== req.query.state)
            throw new Failure(403, "STATE");
          sessions.delete(key);
          if (typeof req.query.code !== "string" || !req.query.code)
            throw new Failure(403, "DENIED");
          const value = await remote(
            "https://www.pathofexile.com/oauth/token",
            {
              method: "POST",
              body: new URLSearchParams({
                client_id: clientId!,
                grant_type: "authorization_code",
                code: req.query.code,
                scope,
                redirect_uri: callback,
                code_verifier: s.verifier,
              }),
            },
          );
          if (
            typeof value?.access_token !== "string" ||
            value.scope !== scope ||
            !Number.isFinite(value.expires_in) ||
            value.expires_in <= 0
          )
            throw new Failure(403, "DENIED");
          const id = nonce();
          sessions.set(id, {
            token: value.access_token,
            expires: Date.now() + 1000 * Math.min(36000, value.expires_in),
          });
          return reply
            .header("Set-Cookie", cookie(id))
            .redirect(path + "/connected");
        },
      );
      api.get("/connected", async (req, reply) =>
        reply
          .type("text/plain; charset=utf-8")
          .send(
            sessions.get(sessionId(req))?.token
              ? "연결되었습니다. 앱에서 캐릭터 목록을 불러오세요. Connected. Return to the app and load characters."
              : "Disconnected",
          ),
      );
      api.post("/logout", async (req, reply) => {
        sessions.delete(sessionId(req));
        return reply
          .header("Set-Cookie", cookie("") + "; Max-Age=0")
          .send({ connected: false });
      });
      api.get("/list", async (req) => characterList.parse(await get(req)));
      api.post("/original", { bodyLimit: 6_000_000 }, async (req) => {
        if (loading) throw new Failure(429, "BUSY");
        const { text, ...options } = originalRequest.parse(req.body);
        const source = localSource(text);
        if (!source.xml) throw new Failure(400, "FORMAT");
        loading = true;
        try {
          return originalResult.parse(
            await invoke({ original: source.xml, ...options }),
          );
        } catch {
          throw new Failure(502, "ENGINE");
        } finally {
          loading = false;
        }
      });
      api.post("/import", { bodyLimit: 6_000_000 }, async (req) => {
        if (loading) throw new Failure(429, "BUSY");
        const input = importRequest.parse(req.body);
        if (!repo.catalog) throw new Failure(503, "DATA");
        loading = true;
        try {
          const data =
            input.source === "ggg"
              ? await (async () => {
                  if (
                    /[\\/\x00-\x1f]/.test(input.name) ||
                    /^\.{1,2}$/.test(input.name)
                  )
                    throw new Failure(400, "FORMAT");
                  const response = await get(
                    req,
                    "/" + encodeURIComponent(input.name),
                  );
                  if (!response?.character) throw new Failure(404, "NOT_FOUND");
                  return { api: apiCharacter.parse(response.character) };
                })()
              : localSource(input.text);
          const c = "api" in data ? data.api : undefined;
          const result = (await invoke(
            c ? { api: { ...c, name: "", league: "" } } : data,
          )) as { build: { character: { name: string } } };
          result.build.character.name = c?.name ?? "";
          const parsed = importResult.parse({
            ...result,
            league: c?.league,
            source: input.source === "ggg" ? "ggg" : c ? "json" : "pob",
          });
          if (
            parsed.build.passiveNodeIds.some((id) => !repo.byId.has(id)) &&
            !parsed.warnings.includes("NODES")
          )
            parsed.warnings.push("NODES");
          return parsed;
        } finally {
          loading = false;
        }
      });
    },
    { prefix: path },
  );
}
