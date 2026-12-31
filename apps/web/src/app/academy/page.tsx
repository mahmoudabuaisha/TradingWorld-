import { Suspense } from "react";
import { AcademyView } from "@/components/learn/pages";

export default function Page() {
  return (
    <Suspense>
      <AcademyView />
    </Suspense>
  );
}
