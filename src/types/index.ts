export type Role = "user" | "admin";

export type Profile = {
  id: string;
  username: string;
  display_name: string;
  role: Role;
  disabled_at: string | null;
  created_at: string;
  updated_at: string;
};

export type PublicProfile = Pick<Profile, "id" | "username" | "display_name">;

export type InviteKey = {
  id: string;
  key_hash: string;
  key_hint: string;
  role: Role;
  max_uses: number;
  used_count: number;
  created_by: string | null;
  expires_at: string | null;
  disabled_at: string | null;
  created_at: string;
};

export type AdminInviteSummary = Omit<InviteKey, "key_hash">;

export type Conversation = {
  id: string;
  type: "global" | "direct";
  direct_key: string | null;
  last_message_at: string | null;
  created_at: string;
};

export type ConversationSummary = {
  id: string;
  type: "global" | "direct";
  otherUser: PublicProfile | null;
};

export type Message = {
  id: string;
  conversation_id: string;
  sender_id: string;
  sender_name: string;
  content: string;
  created_at: string;
  expires_at: string;
};
