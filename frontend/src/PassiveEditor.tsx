import { useEffect, useMemo, useRef, useState } from "react";
import type { Passive as Node } from "@poe2dps/shared";

export function PassiveEditor({
  selected,
  onChange,
  en,
  classId,
}: {
  classId?: number;
  selected: number[];
  onChange: (v: number[]) => void;
  en: boolean;
}) {
  const [all, S] = useState<Node[]>([]),
    [error, E] = useState(false),
    [query, Q] = useState(""),
    [graph, G] = useState(true),
    [zoom, Z] = useState(0.015),
    [pan, P] = useState({ x: 0, y: 0 }),
    [focus, F] = useState<Node | null>(null),
    [atlas, A] = useState<HTMLImageElement[]>([]);
  const [only, O] = useState(false),
    [limit, U] = useState(200),
    [tree, H] = useState("*");
  const canvas = useRef<HTMLCanvasElement>(null),
    drag = useRef<{
      x: number;
      y: number;
      px: number;
      py: number;
      moved: boolean;
    } | null>(null);
  const l = (ko: string, eng: string) => (en ? eng : ko);
  useEffect(() => {
    const c = new AbortController();
    fetch("/api/v1/game-data/passives", { signal: c.signal })
      .then((r) => {
        if (!r.ok) throw Error();
        return r.json();
      })
      .then(S)
      .catch(() => {
        if (!c.signal.aborted) E(true);
      });
    const imgs = [
      "skills.webp",
      "skills-disabled.webp",
      "mastery-effect-active.webp",
      "mastery-effect-disabled.webp",
    ].map((f) => {
      const i = new Image();
      i.src = "/api/v1/game-data/assets/" + f;
      return i;
    });
    Promise.all(imgs.map((i) => i.decode()))
      .then(() => A(imgs))
      .catch(() => {});
    return () => c.abort();
  }, []);
  const nodes = useMemo(
    () => all.filter((n) => tree === "*" || (n.ascendancyId ?? "") === tree),
    [all, tree],
  );
  const map = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]),
    chosen = useMemo(() => new Set(selected), [selected]);
  const matches = useMemo(
    () =>
      nodes.filter(
        (n) =>
          (!only || chosen.has(n.id)) &&
          (n.id + " " + n.name + " " + n.stats.join(" "))
            .toLowerCase()
            .includes(query.toLowerCase()),
      ),
    [nodes, query, chosen, only],
  );
  function toggle(n: Node) {
    F(n);
    if (n.start || n.mastery) return;
    onChange(
      chosen.has(n.id)
        ? selected.filter((id) => id !== n.id)
        : [...selected, n.id],
    );
  }
  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    const draw = () => {
      const w = c.clientWidth,
        h = c.clientHeight;
      if (!w || !h) return;
      const ratio = devicePixelRatio || 1;
      c.width = w * ratio;
      c.height = h * ratio;
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.fillStyle = "#101010";
      ctx.fillRect(0, 0, w, h);
      const pos = (n: Node) => [
        w / 2 + pan.x + n.x * zoom,
        h / 2 + pan.y + n.y * zoom,
      ];
      for (const n of nodes) {
        const [x, y] = pos(n);
        for (const id of n.neighbors) {
          if (id <= n.id) continue;
          const other = map.get(id);
          if (!other) continue;
          const [a, b] = pos(other);
          ctx.strokeStyle =
            chosen.has(n.id) && chosen.has(id) ? "#d5b67a" : "#48443c";
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(a, b);
          ctx.stroke();
        }
      }
      for (const n of nodes) {
        const [x, y] = pos(n);
        if (x < -20 || y < -20 || x > w + 20 || y > h + 20) continue;
        const size = Math.max(4, Math.min(32, zoom * 300));
        const active = chosen.has(n.id),
          f = active ? n.active : n.inactive,
          img = atlas[(n.mastery ? 2 : 0) + (active ? 0 : 1)];
        if (f && img)
          ctx.drawImage(
            img,
            f.x,
            f.y,
            f.w,
            f.h,
            x - size / 2,
            y - size / 2,
            size,
            size,
          );
        else {
          ctx.fillStyle = active ? "#d5b67a" : "#777";
          ctx.beginPath();
          ctx.arc(x, y, size / 2, 0, Math.PI * 2);
          ctx.fill();
        }
        if (
          ((query || only) && matches.includes(n)) ||
          focus?.id === n.id ||
          (classId && n.classes.includes(classId))
        ) {
          ctx.strokeStyle = "#ffdc65";
          ctx.strokeRect(x - size / 2, y - size / 2, size, size);
        }
      }
    };
    draw();
    const observer = new ResizeObserver(draw);
    observer.observe(c);
    return () => observer.disconnect();
  }, [
    nodes,
    map,
    chosen,
    zoom,
    pan,
    atlas,
    query,
    matches,
    focus,
    graph,
    only,
    classId,
  ]);
  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    function wheel(e: WheelEvent) {
      e.preventDefault();
      const r = canvas.current!.getBoundingClientRect(),
        x = e.clientX - r.left - r.width / 2,
        y = e.clientY - r.top - r.height / 2,
        next = Math.max(
          0.005,
          Math.min(0.5, zoom * Math.exp(-e.deltaY * 0.001)),
        );
      P({
        x: x - ((x - pan.x) * next) / zoom,
        y: y - ((y - pan.y) * next) / zoom,
      });
      Z(next);
    }
    c.addEventListener("wheel", wheel, { passive: false });
    return () => c.removeEventListener("wheel", wheel);
  }, [graph, zoom, pan, error]);
  return (
    <>
      <div>
        <select
          value={tree}
          onChange={(e) => {
            H(e.target.value);
            F(null);
            Z(0.015);
            P({ x: 0, y: 0 });
          }}
        >
          <option value="*">{l("전체", "All")}</option>
          <option value="">{l("일반", "Main")}</option>
          {[...new Set(all.map((n) => n.ascendancyId))]
            .sort()
            .map((id) => id && <option key={id}>{id}</option>)}
        </select>
        <label>
          <input
            type="checkbox"
            checked={only}
            onChange={(e) => O(e.target.checked)}
          />
          {l("선택만", "Selected")}
        </label>
        <button onClick={() => G(!graph)}>
          {graph ? l("목록", "List") : l("트리", "Tree")}
        </button>
        <input
          value={query}
          onChange={(e) => Q(e.target.value)}
          placeholder={l("영문 이름/효과 검색", "Search English name/effect")}
        />
        <span>
          {selected.length} {l("선택", "selected")}
        </span>
      </div>
      <p>
        {l(
          "실험용 자유 편집: 연결·포인트 규칙 미검증, 한국어 게임 데이터 미연동",
          "Experimental free editing: allocation rules unverified",
        )}
      </p>
      {error ? (
        <p>{l("패시브 데이터 가져오기 필요", "Import passive data first")}</p>
      ) : graph ? (
        <>
          <button onClick={() => Z((z) => Math.min(0.3, z * 1.3))}>+</button>
          <button onClick={() => Z((z) => Math.max(0.005, z / 1.3))}>−</button>
          <button
            onClick={() => {
              Z(0.015);
              P({ x: 0, y: 0 });
            }}
          >
            {l("초기화", "Reset view")}
          </button>
          <canvas
            ref={canvas}
            style={{ width: "100%", height: 480, touchAction: "none" }}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              drag.current = {
                x: e.clientX,
                y: e.clientY,
                px: pan.x,
                py: pan.y,
                moved: false,
              };
            }}
            onPointerMove={(e) => {
              const d = drag.current;
              if (!d) return;
              const dx = e.clientX - d.x,
                dy = e.clientY - d.y;
              if (Math.hypot(dx, dy) > 4) d.moved = true;
              if (d.moved) P({ x: d.px + dx, y: d.py + dy });
            }}
            onPointerUp={(e) => {
              const d = drag.current;
              drag.current = null;
              if (!d || d.moved) return;
              const r = e.currentTarget.getBoundingClientRect();
              const x = e.clientX - r.left - r.width / 2 - pan.x,
                y = e.clientY - r.top - r.height / 2 - pan.y;
              let best: Node | undefined,
                dist = 12;
              for (const n of nodes) {
                const v = Math.hypot(n.x * zoom - x, n.y * zoom - y);
                if (v < dist) {
                  dist = v;
                  best = n;
                }
              }
              if (best) toggle(best);
            }}
            onPointerCancel={() => {
              drag.current = null;
            }}
          />
        </>
      ) : null}
      {(!graph || query || only) && (
        <div style={{ maxHeight: 240, overflow: "auto" }}>
          {matches.slice(0, limit).map((n) => (
            <div key={n.id}>
              <button disabled={n.start || n.mastery} onClick={() => toggle(n)}>
                {chosen.has(n.id) ? "−" : "+"}
              </button>
              <button
                onClick={() => {
                  F(n);
                  P({ x: -n.x * zoom, y: -n.y * zoom });
                  G(true);
                }}
              >
                {n.name || n.id}
              </button>
            </div>
          ))}
          {matches.length > limit && (
            <button onClick={() => U(limit + 200)}>
              {l("더 보기", "More")}
            </button>
          )}
        </div>
      )}
      {focus && (
        <p>
          #{focus.id} {focus.name} · {focus.neighbors.join(", ")} ·{" "}
          {focus.stats.join(" / ")}
        </p>
      )}
    </>
  );
}
