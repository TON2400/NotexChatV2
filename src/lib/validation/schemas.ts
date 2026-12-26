import { z } from "zod";

export const uuidSchema = z.string().uuid("Invalid ID format");

export const usernameSchema = z
  .string()
  .trim()
  .min(3, "Username ต้องมีอย่างน้อย 3 ตัวอักษร")
  .max(32, "Username ต้องไม่เกิน 32 ตัวอักษร")
  .regex(/^[a-zA-Z0-9._-]+$/, "Username ใช้ได้เฉพาะตัวอักษร ตัวเลข . _ -");

export const passwordSchema = z
  .string()
  .min(8, "รหัสผ่านต้องมีอย่างน้อย 8 ตัวอักษร")
  .max(128, "รหัสผ่านต้องไม่เกิน 128 ตัวอักษร");

export const displayNameSchema = z
  .string()
  .trim()
  .min(1, "กรุณากรอกชื่อที่แสดง")
  .max(50, "ชื่อที่แสดงต้องไม่เกิน 50 ตัวอักษร");

export const inviteKeySchema = z.string().trim().min(1).max(200);

export const registerSchema = z.object({
  username: usernameSchema,
  password: passwordSchema,
  inviteKey: inviteKeySchema,
});

export const loginSchema = z.object({
  username: usernameSchema,
  password: z.string().min(1).max(128),
});

export const conversationCreateSchema = z.object({
  otherUserId: uuidSchema,
});

export const messageCreateSchema = z.object({
  conversationId: uuidSchema,
  content: z
    .string()
    .trim()
    .min(1, "ข้อความต้องมี 1-2000 ตัวอักษร")
    .max(2000, "ข้อความต้องมี 1-2000 ตัวอักษร"),
});

export const profileUpdateSchema = z
  .object({
    displayName: displayNameSchema.optional(),
    oldPassword: z.string().min(1).max(128).optional(),
    newPassword: passwordSchema.optional(),
  })
  .refine(
    (data) => !data.newPassword || Boolean(data.oldPassword),
    { message: "กรุณากรอกรหัสผ่านปัจจุบันเพื่อเปลี่ยนรหัสผ่าน", path: ["oldPassword"] },
  );

export const adminInviteCreateSchema = z.object({
  key: inviteKeySchema.optional(),
  role: z.enum(["user", "admin"]),
  maxUses: z.number().int().min(1).max(1000),
  expiresAt: z.string().datetime().nullable().optional(),
});

export const adminInvitePatchSchema = z.object({
  id: uuidSchema,
  disabled: z.boolean(),
});

export const adminUserPatchSchema = z.discriminatedUnion("action", [
  z.object({ userId: uuidSchema, action: z.literal("disable") }),
  z.object({ userId: uuidSchema, action: z.literal("enable") }),
  z.object({ userId: uuidSchema, action: z.literal("delete") }),
  z.object({ userId: uuidSchema, action: z.literal("role"), role: z.enum(["user", "admin"]) }),
]);
