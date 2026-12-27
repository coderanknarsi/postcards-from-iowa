/*
 * Provider-agnostic subscription adapter for the strictly gameplay-neutral
 * "Iowa Clean Water Pass" (`clean_water_pass`).
 *
 * Architecture:
 * - Game & UI components ONLY import this module (`src/billing.ts`) — never `@revenuecat/purchases-capacitor` directly.
 * - Swapping RevenueCat for a custom Google Play Billing plugin later requires editing ONLY this file.
 * - Native Android uses `@revenuecat/purchases-capacitor` when `VITE_REVENUECAT_ANDROID_KEY` is configured.
 * - Browser / local dev uses a clean local mock (`import.meta.env.DEV`) so purchase, restore, badge,
 *   and forced-ad suppression can be tested end-to-end without Google Play Console.
 *
 * Contest Fairness Invariant:
 * - `clean_water_pass` grants ONLY forced-ad removal (bottom banner + post-level interstitials),
 *   a supporter water-drop badge, and clean-water proceeds support.
 * - NEVER grants diesel, 2x speed, coins, boosters, or Pop Cans.
 */
import { Capacitor } from '@capacitor/core';
import {
  Purchases,
  type CustomerInfo,
  type PurchasesPackage,
  type PurchasesStoreProduct,
} from '@revenuecat/purchases-capacitor';
import { ENABLE_SUPPORTER_PASS, STORAGE_PREFIX } from './brand';
import { trackSupporterPassPurchased } from './analytics';

export const CLEAN_WATER_ENTITLEMENT_ID = 'clean_water_pass';
export const CLEAN_WATER_MONTHLY_SKU = 'clean_water_pass_monthly';
export const CLEAN_WATER_YEARLY_SKU = 'clean_water_pass_yearly';

export type SupporterPassPlan = 'monthly' | 'yearly';

export interface PassPlanOffering {
  plan: SupporterPassPlan;
  productId: string;
  title: string;
  priceString: string;
  periodLabel: string;
  savingsBadge?: string;
  available: boolean;
}

export interface PassOfferings {
  monthly: PassPlanOffering;
  yearly: PassPlanOffering;
  isLiveStore: boolean;
  isDevMock: boolean;
}

export interface BillingOutcome {
  status: 'purchased' | 'restored' | 'cancelled' | 'none_found' | 'unavailable' | 'error';
  active: boolean;
  plan?: SupporterPassPlan;
  message?: string;
}

const DEV_MOCK_STORAGE_KEY = `${STORAGE_PREFIX}:billing:dev_supporter_pass`;

const REVENUECAT_ANDROID_KEY = (
  (import.meta.env?.VITE_REVENUECAT_ANDROID_KEY as string | undefined) ?? ''
).trim();
const REVENUECAT_IOS_KEY = (
  (import.meta.env?.VITE_REVENUECAT_IOS_KEY as string | undefined) ?? ''
).trim();
const IS_DEV = Boolean(import.meta.env?.DEV);
const ALLOW_BILLING_SIMULATION =
  IS_DEV ||
  ((import.meta.env?.VITE_ALLOW_BILLING_SIMULATION as string | undefined) ?? '').trim().toLowerCase() === 'true';
const PROD_WEB_STORE_REQUIRED_MSG = 'Purchases are only available on the iOS App Store or Google Play app.';

const DEFAULT_OFFERINGS: Omit<PassOfferings, 'isLiveStore' | 'isDevMock'> = {
  monthly: {
    plan: 'monthly',
    productId: CLEAN_WATER_MONTHLY_SKU,
    title: 'Monthly Supporter',
    priceString: '$3.99',
    periodLabel: '/ month',
    available: true,
  },
  yearly: {
    plan: 'yearly',
    productId: CLEAN_WATER_YEARLY_SKU,
    title: 'Annual Supporter',
    priceString: '$29.99',
    periodLabel: '/ year',
    savingsBadge: 'Save 37%',
    available: true,
  },
};

interface MockPassState {
  active: boolean;
  plan: SupporterPassPlan;
  updatedAt: string;
}

function nativeStorePlatform(): 'ios' | 'android' | null {
  if (typeof window === 'undefined' || !Capacitor.isNativePlatform()) return null;
  const platform = Capacitor.getPlatform();
  if (platform === 'ios' || platform === 'android') return platform;
  return null;
}

export function storeLabel(): string {
  return nativeStorePlatform() === 'ios' ? 'App Store' : 'Google Play';
}

