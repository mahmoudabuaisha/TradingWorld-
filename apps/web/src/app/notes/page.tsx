import { Suspense } from "react";
import { NotesView } from "@/components/work/NotesView";

export default function Page() {
  return (
    <Suspense>
      <NotesView />
    </Suspense>
  );
}
