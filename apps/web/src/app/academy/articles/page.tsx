import { Suspense } from "react";
import { ArticlesView } from "@/components/learn/pages";

export default function Page() {
  return (
    <Suspense>
      <ArticlesView />
    </Suspense>
  );
}
