"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { buttonClass } from "./ui";

type Props = {
  label: ReactNode;
  width?: string;
  children: ReactNode;
};

export const Menu = ({ label, width = "w-44", children }: Props) => {
  const ref = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    const close = (e: Event) => {
      const el = ref.current;
      if (el?.open && e.target instanceof Node && !el.contains(e.target)) el.open = false;
    };
    const escape = (e: KeyboardEvent) => {
      const el = ref.current;
      if (e.key !== "Escape" || !el?.open) return;
      el.open = false;
      el.querySelector("summary")?.focus();
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", escape);
    };
  }, []);

  return (
    <details ref={ref} className="relative">
      <summary className={buttonClass("secondary", "sm", "cursor-pointer list-none [&::-webkit-details-marker]:hidden")}>{label}</summary>
      <div
        className={`absolute left-0 z-20 mt-1 ${width} rounded-md border border-gray-200 bg-white py-1 shadow-sm`}
        onClick={(e) => {
          if (e.target instanceof Element && e.target.closest("a, button")) ref.current?.removeAttribute("open");
        }}
      >
        {children}
      </div>
    </details>
  );
};