export function manageSubscriptionsHint(): string {
  return nativeStorePlatform() === 'ios'
    ? 'Settings → Apple Account → Subscriptions'
    : 'Play Store → Subscriptions';
}

function activeRevenueCatKey(): string {
  const platform = nativeStorePlatform();
  if (platform === 'ios') return REVENUECAT_IOS_KEY;
  if (platform === 'android') return REVENUECAT_ANDROID_KEY;
  return '';
}

function useLiveRevenueCat(): boolean {
  return ENABLE_SUPPORTER_PASS && activeRevenueCatKey().length > 0;
}

/** True ONLY when billing runs in explicit local dev/authorized test simulation (never live store, never production web). */
export function isBillingSimulated(): boolean {
  return ENABLE_SUPPORTER_PASS && !useLiveRevenueCat() && ALLOW_BILLING_SIMULATION;
}

/** True when a real native mobile store (App Store / Google Play via RevenueCat) is active. */
export function isLiveNativeStore(): boolean {
  return useLiveRevenueCat();
}

function readDevMockState(): MockPassState | null {
  if (!ALLOW_BILLING_SIMULATION || typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(DEV_MOCK_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<MockPassState>;
    if (typeof parsed.active !== 'boolean') return null;
    return {
      active: parsed.active,
      plan: parsed.plan === 'yearly' ? 'yearly' : 'monthly',
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

function writeDevMockState(active: boolean, plan: SupporterPassPlan = 'monthly'): void {
  if (!ALLOW_BILLING_SIMULATION || typeof localStorage === 'undefined') return;
  try {
    const payload: MockPassState = { active, plan, updatedAt: new Date().toISOString() };
    localStorage.setItem(DEV_MOCK_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore localStorage quota failures in dev.
  }
}

function hasEntitlement(customerInfo: CustomerInfo | null | undefined): boolean {
  if (!customerInfo) return false;
  const activeEntitlements = customerInfo.entitlements?.active ?? {};
  if (activeEntitlements[CLEAN_WATER_ENTITLEMENT_ID]?.isActive) return true;
  const activeSubs = customerInfo.activeSubscriptions ?? [];
  return activeSubs.some(
    (sku) =>
      sku === CLEAN_WATER_MONTHLY_SKU ||
      sku === CLEAN_WATER_YEARLY_SKU ||
      sku.startsWith(`${CLEAN_WATER_MONTHLY_SKU}:`) ||
      sku.startsWith(`${CLEAN_WATER_YEARLY_SKU}:`),
  );
}

let initPromise: Promise<boolean> | null = null;
let rcConfigured = false;
let cachedPackages: Partial<Record<SupporterPassPlan, PurchasesPackage>> = {};
let cachedProducts: Partial<Record<SupporterPassPlan, PurchasesStoreProduct>> = {};
const entitlementListeners = new Set<(active: boolean) => void>();

export function onSupporterPassChange(listener: (active: boolean) => void): () => void {
  entitlementListeners.add(listener);
  return () => {
    entitlementListeners.delete(listener);
  };
}

function notifyEntitlementListeners(active: boolean): void {
  for (const listener of entitlementListeners) {
    try {
      listener(active);
    } catch {
      // Listener errors must never disrupt billing callbacks.
    }
  }
}

/**
 * Initializes the billing provider on startup.
 * Safe to call multiple times; resolves `true` when either native RevenueCat or DEV mock mode is ready.
 */
export async function initBilling(appUserId?: string): Promise<boolean> {
  if (!ENABLE_SUPPORTER_PASS) return false;
  if (!useLiveRevenueCat()) {
    return ALLOW_BILLING_SIMULATION;
  }
  if (rcConfigured) return true;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    try {
      await Purchases.configure({
        apiKey: activeRevenueCatKey(),
        ...(appUserId ? { appUserID: appUserId } : {}),
      });
      rcConfigured = true;
      void Purchases.addCustomerInfoUpdateListener((customerInfo) => {
        notifyEntitlementListeners(hasEntitlement(customerInfo));
      }).catch(() => undefined);
      return true;
    } catch {
      initPromise = null;
      return false;
    }
  })();

  return initPromise;
}

function matchPlanFromIdentifier(id: string): SupporterPassPlan | null {
  const lower = id.toLowerCase();
  if (lower.includes('yearly') || lower.includes('annual')) return 'yearly';
  if (lower.includes('monthly')) return 'monthly';
  return null;
}

/**
 * Loads localized pricing and store packages for Monthly ($3.99/mo) and Yearly ($29.99/yr).
 * Falls back cleanly to standard USD display pricing when offline or in browser preview.
 */
export async function getPassOfferings(): Promise<PassOfferings> {
  const isLive = useLiveRevenueCat();
  if (!isLive) {
    return {
      monthly: { ...DEFAULT_OFFERINGS.monthly, available: ALLOW_BILLING_SIMULATION },
      yearly: { ...DEFAULT_OFFERINGS.yearly, available: ALLOW_BILLING_SIMULATION },
      isLiveStore: false,
      isDevMock: ALLOW_BILLING_SIMULATION,
    };
  }

  const ready = await initBilling();
  if (!ready) {
    return {
      monthly: { ...DEFAULT_OFFERINGS.monthly, available: false },
      yearly: { ...DEFAULT_OFFERINGS.yearly, available: false },
      isLiveStore: true,
      isDevMock: false,
    };
  }

  const nextPackages: Partial<Record<SupporterPassPlan, PurchasesPackage>> = {};
  const nextProducts: Partial<Record<SupporterPassPlan, PurchasesStoreProduct>> = {};

  try {
    const offerings = await Purchases.getOfferings();
    const packages = offerings.current?.availablePackages ?? [];
    for (const pkg of packages) {
      const plan =
        matchPlanFromIdentifier(pkg.product?.identifier ?? '') ?? matchPlanFromIdentifier(pkg.identifier ?? '');
      if (plan) {
        nextPackages[plan] = pkg;
        if (pkg.product) nextProducts[plan] = pkg.product;
      }
    }
  } catch {
    // Fall back to direct SKU lookup below.
  }

  if (!nextProducts.monthly || !nextProducts.yearly) {
    try {
      const { products } = await Purchases.getProducts({
        productIdentifiers: [CLEAN_WATER_MONTHLY_SKU, CLEAN_WATER_YEARLY_SKU],
      });
      for (const product of products) {
        const plan = matchPlanFromIdentifier(product.identifier);
        if (plan && !nextProducts[plan]) {
          nextProducts[plan] = product;
        }
      }
    } catch {
      // Keep default price labels if Play Store product lookup is temporarily offline.
    }
  }

  cachedPackages = nextPackages;
  cachedProducts = nextProducts;

  const monthlyProd = nextProducts.monthly;
  const yearlyProd = nextProducts.yearly;

  return {
    monthly: {
      ...DEFAULT_OFFERINGS.monthly,
      priceString: monthlyProd?.priceString || DEFAULT_OFFERINGS.monthly.priceString,
      available: Boolean(nextPackages.monthly || monthlyProd),
    },
    yearly: {
      ...DEFAULT_OFFERINGS.yearly,
      priceString: yearlyProd?.priceString || DEFAULT_OFFERINGS.yearly.priceString,
      available: Boolean(nextPackages.yearly || yearlyProd),
    },
    isLiveStore: true,
    isDevMock: false,
  };
}

function isUserCancelledError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const record = err as Record<string, unknown>;
  if (record.userCancelled === true) return true;
  const code = String(record.code ?? '');
  return code === '1' || code.toUpperCase().includes('PURCHASE_CANCELLED');
}

/**
 * Initiates a subscription purchase for `'monthly'` or `'yearly'`.
 * Emits `supporter_pass_purchased` on verified completion.
 */
export async function purchasePass(plan: SupporterPassPlan): Promise<BillingOutcome> {
  if (!ENABLE_SUPPORTER_PASS) {
    return { status: 'unavailable', active: false, message: 'Iowa Clean Water Pass is not enabled.' };
  }

  if (!useLiveRevenueCat()) {
    if (!ALLOW_BILLING_SIMULATION) {
      return {
        status: 'unavailable',
        active: false,
        message: PROD_WEB_STORE_REQUIRED_MSG,
      };
    }
    writeDevMockState(true, plan);
    trackSupporterPassPurchased(plan);
    notifyEntitlementListeners(true);
    return {
      status: 'purchased',
      active: true,
      plan,
      message: `Dev Simulation (Local Only): Activated Iowa Clean Water Pass (${plan}).`,
    };
  }

  const ready = await initBilling();
  if (!ready) {
    return {
      status: 'unavailable',
      active: false,
      message: `Could not connect to ${storeLabel()} billing. Check your connection and try again.`,
    };
  }

  if (!cachedPackages[plan] && !cachedProducts[plan]) {
    await getPassOfferings();
  }

  try {
    const pkg = cachedPackages[plan];
    const prod = cachedProducts[plan];
    let customerInfo: CustomerInfo | null = null;

    if (pkg) {
      const res = await Purchases.purchasePackage({ aPackage: pkg });
      customerInfo = res.customerInfo;
    } else if (prod) {
      const res = await Purchases.purchaseStoreProduct({ product: prod });
      customerInfo = res.customerInfo;
    } else {
      return {
        status: 'unavailable',
        active: false,
        message: `Subscription plan is not yet active in ${storeLabel()}.`,
      };
    }

    const active = hasEntitlement(customerInfo);
    if (active) {
      trackSupporterPassPurchased(plan);
      notifyEntitlementListeners(true);
      return {
        status: 'purchased',
        active: true,
        plan,
        message: 'Thank you for supporting Iowa clean water! Forced ads are now off.',
      };
    }
    return {
      status: 'error',
      active: false,
      message: 'Purchase finished, but entitlement is still syncing. Tap Restore Purchases in a moment.',
    };
  } catch (err) {
    if (isUserCancelledError(err)) {
      return { status: 'cancelled', active: await checkSupporterPass() };
    }
    return {
      status: 'error',
      active: false,
      message: `${storeLabel()} could not complete the purchase right now. Please try again.`,
    };
  }
}

/**
 * Restores an existing store subscription (or DEV mock state) onto this device.
 */
export async function restorePurchases(): Promise<BillingOutcome> {
  if (!ENABLE_SUPPORTER_PASS) {
    return { status: 'unavailable', active: false, message: 'Purchases are not enabled.' };
  }

  if (!useLiveRevenueCat()) {
    if (!ALLOW_BILLING_SIMULATION) {
      return {
        status: 'unavailable',
        active: false,
        message: PROD_WEB_STORE_REQUIRED_MSG,
      };
    }
    const mock = readDevMockState();
    const active = Boolean(mock?.active);
    notifyEntitlementListeners(active);
    return active
      ? {
          status: 'restored',
          active: true,
          plan: mock?.plan ?? 'monthly',
          message: 'Dev Simulation (Local Only): Restored active Iowa Clean Water Pass.',
        }
      : {
          status: 'none_found',
          active: false,
          message: 'No active Iowa Clean Water Pass found in local Dev Simulation storage.',
        };
  }

  const ready = await initBilling();
  if (!ready) {
    return {
      status: 'unavailable',
      active: false,
      message: `Could not reach ${storeLabel()} to restore purchases. Please try again.`,
    };
  }

  try {
    const { customerInfo } = await Purchases.restorePurchases();
    const active = hasEntitlement(customerInfo);
    notifyEntitlementListeners(active);
    return active
      ? {
          status: 'restored',
          active: true,
          message: 'Iowa Clean Water Pass restored! Forced ads are turned off.',
        }
      : {
          status: 'none_found',
          active: false,
          message: `No active Iowa Clean Water Pass subscription was found for this ${storeLabel()} account.`,
        };
  } catch {
    return {
      status: 'error',
      active: false,
      message: 'Could not restore purchases right now. Please try again.',
    };
  }
}

/**
 * Checks whether the current player holds an active `clean_water_pass` entitlement.
 * Called on app startup so expirations/renewals sync automatically.
 */
export async function checkSupporterPass(): Promise<boolean> {
  if (!ENABLE_SUPPORTER_PASS) return false;

  if (!useLiveRevenueCat()) {
    if (!ALLOW_BILLING_SIMULATION) return false;
    return Boolean(readDevMockState()?.active);
  }

  const ready = await initBilling();
  if (!ready) return false;

  try {
    const { customerInfo } = await Purchases.getCustomerInfo();
    const active = hasEntitlement(customerInfo);
    notifyEntitlementListeners(active);
    return active;
  } catch {
    return false;
  }
}

/**
 * DEV-only helper (`import.meta.env.DEV`) wired to Settings so local testers can toggle
 * the Iowa Clean Water Pass state on/off in browser preview. No-ops in production builds.
 */
export function setDevMockSupporterPass(active: boolean, plan: SupporterPassPlan = 'monthly'): boolean {
  if (!ALLOW_BILLING_SIMULATION) return false;
  writeDevMockState(active, plan);
  notifyEntitlementListeners(active);
  return active;
}

export const grantDevSupporterPass = setDevMockSupporterPass;
