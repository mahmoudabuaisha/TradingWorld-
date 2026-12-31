import { Suspense } from "react";
import { AdminView } from "@/components/admin/AdminView";

export default function Page() {
  return (
    <Suspense>
      <AdminView />
    </Suspense>
  );
}
