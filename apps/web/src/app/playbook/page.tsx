import { Suspense } from "react";
import { PlaybookView } from "@/components/work/PlaybookView";

export default function Page() {
  return (
    <Suspense>
      <PlaybookView />
    </Suspense>
  );
}
