const FALLBACK_TITLE = 'subscription'

function isIpHostname(hostname: string): boolean {
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(hostname)) return true
  return hostname.includes(':')
}

/** Sanitize a display/file title: strip path separators and control chars. */
export function sanitizeProfileTitle(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/[\\/:*?"<>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return cleaned || FALLBACK_TITLE
}

/**
 * Default title from the upstream subscription URL hostname.
 * `jmssub.net` → `jmssub.net`（去 www.）；IP 上游回退为 `subscription`。
 */
export function titleFromSubscriptionUrl(subscriptionUrl: string): string {
  try {
    const { hostname } = new URL(subscriptionUrl)
    if (!hostname || isIpHostname(hostname)) return FALLBACK_TITLE

    const host = hostname.replace(/^www\./i, '').toLowerCase()
    return sanitizeProfileTitle(host)
  } catch {
    return FALLBACK_TITLE
  }
}

/** Query `filename`/`title` wins; otherwise derive from upstream subscription host. */
export function resolveProfileTitle(
  subscriptionUrl: string,
  explicit?: string | null,
): string {
  const fromQuery = explicit?.trim()
  if (fromQuery) return sanitizeProfileTitle(fromQuery)
  return titleFromSubscriptionUrl(subscriptionUrl)
}

function isAscii(text: string): boolean {
  return /^[\x20-\x7e]*$/.test(text)
}

export function profileTitleHeaders(
  title: string,
  extension: 'yaml' | 'conf' | 'txt',
): Record<string, string> {
  const safe = sanitizeProfileTitle(title)
  const encoded = encodeURIComponent(safe)
  const profileTitle = isAscii(safe)
    ? safe
    : `base64:${Buffer.from(safe, 'utf8').toString('base64')}`
  const asciiFile = isAscii(safe) ? safe : 'subscription'
  return {
    'Profile-Title': profileTitle,
    'Content-Disposition':
      `attachment; filename="${asciiFile}.${extension}"; filename*=UTF-8''${encoded}.${extension}`,
  }
}

export function extensionForClient(client: string | null): 'yaml' | 'conf' | 'txt' {
  if (client === 'clash') return 'yaml'
  if (client === 'surge' || client === 'surfboard' || client === 'loon' || client === 'quanx') {
    return 'conf'
  }
  return 'txt'
}
