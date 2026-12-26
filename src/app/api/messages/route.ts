import { NextResponse } from "next/server";
import { checkRateLimit, getClientIp, requireApiUser, verifySameOrigin } from "@/lib/auth/guards";
import { hashIp } from "@/lib/auth/invite";
import { loadConversationWithAccess } from "@/lib/chat/queries";
import { MESSAGE_PAGE_SIZE } from "@/lib/supabase/config";
import { createAdminClient } from "@/lib/supabase/server";
import { messageCreateSchema, uuidSchema } from "@/lib/validation/schemas";
import type { Message } from "@/types";

export async function GET(request: Request) {
  const guard = await requireApiUser();
  if (!guard.ok) return guard.response;

  const { searchParams } = new URL(request.url);
  const convParsed = uuidSchema.safeParse(searchParams.get("conversationId") ?? "");
  if (!convParsed.success) {
    return NextResponse.json({ error: "conversationId ไม่ถูกต้อง" }, { status: 400 });
  }

  const access = await loadConversationWithAccess(convParsed.data, guard.auth.userId);
  if (!access) {
    return NextResponse.json({ error: "ไม่มีสิทธิ์เข้าถึงห้องสนทนานี้" }, { status: 403 });
  }

  const mode = searchParams.get("mode") ?? "older";
  const beforeCreatedAt = searchParams.get("beforeCreatedAt");
  const beforeId = searchParams.get("beforeId");

  const admin = createAdminClient();
  let query = admin
    .from("messages")
    .select("id, conversation_id, sender_id, sender_name, content, created_at, expires_at")
    .eq("conversation_id", access.conversation.id)
    .gt("expires_at", new Date().toISOString())
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(MESSAGE_PAGE_SIZE);

  if (mode === "older" && beforeCreatedAt && beforeId) {
    if (!uuidSchema.safeParse(beforeId).success) {
      return NextResponse.json({ error: "cursor ไม่ถูกต้อง" }, { status: 400 });
    }
    query = query.or(
      `created_at.lt.${beforeCreatedAt},and(created_at.eq.${beforeCreatedAt},id.lt.${beforeId})`,
    );
  }

  const { data, error } = await query;
  if (error) {
    return NextResponse.json({ error: "โหลดข้อความไม่สำเร็จ" }, { status: 500 });
  }

  const rows = ((data ?? []) as Message[]).reverse();
  return NextResponse.json({
    messages: rows,
    hasMore: mode === "older" ? (data ?? []).length === MESSAGE_PAGE_SIZE : false,
  });
}

export async function POST(request: Request) {
  const csrfError = verifySameOrigin(request);
  if (csrfError) return csrfError;

  const guard = await requireApiUser();
  if (!guard.ok) return guard.response;

  const limited = checkRateLimit(`msg:${guard.auth.userId}`, 30, 60 * 1000);
  if (limited) return limited;

  const parsed = messageCreateSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "ข้อความต้องมี 1-2000 ตัวอักษร" }, { status: 400 });
  }

  const ip = getClientIp(request);
  const admin = createAdminClient();
  const { data: message, error } = await admin.rpc("create_message_with_metadata", {
    p_conversation_id: parsed.data.conversationId,
    p_sender_id: guard.auth.userId,
    p_sender_name: guard.auth.profile.display_name || guard.auth.profile.username,
    p_content: parsed.data.content,
    p_sender_ip_hash: hashIp(ip === "unknown" ? null : ip),
    p_user_agent: request.headers.get("user-agent"),
    p_client_type: "web",
    p_platform: request.headers.get("sec-ch-ua-platform"),
  });

  if (error || !message) {
    const forbidden = error?.message.toLowerCase().includes("forbidden");
    return NextResponse.json(
      { error: forbidden ? "คุณไม่มีสิทธิ์ส่งข้อความในห้องนี้" : "ส่งข้อความไม่สำเร็จ" },
      { status: forbidden ? 403 : 400 },
    );
  }

  return NextResponse.json({ message: message as Message }, { status: 201 });
}
