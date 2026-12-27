import type { Message } from "@/types";

export function directKey(userA: string, userB: string): string {
  return userA < userB ? `${userA}:${userB}` : `${userB}:${userA}`;
}

export function mergeMessages(existing: Message[], incoming: Message[]): Message[] {
  if (incoming.length === 0) return existing;

  const compare = (a: Message, b: Message) => {
    const timeDiff = a.created_at.localeCompare(b.created_at);
    return timeDiff !== 0 ? timeDiff : a.id.localeCompare(b.id);
  };

  const existingById = new Map(existing.map((message) => [message.id, message]));
  const incomingById = new Map<string, Message>();
  let appendOnly = true;
  let last = existing.at(-1);

  for (const message of incoming) {
    incomingById.set(message.id, message);
    if (last && compare(last, message) > 0) appendOnly = false;
    if (!last || compare(last, message) < 0) last = message;
  }

  if (appendOnly) {
    const additions: Message[] = [];
    let changed = false;
    for (const [id, message] of incomingById) {
      if (existingById.has(id)) {
        if (existingById.get(id) !== message) {
          existingById.set(id, message);
          changed = true;
        }
      } else {
        additions.push(message);
      }
    }
    if (additions.length === 0 && !changed) return existing;
    const merged = changed ? existing.map((message) => existingById.get(message.id)!) : existing;
    return additions.length > 0 ? [...merged, ...additions] : merged;
  }

  const map = new Map<string, Message>();
  for (const msg of existing) map.set(msg.id, msg);
  for (const msg of incomingById.values()) map.set(msg.id, msg);
  return Array.from(map.values()).sort(compare);
}

export function isMemberOf(
  conversation: { type: "global" | "direct"; memberIds: string[] },
  userId: string,
): boolean {
  return conversation.type === "global" || conversation.memberIds.includes(userId);
}
