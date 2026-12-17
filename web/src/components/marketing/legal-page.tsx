import type { ReactNode } from "react";

export const LegalPage = ({ title, updated, children }: { title: string; updated: string; children: ReactNode }) => (
  <div className="mx-auto max-w-3xl px-4 py-10 sm:py-16">
    <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
    <p className="mt-2 text-sm text-gray-500">Last updated {updated}</p>
    <div className="mt-8 space-y-6 text-gray-700 [&_h2]:mt-10 [&_h2]:text-lg [&_h2]:font-semibold [&_h2]:text-gray-900 [&_li]:mt-1.5 [&_ul]:list-disc [&_ul]:pl-5">
      {children}
    </div>
  </div>
);
