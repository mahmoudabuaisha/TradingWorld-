import { Suspense } from "react";
import { ProfileView } from "@/components/account/ProfileView";

export default function Page() {
  return (
    <Suspense>
      <ProfileView />
    </Suspense>
  );
}
