import { Suspense } from "react";
import { ConverterView } from "@/components/tools/Calculators";

export default function Page() {
  return (
    <Suspense>
      <ConverterView />
    </Suspense>
  );
}
