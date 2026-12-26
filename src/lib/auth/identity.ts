export function identityEmail(username: string): string {
  return `${username.trim().toLowerCase()}@notexchat.local`;
}
