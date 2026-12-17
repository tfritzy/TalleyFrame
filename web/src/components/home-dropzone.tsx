"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";
import { setPendingFile } from "@/lib/client/pending";
import { Dropzone } from "./dropzone";

export const HomeDropzone = () => {
  const router = useRouter();
  const { data, isPending } = authClient.useSession();
  return (
    <div className="space-y-2">
      <Dropzone
        note={isPending || data?.user ? "" : undefined}
        onFile={(file) => {
          setPendingFile(file);
          router.push("/new");
        }}
      />
      <p className="text-center text-sm text-gray-600">
        No video handy?{" "}
        <Link href="/new?sample=person-bicycle-car-detection.mp4" className="font-medium text-accent hover:underline">
          Try it on a sample street video
        </Link>
      </p>
    </div>
  );
};
