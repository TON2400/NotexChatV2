import { NextResponse } from "next/server";
import { requireApiAdmin, verifySameOrigin } from "@/lib/auth/guards";
import { generateInviteKey, hashInviteKey, makeInviteHint } from "@/lib/auth/invite";
import { createAdminClient } from "@/lib/supabase/server";
import { adminInviteCreateSchema, adminInvitePatchSchema } from "@/lib/validation/schemas";
import type { AdminInviteSummary } from "@/types";

export async function GET() {
  const guard = await requireApiAdmin();
  if (!guard.ok) return guard.response;

  const admin = createAdminClient();
  const { data, error } = await admin
    .from("invite_keys")
    .select("id, key_hint, role, max_uses, used_count, created_by, expires_at, disabled_at, created_at")
    .order("created_at", { ascending: false });

  if (error) {
    return NextResponse.json({ error: "โหลด invite keys ไม่สำเร็จ" }, { status: 500 });
  }
  return NextResponse.json({ invites: (data ?? []) as AdminInviteSummary[] });
}

export async function POST(request: Request) {
  const csrfError = verifySameOrigin(request);
  if (csrfError) return csrfError;

  const guard = await requireApiAdmin();
  if (!guard.ok) return guard.response;

  const parsed = adminInviteCreateSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "ข้อมูล invite key ไม่ถูกต้อง" }, { status: 400 });
  }

  const plaintextKey = parsed.data.key?.trim() || generateInviteKey();
  const keyHash = hashInviteKey(plaintextKey);
  const keyHint = makeInviteHint(plaintextKey);

  const admin = createAdminClient();
  const { data, error } = await admin
    .from("invite_keys")
    .insert({
      key_hash: keyHash,
      key_hint: keyHint,
      role: parsed.data.role,
      max_uses: parsed.data.maxUses,
      expires_at: parsed.data.expiresAt ?? null,
      created_by: guard.auth.userId,
    })
    .select("id, key_hint, role, max_uses, used_count, created_by, expires_at, disabled_at, created_at")
    .single();

  if (error || !data) {
    return NextResponse.json(
      { error: error?.code === "23505" ? "Invite key นี้มีอยู่แล้ว" : "สร้าง invite key ไม่สำเร็จ" },
      { status: error?.code === "23505" ? 409 : 400 },
    );
  }

  return NextResponse.json(
    { invite: data as AdminInviteSummary, plaintextKey },
    { status: 201 },
  );
}

export async function PATCH(request: Request) {
  const csrfError = verifySameOrigin(request);
  if (csrfError) return csrfError;

  const guard = await requireApiAdmin();
  if (!guard.ok) return guard.response;

  const parsed = adminInvitePatchSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "ข้อมูลไม่ถูกต้อง" }, { status: 400 });
  }

  const admin = createAdminClient();
  const { error } = await admin
    .from("invite_keys")
    .update({ disabled_at: parsed.data.disabled ? new Date().toISOString() : null })
    .eq("id", parsed.data.id);

  if (error) {
    return NextResponse.json({ error: "เปลี่ยนสถานะ invite key ไม่สำเร็จ" }, { status: 400 });
  }
  return NextResponse.json({ ok: true });
}
