import Link from "next/link";
import { DirectionArrow, directionWords } from "../direction-arrow";
import { DIRECTION_COLORS } from "../region-colors";
import { LineFrame } from "../results/direction-summary";
import { DEMO } from "@/lib/content/demo";

export const DemoFrame = () => (
  <figure className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
    <LineFrame
      image={DEMO.image}
      aspect={DEMO.aspect}
      line={DEMO.line}
      forward={DEMO.forward}
      backward={DEMO.backward}
      heading={DEMO.heading}
      at={0.86}
      alt="A security camera view of a driveway, with a counting line across it and two cars crossing in opposite directions"
      boxes={DEMO.boxes.map((b) => ({ ...b, color: DIRECTION_COLORS[b.dir] }))}
    />
    <figcaption className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3">
      <div className="flex items-baseline gap-3">
        <span className="tabular text-2xl font-semibold text-gray-900">{DEMO.total}</span>
        <span className="text-sm text-gray-700">vehicles in {DEMO.minutes} minutes</span>
        <span className="tabular flex items-center gap-2 text-sm text-gray-600">
          <span className="flex items-center gap-0.5">
            <DirectionArrow angle={DEMO.heading.forward} color={DIRECTION_COLORS.forward} size={14} label={directionWords(DEMO.heading.forward)} />
            {DEMO.forward}
          </span>
          <span className="flex items-center gap-0.5">
            <DirectionArrow angle={DEMO.heading.backward} color={DIRECTION_COLORS.backward} size={14} label={directionWords(DEMO.heading.backward)} />
            {DEMO.backward}
          </span>
        </span>
      </div>
      <Link href="/demo" className="link text-sm font-medium text-gray-900">
        Open this report
      </Link>
    </figcaption>
  </figure>
);
