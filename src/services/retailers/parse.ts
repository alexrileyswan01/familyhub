// Pure URL helpers (no React Native imports) so they can be unit-tested in Node.
import type { RetailerId } from '../../types/models';

export interface ParsedProduct { retailer: RetailerId; productId?: string; url: string }

const AMAZON_HOST = /(^|\.)amazon\.[a-z.]+$|(^|\.)a\.co$|(^|\.)amzn\.to$/i;
const TARGET_HOST = /(^|\.)target\.com$/i;
const ASIN = /\/(?:dp|gp\/product|gp\/aw\/d|exec\/obidos\/asin)\/([A-Z0-9]{10})(?:[/?]|$)/i;
const TCIN = /\/A-(\d{6,10})(?:[/?#]|$)/i;

/**
 * A link that is safe to hand to the phone's "open this" action: plain http(s) only.
 * Anything else (javascript:, intent:, tel:, market: or another app's own scheme) comes back as null.
 * Links are checked when they're typed in, and again right before they're opened, because the database
 * can't be trusted to hold only links this app wrote (security: docs-internal/security/04-threat-map.md).
 */
export function safeWebUrl(raw: string | null | undefined): string | null {
  if (typeof raw !== 'string') return null;
  const s = raw.trim();
  if (!/^https?:\/\//i.test(s)) return null;
  try {
    const url = new URL(s);
    return (url.protocol === 'https:' || url.protocol === 'http:') && url.hostname.includes('.') ? url.toString() : null;
  } catch {
    return null;
  }
}

export function parseProductUrl(raw: string): ParsedProduct | null {
  let url: URL;
  try {
    // Only a leading http:// or https:// counts as "already a full link"; anything else gets https:// put in front,
    // so odd schemes ("javascript:", "http-x://") can't slip through.
    // How the rejection works: "javascript:alert(1)" becomes "https://javascript:alert(1)". URL reads the part
    // after the ":" as a port, and "alert(1)" is not a valid port number, so the constructor throws and we return null.
    // "intent://..." style inputs fail the same way (the "..." after the host is not a port).
    url = new URL(/^https?:\/\//i.test(raw.trim()) ? raw.trim() : `https://${raw.trim()}`);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  if (!url.hostname.includes('.')) return null;
  if (AMAZON_HOST.test(url.hostname)) {
    const m = url.pathname.match(ASIN);
    return { retailer: 'amazon', productId: m?.[1]?.toUpperCase(), url: url.toString() };
  }
  if (TARGET_HOST.test(url.hostname)) {
    const m = url.pathname.match(TCIN);
    return { retailer: 'target', productId: m?.[1], url: url.toString() };
  }
  return { retailer: 'other', url: url.toString() };
}

export function amazonProductUrl(asin: string, associateTag?: string) {
  const base = `https://www.amazon.com/dp/${asin}`;
  return associateTag ? `${base}?tag=${encodeURIComponent(associateTag)}` : base;
}

export const targetProductUrl = (tcin: string) => `https://www.target.com/p/-/A-${tcin}`;
