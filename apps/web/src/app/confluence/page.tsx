import { Suspense } from "react";
import { ConfluenceView } from "@/components/markets/ConfluenceView";

export default function Page() {
  return (
    <Suspense>
      <ConfluenceView />
    </Suspense>
  );
}
