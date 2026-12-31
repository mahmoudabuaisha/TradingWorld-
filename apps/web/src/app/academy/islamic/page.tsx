import { Suspense } from "react";
import { IslamicView } from "@/components/learn/pages";

export default function Page() {
  return (
    <Suspense>
      <IslamicView />
    </Suspense>
  );
}
