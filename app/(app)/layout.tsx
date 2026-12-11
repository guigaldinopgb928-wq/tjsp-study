import { AppShell } from "@/components/app-shell";
import { getPrivateAccess } from "@/lib/auth";
import { redirect } from "next/navigation";
import { getDb } from "@/lib/db";
import { loadProfile } from "@/lib/server/profile";

export default async function AppLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const access = await getPrivateAccess();
  if (access.status !== "authenticated") redirect("/login");
  const db = getDb();
  const profile = db ? await loadProfile(db, access.user.id) : null;
  if (!profile) redirect("/login");
  return <AppShell initialProfile={profile}>{children}</AppShell>;
}
