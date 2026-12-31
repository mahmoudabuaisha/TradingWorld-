import { Suspense } from "react";
import { JournalView } from "@/components/journal/JournalView";

export default function Page() {
  return (
    <Suspense>
      <JournalView />
    </Suspense>
  );
}
