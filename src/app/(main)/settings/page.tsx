import { SettingsForm } from "@/components/settings-form";
import { requirePageUser } from "@/lib/auth/guards";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const { profile } = await requirePageUser();
  return (
    <div className="mx-auto w-full max-w-[960px] p-5 sm:p-[30px]">
      <h2 className="mb-1.5 text-2xl font-bold">ตั้งค่า</h2>
      <p className="mb-6 text-sm text-[var(--muted)]">จัดการข้อมูลโปรไฟล์และรหัสผ่านของคุณ</p>
      <SettingsForm profile={profile} />
    </div>
  );
}
