export interface Tally {
  truth: number;
  counted: number;
  matched: number;
}

export interface GroupRow extends Tally {
  key: string;
  label: string;
  videos: number;
  missed: number;
  extra: number;
  share: number;
  off: number;
  accuracy: number;
  fewVideos: boolean;
}

interface ClipLike extends Tally {
  category: string;
  objects: Record<string, Tally>;
}

const OBJECT_NAMES: Record<string, string> = { person: "People", vehicle: "Vehicles", bicycle: "Bicycles", car: "Cars", truck: "Trucks", bus: "Buses", motorcycle: "Motorcycles" };

export const objectName = (key: string): string => OBJECT_NAMES[key] ?? key.charAt(0).toUpperCase() + key.slice(1);

export const shareMatched = (t: Tally): number => (t.truth > 0 ? t.matched / t.truth : t.counted === 0 ? 1 : 0);

export const offBy = (t: Tally): number => t.truth - t.matched + (t.counted - t.matched);

export const accuracy = (t: Tally): number => (t.truth > 0 ? Math.max(0, 1 - offBy(t) / t.truth) : t.counted === 0 ? 1 : 0);

export const percent = (value: number): string => `${Math.round(value * 100)}%`;

const finish = (key: string, label: string, t: Tally, videos: number): GroupRow => ({
  key,
  label,
  videos,
  ...t,
  missed: t.truth - t.matched,
  extra: t.counted - t.matched,
  share: shareMatched(t),
  off: offBy(t),
  accuracy: accuracy(t),
  fewVideos: videos < 3,
});

const add = (a: Tally, b: Tally): Tally => ({ truth: a.truth + b.truth, counted: a.counted + b.counted, matched: a.matched + b.matched });

const ZERO: Tally = { truth: 0, counted: 0, matched: 0 };

export const overall = (clips: ClipLike[]): GroupRow => finish("all", "All videos", clips.reduce<Tally>((s, c) => add(s, c), ZERO), clips.length);

export const byCategory = (clips: ClipLike[]): GroupRow[] => {
  const groups = new Map<string, { t: Tally; videos: number }>();
  for (const c of clips) {
    const g = groups.get(c.category) ?? { t: ZERO, videos: 0 };
    groups.set(c.category, { t: add(g.t, c), videos: g.videos + 1 });
  }
  return [...groups.entries()].map(([k, g]) => finish(k, k, g.t, g.videos)).sort((a, b) => b.truth - a.truth);
};

export const byObject = (clips: ClipLike[]): GroupRow[] => {
  const groups = new Map<string, { t: Tally; videos: number }>();
  for (const c of clips) {
    for (const [k, t] of Object.entries(c.objects)) {
      if (t.truth === 0 && t.counted === 0) continue;
      const g = groups.get(k) ?? { t: ZERO, videos: 0 };
      groups.set(k, { t: add(g.t, t), videos: g.videos + 1 });
    }
  }
  return [...groups.entries()].map(([k, g]) => finish(k, objectName(k), g.t, g.videos)).sort((a, b) => b.truth - a.truth);
};
