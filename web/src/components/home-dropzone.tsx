"use client";

import { useRouter } from "next/navigation";
import { setPendingFile } from "@/lib/client/pending";
import { Dropzone } from "./dropzone";

export const HomeDropzone = () => {
  const router = useRouter();
  return (
    <Dropzone
      onFile={(file) => {
        setPendingFile(file);
        router.push("/new");
      }}
    />
  );
};
