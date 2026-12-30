export const DEFAULT_LOGO_URL = "/logo.jpg";

/**
 * Ensures the original Reliable Associate logo from /public is always returned
 * reliably on Vercel and local environments.
 * If DB still holds the legacy local path `/api/files/branding/reliable-associate-logo.jpg`
 * (which does not exist on ephemeral Vercel deployments), serve `/logo.jpg`.
 */
export function resolveLogoUrl(logoUrl: string | null | undefined): string {
  const trimmed = logoUrl?.trim();
  if (!trimmed) return DEFAULT_LOGO_URL;
  if (trimmed === "/api/files/branding/reliable-associate-logo.jpg") {
    return DEFAULT_LOGO_URL;
  }
  return trimmed;
}
