import { Suspense } from "react";
import { DemoView } from "@/components/journal/DemoView";

export default function Page() {
  return (
    <Suspense>
      <DemoView />
    </Suspense>
  );
}
