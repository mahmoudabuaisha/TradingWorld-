import { Suspense } from "react";
import { NewsView } from "@/components/markets/CalendarView";

export default function Page() {
  return (
    <Suspense>
      <NewsView />
    </Suspense>
  );
}
