const PATHS: Record<string, string> = {
  person: "M10 4.2a1.8 1.8 0 1 0 0 .01M7 18l1.5-6.5L7 10.5V8.5c0-.8.7-1.5 1.5-1.5h3c.8 0 1.5.7 1.5 1.5v2l-1.5 1L13 18",
  vehicle: "M3 13.5v-2.2c0-.5.2-1 .6-1.3L5.5 8l1.3-2.4c.3-.5.8-.8 1.4-.8h3.6c.6 0 1.1.3 1.4.8L14.5 8l1.9 2c.4.3.6.8.6 1.3v2.2c0 .6-.4 1-1 1H4c-.6 0-1-.4-1-1ZM5.5 8h9M5.7 14.5v1.3M14.3 14.5v1.3",
  bicycle: "M5 15a3 3 0 1 0 0-.01M15 15a3 3 0 1 0 0-.01M5 15l3-6h5l2 6M8 9l2 6h-5M12 6h2",
  bus: "M5 15.5V5c0-1 .8-1.8 1.8-1.8h6.4c1 0 1.8.8 1.8 1.8v10.5M4 15.5h12M5 9.5h10M6.5 17.5v-2M13.5 17.5v-2M7 12.5h.01M13 12.5h.01",
  motorcycle: "M4.5 14.5a2.5 2.5 0 1 0 0-.01M15.5 14.5a2.5 2.5 0 1 0 0-.01M4.5 14.5l3-4h4l2-3h2M11.5 10.5l1.5 4M7.5 10.5l1-2h2",
  dog: "M5 9.5l-1.5-3L6 5l2 2.5h4.5L15 6v3.5c0 1-.3 2-1 2.5v4M6 9.5V16M13.5 16V13M6 12.5h8",
  bird: "M3.5 11.5c2-.3 3.5-1.5 4.5-3.5 1.5 2 4 3 7 2.5-1 2.5-3.5 4-6.5 4-2 0-3.5-1-5-3ZM12.5 7.5h.01M14 6.5l2.5-.5",
  boat: "M3 13.5h14l-2 3.5H5l-2-3.5ZM10 13.5V3.5M10 4.5l5 7h-5",
};

export const TargetIcon = ({ value, className = "h-5 w-5" }: { value: string; className?: string }) => {
  const d = PATHS[value];
  if (!d) return null;
  return (
    <svg viewBox="0 0 20 20" className={className} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
};
