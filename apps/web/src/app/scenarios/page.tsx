import { Suspense } from "react";
import { ScenariosView } from "@/components/work/ScenariosView";

export default function Page() {
  return (
    <Suspense>
      <ScenariosView />
    </Suspense>
  );
}
