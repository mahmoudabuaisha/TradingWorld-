import { PublicProfile } from "@/components/account/PublicProfile";

export default async function Page({ params }: { params: Promise<{ name: string }> }) {
  return <PublicProfile name={decodeURIComponent((await params).name)} />;
}
