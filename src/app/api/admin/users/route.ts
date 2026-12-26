import { NextResponse } from "next/server";
import { requireApiAdmin, verifySameOrigin } from "@/lib/auth/guards";
import { createAdminClient } from "@/lib/supabase/server";
import { adminUserPatchSchema } from "@/lib/validation/schemas";
import type { Profile } from "@/types";

export async function GET() {
  const guard = await requireApiAdmin();
  if (!guard.ok) return guard.response;

  const admin = createAdminClient();
  const { data, error } = await admin
    .from("profiles")
    .select("id, username, display_name, role, disabled_at, created_at, updated_at")
    .order("created_at", { ascending: false });

  if (error) {
    return NextResponse.json({ error: "โหลดผู้ใช้ไม่สำเร็จ" }, { status: 500 });
  }
  return NextResponse.json({ users: (data ?? []) as Profile[] });
}

export async function PATCH(request: Request) {
  const csrfError = verifySameOrigin(request);
  if (csrfError) return csrfError;

  const guard = await requireApiAdmin();
  if (!guard.ok) return guard.response;

  const parsed = adminUserPatchSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "คำสั่งไม่ถูกต้อง" }, { status: 400 });
  }

  const body = parsed.data;
  if (body.userId === guard.auth.userId) {
    return NextResponse.json(
      { error: "ไม่สามารถปิดใช้ ลบ หรือลดสิทธิ์บัญชีของตัวเองได้" },
      { status: 400 },
    );
  }

  const admin = createAdminClient();

  if (body.action === "delete") {
    const { error } = await admin.auth.admin.deleteUser(body.userId);
    if (error) return NextResponse.json({ error: "ลบบัญชีไม่สำเร็จ" }, { status: 400 });
  } else if (body.action === "disable" || body.action === "enable") {
    const disabling = body.action === "disable";
    const { error: authError } = await admin.auth.admin.updateUserById(body.userId, {
      ban_duration: disabling ? "876000h" : "none",
    });
    if (authError) {
      return NextResponse.json({ error: "เปลี่ยนสถานะบัญชีไม่สำเร็จ" }, { status: 400 });
    }
    const { error: profileError } = await admin
      .from("profiles")
      .update({ disabled_at: disabling ? new Date().toISOString() : null })
      .eq("id", body.userId);
    if (profileError) {
      return NextResponse.json({ error: "อัปเดตสถานะโปรไฟล์ไม่สำเร็จ" }, { status: 400 });
    }
  } else if (body.action === "role") {
    const { error } = await admin
      .from("profiles")
      .update({ role: body.role })
      .eq("id", body.userId);
    if (error) return NextResponse.json({ error: "เปลี่ยน role ไม่สำเร็จ" }, { status: 400 });
  }

  return NextResponse.json({ ok: true });
}
