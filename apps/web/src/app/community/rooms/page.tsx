import { Suspense } from "react";
import { RoomsView } from "@/components/community/SpacesView";

export default function Page() {
  return (
    <Suspense>
      <RoomsView />
    </Suspense>
  );
}
