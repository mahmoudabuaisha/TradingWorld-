import { Suspense } from "react";
import { TeamsView } from "@/components/community/SpacesView";

export default function Page() {
  return (
    <Suspense>
      <TeamsView />
    </Suspense>
  );
}
