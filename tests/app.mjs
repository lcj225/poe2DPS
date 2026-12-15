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
