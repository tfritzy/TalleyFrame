export const DirectionArrow = ({ angle, color, size = 16, label }: { angle: number; color: string; size?: number; label?: string }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 16 16"
    className="inline-block shrink-0 align-[-0.15em]"
    role={label ? "img" : undefined}
    aria-label={label}
    aria-hidden={label ? undefined : true}
  >
    <g transform={`rotate(${angle} 8 8)`}>
      <path d="M2 8 H11" stroke={color} strokeWidth={2.2} strokeLinecap="round" />
      <path d="M9 3.5 L14 8 L9 12.5 Z" fill={color} />
    </g>
  </svg>
);

const WORDS = ["Going right", "Going down and right", "Going down", "Going down and left", "Going left", "Going up and left", "Going up", "Going up and right"];

export const directionWords = (angle: number): string => WORDS[((Math.round(angle / 45) % 8) + 8) % 8];
