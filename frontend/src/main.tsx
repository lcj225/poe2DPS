import { Original } from "./Original";
import { Importer } from "./Importer";
import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  buildSchema,
  resultSchema,
  type Build,
  type Imported,
  type CalculationResult,
  type Catalog,
} from "@poe2dps/shared";
import { PassiveEditor } from "./PassiveEditor";
import "./style.css";
const empty: Build = {
  character: { name: "", level: 1 },
  passiveNodeIds: [],
  skillGroups: [],
  equipment: [],
};
const labels: Record<string, string> = {
  Life: "생명력",
  Mana: "마나",
  Spirit: "정신력",
  SpiritReserved: "점유",
  SpiritUnreserved: "잔여",
  EnergyShield: "에너지 보호막",
  Armour: "방어도",
  Evasion: "회피",
  Str: "힘",
  Dex: "민첩",
  Int: "지능",
  FireResist: "화염 저항",
  ColdResist: "냉기 저항",
  LightningResist: "번개 저항",
  ChaosResist: "카오스 저항",
};
function App() {
  const [en, E] = useState(false),
    [tab, T] = useState(0),
    [b, set] = useState(empty),
    [result, R] = useState<CalculationResult>(),
    [busy, B] = useState(false),
    [error, X] = useState(""),
    [auto, A] = useState(false),
    [stale, S] = useState(false);
  const [classes, C] = useState<Catalog["classes"]>([]),
    [gems, G] = useState<Catalog["gems"]>([]),
    [items, I] = useState<Catalog["items"]>([]),
    [missing, M] = useState(false);
  const [q, Q] = useState(""),
    [filter, F] = useState(""),
    [slot, L] = useState("Helmet"),
    [draft, D] = useState("");
  const seq = useRef(0);
  const [imported, remember] = useState<Imported>();
  const [source, setSource] = useState<string>();
  const [native, showNative] = useState(false);
  const [generation, advance] = useState(0);
  function acceptImport(value: Imported, original?: string) {
    advance((v) => v + 1);
    setSource(original);
    showNative(!!original);
    seq.current++;
    A(false);
    X("");
    R(undefined);
    S(false);
    remember(value);
    set(value.build);
    Q("");
    F("");
    T(0);
    const first = value.build.equipment[0];
    L(first?.slot ?? "Helmet");
    D(first?.itemText ?? "");
  }
  const l = (ko: string, eng: string) => (en ? eng : ko);
  useEffect(() => {
    Promise.all(
      ["classes", "gems", "items"].map(async (path) => {
        const res = await fetch("/api/v1/game-data/" + path);
        if (!res.ok) throw Error();
        return (await res.json()).sort(
          (a: { name: string }, b: { name: string }) =>
            a.name.localeCompare(b.name),
        );
      }),
    )
      .then(([c, g, i]) => {
        C(c);
        G(g);
        I(i);
      })
      .catch(() => M(true));
  }, []);
  function edit(p: Partial<Build>) {
    seq.current++;
    X("");
    S(true);
    set({ ...b, ...p });
  }
  const c = b.character;
  function character(p: Partial<typeof c>) {
    edit({ character: { ...c, ...p } });
  }
  async function calculate() {
    const id = ++seq.current;
    if (!c.classId || !buildSchema.safeParse(b).success) {
      X("INPUT");
      return;
    }
    B(true);
    X("");
    try {
      const res = await fetch("/api/v1/calculations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(b),
      });
      if (!res.ok) throw Error(String(res.status));
      const r = resultSchema.parse(await res.json());
      if (id === seq.current) {
        R(r);
        S(false);
      }
    } catch (e) {
      if (id === seq.current) {
        X(e instanceof Error && e.message === "429" ? "BUSY" : "ENGINE");
        S(true);
      }
    } finally {
      B(false);
    }
  }
  useEffect(() => {
    if (auto && c.classId && !busy && stale && !error) {
      const timer = setTimeout(calculate, 500);
      return () => clearTimeout(timer);
    }
  }, [b, auto, busy, stale, error]);
  const warnings: Record<string, string> = {
    SUPPORT: l("보조 젬이 적용되지 않습니다.", "Inactive support"),
    MOD: l("인식하지 못한 장비 옵션", "Unknown modifier"),
    GEM: l("젬 또는 레벨 확인 필요", "Invalid gem or level"),
    INPUT: l(
      "직업과 입력 범위, 중복 보조 젬을 확인하세요.",
      "Check class, ranges and duplicate supports.",
    ),
    BUSY: l(
      "엔진 사용 중 · 잠시 후 다시 계산하세요.",
      "Engine busy. Retry shortly.",
    ),
    ENGINE: l("PoB2 실행 실패", "PoB2 failed"),
    PASSIVE: l(
      "패시브 연결 또는 데이터 불일치 · 전직 확인 필요",
      "Disconnected or mismatched node, or ascendancy mismatch",
    ),
    SLOT: l("장비 슬롯 불일치", "Slot mismatch"),
    ITEM: l("장비 해석 실패", "Invalid item"),
    SPIRIT: l("정신력 초과", "Insufficient Spirit"),
    DUPLICATE: l(
      "같은 젬은 한 그룹에서 수량을 조절하세요.",
      "Use one group per gem and adjust the count.",
    ),
    COMBINATION: l(
      "다중 계산은 서로 다른 해골 소환 젬만 지원합니다.",
      "Multi-group calculations require distinct skeletal summons.",
    ),
    DPS: l(
      "소환수별 피해를 구분할 수 없어 합산을 보류했습니다.",
      "Unable to attribute all damage to minions.",
    ),
  };
  const groups = b.skillGroups;
  function change(i: number, p: Partial<(typeof groups)[number]>) {
    edit({ skillGroups: groups.map((s, j) => (j === i ? { ...s, ...p } : s)) });
  }
  const options = (support: boolean, current = "") =>
    gems
      .filter(
        (g) =>
          (g.kind === "support") === support &&
          (g.id === current || g.name.toLowerCase().includes(q.toLowerCase())),
      )
      .map((g) => (
        <option key={g.id} value={g.id}>
          {g.name} · {g.id.split("/").pop()}
        </option>
      ));
  const rest = b.equipment.filter((e) => e.slot !== slot);
  async function applyItem() {
    if (!c.classId) {
      X("INPUT");
      return;
    }
    const id = ++seq.current;
    const equipment = [...rest, { slot, itemText: draft }];
    B(true);
    try {
      const response = await fetch("/api/v1/calculations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...empty, character: c, equipment }),
      });
      if (!response.ok) throw Error();
      const preview = resultSchema.parse(await response.json());
      if (seq.current !== id) return;
      if (!preview.stats) {
        X(preview.warnings[0] ?? "ITEM");
        return;
      }
      edit({ equipment });
    } catch {
      if (seq.current === id) X("ITEM");
    } finally {
      B(false);
    }
  }
  const saved = b.equipment.find((e) => e.slot === slot)?.itemText ?? "";
  return (
    <>
      <header>
        <strong>PoE2 DPS</strong>
        {source && (
          <button onClick={() => showNative(!native)}>
            {native
              ? l("편집기 열기", "Open editor")
              : l("원본 DPS · 수량 변경", "Original DPS · counts")}
          </button>
        )}
        {!native && (
          <>
            <input
              placeholder={l("캐릭터 이름", "Character name")}
              value={c.name}
              onChange={(e) => character({ name: e.target.value })}
            />
            <select
              aria-label={l("직업", "Class")}
              value={c.classId ?? ""}
              onChange={(e) =>
                character({
                  classId: Number(e.target.value) || undefined,
                  ascendancy: undefined,
                })
              }
            >
              <option value="">{l("직업 선택", "Class")}</option>
              {classes.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
            <label>
              Lv{" "}
              <input
                type="number"
                min={1}
                max={100}
                value={c.level}
                onChange={(e) => character({ level: +e.target.value })}
              />
            </label>
          </>
        )}
        <Importer
          en={en}
          disabled={busy}
          dirty={b !== empty || !!draft}
          apply={acceptImport}
        />
        <button onClick={() => E(!en)}>{en ? "KO" : "EN"}</button>
      </header>
      {source && (
        <div hidden={!native}>
          <Original key={generation} text={source} en={en} />
        </div>
      )}
      <div hidden={native}>
        {imported && (
          <aside>
            {l("가져온 원본", "Imported from")} ·{" "}
            {imported.source.toUpperCase()} · {imported.baseClass}{" "}
            {imported.ascendancy} {imported.league} ·{" "}
            {l(
              "편집용 변환본입니다. 누락된 옵션과 수량을 확인하세요.",
              "Editable conversion. Check omissions and counts.",
            )}
          </aside>
        )}
        {missing && (
          <p role="alert">
            {l("PoB2 데이터 필요", "PoB2 data required")} · npm run import:pob
          </p>
        )}
        <main>
          <section>
            <h2>{l("캐릭터 스펙", "Character stats")}</h2>
            {stale && result && (
              <mark>{l("이전 결과", "Previous result")}</mark>
            )}
            <input
              placeholder={l("능력치 검색", "Filter stats")}
              value={filter}
              onChange={(e) => F(e.target.value)}
            />
            {Object.entries(labels)
              .filter(([k, v]) =>
                (k + v).toLowerCase().includes(filter.toLowerCase()),
              )
              .map(([k, v]) => (
                <p className="row" key={k}>
                  {l(v, k)}
                  <b>
                    {result?.stats?.[k] ?? "—"}
                    {k.endsWith("Resist") && result?.stats?.[k] != null
                      ? "%"
                      : ""}
                  </b>
                </p>
              ))}
          </section>
          <section>
            <nav>
              {[
                l("패시브", "Passives"),
                l("스킬 젬", "Gems"),
                l("장비", "Equipment"),
              ].map((s, i) => (
                <button key={i} aria-pressed={tab === i} onClick={() => T(i)}>
                  {s}
                </button>
              ))}
            </nav>
            {tab === 0 ? (
              <PassiveEditor
                selected={b.passiveNodeIds}
                onChange={(passiveNodeIds) => edit({ passiveNodeIds })}
                en={en}
                classId={c.classId}
              />
            ) : tab === 1 ? (
              <>
                <p>
                  {l(
                    "보조 젬은 1레벨입니다. 호환성 및 획득 조건은 미검증입니다.",
                    "Supports use level 1. Compatibility and availability unverified.",
                  )}
                </p>
                <input
                  placeholder={l("영문 젬 검색", "Search gems")}
                  value={q}
                  onChange={(e) => Q(e.target.value)}
                />
                <select
                  value=""
                  onChange={(e) =>
                    edit({
                      skillGroups: [
                        ...groups,
                        {
                          skillId: e.target.value,
                          level: 1,
                          quality: 0,
                          minionCount: 1,
                          supports: [],
                        },
                      ],
                    })
                  }
                >
                  <option disabled value="">
                    {l("스킬 추가", "Add skill")}
                  </option>
                  {options(false)}
                </select>
                {groups.map((s, i) => (
                  <fieldset key={i}>
                    <select
                      value={s.skillId}
                      onChange={(e) =>
                        change(i, { skillId: e.target.value, minionCount: 1 })
                      }
                    >
                      {options(false, s.skillId)}
                    </select>
                    <button
                      onClick={() =>
                        edit({ skillGroups: groups.filter((_, j) => j !== i) })
                      }
                    >
                      {l("삭제", "Remove")}
                    </button>
                    <p>
                      <label>
                        Lv{" "}
                        <input
                          type="number"
                          min={1}
                          max={gems.find((g) => g.id === s.skillId)?.max}
                          value={s.level}
                          onChange={(e) =>
                            change(i, { level: +e.target.value })
                          }
                        />
                      </label>
                      <label>
                        {l("품질", "Quality")}{" "}
                        <input
                          type="number"
                          min={0}
                          max={23}
                          value={s.quality ?? 0}
                          onChange={(e) =>
                            change(i, { quality: +e.target.value })
                          }
                        />
                      </label>
                      {gems.find((g) => g.id === s.skillId)?.kind ===
                        "minion" && (
                        <label>
                          {l("수량", "Count")}{" "}
                          <input
                            type="number"
                            min={1}
                            max={100}
                            value={s.minionCount}
                            onChange={(e) =>
                              change(i, { minionCount: +e.target.value })
                            }
                          />
                        </label>
                      )}
                    </p>
                    {s.supports.map((v, j) => (
                      <div key={j}>
                        <select
                          value={v}
                          onChange={(e) =>
                            change(i, {
                              supports: s.supports.map((a, k) =>
                                k === j ? e.target.value : a,
                              ),
                            })
                          }
                        >
                          {options(true, v)}
                        </select>
                        <button
                          onClick={() =>
                            change(i, {
                              supports: s.supports.filter((_, k) => k !== j),
                            })
                          }
                        >
                          −
                        </button>
                      </div>
                    ))}
                    {s.supports.length < 5 && (
                      <select
                        value=""
                        onChange={(e) =>
                          change(i, {
                            supports: [...s.supports, e.target.value],
                          })
                        }
                      >
                        <option disabled value="">
                          {l("보조 추가", "Add support")}
                        </option>
                        {options(true)}
                      </select>
                    )}
                  </fieldset>
                ))}
              </>
            ) : (
              <>
                <p>
                  {l(
                    "영문 PoB 장비 텍스트 · 옵션 인식은 일부 누락될 수 있습니다.",
                    "English PoB item text. Some modifiers may be ignored.",
                  )}
                </p>
                <select
                  disabled={busy}
                  value={slot}
                  onChange={(e) => {
                    L(e.target.value);
                    D(
                      b.equipment.find((x) => x.slot === e.target.value)
                        ?.itemText ?? "",
                    );
                  }}
                >
                  {[
                    "Helmet",
                    "Body Armour",
                    "Gloves",
                    "Boots",
                    "Amulet",
                    "Ring 1",
                    "Ring 2",
                    "Belt",
                    "Weapon 1",
                    "Weapon 2",
                  ].map((v) => (
                    <option key={v} value={v}>
                      {v}
                      {b.equipment.some((x) => x.slot === v) ? " ✓" : ""}
                    </option>
                  ))}
                </select>
                <select
                  value=""
                  onChange={(e) =>
                    D(
                      "Rarity: Rare\nCustom Item\n" +
                        e.target.value +
                        "\nImplicits: 0\n",
                    )
                  }
                >
                  <option disabled value="">
                    {l("베이스 선택", "Choose base")}
                  </option>
                  {items.map((x) => (
                    <option value={x.name} key={x.id}>
                      {x.name} · {x.type}
                    </option>
                  ))}
                </select>
                <textarea
                  rows={14}
                  disabled={busy}
                  value={draft}
                  onChange={(e) => D(e.target.value)}
                />
                <button disabled={busy || !draft.trim()} onClick={applyItem}>
                  {l("적용", "Apply")}
                </button>
                <button onClick={() => D(saved)}>{l("취소", "Cancel")}</button>
                <button
                  onClick={() => {
                    D("");
                    edit({ equipment: rest });
                  }}
                >
                  {l("제거", "Remove")}
                </button>
              </>
            )}
          </section>
          <section>
            <h2>{l("DPS 분석", "DPS analysis")}</h2>
            {stale && result && (
              <mark>{l("이전 결과", "Previous result")}</mark>
            )}
            <p>{l("이론 전체 DPS", "Theoretical total DPS")}</p>
            <output>{result?.totalDps ?? "—"}</output>
            {result?.skills?.map((s, i) => (
              <p key={i}>
                {s.name}
                <br />
                {s.skill}
                <br />
                {s.dps} × {s.count}
                {s.components.map((v, j) => (
                  <span key={j}>
                    <br />+ {v.dps} · {v.name}
                  </span>
                ))}
                <br />
                <strong>
                  {l("기여 DPS", "Contribution")} {s.contribution}
                </strong>
                {s.spirit != null && (
                  <>
                    <br />
                    {l("정신력 점유", "Spirit reserved")} {s.spirit}
                  </>
                )}
              </p>
            ))}
            <p>
              <label>
                <input
                  type="checkbox"
                  checked={auto}
                  onChange={(e) => A(e.target.checked)}
                />
                {l("자동 계산", "Auto")}
              </label>
            </p>
            <button disabled={busy} onClick={calculate}>
              {busy ? l("계산 중", "Calculating") : l("수동 계산", "Calculate")}
            </button>
            <p role="status">
              {error
                ? warnings[error]
                : result?.status === "unsupported"
                  ? l("DPS 미지원", "DPS unsupported")
                  : result && !stale
                    ? l("계산 완료", "Calculated")
                    : ""}
            </p>
            {result?.warnings.map((w) => (
              <p key={w}>{warnings[w] ?? w}</p>
            ))}
            <small>
              {l(
                "PoB2 기본 조건 · 실제 전투 및 빌드 유효성 미검증",
                "PoB2 defaults · combat and build validity unverified",
              )}
            </small>
          </section>
        </main>
        <footer>
          {l(
            "작업 내용은 새로고침 시 사라집니다.",
            "Refreshing clears this build.",
          )}
        </footer>
      </div>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
