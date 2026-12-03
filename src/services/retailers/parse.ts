// Pure URL helpers (no React Native imports) so they can be unit-tested in Node.
import type { RetailerId } from '../../types/models';

export interface ParsedProduct { retailer: RetailerId; productId?: string; url: string }

const AMAZON_HOST = /(^|\.)amazon\.[a-z.]+$|(^|\.)a\.co$|(^|\.)amzn\.to$/i;
const TARGET_HOST = /(^|\.)target\.com$/i;
const ASIN = /\/(?:dp|gp\/product|gp\/aw\/d|exec\/obidos\/asin)\/([A-Z0-9]{10})(?:[/?]|$)/i;
const TCIN = /\/A-(\d{6,10})(?:[/?#]|$)/i;

export function parseProductUrl(raw: string): ParsedProduct | null {
  let url: URL;
  try {
    url = new URL(raw.trim().startsWith('http') ? raw.trim() : `https://${raw.trim()}`);
  } catch {
    return null;
  }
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
