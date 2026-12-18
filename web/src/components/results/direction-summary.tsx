import { directionAngle, type LineRegion } from "@/lib/core/counting";
import { DirectionArrow, directionWords } from "../direction-arrow";
import { DIRECTION_COLORS, LINE_COLOR } from "../region-colors";

interface Props {
  image: string | null;
  aspect: number;
  line: LineRegion;
  forward: number;
  backward: number;
  unit?: string;
}

interface FrameBox {
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
}

export const LineFrame = ({
  image,
  aspect,
  line,
  forward,
  backward,
  alt = "",
  at = 0.5,
  boxes = [],
  scale = 1,
}: Omit<Props, "unit"> & { alt?: string; at?: number; boxes?: FrameBox[]; scale?: number }) => {
  const W = 1000;
  const H = W / aspect;
  const a = { x: line.a.x * W, y: line.a.y * H };
  const b = { x: line.b.x * W, y: line.b.y * H };
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const n = { x: -dy / len, y: dx / len };
  const mid = { x: a.x + (b.x - a.x) * at, y: a.y + (b.y - a.y) * at };
  const reach = Math.min(130, H * 0.26) * scale;
  const arrow = (sign: 1 | -1, color: string, value: number) => {
    const tip = { x: mid.x + sign * n.x * reach, y: mid.y + sign * n.y * reach };
    const base = { x: mid.x + sign * n.x * 14, y: mid.y + sign * n.y * 14 };
    const head = 34 * scale;
    const half = 24 * scale;
    const back = { x: tip.x - sign * n.x * head, y: tip.y - sign * n.y * head };
    const ux = -n.y;
    const uy = n.x;
    const pts = `${tip.x},${tip.y} ${back.x + ux * half},${back.y + uy * half} ${back.x - ux * half},${back.y - uy * half}`;
    const r = 46 * scale;
    const spot = { x: tip.x + sign * n.x * (r + 14 * scale), y: tip.y + sign * n.y * (r + 14 * scale) };
    return (
      <g key={sign}>
        <path d={`M${base.x} ${base.y} L${back.x} ${back.y}`} stroke="white" strokeWidth={24 * scale} strokeLinecap="round" />
        <polygon points={pts} fill="white" stroke="white" strokeWidth={10 * scale} strokeLinejoin="round" />
        <path d={`M${base.x} ${base.y} L${back.x} ${back.y}`} stroke={color} strokeWidth={14 * scale} strokeLinecap="round" />
        <polygon points={pts} fill={color} />
        <circle cx={spot.x} cy={spot.y} r={r} fill={color} stroke="white" strokeWidth={6 * scale} />
        <text x={spot.x} y={spot.y + 15 * scale} textAnchor="middle" fontSize={(value >= 1000 ? 30 : 42) * scale} fontWeight={700} fill="white">
          {value.toLocaleString("en-US")}
        </text>
      </g>
    );
  };
  return (
    <div className="relative w-full overflow-hidden rounded-lg bg-gray-800" style={{ aspectRatio: String(aspect) }}>
      {image && <img src={image} alt={alt} className="absolute inset-0 h-full w-full object-cover" />}
      <svg viewBox={`0 0 ${W} ${H}`} className="absolute inset-0 h-full w-full" aria-hidden="true">
        {boxes.map((bx, i) => (
          <g key={i}>
            <rect x={bx.x * W} y={bx.y * H} width={bx.w * W} height={bx.h * H} rx={4} fill="none" stroke="#16181d" strokeWidth={7} opacity={0.5} />
            <rect x={bx.x * W} y={bx.y * H} width={bx.w * W} height={bx.h * H} rx={4} fill="none" stroke={bx.color} strokeWidth={4} />
          </g>
        ))}
        <line x1={a.x} x2={b.x} y1={a.y} y2={b.y} stroke="#16181d" strokeWidth={20 * scale} strokeLinecap="round" opacity={0.85} />
        <line x1={a.x} x2={b.x} y1={a.y} y2={b.y} stroke={LINE_COLOR} strokeWidth={11 * scale} strokeLinecap="round" />
        {arrow(1, DIRECTION_COLORS.forward, forward)}
        {arrow(-1, DIRECTION_COLORS.backward, backward)}
      </svg>
    </div>
  );
};

export const DirectionRows = ({ aspect, line, forward, backward }: Omit<Props, "image" | "unit">) => {
  const total = Math.max(1, forward + backward);
  const rows = [
    { dir: "forward" as const, value: forward, color: DIRECTION_COLORS.forward, name: line.forwardName?.trim() },
    { dir: "backward" as const, value: backward, color: DIRECTION_COLORS.backward, name: line.backwardName?.trim() },
  ];
  return (
    <ul className="space-y-3">
      {rows.map((r) => (
        <li key={r.dir} className="flex items-center gap-3">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full" style={{ background: `${r.color}14` }}>
            <DirectionArrow angle={directionAngle(line, r.dir, aspect)} color={r.color} size={18} label={r.name ? undefined : directionWords(directionAngle(line, r.dir, aspect))} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex items-baseline gap-2">
              <span className="tabular text-lg font-semibold leading-none text-gray-900">{r.value.toLocaleString("en-US")}</span>
              {r.name && <span className="min-w-0 truncate text-sm text-gray-700">{r.name}</span>}
              <span className="tabular ml-auto text-sm text-gray-500">{Math.round((r.value / total) * 100)}%</span>
            </span>
            <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-gray-100">
              <span className="block h-full rounded-full" style={{ width: `${(r.value / total) * 100}%`, background: r.color }} />
            </span>
          </span>
        </li>
      ))}
    </ul>
  );
};
