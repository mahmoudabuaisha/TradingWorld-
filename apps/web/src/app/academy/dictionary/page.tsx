import { Suspense } from "react";
import { DictionaryView } from "@/components/learn/pages";

export default function Page() {
  return (
    <Suspense>
      <DictionaryView />
    </Suspense>
  );
}
