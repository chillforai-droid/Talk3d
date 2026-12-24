/* eslint-disable no-restricted-globals */
/**
 * TALK3D Firebase Cloud Messaging Service Worker
 * Handles background push notifications (6:00 AM & 6:00 PM IST daily creator reminders)
 * and safe same-origin click navigation without external CDN dependencies.
 */

function toSafeSameOriginUrl(rawPath) {
  const path = typeof rawPath === 'string' ? rawPath.trim() : '/';
  if (!path.startsWith('/') || path.startsWith('//')) {
    return self.location.origin + '/';
  }
  return self.location.origin + path;
}

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    const text = event.data ? event.data.text() : '';
    payload = { notification: { title: 'TALK3D', body: text } };
  }

  const notif = payload.notification || {};
  const data = payload.data || {};
  const title =
    (typeof notif.title === 'string' && notif.title.trim()) ||
    (typeof data.title === 'string' && data.title.trim()) ||
    'TALK3D';
  const body =
    (typeof notif.body === 'string' && notif.body.trim()) ||
    (typeof data.body === 'string' && data.body.trim()) ||
    'आज का नया 3D Talking Reel बनाने का समय हो गया है!';
  const targetUrl = toSafeSameOriginUrl(data.url || (payload.fcmOptions && payload.fcmOptions.link) || '/');
  const tag =
    typeof data.slot === 'string' && data.slot.trim()
      ? `talk3d-daily-${data.slot.trim()}`
      : 'talk3d-daily';

  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: '/favicon-192x192.png',
      badge: '/favicon-96x96.png',
      tag,
      renotify: true,
      data: { url: targetUrl },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const rawUrl = (event.notification && event.notification.data && event.notification.data.url) || '/';
  const targetUrl = toSafeSameOriginUrl(
    rawUrl.startsWith(self.location.origin) ? rawUrl.slice(self.location.origin.length) || '/' : rawUrl
  );

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if (client.url.startsWith(self.location.origin) && 'focus' in client) {
          if ('navigate' in client) {
            client.navigate(targetUrl).catch(() => {});
          }
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});
