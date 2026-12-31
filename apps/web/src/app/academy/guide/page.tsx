import { Suspense } from "react";
import { GuideView } from "@/components/learn/pages";

export default function Page() {
  return (
    <Suspense>
      <GuideView />
    </Suspense>
  );
}
