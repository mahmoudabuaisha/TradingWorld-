import { Suspense } from "react";
import { ShariahView } from "@/components/learn/pages";

export default function Page() {
  return (
    <Suspense>
      <ShariahView />
    </Suspense>
  );
}
