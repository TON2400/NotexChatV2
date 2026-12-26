import { MainShell } from "@/components/main-shell";
import { requirePageAdmin } from "@/lib/auth/guards";
import { loadSidebarData } from "@/lib/chat/queries";

export const dynamic = "force-dynamic";

export default async function AdminLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const { userId, profile } = await requirePageAdmin();
  const { globalId, conversations } = await loadSidebarData(userId);
  return (
    <MainShell profile={profile} globalId={globalId} conversations={conversations}>
      {children}
    </MainShell>
  );
}
