import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { identityEmail } from "../src/lib/auth/identity.ts";
import { generateInviteKey, hashInviteKey, makeInviteHint } from "../src/lib/auth/invite.ts";
import { directKey, isMemberOf, mergeMessages } from "../src/lib/chat/messages.ts";
import {
  adminInviteCreateSchema,
  adminUserPatchSchema,
  messageCreateSchema,
  profileUpdateSchema,
  registerSchema,
} from "../src/lib/validation/schemas.ts";

const U1 = "11111111-1111-4111-8111-111111111111";
const U2 = "22222222-2222-4222-8222-222222222222";

describe("identity & invite helpers", () => {
  it("normalizes usernames to lowercase synthetic email", () => {
    assert.equal(identityEmail(" Alice_01 "), "alice_01@notexchat.local");
  });

  it("hashes invite keys deterministically and trims whitespace", () => {
    assert.equal(hashInviteKey("abc123"), hashInviteKey("  abc123  "));
    assert.notEqual(hashInviteKey("abc123"), hashInviteKey("abc124"));
    assert.equal(hashInviteKey("abc123").length, 64);
  });

  it("generates unique random invite keys and masks hints", () => {
    const a = generateInviteKey();
    const b = generateInviteKey();
    assert.notEqual(a, b);
    assert.ok(a.length >= 20);
    assert.equal(makeInviteHint("abcdef"), "••••cdef");
    assert.equal(makeInviteHint("abc"), "****");
  });
});

describe("chat helpers", () => {
  it("builds order-independent direct conversation keys", () => {
    assert.equal(directKey("userB", "userA"), "userA:userB");
    assert.equal(directKey("userA", "userB"), "userA:userB");
  });

  it("checks membership for global and direct rooms", () => {
    assert.equal(isMemberOf({ type: "global", memberIds: [] }, "u1"), true);
    assert.equal(isMemberOf({ type: "direct", memberIds: ["u1", "u2"] }, "u1"), true);
    assert.equal(isMemberOf({ type: "direct", memberIds: ["u1", "u2"] }, "u3"), false);
  });

  it("deduplicates and deterministically sorts messages with identical timestamps", () => {
    const m1 = {
      id: "b",
      created_at: "2026-01-01T00:00:00.000Z",
      conversation_id: U1,
      sender_id: U1,
      sender_name: "A",
      content: "second",
      expires_at: "2027-01-01T00:00:00.000Z",
    };
    const m2 = { ...m1, id: "a", content: "first" };
    const merged = mergeMessages([m1], [m2, { ...m1, content: "second-updated" }]);
    assert.equal(merged.length, 2);
    assert.deepEqual(
      merged.map((m) => m.id),
      ["a", "b"],
    );
    assert.equal(merged[1].content, "second-updated");
  });

  it("appends ordered realtime messages and updates duplicate rows without reordering", () => {
    const first = {
      id: "a",
      created_at: "2026-01-01T00:00:00.000Z",
      conversation_id: U1,
      sender_id: U1,
      sender_name: "A",
      content: "first",
      expires_at: "2027-01-01T00:00:00.000Z",
    };
    const second = { ...first, id: "b", content: "second" };
    const updatedFirst = { ...first, content: "first updated" };
    const existing = [first];

    const merged = mergeMessages(existing, [updatedFirst, second]);
    assert.deepEqual(merged.map((message) => message.id), ["a", "b"]);
    assert.equal(merged[0].content, "first updated");
    assert.equal(merged[1], second);
  });

  it("falls back to sorted merging for out-of-order pages and preserves the existing array for empty batches", () => {
    const makeMessage = (id: string, createdAt: string) => ({
      id,
      created_at: createdAt,
      conversation_id: U1,
      sender_id: U1,
      sender_name: "A",
      content: id,
      expires_at: "2027-01-01T00:00:00.000Z",
    });
    const first = makeMessage("a", "2026-01-01T00:00:00.000Z");
    const second = makeMessage("b", "2026-01-01T00:00:01.000Z");
    const third = makeMessage("c", "2026-01-01T00:00:02.000Z");
    const existing = [second, third];

    assert.strictEqual(mergeMessages(existing, []), existing);
    assert.deepEqual(
      mergeMessages(existing, [first, second]).map((message) => message.id),
      ["a", "b", "c"],
    );
  });
});

describe("validation schemas", () => {
  it("validates register input", () => {
    assert.equal(
      registerSchema.safeParse({ username: "alice", password: "password1", inviteKey: "k1" }).success,
      true,
    );
    assert.equal(
      registerSchema.safeParse({ username: "a", password: "short", inviteKey: "" }).success,
      false,
    );
  });

  it("enforces UUID and message length bounds", () => {
    assert.equal(messageCreateSchema.safeParse({ conversationId: U1, content: "hi" }).success, true);
    assert.equal(messageCreateSchema.safeParse({ conversationId: "not-a-uuid", content: "hi" }).success, false);
    assert.equal(messageCreateSchema.safeParse({ conversationId: U1, content: "   " }).success, false);
    assert.equal(
      messageCreateSchema.safeParse({ conversationId: U1, content: "x".repeat(2001) }).success,
      false,
    );
  });

  it("requires oldPassword when changing password", () => {
    assert.equal(profileUpdateSchema.safeParse({ displayName: "Alice" }).success, true);
    assert.equal(profileUpdateSchema.safeParse({ newPassword: "newpassword1" }).success, false);
    assert.equal(
      profileUpdateSchema.safeParse({ oldPassword: "old", newPassword: "newpassword1" }).success,
      true,
    );
  });

  it("validates admin invite and user patch schemas", () => {
    assert.equal(
      adminInviteCreateSchema.safeParse({ role: "user", maxUses: 1, expiresAt: "2027-01-01T00:00:00.000Z" }).success,
      true,
    );
    assert.equal(
      adminInviteCreateSchema.safeParse({ role: "user", maxUses: 1, expiresAt: "not-a-date" }).success,
      false,
    );
    assert.equal(adminUserPatchSchema.safeParse({ userId: U2, action: "role", role: "admin" }).success, true);
    assert.equal(adminUserPatchSchema.safeParse({ userId: U2, action: "role" }).success, false);
  });
});
