import { Suspense } from "react";
import { VaultView } from "@/components/admin/VaultView";

export default function Page() {
  return (
    <Suspense>
      <VaultView />
    </Suspense>
  );
}
