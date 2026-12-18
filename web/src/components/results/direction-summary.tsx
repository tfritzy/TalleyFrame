import { directionAngle, type LineRegion } from "@/lib/core/counting";
import { DirectionArrow, directionWords } from "../direction-arrow";
import { DIRECTION_COLORS } from "../region-colors";
import { RegionEditor } from "../region-editor";

interface Props {
  image: string | null;
  aspect: number;
  line: LineRegion;
  forward: number;
  backward: number;
  heading?: { forward: number | null; backward: number | null };
  unit?: string;
}

const angleOf = (line: LineRegion, dir: "forward" | "backward", aspect: number, heading?: Props["heading"]): number =>
  heading?.[dir] ?? directionAngle(line, dir, aspect);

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
  heading,
  alt = "",
  at = 0.5,
  boxes = [],
}: Omit<Props, "unit"> & { alt?: string; at?: number; boxes?: FrameBox[] }) => (
  <RegionEditor
    aspect={aspect}
    regions={[line]}
    counts={{ [line.id]: { forward, backward } }}
    headings={heading ? { [line.id]: heading } : undefined}
    markAt={at}
    boxes={boxes.map((b) => ({ ...b, label: "" }))}
  >
    {image && <img src={image} alt={alt} className="h-full w-full object-cover" />}
  </RegionEditor>
);

export const DirectionRows = ({ aspect, line, forward, backward, heading }: Omit<Props, "image" | "unit">) => {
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
            <DirectionArrow
              angle={angleOf(line, r.dir, aspect, heading)}
              color={r.color}
              size={18}
              label={r.name ? undefined : directionWords(angleOf(line, r.dir, aspect, heading))}
            />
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
