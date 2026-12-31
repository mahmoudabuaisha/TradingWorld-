import { Suspense } from "react";
import { SearchView } from "@/components/account/SearchView";

export default function Page() {
  return (
    <Suspense>
      <SearchView />
    </Suspense>
  );
}
