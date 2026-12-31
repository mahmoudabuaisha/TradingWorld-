import { Suspense } from "react";
import { LessonsView } from "@/components/work/personal";

export default function Page() {
  return (
    <Suspense>
      <LessonsView />
    </Suspense>
  );
}
