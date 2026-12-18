import { useEffect, useRef, useState } from "react";
import { characterList, importResult, type Imported } from "@poe2dps/shared";
const path = "/api/v1/characters";
async function request(route: string, body?: unknown) {
  const response = await fetch(
    path + "/" + route,
    body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : { cache: "no-store" },
  );
  const json = await response.json();
  if (!response.ok) throw Error(json.error || "NETWORK");
  return json;
}
export function Importer({
  en,
  apply,
  dirty,
  disabled,
}: {
  en: boolean;
  apply: (value: Imported, original?: string) => void;
  dirty: boolean;
  disabled: boolean;
}) {
  const l = (ko: string, eng: string) => (en ? eng : ko);
  const modal = useRef<HTMLDialogElement>(null);
  const [configured, config] = useState(false),
    [connected, connect] = useState(false);
  const [text, input] = useState(""),
    [error, fail] = useState(""),
    [loading, busy] = useState(false);
  const [list, update] = useState<
    ReturnType<typeof characterList.parse>["characters"]
  >([]);
  const [name, pick] = useState(""),
    [preview, show] = useState<Imported>();
  const epoch = useRef(0);
  const labels: Record<string, string> = {
    CONFIG: l(
      "PoB2 설정 및 전투 조건은 가져오지 않습니다.",
      "PoB2 configuration and combat settings are excluded.",
    ),
    SPECIAL: l(
      "패시브 변형·퀘스트 보너스는 제외됩니다.",
      "Passive overrides and quest bonuses are excluded.",
    ),
    COUNTS: l(
      "소환수 수량과 보조 젬을 확인하세요. 수량 미상은 1로 시작합니다.",
      "Check supports and minion counts. Missing counts start at one.",
    ),
    ITEMS: l("일부 슬롯·주얼·장비 제외", "Some gear, slots or jewels omitted"),
    GEMS: l("일부 젬 제외 또는 미인식", "Some gems omitted or unknown"),
    SUPPORT_LEVEL: l(
      "보조 젬은 레벨 1, 품질 0으로 계산",
      "Supports use level 1 and zero quality",
    ),
    SETS: l(
      "무기 세트별 패시브를 한 목록에 표시",
      "Weapon-specific passives merged for display",
    ),
    ASCENDANCY: l("전직은 조회만 지원", "Ascendancy is view-only"),
    NODES: l("트리 버전 또는 노드 불일치", "Tree version or node mismatch"),
    NETWORK: l("서버 연결 실패", "Network failure"),
    LOGIN: l("GGG 로그인이 필요합니다.", "Connect to GGG first."),
    DENIED: l("캐릭터 접근 권한이 없습니다.", "Character access denied."),
    NOT_FOUND: l("캐릭터를 찾지 못했습니다.", "Character not found."),
    LIMIT: l(
      "GGG 요청 제한입니다. 잠시 후 다시 시도하세요.",
      "GGG rate limit. Retry later.",
    ),
    BUSY: l("다른 가져오기가 진행 중입니다.", "Another import is running."),
    DATA: l("로컬 PoB2 데이터가 필요합니다.", "Local PoB2 data required."),
    FORMAT: l(
      "변환 실패. PoB2 원본 코드·XML 또는 GGG 캐릭터 JSON을 확인하세요.",
      "Check the PoB2 code, XML or GGG character JSON.",
    ),
    GGG: l("GGG 조회 실패", "GGG request failed"),
  };
  async function run(fn: () => Promise<() => void>) {
    const id = ++epoch.current;
    fail("");
    busy(true);
    show(undefined);
    try {
      const commit = await fn();
      if (id === epoch.current) commit();
    } catch (e) {
      if (id === epoch.current) {
        const msg = e instanceof Error ? e.message : "NETWORK";
        fail(labels[msg] ? msg : "NETWORK");
        if (msg === "LOGIN") {
          connect(false);
          update([]);
          pick("");
        }
      }
    } finally {
      if (id === epoch.current) busy(false);
    }
  }
  function status() {
    request("status")
      .then((s) => {
        config(s.configured);
        connect(s.connected);
        if (!s.connected) {
          update([]);
          pick("");
        }
      })
      .catch(() => fail("NETWORK"));
  }
  useEffect(() => {
    const check = () => {
      if (modal.current?.open) status();
    };
    window.addEventListener("focus", check);
    return () => window.removeEventListener("focus", check);
  }, []);
  function load(body: unknown) {
    run(async () => {
      const result = importResult.parse(await request("import", body));
      return () => show(result);
    });
  }
  function close() {
    epoch.current++;
    modal.current?.close();
    show(undefined);
    input("");
    update([]);
    pick("");
    fail("");
    busy(false);
  }
  const b = preview?.build;
  return (
    <>
      <button
        disabled={disabled}
        onClick={() => {
          modal.current?.showModal();
          status();
        }}
      >
        {l("캐릭터 가져오기", "Import character")}
      </button>
      <dialog
        ref={modal}
        onCancel={(e) => {
          e.preventDefault();
          close();
        }}
      >
        <div className="row">
          <h2>{l("캐릭터 가져오기", "Import character")}</h2>
          <button aria-label={l("닫기", "Close")} onClick={close}>
            ×
          </button>
        </div>
        <fieldset disabled={loading}>
          <legend>{l("GGG 본인 계정 · PoE2", "My GGG account · PoE2")}</legend>
          {!configured ? (
            <p>
              {l(
                "등록된 공개 OAuth 클라이언트가 없습니다. 아래에서 PoB2 데이터를 가져올 수 있습니다.",
                "No registered public OAuth client. Import PoB2 data below.",
              )}
            </p>
          ) : (
            <>
              {!connected ? (
                <a
                  href={path + "/login"}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {l("GGG 로그인", "Connect to GGG")}
                </a>
              ) : (
                <button
                  onClick={() =>
                    run(async () => {
                      await request("logout", {});
                      return () => {
                        connect(false);
                        update([]);
                        pick("");
                      };
                    })
                  }
                >
                  {l("연결 해제", "Disconnect")}
                </button>
              )}
              <button
                onClick={() =>
                  run(async () => {
                    const result = characterList.parse(await request("list"));
                    return () => {
                      connect(true);
                      update(result.characters);
                      pick(result.characters[0]?.name ?? "");
                      if (!result.characters.length) fail("NOT_FOUND");
                    };
                  })
                }
              >
                {l("캐릭터 목록 조회", "Load characters")}
              </button>
              {list.length > 0 && (
                <>
                  <select
                    value={name}
                    onChange={(e) => {
                      pick(e.target.value);
                      show(undefined);
                    }}
                  >
                    {list.map((x) => (
                      <option value={x.name} key={x.name}>
                        {x.name} · Lv {x.level} {x.class} · {x.league}
                      </option>
                    ))}
                  </select>
                  <button onClick={() => load({ source: "ggg", name })}>
                    {l("선택 캐릭터 조회", "Preview character")}
                  </button>
                </>
              )}
            </>
          )}
        </fieldset>
        <fieldset disabled={loading}>
          <legend>{l("로컬 가져오기", "Local import")}</legend>
          <p>
            {l(
              "PoB2에서 캐릭터를 불러온 뒤 생성한 공유 코드 또는 저장한 XML 파일을 사용하세요. URL과 로그인 토큰은 입력하지 마세요.",
              "Use a PoB2 export code or saved XML after importing your character. Do not paste URLs or login tokens.",
            )}
          </p>
          <input
            type="file"
            accept=".xml,.json,.txt"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              input("");
              if (f)
                run(async () => {
                  if (f.size > 4_000_000) throw Error("FORMAT");
                  const value = await f.text();
                  return () => input(value);
                });
            }}
          />
          <textarea
            rows={4}
            placeholder="PoB2 code / XML / GGG JSON"
            value={text}
            onChange={(e) => {
              show(undefined);
              fail("");
              input(e.target.value);
            }}
          />
          <button
            disabled={!text.trim()}
            onClick={() => load({ source: "local", text })}
          >
            {l("미리보기", "Preview")}
          </button>
        </fieldset>
        <p role="status">
          {loading ? l("불러오는 중…", "Loading…") : labels[error]}
        </p>
        {preview && b && (
          <>
            <h3>
              {b.character.name || "PoB2"} · Lv {b.character.level}{" "}
              {preview.baseClass} {preview.ascendancy} {preview.league}
            </h3>
            <p>
              {preview.source === "pob" && (
                <strong>
                  {l(
                    "별도 편집기 변환 결과 · ",
                    "Separate editor conversion · ",
                  )}
                </strong>
              )}
              {l("패시브", "Passives")} {b.passiveNodeIds.length} ·{" "}
              {l("스킬 그룹", "Skill groups")} {b.skillGroups.length} ·{" "}
              {l("장비", "Items")} {b.equipment.length}
            </p>
            <ul>
              {preview.warnings.map((w) => (
                <li key={w}>{labels[w] ?? w}</li>
              ))}
            </ul>
            <p>
              {l(
                "편집기에는 지원 항목만 적용합니다. PoB2 코드는 원본 설정으로 별도 계산합니다.",
                "Editor imports supported fields. PoB2 codes also use the original build for calculation.",
              )}
            </p>
            <button
              disabled={disabled}
              onClick={() => {
                if (
                  dirty &&
                  !confirm(
                    l(
                      "현재 빌드와 장비 초안을 교체할까요?",
                      "Replace the current build and draft?",
                    ),
                  )
                )
                  return;
                apply(preview, preview.source === "pob" ? text : undefined);
                close();
              }}
            >
              {preview.source === "pob"
                ? l("원본 DPS 계산", "Calculate original DPS")
                : l("빌드 적용", "Apply build")}
            </button>
          </>
        )}
      </dialog>
    </>
  );
}
