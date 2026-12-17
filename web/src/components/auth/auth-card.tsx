import type { ReactNode } from "react";

export const AuthCard = ({ title, description, children }: { title: string; description?: ReactNode; children: ReactNode }) => (
  <div className="mx-auto w-full max-w-sm px-4 py-10 sm:py-16">
    <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
    {description && <p className="mt-2 text-gray-600">{description}</p>}
    <div className="mt-6">{children}</div>
  </div>
);
