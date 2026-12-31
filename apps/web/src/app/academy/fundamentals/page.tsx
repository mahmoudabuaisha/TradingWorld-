import { Suspense } from "react";
import { FundamentalsView } from "@/components/learn/pages";

export default function Page() {
  return (
    <Suspense>
      <FundamentalsView />
    </Suspense>
  );
}
