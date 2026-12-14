import type { ConnectedRetailerAccount, ID, Priority, RetailerId } from '@/types/models';
import { makeId, nowISO } from '@/utils/id';
import { amazonProductUrl, parseProductUrl, targetProductUrl } from './parse';

export { parseProductUrl, safeWebUrl } from './parse';

/**
 * Retailer integrations behind one adapter interface.
 *
 * Reality check (see docs/INTEGRATIONS.md): Amazon and Target do not offer public consumer APIs
 * for reading a shopper's wishlist or registry. What works today:
 *  - Link parsing + deep links (implemented): paste any product link, we detect retailer/ID.
 *  - Amazon product data via the Associates program APIs (requires approval; server-side keys).
 *  - Target via an affiliate network (Impact) product feed.
 * `connect()` and `importWishlist()` therefore run in SANDBOX mode with sample items until a
 * backend integration exists. The UI labels these clearly.
 */

export interface ImportedItem { title: string; priceMax?: number; link: string; priority: Priority }

export interface RetailerAdapter {
  id: Exclude<RetailerId, 'other'>;
  name: string;
  brandColor: string;
  emoji: string;
  mode: 'sandbox' | 'live';
  buildProductUrl(productId: string): string;
  connect(userId: ID): Promise<ConnectedRetailerAccount>;
  importWishlist(account: ConnectedRetailerAccount): Promise<ImportedItem[]>;
}

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

const amazon: RetailerAdapter = {
  id: 'amazon', name: 'Amazon', brandColor: '#FF9900', emoji: '📦', mode: 'sandbox',
  buildProductUrl: (asin) => amazonProductUrl(asin, process.env.EXPO_PUBLIC_AMAZON_ASSOCIATE_TAG),
  async connect(userId) {
    await delay(700);
    return { id: makeId('acc'), userId, retailer: 'amazon', displayName: 'Amazon (sandbox)', status: 'sandbox', connectedAt: nowISO() };
  },
  async importWishlist() {
    await delay(900);
    return [
      { title: 'Cozy weighted throw blanket', priceMax: 55, link: amazonProductUrl('B0SAMPLE01'), priority: 'medium' },
      { title: 'Kindle Paperwhite', priceMax: 160, link: amazonProductUrl('B0SAMPLE02'), priority: 'high' },
      { title: 'Board game: Ticket to Ride', priceMax: 45, link: amazonProductUrl('B0SAMPLE03'), priority: 'low' },
    ];
  },
};

const target: RetailerAdapter = {
  id: 'target', name: 'Target', brandColor: '#CC0000', emoji: '🎯', mode: 'sandbox',
  buildProductUrl: targetProductUrl,
  async connect(userId) {
    await delay(700);
    return { id: makeId('acc'), userId, retailer: 'target', displayName: 'Target (sandbox)', status: 'sandbox', connectedAt: nowISO() };
  },
  async importWishlist() {
    await delay(900);
    return [
      { title: 'Ceramic plant pot set', priceMax: 30, link: targetProductUrl('80000001'), priority: 'medium' },
      { title: 'Fuzzy holiday socks (3-pack)', priceMax: 12, link: targetProductUrl('80000002'), priority: 'low' },
    ];
  },
};

export const retailers: Record<RetailerAdapter['id'], RetailerAdapter> = { amazon, target };
export const retailerList = Object.values(retailers);

export const retailerLabel = (id?: RetailerId) =>
  id && id !== 'other' ? retailers[id].name : 'Store';
