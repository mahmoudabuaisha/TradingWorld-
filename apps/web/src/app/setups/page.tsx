import { Suspense } from "react";
import { SetupsView } from "@/components/work/SetupsView";

export default function Page() {
  return (
    <Suspense>
      <SetupsView />
    </Suspense>
  );
}
