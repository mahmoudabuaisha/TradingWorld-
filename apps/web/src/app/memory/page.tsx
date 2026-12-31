import { Suspense } from "react";
import { MemoryView } from "@/components/work/personal";

export default function Page() {
  return (
    <Suspense>
      <MemoryView />
    </Suspense>
  );
}
