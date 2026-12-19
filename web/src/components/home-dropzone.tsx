"use client";

import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";
import { setPendingFile } from "@/lib/client/pending";
import { Dropzone } from "./dropzone";

export const HomeDropzone = ({ href = "/new" }: { href?: string }) => {
  const router = useRouter();
  const { data, isPending } = authClient.useSession();
  return (
    <div className="space-y-2">
      <Dropzone
        note={isPending || data?.user ? "" : undefined}
        onFile={(file) => {
          setPendingFile(file);
          router.push(href);
        }}
      />
    </div>
  );
};
