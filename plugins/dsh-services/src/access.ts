/**
 * Detects Cloudflare Access sign-in redirects for off-tailnet services, so the
 * tab can show a "Sign in" popup instead of a blank blocked iframe.
 * @module @ddvnguyen/dsh-services/access
 */

/** True when a redirect target is a Cloudflare Access login page. */
export function isAccessLoginRedirect(location: string | null | undefined, base?: string): boolean {
  if (location === null || location === undefined || location === '') return false
  let url: URL
  try {
    url = new URL(location, base)
  } catch {
    return false
  }
  return url.hostname.endsWith('.cloudflareaccess.com') || url.pathname.startsWith('/cdn-cgi/access/')
}
