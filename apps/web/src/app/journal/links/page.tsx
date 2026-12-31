import { Suspense } from "react";
import { LinksView } from "@/components/journal/LinksView";

export default function Page() {
  return (
    <Suspense>
      <LinksView />
    </Suspense>
  );
}
