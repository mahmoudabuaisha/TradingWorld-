import { Suspense } from "react";
import { SecurityView } from "@/components/admin/SecurityView";

export default function Page() {
  return (
    <Suspense>
      <SecurityView />
    </Suspense>
  );
}
