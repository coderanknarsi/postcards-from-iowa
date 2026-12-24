/*
 * Push Notification Opt-In Preferences & Registration Scaffolding.
 *
 * Persists player notification preferences locally and syncs to Supabase `player_notification_prefs`
 * when authenticated. Native APNs/FCM registration is safely guarded behind runtime/env checks so
 * Android & iOS builds stay healthy until `@capacitor/push-notifications` and credentials are added.
 */
import { Capacitor } from '@capacitor/core';
import { STORAGE_PREFIX } from './brand';
import { getSupabase, supabaseConfigured, withTimeout } from './supabase';

export const NOTIFICATION_PREFS_STORAGE_KEY = `${STORAGE_PREFIX}:notification-prefs:v1`;

export const THANKS_MILESTONE_THRESHOLDS = [5, 10, 25, 50] as const;

export interface NotificationPrefs {
  /** Alert when a submitted postcard is approved or selected as Weekly Neighbor Puzzle. */
  postcardStatusAlerts: boolean;
  /** Digest alerts at 5 / 10 / 25 / 50 neighbor hearts — never per individual tap. */
  thanksMilestoneDigests: boolean;
  /** Optional Monday morning reminder when a new Weekly Neighbor Puzzle drops. */
  weeklyNeighborDrop: boolean;
  /** True once player has explicitly interacted with notification settings. */
  optInPrompted?: boolean;
}

export const DEFAULT_NOTIFICATION_PREFS: NotificationPrefs = {
  postcardStatusAlerts: true,
  thanksMilestoneDigests: true,
  weeklyNeighborDrop: false,
  optInPrompted: false,
};

const PUSH_ENABLED_FLAG =
  ((import.meta.env?.VITE_ENABLE_PUSH_NOTIFICATIONS as string | undefined) ?? '').trim().toLowerCase() === 'true';

export function isPushTransportConfigured(): boolean {
  return PUSH_ENABLED_FLAG && Capacitor.isNativePlatform();
}

export function loadNotificationPrefs(): NotificationPrefs {
  try {
    const raw = JSON.parse(localStorage.getItem(NOTIFICATION_PREFS_STORAGE_KEY) ?? 'null');
    if (!raw || typeof raw !== 'object') return { ...DEFAULT_NOTIFICATION_PREFS };
    return {
      postcardStatusAlerts:
        typeof raw.postcardStatusAlerts === 'boolean'
          ? raw.postcardStatusAlerts
          : DEFAULT_NOTIFICATION_PREFS.postcardStatusAlerts,
      thanksMilestoneDigests:
        typeof raw.thanksMilestoneDigests === 'boolean'
          ? raw.thanksMilestoneDigests
          : DEFAULT_NOTIFICATION_PREFS.thanksMilestoneDigests,
      weeklyNeighborDrop:
        typeof raw.weeklyNeighborDrop === 'boolean'
          ? raw.weeklyNeighborDrop
          : DEFAULT_NOTIFICATION_PREFS.weeklyNeighborDrop,
      optInPrompted: Boolean(raw.optInPrompted),
    };
  } catch {
    return { ...DEFAULT_NOTIFICATION_PREFS };
  }
}

export function saveNotificationPrefsLocal(prefs: NotificationPrefs): void {
  try {
    localStorage.setItem(NOTIFICATION_PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore quota/storage errors.
  }
}

/** Syncs notification preferences to Supabase `player_notification_prefs` when signed in. */
export async function syncNotificationPrefsToCloud(
  prefs: NotificationPrefs,
  pushToken?: string | null,
): Promise<boolean> {
  saveNotificationPrefsLocal(prefs);
  if (!supabaseConfigured) return false;
  try {
    const supabase = await getSupabase();
    const { data: sessionData } = await withTimeout(supabase.auth.getSession(), 5000);
    const userId = sessionData.session?.user?.id;
    if (!userId) return false;

    const platform = Capacitor.getPlatform();
    const safePlatform = platform === 'ios' || platform === 'android' ? platform : 'web';
    const row: Record<string, unknown> = {
      user_id: userId,
      postcard_status_alerts: prefs.postcardStatusAlerts,
      thanks_milestone_digests: prefs.thanksMilestoneDigests,
      weekly_neighbor_drop: prefs.weeklyNeighborDrop,
      push_platform: safePlatform,
      updated_at: new Date().toISOString(),
    };
    if (pushToken !== undefined) {
      row.push_token = pushToken;
    }

    const { error } = await withTimeout(
      supabase.from('player_notification_prefs').upsert(row, { onConflict: 'user_id' }),
      8000,
    );
    return !error;
  } catch {
    return false;
  }
}

/** Pulls saved notification preferences from Supabase when authenticated, merging with local defaults. */
export async function fetchNotificationPrefsFromCloud(): Promise<NotificationPrefs> {
  const local = loadNotificationPrefs();
  if (!supabaseConfigured) return local;
  try {
    const supabase = await getSupabase();
    const { data: sessionData } = await withTimeout(supabase.auth.getSession(), 5000);
    const userId = sessionData.session?.user?.id;
    if (!userId) return local;

    const { data, error } = await withTimeout(
      supabase
        .from('player_notification_prefs')
        .select('postcard_status_alerts, thanks_milestone_digests, weekly_neighbor_drop')
        .eq('user_id', userId)
        .maybeSingle(),
      6000,
    );
    if (error || !data) return local;
    const merged: NotificationPrefs = {
      postcardStatusAlerts: Boolean(data.postcard_status_alerts),
      thanksMilestoneDigests: Boolean(data.thanks_milestone_digests),
      weeklyNeighborDrop: Boolean(data.weekly_neighbor_drop),
      optInPrompted: local.optInPrompted,
    };
    saveNotificationPrefsLocal(merged);
    return merged;
  } catch {
    return local;
  }
}

/**
 * Safe push-registration hook guarded behind `VITE_ENABLE_PUSH_NOTIFICATIONS=true` and
 * native plugin availability. Never imports `@capacitor/push-notifications` at build time
 * until the plugin and APNs/FCM keys are installed.
 */
export async function registerPushNotificationsIfConfigured(prefs: NotificationPrefs): Promise<{
  status: 'unconfigured' | 'disabled' | 'registered' | 'unsupported';
}> {
  const anyEnabled = prefs.postcardStatusAlerts || prefs.thanksMilestoneDigests || prefs.weeklyNeighborDrop;
  if (!anyEnabled) {
    return { status: 'disabled' };
  }
  if (!isPushTransportConfigured()) {
    return { status: 'unconfigured' };
  }
  try {
    const plugins = (Capacitor as unknown as { Plugins?: Record<string, unknown> }).Plugins;
    const pushPlugin = plugins?.PushNotifications as
      | {
          requestPermissions?: () => Promise<{ receive?: string }>;
          register?: () => Promise<void>;
        }
      | undefined;
    if (!pushPlugin?.requestPermissions || !pushPlugin?.register) {
      return { status: 'unsupported' };
    }
    const perm = await pushPlugin.requestPermissions();
    if (perm.receive === 'granted') {
      await pushPlugin.register();
      return { status: 'registered' };
    }
    return { status: 'disabled' };
  } catch {
    return { status: 'unsupported' };
  }
}
