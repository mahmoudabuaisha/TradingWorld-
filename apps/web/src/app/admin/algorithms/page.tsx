import { Suspense } from "react";
import { EnginesView } from "@/components/admin/EnginesView";

export default function Page() {
  return (
    <Suspense>
      <EnginesView />
    </Suspense>
  );
}
