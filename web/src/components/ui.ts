const base =
  "inline-flex items-center justify-center gap-2 rounded-md font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap";

const sizes = {
  sm: "h-8 px-3 text-sm",
  md: "h-10 px-4 text-sm",
  lg: "h-12 px-5 text-base",
};

const variants = {
  primary: "bg-accent text-white hover:bg-accent-dark",
  secondary: "border border-gray-300 bg-white text-gray-900 hover:bg-gray-50",
  ghost: "text-gray-700 hover:bg-gray-100",
  danger: "border border-red-300 bg-white text-red-700 hover:bg-red-50",
};

export const buttonClass = (variant: keyof typeof variants = "primary", size: keyof typeof sizes = "md", extra = ""): string =>
  `${base} ${sizes[size]} ${variants[variant]} ${extra}`.trim();

export const inputClass =
  "block w-full rounded-md border border-gray-300 bg-white px-3 h-10 text-base sm:text-sm text-gray-900 placeholder:text-gray-400 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20";

export const labelClass = "block text-sm font-medium text-gray-800";

export const cardClass = "rounded-lg border border-gray-200 bg-white";
