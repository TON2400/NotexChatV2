import { NextResponse } from "next/server";
import { checkRateLimit, getClientIp, verifySameOrigin } from "@/lib/auth/guards";
import { identityEmail } from "@/lib/auth/identity";
import { hashInviteKey } from "@/lib/auth/invite";
import { createAdminClient, createSessionClient } from "@/lib/supabase/server";
import { registerSchema } from "@/lib/validation/schemas";

function mapInviteError(message: string): { text: string; status: number } {
  const m = message.toLowerCase();
  if (m.includes("username")) return { text: "Username นี้ถูกใช้แล้ว", status: 409 };
  if (m.includes("expired")) return { text: "Invite key หมดอายุแล้ว", status: 400 };
  if (m.includes("disabled")) return { text: "Invite key ถูกปิดใช้งานแล้ว", status: 400 };
  if (m.includes("already used")) return { text: "Invite key ถูกใช้ครบแล้ว", status: 400 };
  return { text: "Invite key ไม่ถูกต้อง", status: 400 };
}

export async function POST(request: Request) {
  const csrfError = verifySameOrigin(request);
  if (csrfError) return csrfError;

  const ip = getClientIp(request);
  const limited = checkRateLimit(`register:${ip}`, 10, 60 * 1000);
  if (limited) return limited;

  const parsed = registerSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "ข้อมูลสมัครสมาชิกไม่ถูกต้อง" }, { status: 400 });
  }

  const { username, password, inviteKey } = parsed.data;
  const keyHash = hashInviteKey(inviteKey);
  const admin = createAdminClient();

  // 1. Pre-check username & invite key BEFORE creating Auth user
  const { error: checkError } = await admin.rpc("check_registration_eligibility", {
    p_username: username,
    p_key_hash: keyHash,
  });
  if (checkError) {
    const mapped = mapInviteError(checkError.message);
    return NextResponse.json({ error: mapped.text }, { status: mapped.status });
  }

  // 2. Create Supabase Auth user
  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email: identityEmail(username),
    password,
    email_confirm: true,
    user_metadata: { username },
  });
  if (createError || !created.user) {
    const msg = createError?.message.toLowerCase() ?? "";
    const duplicate = msg.includes("already") || createError?.status === 422;
    return NextResponse.json(
      { error: duplicate ? "Username นี้ถูกใช้แล้ว" : "ไม่สามารถสร้างบัญชีได้" },
      { status: duplicate ? 409 : 400 },
    );
  }

  // 3. Atomically consume invite key + insert profile in one PostgreSQL transaction
  const { error: completeError } = await admin.rpc("complete_user_registration", {
    p_user_id: created.user.id,
    p_username: username,
    p_display_name: username,
    p_key_hash: keyHash,
  });
  if (completeError) {
    await admin.auth.admin.deleteUser(created.user.id).catch(() => {});
    const mapped = mapInviteError(completeError.message);
    return NextResponse.json({ error: mapped.text }, { status: mapped.status });
  }

  // 4. Sign in immediately
  try {
    const session = await createSessionClient();
    await session.auth.signInWithPassword({ email: identityEmail(username), password });
  } catch {
    // Account created; user can sign in via /login
  }

  return NextResponse.json({ ok: true }, { status: 201 });
}
