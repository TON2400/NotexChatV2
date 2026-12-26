import { NextResponse } from "next/server";
import { requireApiUser, verifySameOrigin } from "@/lib/auth/guards";
import { identityEmail } from "@/lib/auth/identity";
import { createAdminClient, createSessionClient } from "@/lib/supabase/server";
import { profileUpdateSchema } from "@/lib/validation/schemas";

export async function PATCH(request: Request) {
  const csrfError = verifySameOrigin(request);
  if (csrfError) return csrfError;

  const guard = await requireApiUser();
  if (!guard.ok) return guard.response;

  const parsed = profileUpdateSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]?.message ?? "ข้อมูลไม่ถูกต้อง";
    return NextResponse.json({ error: firstIssue }, { status: 400 });
  }

  const { displayName, oldPassword, newPassword } = parsed.data;
  const supabase = await createSessionClient();

  if (displayName !== undefined) {
    const { error } = await supabase
      .from("profiles")
      .update({ display_name: displayName })
      .eq("id", guard.auth.userId);
    if (error) {
      return NextResponse.json({ error: "บันทึกชื่อไม่สำเร็จ" }, { status: 400 });
    }
  }

  if (newPassword !== undefined && oldPassword !== undefined) {
    // Verify current password before updating
    const admin = createAdminClient();
    const { error: verifyError } = await admin.auth.signInWithPassword({
      email: identityEmail(guard.auth.profile.username),
      password: oldPassword,
    });
    if (verifyError) {
      return NextResponse.json({ error: "รหัสผ่านปัจจุบันไม่ถูกต้อง" }, { status: 400 });
    }

    const { error: updateError } = await supabase.auth.updateUser({ password: newPassword });
    if (updateError) {
      return NextResponse.json({ error: "เปลี่ยนรหัสผ่านไม่สำเร็จ" }, { status: 400 });
    }
  }

  return NextResponse.json({ ok: true });
}
