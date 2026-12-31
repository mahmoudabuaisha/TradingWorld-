import { Suspense } from "react";
import { ProgressView } from "@/components/account/ProgressView";

export default function Page() {
  return (
    <Suspense>
      <ProgressView />
    </Suspense>
  );
}
