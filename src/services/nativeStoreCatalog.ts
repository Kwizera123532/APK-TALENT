import { Capacitor } from '@capacitor/core';

export interface NativeStoreProductConfig {
  id: string;
  kind: 'coin_pack' | 'subscription';
  coins?: number;
}

export interface LocalizedStoreProduct {
  id: string;
  kind: NativeStoreProductConfig['kind'];
  coins?: number;
  title: string;
  formattedPrice: string;
  currency: string | null;
  storefrontCountry: string | null;
}

interface NativeStoreBridge {
  store: {
    register(products: Array<{ id: string; type: unknown; platform: unknown }>): void;
    initialize(platforms: unknown[]): Promise<Array<{ message?: string }>>;
    get(id: string, platform?: unknown): {
      id: string;
      title: string;
      pricing?: { price?: string; currency?: string };
      offers?: Array<{ pricingPhases?: Array<{ price?: string; currency?: string }> }>;
    } | undefined;
    getStorefront(platform?: unknown): { countryCode?: string } | undefined;
    update(): Promise<void>;
  };
  ProductType: { CONSUMABLE: unknown; PAID_SUBSCRIPTION: unknown };
  Platform: { GOOGLE_PLAY: unknown; APPLE_APPSTORE: unknown };
}

let nativeStorePromise: Promise<LocalizedStoreProduct[]> | null = null;

/**
 * Loads storefront prices exactly as returned by Google Play / App Store.
 * This is catalog-only: purchases remain disabled until the server-side
 * receipt verifier is configured and wired to the plugin validator.
 */
export async function loadNativeLocalizedCatalog(): Promise<LocalizedStoreProduct[]> {
  if (!Capacitor.isNativePlatform()) return [];
  if (nativeStorePromise) return nativeStorePromise;

  nativeStorePromise = (async () => {
    const raw = import.meta.env.VITE_TU_NATIVE_PRODUCTS_JSON?.trim();
    if (!raw) return [];
    let config: NativeStoreProductConfig[];
    try {
      config = JSON.parse(raw);
    } catch {
      throw new Error('Talent Unbound native store product configuration is invalid.');
    }
    if (!Array.isArray(config) || config.some((item) =>
      !item || typeof item.id !== 'string' || !/^[A-Za-z0-9._-]{3,120}$/.test(item.id) ||
      !['coin_pack', 'subscription'].includes(item.kind) ||
      (item.kind === 'coin_pack' && (!Number.isSafeInteger(item.coins) || (item.coins ?? 0) < 1))
    )) {
      throw new Error('Talent Unbound native store product configuration is invalid.');
    }

    const bridge = await import('capacitor-plugin-cdv-purchase') as unknown as NativeStoreBridge;
    const platform = Capacitor.getPlatform() === 'ios'
      ? bridge.Platform.APPLE_APPSTORE
      : bridge.Platform.GOOGLE_PLAY;
    bridge.store.register(config.map((item) => ({
      id: item.id,
      type: item.kind === 'coin_pack'
        ? bridge.ProductType.CONSUMABLE
        : bridge.ProductType.PAID_SUBSCRIPTION,
      platform,
    })));

    const errors = await bridge.store.initialize([platform]);
    const fatal = errors.find((error) => error.message);
    if (fatal) throw new Error(fatal.message || 'Native store initialization failed.');

    await bridge.store.update();
    const storefrontCountry = bridge.store.getStorefront(platform)?.countryCode ?? null;

    return config.flatMap((item) => {
      const product = bridge.store.get(item.id, platform);
      const pricing = product?.pricing ?? product?.offers?.[0]?.pricingPhases?.[0];
      if (!product || !pricing?.price) return [];
      return [{
        id: item.id,
        kind: item.kind,
        ...(item.coins ? { coins: item.coins } : {}),
        title: product.title || item.id,
        formattedPrice: pricing.price,
        currency: pricing.currency ?? null,
        storefrontCountry,
      }];
    });
  })().catch((error) => {
    nativeStorePromise = null;
    throw error;
  });

  return nativeStorePromise;
}
