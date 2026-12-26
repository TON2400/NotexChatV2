import { AdminDashboard } from "@/components/admin-dashboard";
import { requirePageAdmin } from "@/lib/auth/guards";
import { createAdminClient } from "@/lib/supabase/server";
import type { AdminInviteSummary, Profile } from "@/types";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const { userId } = await requirePageAdmin();
  const admin = createAdminClient();

  const [{ data: users }, { data: invites }] = await Promise.all([
    admin
      .from("profiles")
      .select("id, username, display_name, role, disabled_at, created_at, updated_at")
      .order("created_at", { ascending: false }),
    admin
      .from("invite_keys")
      .select("id, key_hint, role, max_uses, used_count, created_by, expires_at, disabled_at, created_at")
      .order("created_at", { ascending: false }),
  ]);

  return (
    <div className="mx-auto w-full max-w-[960px] p-5 sm:p-[30px]">
      <h2 className="mb-1.5 text-2xl font-bold">Admin dashboard</h2>
      <p className="mb-6 text-sm text-[var(--muted)]">จัดการผู้ใช้และ invite keys ของระบบ</p>
      <AdminDashboard
        currentAdminId={userId}
        initialUsers={(users ?? []) as Profile[]}
        initialInvites={(invites ?? []) as AdminInviteSummary[]}
      />
    </div>
  );
}
