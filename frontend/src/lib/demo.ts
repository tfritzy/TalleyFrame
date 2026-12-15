export const isDemo = import.meta.env.VITE_DEMO === "1";

export const DEMO_NOTICE = "This is a preview with real results from a sample video. Sign-in, uploads, payments and downloads are switched off.";

const media = new Map<string, string>();

export const setDemoMedia = (kind: "video" | "thumbnail", url: string) => {
  media.set(kind, url);
};

export const mediaUrl = (path: string): string => {
  if (!isDemo) return path;
  const match = path.match(/^\/api\/jobs\/[^/]+\/(source|video|thumbnail)$/);
  if (!match) return path;
  return media.get(match[1] === "thumbnail" ? "thumbnail" : "video") ?? path;
};

export const showDemoNotice = (text: string = DEMO_NOTICE) => {
  window.dispatchEvent(new CustomEvent<string>("demo-notice", { detail: text }));
};
