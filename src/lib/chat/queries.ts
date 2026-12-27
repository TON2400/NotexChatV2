import { createAdminClient } from "@/lib/supabase/server";
import type { Conversation, ConversationSummary, Profile, PublicProfile } from "@/types";

export async function loadSidebarData(userId: string): Promise<{
  globalId: string | null;
  conversations: ConversationSummary[];
}> {
  const admin = createAdminClient();

  const [{ data: globalRow }, { data: myMemberships }] = await Promise.all([
    admin.from("conversations").select("id").eq("type", "global").maybeSingle(),
    admin.from("conversation_members").select("conversation_id").eq("user_id", userId),
  ]);

  const convIds = (myMemberships ?? []).map((m) => m.conversation_id as string);
  let conversations: ConversationSummary[] = [];

  if (convIds.length > 0) {
    const [{ data: directConvs }, { data: otherMembers }] = await Promise.all([
      admin
        .from("conversations")
        .select("id, type, last_message_at, created_at")
        .in("id", convIds)
        .eq("type", "direct")
        .order("last_message_at", { ascending: false, nullsFirst: false }),
      admin
        .from("conversation_members")
        .select("conversation_id, user_id")
        .in("conversation_id", convIds)
        .neq("user_id", userId),
    ]);

    const directConversationIds = new Set((directConvs ?? []).map((conversation) => conversation.id as string));
    const otherMap = new Map<string, string>();
    for (const m of otherMembers ?? []) {
      const conversationId = m.conversation_id as string;
      if (directConversationIds.has(conversationId)) {
        otherMap.set(conversationId, m.user_id as string);
      }
    }

    const otherUserIds = [...new Set(otherMap.values())];
    const { data: profiles } = otherUserIds.length
      ? await admin
          .from("profiles")
          .select("id, username, display_name")
          .is("disabled_at", null)
          .in("id", otherUserIds)
      : { data: [] };
    const userMap = new Map<string, PublicProfile>();
    for (const profile of (profiles ?? []) as PublicProfile[]) {
      userMap.set(profile.id, profile);
    }

    conversations = ((directConvs ?? []) as Conversation[]).map((conv) => ({
      id: conv.id,
      type: conv.type,
      otherUser: userMap.get(otherMap.get(conv.id) ?? "") ?? null,
    }));
  }

  return {
    globalId: (globalRow?.id as string) ?? null,
    conversations,
  };
}

export async function loadDirectoryUsers(excludeUserId: string): Promise<PublicProfile[]> {
  const admin = createAdminClient();
  const { data } = await admin
    .from("profiles")
    .select("id, username, display_name")
    .is("disabled_at", null)
    .neq("id", excludeUserId)
    .order("username");

  return (data ?? []) as PublicProfile[];
}

export async function loadConversationWithAccess(
  conversationId: string,
  userId: string,
): Promise<{ conversation: Conversation; memberIds: string[] } | null> {
  const admin = createAdminClient();
  const { data: conv } = await admin
    .from("conversations")
    .select("id, type, direct_key, last_message_at, created_at")
    .eq("id", conversationId)
    .maybeSingle();

  if (!conv) return null;
  if (conv.type === "global") {
    return { conversation: conv as Conversation, memberIds: [] };
  }

  const { data: members } = await admin
    .from("conversation_members")
    .select("user_id")
    .eq("conversation_id", conversationId);

  const memberIds = (members ?? []).map((m) => m.user_id as string);
  if (!memberIds.includes(userId)) return null;

  return { conversation: conv as Conversation, memberIds };
}

export async function loadProfileById(userId: string): Promise<Profile | null> {
  const admin = createAdminClient();
  const { data } = await admin
    .from("profiles")
    .select("id, username, display_name, role, disabled_at, created_at, updated_at")
    .eq("id", userId)
    .maybeSingle();

  return (data as Profile) ?? null;
}
