import { Suspense } from "react";
import { CommunityView } from "@/components/community/posts";

export default function Page() {
  return (
    <Suspense>
      <CommunityView />
    </Suspense>
  );
}
