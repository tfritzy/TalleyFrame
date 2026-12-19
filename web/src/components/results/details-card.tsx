import type { CountEvent } from "@/lib/core/counting";
import { SWATCHES, detailBreakdowns, type DetailGroup } from "@/lib/core/details";
import { capitalize, plural } from "@/lib/core/text";
import { cardClass } from "../ui";

const TITLES: Record<DetailGroup["field"], string> = {
  kind: "Type",
  color: "Color",
  moving: "Getting around",
  tags: "Also",
};

const Group = ({ group, total }: { group: DetailGroup; total: number }) => {
  const rows = group.rows.slice(0, 8);
  const top = Math.max(1, ...rows.map((r) => r.count));
  return (
    <div>
      <h4 className="text-sm font-medium text-gray-600">{TITLES[group.field]}</h4>
      <ul className="mt-2 space-y-2">
        {rows.map((r) => (
          <li key={r.key}>
            <div className="flex items-baseline justify-between gap-2 text-sm">
              <span className="flex min-w-0 items-center gap-1.5 text-gray-800">
                {group.field === "color" && (
                  <span className="h-3 w-3 shrink-0 rounded-full border border-gray-300" style={{ background: SWATCHES[r.key] ?? "#e5e7eb" }} aria-hidden="true" />
                )}
                <span className="truncate">{r.label}</span>
              </span>
              <span className="tabular shrink-0 text-gray-900">
                <span className="font-semibold">{r.count.toLocaleString("en-US")}</span>
                <span className="ml-1.5 text-gray-500">{Math.round((r.count / Math.max(1, total)) * 100)}%</span>
              </span>
            </div>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-gray-100">
              <div className="h-full rounded-full bg-gray-800" style={{ width: `${Math.max(2, (r.count / top) * 100)}%` }} />
            </div>
          </li>
        ))}
        {group.field !== "tags" && group.described < total && (
          <li className="flex items-baseline justify-between gap-2 text-sm text-gray-500">
            <span>Couldn’t tell</span>
            <span className="tabular">{(total - group.described).toLocaleString("en-US")}</span>
          </li>
        )}
      </ul>
    </div>
  );
};

export const DetailsCard = ({ events }: { events: CountEvent[] }) => {
  const breakdowns = detailBreakdowns(events);
  if (breakdowns.length === 0) return null;
  return (
    <section aria-labelledby="details" className={`${cardClass} p-5`}>
      <h2 id="details" className="text-base font-semibold text-gray-900">
        Details
      </h2>
      <div className="mt-4 space-y-8">
        {breakdowns.map((b) => (
          <div key={b.label}>
            {breakdowns.length > 1 && (
              <h3 className="mb-3 text-sm font-semibold text-gray-900">
                {capitalize(plural(b.label))} <span className="tabular font-normal text-gray-500">{b.total.toLocaleString("en-US")}</span>
              </h3>
            )}
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
              {b.groups.map((g) => (
                <Group key={g.field} group={g} total={b.total} />
              ))}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
};
