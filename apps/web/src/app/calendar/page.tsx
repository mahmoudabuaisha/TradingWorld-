import { Suspense } from "react";
import { CalendarView } from "@/components/markets/CalendarView";

export default function Page() {
  return (
    <Suspense>
      <CalendarView />
    </Suspense>
  );
}
