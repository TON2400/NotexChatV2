import { notFound } from "next/navigation";
import { ChatRoom } from "@/components/chat-room";
import { requirePageUser } from "@/lib/auth/guards";
import { loadConversationWithAccess, loadProfileById } from "@/lib/chat/queries";
import { MESSAGE_PAGE_SIZE } from "@/lib/supabase/config";
import { createAdminClient } from "@/lib/supabase/server";
import type { Message } from "@/types";

export const dynamic = "force-dynamic";

export default async function ConversationPage({
  params,
}: {
  params: Promise<{ conversationId: string }>;
}) {
  const { conversationId } = await params;
  const { userId } = await requirePageUser();

  const access = await loadConversationWithAccess(conversationId, userId);
  if (!access) {
    notFound();
  }

  let title = "Global chat";
  if (access.conversation.type === "direct") {
    const otherId = access.memberIds.find((id) => id !== userId);
    const other = otherId ? await loadProfileById(otherId) : null;
    title = other?.display_name || other?.username || "Direct chat";
  }

  const admin = createAdminClient();
  const { data } = await admin
    .from("messages")
    .select("id, conversation_id, sender_id, sender_name, content, created_at, expires_at")
    .eq("conversation_id", access.conversation.id)
    .gt("expires_at", new Date().toISOString())
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(MESSAGE_PAGE_SIZE);

  const initialMessages = ((data ?? []) as Message[]).reverse();

  return (
    <ChatRoom
      conversationId={access.conversation.id}
      conversationType={access.conversation.type}
      title={title}
      currentUserId={userId}
      initialMessages={initialMessages}
      initialHasMore={(data ?? []).length === MESSAGE_PAGE_SIZE}
    />
  );
}
