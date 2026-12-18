import test from "node:test";
import assert from "node:assert/strict";
import { buildSchema, resultSchema, passiveSchema } from "@poe2dps/shared";
import { createApp } from "../backend/src/app.ts";
const skill = {
  skillId: "Metadata/Items/Gems/SkillGemSkeletalWarrior",
  level: 10,
  quality: 0,
  supports: [],
  minionCount: 3,
};
const build = {
  character: { classId: 1, name: "", level: 80 },
  skillGroups: [skill],
  equipment: [],
  passiveNodeIds: [],
};
test("reject invalid builds and fabricated unsupported totals", () => {
  assert.ok(buildSchema.safeParse(build).success);
  for (const change of [
    { passiveNodeIds: [1, 1] },
    { equipment: [{}] },
    { skillGroups: [{ ...skill, minionCount: 0 }] },
    { catalog: true },
  ])
    assert.equal(buildSchema.safeParse({ ...build, ...change }).success, false);
  for (const [status, totalDps] of [
    ["unsupported", 0],
    ["unsupported", 1],
    ["success", null],
    ["success", 1],
  ])
    assert.equal(
      resultSchema.safeParse({ status, totalDps, warnings: [] }).success,
      false,
    );
});
test(
  "local GGG and PoB2 integration",
  { skip: !process.argv.includes("--local") },
  async (t) => {
    const app = await createApp();
    t.after(() => app.close());
    const request = (payload) =>
      app.inject({ method: "POST", url: "/api/v1/calculations", payload });
    const calculate = async (change) => {
      const r = await request({ ...build, ...change });
      assert.equal(r.statusCode, 200, r.body);
      return resultSchema.parse(r.json());
    };
    await t.test("official data, sprites, API guardrails", async () => {
      const data = passiveSchema.parse(
        (await app.inject("/api/v1/game-data/passives")).json(),
      );
      assert.ok(data.find((n) => n.id === 44871).neighbors.includes(54447));
      assert.ok(data.find((n) => n.id === 240).active);
      for (const file of [
        "skills",
        "skills-disabled",
        "mastery-effect-active",
        "mastery-effect-disabled",
      ])
        assert.equal(
          (
            await app.inject("/api/v1/game-data/assets/" + file + ".webp")
          ).rawPayload.toString("ascii", 8, 12),
          "WEBP",
        );
      assert.equal((await request({})).statusCode, 400);
      assert.equal(
        (await calculate({ passiveNodeIds: [999999] })).totalDps,
        null,
      );
    });
    await t.test("PoB2 0.26 baseline", async () => {
      const r = await calculate({});
      assert.equal(r.totalDps, 27.16875);
      assert.equal(r.skills[0].dps, 9.05625);
      assert.equal(r.skills[0].count, 3);
      assert.equal(r.stats.SpiritReserved, 22);
      assert.equal(r.stats.Life, 1061);
    });
    await t.test("GGG node, support and helmet", async () => {
      const r = await calculate({
        passiveNodeIds: [44871],
        skillGroups: [
          {
            ...skill,
            supports: ["Metadata/Items/Gems/SkillGemRapidAttacksSupport"],
          },
        ],
        equipment: [
          {
            slot: "Helmet",
            itemText:
              "Rarity: Rare\nTest Guard\nRusted Greathelm\nImplicits: 0\n+50 to maximum Life",
          },
        ],
      });
      assert.equal(r.stats.EnergyShield, 10);
      assert.equal(r.stats.Life, 1113);
      assert.equal(r.totalDps, 31.2440625);
    });
    const skeleton = (type, minionCount = 1) => ({
      ...skill,
      skillId: skill.skillId.replace("Warrior", type),
      minionCount,
    });
    await t.test("match sorted rows back to socket order", async () => {
      const r = await calculate({ skillGroups: [skeleton("Sniper"), skill] });
      assert.equal(r.totalDps, 37.14375);
      assert.equal(r.stats.SpiritReserved, 55);
      assert.deepEqual(
        r.skills.map((s) => [s.skillId, s.contribution, s.spirit]),
        [
          [skeleton("Sniper").skillId, 9.975, 33],
          [skill.skillId, 27.16875, 22],
        ],
      );
      assert.equal(
        resultSchema.safeParse({ ...r, totalDps: 99 }).success,
        false,
      );
      const three = await calculate({
        skillGroups: [
          skeleton("Warrior", 2),
          skeleton("FrostMage"),
          skeleton("StormMage"),
        ],
      });
      assert.equal(three.totalDps, 61.6365);
      assert.equal(three.stats.SpiritReserved, 85);
    });
    await t.test("best ignite is counted once", async () => {
      const r = await calculate({ skillGroups: [skeleton("Arsonist")] });
      assert.equal(r.totalDps, 15.363413345161);
      assert.equal(r.skills[0].components[0].name, "Best Ignite DPS");
      assert.equal(r.skills[0].dps, 15.35625);
    });
    await t.test(
      "over-reservation rejects even a positive engine total",
      async () => {
        const r = await calculate({
          skillGroups: [skill, skeleton("Sniper", 6)],
        });
        assert.deepEqual(r.warnings, ["SPIRIT"]);
        assert.equal(r.totalDps, null);
      },
    );
    await t.test(
      "ignite belongs to its source, not to the other summon",
      async () => {
        const r = await calculate({
          skillGroups: [skeleton("Sniper"), skeleton("Arsonist")],
        });
        assert.equal(r.totalDps, 25.338413345161);
        assert.equal(r.stats.SpiritReserved, 75);
        assert.deepEqual(r.skills[0].components, []);
        assert.equal(r.skills[1].components[0].name, "Best Ignite DPS");
        assert.equal(r.skills[1].contribution, 15.363413345161);
      },
    );
    await t.test("unattributed Full DoT is not per-minion DPS", async () => {
      const r = await calculate({
        skillGroups: [
          {
            ...skill,
            minionCount: 1,
            skillId: "Metadata/Items/Gems/SkillGemSpiralingConspiracy",
          },
        ],
      });
      assert.deepEqual(r.warnings, ["DPS"]);
      assert.equal(r.totalDps, null);
      assert.deepEqual(r.skills, []);
    });
    await t.test("unsupported stays null", async () => {
      for (const change of [
        { skillGroups: [] },
        { passiveNodeIds: [95] },
        { skillGroups: [skill, skill] },
        { equipment: [{ slot: "Helmet", itemText: "invalid" }] },
      ]) {
        const r = await calculate(change);
        assert.equal(r.status, "unsupported");
        assert.equal(r.totalDps, null);
      }
    });
  },
);
import { createHash } from "node:crypto";
import { deflateSync } from "node:zlib";
const api = "/api/v1/characters/";
const profile = {
  name: "임시검증",
  class: "Witch",
  level: 80,
  league: "Standard",
};
const detail = {
  ...profile,
  passives: { hashes: [44871] },
  skills: [
    {
      typeLine: "Skeletal Warrior",
      properties: [{ name: "Level", values: [["10", 0]] }],
    },
  ],
  equipment: [
    {
      typeLine: "Rusted Greathelm",
      name: "Test Guard",
      inventoryId: "Helm",
      frameType: 2,
      ilvl: 60,
      properties: [],
      explicitMods: ["+50 to maximum Life"],
    },
  ],
};
function client(app) {
  let cookie = "";
  return async (route, payload, headers = {}) => {
    const r = await app.inject({
      method: payload ? "POST" : "GET",
      url: api + route,
      headers: { host: "127.0.0.1:5173", cookie, ...headers },
      payload,
    });
    if (r.headers["set-cookie"]) cookie = r.headers["set-cookie"].split(";")[0];
    assert.equal(r.headers["cache-control"], "no-store");
    return r;
  };
}
test("GGG public PKCE, scoped list, logout, session isolation and throttling", async (t) => {
  let challenge = "",
    blocked = false,
    calls = 0;
  const app = await createApp({
    clientId: "local-test",
    contact: "test@example.invalid",
    http: async (url, init) => {
      calls++;
      if (url === "https://www.pathofexile.com/oauth/token") {
        assert.equal(
          createHash("sha256")
            .update(init.body.get("code_verifier"))
            .digest("base64url"),
          challenge,
        );
        assert.equal(init.body.get("scope"), "account:characters");
        assert.equal(init.body.has("client_secret"), false);
        return Response.json({
          access_token: "test-only",
          expires_in: 100,
          scope: "account:characters",
        });
      }
      assert.equal(init.headers.Authorization, "Bearer test-only");
      if (blocked)
        return new Response(null, {
          status: 429,
          headers: { "Retry-After": "60" },
        });
      if (url.endsWith("/poe2"))
        return Response.json({ characters: [{ ...profile, id: "excluded" }] });
      assert.equal(
        url,
        "https://api.pathofexile.com/character/poe2/" +
          encodeURIComponent(profile.name),
      );
      return Response.json({ character: detail });
    },
  });
  t.after(() => app.close());
  const send = client(app);
  assert.equal(
    (await send("login", undefined, { origin: "https://example.invalid" }))
      .statusCode,
    403,
  );
  const login = await send("login");
  const query = new URL(login.headers.location).searchParams;
  challenge = query.get("code_challenge");
  assert.equal(query.get("code_challenge_method"), "S256");
  assert.equal(
    query.get("redirect_uri"),
    "http://127.0.0.1:8080/api/v1/characters/callback",
  );
  const callback = "callback?code=example&state=" + query.get("state");
  assert.equal((await send("callback?code=example&state=bad")).statusCode, 403);
  const auth = await send(callback, undefined, {
    "sec-fetch-site": "cross-site",
  });
  assert.equal(auth.statusCode, 302);
  assert.equal((await send(callback)).statusCode, 403);
  assert.deepEqual((await send("list")).json(), { characters: [profile] });
  assert.equal((await client(app)("list")).statusCode, 401);
  if (process.argv.includes("--local")) {
    const r = await send("import", { source: "ggg", name: profile.name });
    assert.equal(r.statusCode, 200, r.body);
    assert.equal(r.json().build.character.name, profile.name);
    assert.equal(r.json().build.equipment[0].slot, "Helmet");
    assert.equal(r.json().build.skillGroups[0].skillId, skill.skillId);
  }
  blocked = true;
  assert.equal((await send("list")).statusCode, 429);
  const count = calls;
  assert.equal((await send("list")).statusCode, 429);
  assert.equal(calls, count);
  await send("logout", {});
  assert.equal((await send("list")).statusCode, 401);
});
test(
  "PoB2 active sets, local GGG data and malformed imports",
  { skip: !process.argv.includes("--local") },
  async (t) => {
    const app = await createApp({});
    t.after(() => app.close());
    const send = client(app);
    const load = (text) => send("import", { source: "local", text });
    assert.equal((await send("login")).statusCode, 503);
    for (const text of [
      "bad",
      "<PathOfBuilding/>",
      "{}",
      "https://example.invalid",
      "<PathOfBuilding2><!ENTITY x></PathOfBuilding2>",
    ]) {
      const res = await load(text);
      assert.equal(res.statusCode, 400);
      assert.deepEqual(res.json(), { error: "FORMAT" });
    }
    const xml =
      '<PathOfBuilding2><Build className="Witch" level="80" ascendClassName="None"/><Tree activeSpec="2"><Spec nodes="95"/><Spec nodes="54447,44871" treeVersion="1_0"/></Tree><Skills activeSkillSet="2"><SkillSet id="1"/><SkillSet id="2"><Skill enabled="true"><Gem gemId="' +
      skill.skillId +
      '" level="10" count="3"/><Gem gemId="Metadata/Items/Gems/SkillGemRapidAttacksSupport" level="1"/></Skill></SkillSet></Skills><Items activeItemSet="1"><ItemSet id="1"/></Items><Notes>private-test-string</Notes></PathOfBuilding2>';
    for (const text of [xml, deflateSync(xml).toString("base64url")]) {
      const res = await load(text);
      assert.equal(res.statusCode, 200, res.body);
      assert.ok(!res.body.includes("private-test-string"));
      const b = res.json().build;
      assert.deepEqual(b.passiveNodeIds, [44871]);
      assert.deepEqual(b.skillGroups, [
        {
          ...skill,
          supports: ["Metadata/Items/Gems/SkillGemRapidAttacksSupport"],
        },
      ]);
    }
    const advanced = await load(
      JSON.stringify({
        ...detail,
        class: "Infernalist",
        passives: {
          hashes: [44871],
          specialisations: { set1: [44871, 4739] },
          skill_overrides: { example: {} },
        },
      }),
    );
    assert.equal(advanced.json().baseClass, "Witch");
    assert.equal(advanced.json().ascendancy, "Infernalist");
    assert.ok(advanced.json().warnings.includes("SPECIAL"));
    assert.deepEqual(advanced.json().build.passiveNodeIds, [44871, 4739]);
    const result = await load(JSON.stringify({ character: detail }));
    assert.equal(result.statusCode, 200, result.body);
    assert.equal(result.json().source, "json");
    const r = await app.inject({
      method: "POST",
      url: "/api/v1/calculations",
      payload: result.json().build,
    });
    assert.equal(r.json().stats.EnergyShield, 10);
    assert.equal(r.json().stats.Life, 1113);
    assert.equal(r.json().totalDps, 9.05625);
  },
);
test(
  "PoB2 original mode and ascendancy restrictions",
  { skip: !process.argv.includes("--local") },
  async (t) => {
    const app = await createApp({});
    t.after(() => app.close());
    const send = client(app);
    const calc = async (classId) =>
      (
        await app.inject({
          method: "POST",
          url: "/api/v1/calculations",
          payload: {
            ...build,
            character: {
              ...build.character,
              classId,
              ascendancy: "Infernalist",
            },
            passiveNodeIds: [39470],
          },
        })
      ).json();
    assert.equal((await calc(7)).status, "unsupported");
    assert.equal((await calc(1)).status, "success");
    const text =
      '<PathOfBuilding2><Build className="Witch" ascendClassName="Infernalist" level="80" mainSocketGroup="1" targetVersion="0_1" characterLevelAutoMode="false"/><Tree activeSpec="1"><Spec classId="1" ascendClassId="1" nodes="54447,32699,39470" treeVersion="1_0"/></Tree><Skills activeSkillSet="1"><SkillSet id="1"><Skill enabled="true" set1="true" set2="true"><Gem gemId="' +
      "Metadata/Items/Gems/SkillGemSkeletalSniper" +
      '" enabled="true" level="10" quality="0" count="3" nameSpec="Skeletal Sniper" enableGlobal1="true" enableGlobal2="true" skillId="SummonSkeletalSnipersPlayer" variantId="SkeletalSniper" skillMinion="RaisedSkeletonSniper"/></Skill></SkillSet></Skills></PathOfBuilding2>';
    const run = async (counts) =>
      (await send("original", { text, counts })).json();
    assert.equal((await run({ 1: -1 })).error, "FORMAT");
    const r = await run({});
    assert.equal(r.ascendancy, "Infernalist");
    assert.deepEqual(r.ascendancyNodes, [39470]);
    assert.equal(r.totalDps, 29.925);
    function checkRotation(result, names) {
      const group = result.groups[0];
      assert.deepEqual(
        group.rotation.map((a) => a.name),
        names,
      );
      let seconds = 0,
        total = 0;
      for (const a of group.rotation) {
        assert.ok(a.uses > 0);
        seconds += a.time * a.uses;
        assert.ok(
          (Math.ceil(a.uses / group.count) - 1) * a.cooldown + a.time <=
            300.000001,
        );
        total += (a.damage * a.uses) / 300;
      }
      assert.ok(seconds <= 300.000001 * group.count);
      assert.ok(Math.abs(total - result.rotationDps) < 1e-6);
    }
    checkRotation(r, ["Basic Attack", "Gas Arrow"]);
    const path = text.replace(
      "39470",
      "39470,4739,22419,18407,47555,53697,3041,19240,46358,30979,44733,1433,95,8737,41511",
    );
    const control = (await send("original", { text: path, counts: {} })).json();
    const commanded = (
      await send("original", {
        text: path.replace("41511", "41511,35560"),
        counts: {},
      })
    ).json();
    assert.equal(commanded.commandFix, true);
    assert.equal(commanded.persistentTypes, 1);
    assert.equal(commanded.undeadTypes, 1);
    const attacks = commanded.groups[0].rotation;
    assert.equal(attacks[0].damage, control.groups[0].rotation[0].damage);
    assert.ok(attacks[1].damage > control.groups[0].rotation[1].damage);
    const spectre = text
      .replaceAll("SkeletalSniper", "SummonSpectre")
      .replaceAll("Skeletal Sniper", "Summon Spectre")
      .replace("SummonSummonSpectresPlayer", "SummonSpectrePlayer")
      .replace('skillMinion="RaisedSkeletonSniper"', "");
    const settings = {
      text: spectre,
      counts: { 1: 2 },
      spectres: {
        1: "Metadata/Monsters/VaalMonsters/Living/VaalGuardMortarLiving",
      },
      baseCosts: { 1: 32 },
      spiritQuests: true,
    };
    const custom = (await send("original", settings)).json();
    checkRotation(custom, ["Basic Attack", "Explosive Grenade", "Oil Grenade"]);
    assert.equal(custom.gas, undefined);
    assert.equal(r.gas, undefined);
    const sniper = text.match(/<Skill enabled=.*?<\/Skill>/)[0];
    const combo = (
      await send("original", {
        ...settings,
        counts: { 1: 1, 2: 2 },
        text: spectre.replace("</SkillSet>", sniper + "</SkillSet>"),
      })
    ).json();
    assert.deepEqual(combo.warnings, []);
    assert.equal(combo.gas.created, combo.groups[1].rotation[1].uses);
    assert.ok(combo.gas.hits > 0 && combo.gas.hits <= combo.gas.created);
    assert.ok(combo.gas.dps > 0);
    const single = (
      await send("original", {
        ...settings,
        counts: { 1: 1, 2: 1 },
        text: spectre.replace("</SkillSet>", sniper + "</SkillSet>"),
      })
    ).json();
    assert.ok(single.gas.hits > 1);
    assert.equal(combo.gas.created, single.gas.created);
    assert.equal(combo.gas.hits, single.gas.hits);
    assert.equal(combo.gas.dps, single.gas.dps);
    assert.ok(
      combo.groups[1].rotation[0].uses > single.groups[1].rotation[0].uses,
    );
    assert.equal(
      (await send("original", { ...settings, grenadeHits: 4 })).json().error,
      "FORMAT",
    );
    const capped = (
      await send("original", { ...settings, grenadeHits: 3 })
    ).json();
    assert.equal(capped.groups[0].rotation[1].hits, 1);
    assert.equal(capped.rotationDps, custom.rotationDps);
    const shocked = (
      await send("original", { ...settings, enemyStates: ["Shocked"] })
    ).json();
    assert.ok(shocked.rotationDps > custom.rotationDps);
    const exposed = (
      await send("original", { ...settings, enemyStates: ["FireExposure"] })
    ).json();
    assert.equal(exposed.fireExposureBase, 30);
    assert.ok(exposed.rotationDps > custom.rotationDps);
    const spirits = text
      .replace(
        "Metadata/Items/Gems/SkillGemSkeletalSniper",
        "Metadata/Items/Gem/SkillGemRagingSpirits",
      )
      .replace("SummonSkeletalSnipersPlayer", "RagingSpiritsPlayer")
      .replace("RaisedSkeletonSniper", "SummonedRagingSpirit")
      .replace("SkeletalSniper", "RagingSpirits")
      .replace("Skeletal Sniper", "Raging Spirits");
    const tooMany = (
      await send("original", { text: spirits, counts: { 1: 11 } })
    ).json();
    assert.equal(tooMany.undeadTypes, 0);
    assert.equal(tooMany.groups[0].limit, 10);
    assert.ok(tooMany.warnings.includes("SPIRIT_LIMIT"));
    assert.equal(tooMany.totalDps, null);
    assert.equal(custom.groups[0].spirit, 64);
    assert.equal(custom.groups[0].baseCost, 32);
    assert.equal(custom.groups[0].count, 2);
    const normal = (
      await send("original", { ...settings, baseCosts: {} })
    ).json();
    assert.equal(normal.groups[0].spirit, 100);
    assert.equal(r.stats.SpiritReserved, 99);
    const over = await run({ 1: 4 });
    assert.equal(over.totalDps, null);
    assert.equal(over.rotationDps, undefined);
    assert.ok(over.warnings.includes("SPIRIT"));
    const unresolved = (
      await send("original", {
        text: text
          .replaceAll("Snipers", "Warriors")
          .replaceAll("Sniper", "Warrior")
          .replace("RaisedSkeletonWarrior", "RaisedSkeletonWarriors"),
        counts: {},
      })
    ).json();
    assert.equal(unresolved.totalDps, null);
    assert.ok(unresolved.warnings.includes("UNRESOLVED"));
    assert.equal((await run({ 1: 2 })).totalDps, 19.95);
    assert.equal((await run({ 1: 0 })).totalDps, null);
  },
);
