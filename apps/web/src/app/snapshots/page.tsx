import { Suspense } from "react";
import { SnapshotsView } from "@/components/work/SnapshotsView";

export default function Page() {
  return (
    <Suspense>
      <SnapshotsView />
    </Suspense>
  );
}
