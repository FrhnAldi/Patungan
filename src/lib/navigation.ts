/** Hanya izinkan redirect ke path internal (mencegah open redirect). */
export function safeNext(next: unknown): string {
  const value = typeof next === "string" ? next : "";
  if (value.startsWith("/") && !value.startsWith("//") && !value.startsWith("/\\")) return value;
  return "/dashboard";
}
