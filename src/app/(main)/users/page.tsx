import { UsersList } from "@/components/users-list";
import { requirePageUser } from "@/lib/auth/guards";
import { loadDirectoryUsers } from "@/lib/chat/queries";

export const dynamic = "force-dynamic";

export default async function UsersPage() {
  const { userId } = await requirePageUser();
  const users = await loadDirectoryUsers(userId);
  return (
    <div className="mx-auto w-full max-w-[960px] p-5 sm:p-[30px]">
      <h2 className="mb-1.5 text-2xl font-bold">ผู้ใช้งาน</h2>
      <p className="mb-6 text-sm text-[var(--muted)]">เลือกผู้ใช้เพื่อเริ่มบทสนทนาส่วนตัว</p>
      <UsersList users={users} />
    </div>
  );
}
