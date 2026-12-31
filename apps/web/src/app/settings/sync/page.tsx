import { Suspense } from "react";
import { SyncView } from "@/components/account/SyncView";

export default function Page() {
  return (
    <Suspense>
      <SyncView />
    </Suspense>
  );
}
