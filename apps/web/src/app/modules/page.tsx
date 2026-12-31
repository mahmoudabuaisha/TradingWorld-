import { Suspense } from "react";
import { ModuleCatalog } from "@/components/ModuleCatalog";

export default function Page() {
  return (
    <Suspense>
      <ModuleCatalog />
    </Suspense>
  );
}
