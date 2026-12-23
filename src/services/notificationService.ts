import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  deleteToken,
  getMessaging,
  getToken,
  isSupported,
  onMessage,
  type Messaging,
} from 'firebase/messaging';
import type { User } from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

const PROMPT_STORAGE_KEY = 'talk3d_notif_prompt_dismissed_v1';
const LOCAL_TOKEN_STORAGE_KEY = 'talk3d_fcm_token_v1';

export type BrowserNotifPermission = NotificationPermission | 'unsupported';

export interface NotificationStatus {
  enabled: boolean;
  hasToken: boolean;
  deviceCount: number;
  updatedAtMs: number | null;
  fcmServerReady: boolean;
  morningTimeIst: string;
  eveningTimeIst: string;
}

export interface ForegroundNotificationPayload {
  title: string;
  body: string;
  url: string;
}

export function getVapidKey(): string {
  const key = import.meta.env.VITE_FIREBASE_VAPID_KEY;
  return typeof key === 'string' ? key.trim() : '';
}

export function isWebPushEnvironmentSupported(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    'Notification' in window &&
    'serviceWorker' in navigator &&
    'PushManager' in window
  );
}

export function getBrowserNotificationPermission(): BrowserNotifPermission {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

export function hasDismissedNotificationPrompt(): boolean {
  try {
    return window.localStorage.getItem(PROMPT_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function markNotificationPromptDismissed(): void {
  try {
    window.localStorage.setItem(PROMPT_STORAGE_KEY, '1');
  } catch {
    // Ignore storage errors in private browsing
  }
}

function getStoredFcmToken(): string | null {
  try {
    return window.localStorage.getItem(LOCAL_TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

function setStoredFcmToken(token: string | null): void {
  try {
    if (token) {
      window.localStorage.setItem(LOCAL_TOKEN_STORAGE_KEY, token);
    } else {
      window.localStorage.removeItem(LOCAL_TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

let cachedMessaging: Messaging | null = null;

async function getMessagingInstance(): Promise<Messaging | null> {
  if (!isWebPushEnvironmentSupported()) return null;
  const supported = await isSupported().catch(() => false);
  if (!supported) return null;
  if (cachedMessaging) return cachedMessaging;
  try {
    const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
    cachedMessaging = getMessaging(app);
    return cachedMessaging;
  } catch {
    return null;
  }
}

function normalizeSafeInternalUrl(raw: unknown): string {
  const val = typeof raw === 'string' ? raw.trim() : '/';
  if (!val.startsWith('/') || val.startsWith('//')) return '/';
  return val.slice(0, 120);
}

export async function fetchNotificationStatus(user: User): Promise<NotificationStatus | null> {
  try {
    const idToken = await user.getIdToken();
    const res = await fetch('/api/notifications/status', {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${idToken}`,
      },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as NotificationStatus;
    return data;
  } catch {
    return null;
  }
}

export async function enableDailyNotifications(user: User): Promise<{
  ok: boolean;
  status?: NotificationStatus;
  permission: BrowserNotifPermission;
  message: string;
}> {
  if (!isWebPushEnvironmentSupported()) {
    return {
      ok: false,
      permission: 'unsupported',
      message: 'This browser does not support push notifications.',
    };
  }

  let permission: NotificationPermission = Notification.permission;
  if (permission === 'default') {
    permission = await Notification.requestPermission();
  }
  if (permission !== 'granted') {
    return {
      ok: false,
      permission,
      message:
        permission === 'denied'
          ? 'Browser notifications are blocked. Allow notifications in browser site settings to receive 6 AM & 6 PM reminders.'
          : 'Notification permission was not granted.',
    };
  }

  let fcmToken: string | null = null;
  let tokenNote = '';
  const vapidKey = getVapidKey();

  if (vapidKey) {
    try {
      const registration = await navigator.serviceWorker.register('/firebase-messaging-sw.js', {
        scope: '/',
      });
      if (!registration.active) {
        const pending = registration.installing || registration.waiting;
        if (pending) {
          await new Promise<void>((resolve) => {
            const timeout = window.setTimeout(resolve, 4000);
            const onStateChange = () => {
              if (pending.state === 'activated' || pending.state === 'redundant') {
                window.clearTimeout(timeout);
                pending.removeEventListener('statechange', onStateChange);
                resolve();
              }
            };
            pending.addEventListener('statechange', onStateChange);
          });
        }
      }
      const activeReg = (await navigator.serviceWorker.ready.catch(() => registration)) || registration;
      const messaging = await getMessagingInstance();
      if (messaging) {
        fcmToken = await getToken(messaging, {
          vapidKey,
          serviceWorkerRegistration: activeReg,
        });
      }
    } catch (err) {
      tokenNote =
        err instanceof Error
          ? ` (Device token pending: ${err.message})`
          : ' (Device token pending.)';
    }
  } else {
    tokenNote =
      ' Warning: Device token was NOT registered because VITE_FIREBASE_VAPID_KEY is missing in your deployment env.';
  }

  if (fcmToken) {
    setStoredFcmToken(fcmToken);
  }

  try {
    const idToken = await user.getIdToken();
    const res = await fetch('/api/notifications/preferences', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${idToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        enabled: true,
        ...(fcmToken ? { token: fcmToken } : {}),
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        ok: false,
        permission,
        message: typeof data.error === 'string' ? data.error : 'Could not save notification preference.',
      };
    }

    const status: NotificationStatus = {
      enabled: Boolean(data.enabled),
      hasToken: Boolean(data.hasToken),
      deviceCount: Number(data.deviceCount || 0),
      updatedAtMs: typeof data.updatedAtMs === 'number' ? data.updatedAtMs : Date.now(),
      fcmServerReady: Boolean(data.fcmServerReady),
      morningTimeIst: '06:00',
      eveningTimeIst: '18:00',
    };

    markNotificationPromptDismissed();
    return {
      ok: true,
      permission,
      status,
      message: fcmToken
        ? status.fcmServerReady
          ? 'Daily 6:00 AM & 6:00 PM IST notifications are ON.'
          : 'Device registered! Add server Admin credentials + free cron schedule to begin live 6 AM & 6 PM delivery.'
        : `Notifications turned ON.${tokenNote}`,
    };
  } catch {
    return {
      ok: false,
      permission,
      message: 'Network error while saving notification preference.',
    };
  }
}

export async function disableDailyNotifications(user: User): Promise<{
  ok: boolean;
  status?: NotificationStatus;
  message: string;
}> {
  const storedToken = getStoredFcmToken();
  try {
    const messaging = await getMessagingInstance();
    if (messaging && storedToken) {
      await deleteToken(messaging).catch(() => {});
    }
  } catch {
    // Non-fatal
  }

  try {
    const idToken = await user.getIdToken();
    const res = await fetch('/api/notifications/preferences', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${idToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        enabled: false,
        ...(storedToken ? { removeToken: storedToken } : {}),
        clearTokens: true,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        ok: false,
        message: typeof data.error === 'string' ? data.error : 'Could not disable notifications.',
      };
    }

    setStoredFcmToken(null);
    return {
      ok: true,
      status: {
        enabled: false,
        hasToken: false,
        deviceCount: 0,
        updatedAtMs: typeof data.updatedAtMs === 'number' ? data.updatedAtMs : Date.now(),
        fcmServerReady: Boolean(data.fcmServerReady),
        morningTimeIst: '06:00',
        eveningTimeIst: '18:00',
      },
      message: 'Daily notifications are OFF.',
    };
  } catch {
    return {
      ok: false,
      message: 'Network error while turning off notifications.',
    };
  }
}

export async function sendTestDailyNotification(user: User): Promise<{
  ok: boolean;
  message: string;
}> {
  try {
    const idToken = await user.getIdToken();
    const res = await fetch('/api/notifications/test', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${idToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({}),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.ok) {
      return {
        ok: true,
        message: `Test notification sent to ${Number(data.sent || 1)} device(s)!`,
      };
    }
    return {
      ok: false,
      message:
        typeof data.error === 'string' && data.error.trim()
          ? data.error
          : 'Could not send test notification.',
    };
  } catch {
    return {
      ok: false,
      message: 'Network error while sending test notification.',
    };
  }
}

export async function subscribeForegroundNotifications(
  onReceive: (payload: ForegroundNotificationPayload) => void
): Promise<() => void> {
  const messaging = await getMessagingInstance();
  if (!messaging) return () => {};
  try {
    return onMessage(messaging, (msg) => {
      const title = msg.notification?.title?.trim() || 'TALK3D';
      const body = msg.notification?.body?.trim() || 'Daily 3D creator reminder';
      const url = normalizeSafeInternalUrl(msg.data?.url);
      onReceive({ title, body, url });
    });
  } catch {
    return () => {};
  }
}
