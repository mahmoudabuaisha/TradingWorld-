import { Suspense } from "react";
import { ReviewView } from "@/components/journal/ReviewView";

export default function Page() {
  return (
    <Suspense>
      <ReviewView />
    </Suspense>
  );
}
