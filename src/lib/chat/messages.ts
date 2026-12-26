import type { Message } from "@/types";

export function directKey(userA: string, userB: string): string {
  return userA < userB ? `${userA}:${userB}` : `${userB}:${userA}`;
}

export function mergeMessages(existing: Message[], incoming: Message[]): Message[] {
  const map = new Map<string, Message>();
  for (const msg of existing) map.set(msg.id, msg);
  for (const msg of incoming) map.set(msg.id, msg);
  return Array.from(map.values()).sort((a, b) => {
    const timeDiff = a.created_at.localeCompare(b.created_at);
    return timeDiff !== 0 ? timeDiff : a.id.localeCompare(b.id);
  });
}

export function isMemberOf(
  conversation: { type: "global" | "direct"; memberIds: string[] },
  userId: string,
): boolean {
  return conversation.type === "global" || conversation.memberIds.includes(userId);
}
