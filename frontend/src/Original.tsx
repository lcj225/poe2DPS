import { useEffect, useState } from "react";
import { originalResult, type OriginalResult } from "@poe2dps/shared";

const names: Record<string, string> = {
  "Summon Infernal Hound": "지옥불 사냥개",
  "Skeletal Warrior": "해골 전사",
  "Skeletal Sniper": "해골 저격수",
  "Skeletal Brute": "해골 돌격병",
  "Skeletal Cleric": "해골 성직자",
  "Skeletal Storm Mage": "해골 폭풍 마법사",
  "Skeletal Arsonist": "해골 방화범",
  "Summon Spectre": "망령 소환",
  "Raging Spirits": "격노의 유령",
};
export function Original({ text, en }: { text: string; en: boolean }) {
  const l = (ko: string, eng: string) => (en ? eng : ko);
  const [result, setResult] = useState<OriginalResult>();
  const [counts, setCounts] = useState<Record<number, number>>({});
  const [enemyStates, setStates] = useState<string[]>([]);
  const [grenadeHits, setHits] = useState(1);
  const [spiritQuests, quests] = useState(false);
  const [spectres, select] = useState<Record<number, string>>({});
  const [baseCosts, cost] = useState<Record<number, number>>({});
  const [applied, save] = useState("");
  const options = JSON.stringify({
    enemyStates,
    grenadeHits,
    counts,
    spiritQuests,
    spectres,
    baseCosts,
  });
  const [auto, setAuto] = useState(true),
    [revision, retry] = useState(1);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(false);
  const attackNames: Record<string, string> = {
    "Basic Attack": l("일반 공격", "Basic Attack"),
    "Gas Arrow": l("가스 화살 · 명령", "Gas Arrow · command"),
    "Explosive Grenade": l("폭발 수류탄", "Explosive Grenade"),
    "Oil Grenade": l("기름 수류탄", "Oil Grenade"),
  };
  const fmt = (v?: number | null) =>
    v == null
      ? "—"
      : v.toLocaleString(en ? "en-US" : "ko-KR", { maximumFractionDigits: 2 });
  const changed = !!result && applied !== options;
  const stale = !!changed || error;
  useEffect(() => {
    let ignore = false;
    if (!busy && (revision > 0 || (auto && changed && !error))) {
      const timer = setTimeout(
        async () => {
          if (ignore) return;
          setBusy(true);
          setError(false);
          try {
            const response = await fetch("/api/v1/characters/original", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                text,
                counts,
                enemyStates,
                grenadeHits,
                spiritQuests,
                spectres,
                baseCosts,
              }),
            });
            if (!response.ok) throw Error();
            const r = originalResult.parse(await response.json());
            if (!ignore) {
              setResult(r);
              save(options);
            }
          } catch {
            if (!ignore) setError(true);
          } finally {
            if (!ignore) {
              setBusy(false);
              retry(0);
            }
          }
        },
        result && revision === 0 ? 500 : 0,
      );
      return () => {
        ignore = true;
        clearTimeout(timer);
      };
    }
  }, [options, revision, auto, text]);
  const messages: Record<string, string> = {
    SPIRIT_LIMIT: l(
      "격노의 유령 수가 소환 한도를 초과합니다.",
      "Raging Spirit count exceeds limit.",
    ),
    SPIRIT: l(
      "정신력이 부족합니다. 소환수 수량을 줄이세요.",
      "Reduce counts to fit available Spirit.",
    ),
    UNRESOLVED: l(
      "종류 미지정 소환수가 있습니다. 제외하려면 수량을 0으로 설정하세요.",
      "Unresolved summon. Set its count to zero to exclude it.",
    ),
    AMBIGUOUS: l(
      "선택한 수량과 PoB2의 피해 내역을 대조할 수 없습니다.",
      "Unable to match PoB2 damage to these counts.",
    ),
    EMPTY: l(
      "합산할 소환수 공격이 없습니다.",
      "No damaging minion attacks selected.",
    ),
  };
  const stats = result?.stats;
  return (
    <main className="original">
      <section>
        <h2>{l("원본 빌드", "Original build")}</h2>
        {result && stats && (
          <>
            <strong>
              Lv {result.level} · {result.className}
            </strong>
            <p>{result.ascendancy}</p>
            <p>
              {l("무기 세트", "Weapon set")} {result.weaponSet}
            </p>
            <label>
              <input
                type="checkbox"
                disabled={busy}
                checked={spiritQuests}
                onChange={(e) => {
                  setError(false);
                  quests(e.target.checked);
                }}
              />
              {l("정신력 퀘스트 보상 모두 적용", "All Spirit quest rewards")}
            </label>
            <details>
              <summary>
                {l("전직 패시브", "Ascendancy nodes")} ·{" "}
                {result.ascendancyNodes.length}
              </summary>
              {result.ascendancyNodes.join(", ")}
            </details>
            {["Life", "EnergyShield", "Mana", "Spirit", "SpiritUnreserved"].map(
              (k, i) => (
                <p className="row" key={k}>
                  {l(
                    [
                      "생명력",
                      "에너지 보호막",
                      "마나",
                      "정신력",
                      "잔여 정신력",
                    ][i],
                    k,
                  )}
                  <b>{stale ? "—" : fmt(stats[k])}</b>
                </p>
              ),
            )}
          </>
        )}
        <small>
          {l(
            "PoB2 원본 장비와 설정을 유지합니다. 편집기 변경 사항은 이 계산에 적용되지 않습니다.",
            "Uses original PoB2 gear and configuration. Editor changes are separate.",
          )}
        </small>
      </section>
      <section>
        <h2>{l("소환수 수량", "Minion counts")}</h2>
        <details>
          <summary>
            {l("전투 가정", "Combat assumptions")} · {grenadeHits}{" "}
            {l("발 적중", "grenade hits")} · {enemyStates.length}{" "}
            {l("상태 추가", "added states")}
          </summary>
          <label>
            {l(
              "폭발 수류탄 1회당 적중 수 (투사체 수로 제한)",
              "Explosive hits per throw (capped by projectiles)",
            )}
            <select
              value={grenadeHits}
              disabled={busy}
              onChange={(e) => {
                setError(false);
                setHits(Number(e.target.value));
              }}
            >
              {[1, 2, 3].map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          </label>
          <p>
            {l(
              "원본 설정에 추가할 적 상태입니다. 유지율 100%를 가정하며 점화 지속 피해는 제외합니다.",
              "Assume these additional enemy states throughout. Ignite damage over time excluded.",
            )}
          </p>
          {Object.entries({
            Shocked: "감전",
            Ignited: "점화",
            FireExposure: "화염 노출 (기본 −30%)",
            ArmourBroken: "방어구 파괴",
          }).map(([k, v]) => (
            <label key={k}>
              <input
                type="checkbox"
                disabled={busy}
                checked={enemyStates.includes(k)}
                onChange={(e) => {
                  setError(false);
                  setStates(
                    e.target.checked
                      ? [...enemyStates, k]
                      : enemyStates.filter((s) => s !== k),
                  );
                }}
              />
              {l(v, k === "FireExposure" ? "Fire Exposure (base −30%)" : k)}
            </label>
          ))}
        </details>
        {!stale && result?.magusSpells && (
          <p>
            <b>{l("악마 신관 · 합산 제외", "Demon Magus · excluded")}</b>
            <br />
            {result.magusSpells.join(" · ")}
            <br />
            <small>
              {l(
                "서로 다른 주문당 피해 15% 증폭. 주문별 시전 빈도와 마나 유지 미확인.",
                "15% more damage per distinct spell. Cast frequency and mana sustain unknown.",
              )}
            </small>
          </p>
        )}
        <p>
          {l(
            "0으로 설정하면 해당 그룹을 끕니다. 소환 한도와 실제 유지 수량을 확인하세요.",
            "Zero disables a group. Check actual limits and uptime.",
          )}
        </p>
        {result?.groups.map((g) => {
          const n = counts[g.index] ?? g.originalCount;
          const update = (v: number) => {
            setError(false);
            setCounts({
              ...counts,
              [g.index]: Math.min(g.limit ?? 100, Math.max(0, Math.trunc(v))),
            });
          };
          const label = l(names[g.name] ?? g.name, g.name);
          return (
            <div className="summon" key={g.index}>
              <div>
                <b>{label}</b>
                {g.limit !== undefined && (
                  <small>
                    {" "}
                    · {l("유지 수량 / 최대", "Active count / max")} {g.limit}
                  </small>
                )}{" "}
                {n !== g.originalCount && (
                  <small>
                    ({l("원본", "initial")} {g.originalCount})
                  </small>
                )}
                <br />
                <small>
                  {!n
                    ? l("제외", "Off")
                    : stale
                      ? "—"
                      : g.unresolved
                        ? l("종류 미지정", "Unresolved")
                        : (g.skill ?? g.name)}
                </small>
              </div>
              <div>
                <button disabled={busy || !n} onClick={() => update(n - 1)}>
                  −
                </button>
                <input
                  type="number"
                  min="0"
                  max={g.limit ?? 100}
                  aria-label={label}
                  value={n}
                  disabled={busy}
                  onFocus={(e) => e.target.select()}
                  onChange={(e) => update(+e.target.value)}
                />
                <button
                  disabled={busy || n >= (g.limit ?? 100)}
                  onClick={() => update(n + 1)}
                >
                  +
                </button>
              </div>
              {g.spectre && (
                <div className="spectre">
                  <select
                    aria-label={l("망령 종류", "Spectre")}
                    disabled={busy}
                    value={spectres[g.index] ?? ""}
                    onChange={(e) => {
                      setError(false);
                      const next = { ...spectres };
                      if (e.target.value) next[g.index] = e.target.value;
                      else delete next[g.index];
                      select(next);
                      const costs = { ...baseCosts };
                      delete costs[g.index];
                      cost(costs);
                    }}
                  >
                    <option value="">
                      {l("원본 망령", "Original spectre")}
                    </option>
                    {[...result.spectres]
                      .sort(
                        (a, b) =>
                          Number(b.name === "Vaal Guard") -
                          Number(a.name === "Vaal Guard"),
                      )
                      .map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name === "Vaal Guard"
                            ? l("바알 수호병", "Vaal Guard")
                            : m.name}{" "}
                          · {m.cost} · {m.id.split("/").pop()}
                        </option>
                      ))}
                  </select>
                  <label>
                    {l(
                      "기본 점유 (효율 적용 전)",
                      "Base cost before efficiency",
                    )}{" "}
                    <input
                      type="number"
                      min={1}
                      max={999}
                      disabled={
                        busy ||
                        !(spectres[g.index] || (!g.override && g.selected))
                      }
                      value={baseCosts[g.index] ?? ""}
                      placeholder={String(
                        result.spectres.find(
                          (m) => m.id === (spectres[g.index] ?? g.selected),
                        )?.cost ?? "—",
                      )}
                      onChange={(e) => {
                        setError(false);
                        const costs = { ...baseCosts };
                        if (e.target.value)
                          costs[g.index] = Math.min(
                            999,
                            Math.max(1, Math.trunc(+e.target.value)),
                          );
                        else delete costs[g.index];
                        cost(costs);
                      }}
                    />
                  </label>
                </div>
              )}
              {n > 0 && !stale && (
                <small>
                  {l("점유", "Spirit")} {fmt(g.spirit)} · {l("개체당", "Each")}{" "}
                  {fmt(g.dps)} · {l("기여", "Group")} {fmt(g.contribution)}{" "}
                  {g.extra > 0 && l("(상태 이상 포함)", "(incl. ailments)")}
                </small>
              )}
            </div>
          );
        })}
      </section>
      <section>
        <h2>{l("소환수 합계", "Minion total")}</h2>
        {!stale && result?.persistentTypes !== undefined && (
          <p>
            {l("지속 소환수 종류", "Persistent types")} {result.persistentTypes}{" "}
            · {l("결집 대상 종류", "Reviving undead types")}{" "}
            {result.undeadTypes ?? "—"}
            {result.fireExposureBase ? (
              <>
                <br />
                {l("최대 화염 노출 기본값", "Strongest base Fire Exposure")} −
                {fmt(result.fireExposureBase)}% ·{" "}
                {l("중복 합산 제외", "non-stacking")}
              </>
            ) : null}
            {result.commandFix && (
              <>
                <br />
                <small>
                  {l(
                    "명령 스킬 피해에 At your Command 종류 수 보정 적용",
                    "At your Command type count corrected for command damage",
                  )}
                </small>
              </>
            )}
          </p>
        )}
        {!stale && result?.rotationDps && (
          <>
            <h3>{l("혼합 공격 추정치", "Mixed attack estimate")}</h3>
            <output>
              {fmt(result.rotationDps + (result.gas?.dps ?? 0))}
            </output>{" "}
            DPS
            {result.gas && (
              <p>
                {l("기폭 전", "Without detonation")} {fmt(result.rotationDps)}{" "}
                DPS
                <br />
                {l("가스 구름 폭발", "Gas cloud explosions")} +
                {fmt(result.gas.dps)} DPS ({result.gas.hits}/
                {result.gas.created})
                <br />
                <small>
                  {l(
                    "적중 횟수 / 생성된 구름 수. 같은 위치에서 동시에 터진 구름은 한 적에게 한 번만 적중합니다. 투사체 이동 시간은 제외합니다.",
                    "Hits / clouds created. Simultaneous overlapping clouds hit a single target once. Travel time excluded.",
                  )}
                </small>
              </p>
            )}
            <p>
              {l(
                "300초 연속 공격 가정 · 폭발 → 기름 수류탄 순으로 우선 사용하고 명령 1회에 저격수 1마리만 가스 화살 사용. 나머지는 일반 공격. 별도 상태 이상 합계 제외. 실제 AI 빈도는 미확인입니다.",
                "300s continuous attacks. Explosive before Oil, One sniper per Gas Arrow command. Basic attacks fill gaps. Excludes separate ailment totals. AI timing unverified.",
              )}
            </p>
            {result.groups.map(
              (g) =>
                g.rotation && (
                  <details key={g.index} open>
                    <summary>
                      {g.name} × {g.count} ·{" "}
                      {fmt(g.rotation.reduce((s, a) => s + a.dps, 0))} DPS
                    </summary>
                    {g.rotation.map((a) => (
                      <p key={a.name}>
                        {attackNames[a.name] ?? a.name} · {fmt(a.dps)} DPS
                        {a.hits && (
                          <>
                            {" "}
                            · {l("적중", "Hits")} {a.hits}/{a.projectiles ?? 1}
                          </>
                        )}
                        <br />
                        <small>
                          {l("그룹 횟수", "Group uses")} {a.uses} ·{" "}
                          {l("행동 시간", "Action")} {fmt(a.time)}s ·{" "}
                          {l("재사용", "Cooldown")} {fmt(a.cooldown)}s
                        </small>
                      </p>
                    ))}
                  </details>
                ),
            )}
            <hr />
          </>
        )}
        {!stale && result?.rotationFailed && (
          <mark>{l("혼합 공격 계산 보류", "Mixed estimate unavailable")}</mark>
        )}
        <h3>{l("PoB2 단일 공격 기준", "PoB2 single attack baseline")}</h3>
        <output>{stale ? "—" : fmt(result?.totalDps)}</output> DPS
        <p role="status">
          {busy || (!result && !error)
            ? l("원본 계산 중…", "Calculating…")
            : error
              ? l("원본 계산 실패", "Original calculation failed")
              : changed
                ? l("수량 변경됨", "Counts changed")
                : result?.totalDps
                  ? l("PoB2 이론값", "PoB2 theoretical")
                  : l("합산 보류", "Total unavailable")}
        </p>
        {!stale && stats && (
          <>
            <p>
              {l("필요 정신력", "Required Spirit")}{" "}
              {fmt(stats.Spirit - stats.SpiritUnreserved)} / {fmt(stats.Spirit)}
            </p>
            {result?.warnings.map((w) => (
              <p key={w}>
                <mark>{messages[w] ?? w}</mark>
              </p>
            ))}
          </>
        )}
        <p>
          <label>
            <input
              type="checkbox"
              checked={auto}
              disabled={busy}
              onChange={(e) => setAuto(e.target.checked)}
            />
            {l("자동 계산", "Auto")}
          </label>
        </p>
        <button disabled={busy} onClick={() => retry((v) => v + 1)}>
          {l("다시 계산", "Recalculate")}
        </button>
        <button
          disabled={busy}
          onClick={() => {
            setError(false);
            setCounts({});
            quests(false);
            setStates([]);
            setHits(1);
            select({});
            cost({});
          }}
        >
          {l("원본 설정 복원", "Reset settings")}
        </button>
        <p>
          <small>
            {l(
              "활성 무기 세트의 소환수 공격을 합산합니다. 정신력 초과 시 개별 수치는 참고용입니다.",
              "Includes minion attacks in the active weapon set. Over-reserved individual values are diagnostic only.",
            )}
          </small>
        </p>
      </section>
    </main>
  );
}
