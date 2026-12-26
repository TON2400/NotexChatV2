import { MainShell } from "@/components/main-shell";
import { requirePageUser } from "@/lib/auth/guards";
import { loadSidebarData } from "@/lib/chat/queries";

export const dynamic = "force-dynamic";

export default async function MainLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const { userId, profile } = await requirePageUser();
  const { globalId, conversations } = await loadSidebarData(userId);
  return (
    <MainShell profile={profile} globalId={globalId} conversations={conversations}>
      {children}
    </MainShell>
  );
}
