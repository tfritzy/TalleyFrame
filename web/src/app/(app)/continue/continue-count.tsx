"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { api } from "@/lib/client/api";
import type { CountInfo } from "@/lib/client/types";

export const ContinueCount = ({ billing }: { billing: "plan" | "pay" }) => {
  const router = useRouter();
  const ran = useRef(false);
  useEffect(() => {
    if (ran.current) return;
    ran.current = true;
    (async () => {
      const { draftId } = await api<{ draftId: string | null }>("/api/claim", { method: "POST" }).catch(() => ({ draftId: null }));
      if (!draftId) {
        router.replace("/app/counts");
        return;
      }
      try {
        const res = await api<{ count: CountInfo; checkoutUrl: string | null }>(`/api/v1/counts/${draftId}/start`, {
          method: "POST",
          json: { billing },
        });
        if (res.checkoutUrl) window.location.assign(res.checkoutUrl);
        else router.replace(`/app/counts/${draftId}`);
      } catch {
        router.replace(`/new?draft=${draftId}&retry=1`);
      }
    })();
  }, [billing, router]);
  return (
    <div className="py-20 text-center">
      <p className="text-lg font-medium">Starting your count…</p>
      <p className="mt-2 text-gray-600">This takes a few seconds.</p>
    </div>
  );
};
