import { Suspense } from "react";
import { SettingsView } from "@/components/account/SettingsView";

export default function Page() {
  return (
    <Suspense>
      <SettingsView />
    </Suspense>
  );
}
