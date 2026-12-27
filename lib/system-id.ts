// Keep route validation in sync with the RPC schema without loading Zod in the panel.
export const SYSTEM_ID_PATTERN = /^[a-zA-Z0-9_-]{4,64}$/;

export function systemIdFromSubPath(subPath: string): string | null {
  const segment = subPath.replace(/^\/+/, "").split("/", 1)[0] ?? "";
  try {
    const id = decodeURIComponent(segment).trim();
    return SYSTEM_ID_PATTERN.test(id) ? id : null;
  } catch {
    return null;
  }
}
