import { Suspense } from "react";
import { FromZeroView } from "@/components/learn/pages";

export default function Page() {
  return (
    <Suspense>
      <FromZeroView />
    </Suspense>
  );
}
