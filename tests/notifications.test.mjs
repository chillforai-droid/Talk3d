import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  EVENING_MESSAGES,
  MORNING_MESSAGES,
  createNotificationsEngine,
  isValidFcmToken,
  pickDailyNotification,
  safeInternalUrl,
  timingSafeSecretMatch,
} from '../server-notifications.mjs';

const root = process.cwd();
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

function makeTempStorePath() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'talk3d-notif-test-'));
  return path.join(dir, 'notifications.json');
}

test('morning and evening notification catalogs contain valid Hindi/Hinglish payloads and safe internal URLs', () => {
  assert.ok(MORNING_MESSAGES.length >= 3);
  assert.ok(EVENING_MESSAGES.length >= 3);
  for (const item of [...MORNING_MESSAGES, ...EVENING_MESSAGES]) {
    assert.ok(item.title.length > 5);
    assert.ok(item.body.length > 10);
    assert.equal(safeInternalUrl(item.url), item.url);
    assert.ok(item.url.startsWith('/') && !item.url.startsWith('//'));
  }
  assert.equal(safeInternalUrl('https://evil.example/phish'), '/');
  assert.equal(safeInternalUrl('//evil.example/x'), '/');

  const morning = pickDailyNotification('morning', Date.UTC(2026, 11, 20, 1, 0));
  const evening = pickDailyNotification('evening', Date.UTC(2026, 11, 20, 13, 0));
  assert.equal(morning.slot, 'morning');
  assert.equal(evening.slot, 'evening');
});

test('cron secret matching and FCM token validation reject invalid inputs', () => {
  assert.equal(timingSafeSecretMatch('super-secret-123', 'super-secret-123'), true);
  assert.equal(timingSafeSecretMatch('super-secret-124', 'super-secret-123'), false);
  assert.equal(timingSafeSecretMatch('short', 'super-secret-123'), false);
  assert.equal(timingSafeSecretMatch('', ''), false);

  assert.equal(isValidFcmToken('abc123_def456:APA91bGXYZ-token_123456'), true);
  assert.equal(isValidFcmToken('short'), false);
  assert.equal(isValidFcmToken('bad token with spaces and $chars'), false);
});

test('notifications engine enforces auth, persists preferences/tokens, fails closed on cron secret, and prunes dead tokens', async () => {
  const localFilePath = makeTempStorePath();
  const sentCalls = [];
  const validTokenA = 'fcmToken_user1_deviceA:APA91bGXYZ1234567890';
  const deadTokenB = 'fcmToken_user1_deviceB:APA91bDEAD1234567890';

  const engine = createNotificationsEngine({
    env: { CRON_SECRET: 'test-cron-secret-value-99' },
    projectId: 'test-proj',
    localFilePath,
    verifyIdToken: async (tok) => {
      if (tok === 'valid-user-1') return { uid: 'user1' };
      throw new Error('bad token');
    },
    sendMulticast: async (args) => {
      sentCalls.push(args);
      return {
        successCount: 1,
        failureCount: 1,
        responses: [
          { success: true },
          { success: false, error: { code: 'messaging/registration-token-not-registered' } },
        ],
      };
    },
  });

  // Unauthenticated access rejected
  await assert.rejects(() => engine.getStatus({ headers: {} }), /Sign in required/);
  await assert.rejects(
    () => engine.updatePreferences({ headers: { authorization: 'Bearer bad' } }, { enabled: true }),
    /Invalid or expired/
  );

  // Register two devices for user1
  const authReq = { headers: { authorization: 'Bearer valid-user-1' } };
  await engine.updatePreferences(authReq, { enabled: true, token: deadTokenB });
  const saved = await engine.updatePreferences(authReq, { enabled: true, token: validTokenA });
  assert.equal(saved.enabled, true);
  assert.equal(saved.deviceCount, 2);

  // Cron rejects missing/wrong secret
  const denied = await engine.dispatchDaily({ headers: {} }, { slot: 'morning' });
  assert.equal(denied.status, 401);
  const wrong = await engine.dispatchDaily(
    { headers: { authorization: 'Bearer wrong' } },
    { slot: 'morning' }
  );
  assert.equal(wrong.status, 401);

  // Valid cron dispatches and prunes dead token
  const okRes = await engine.dispatchDaily(
    { headers: { authorization: 'Bearer test-cron-secret-value-99' } },
    { slot: 'morning' }
  );
  assert.equal(okRes.status, 200);
  assert.equal(okRes.body.sent, 1);
  assert.equal(okRes.body.failed, 1);
  assert.equal(okRes.body.pruned, 1);
  assert.equal(sentCalls.length, 1);

  const afterStatus = await engine.getStatus(authReq);
  assert.equal(afterStatus.deviceCount, 1);

  // Opt-out clears devices
  const off = await engine.updatePreferences(authReq, { enabled: false, clearTokens: true });
  assert.equal(off.enabled, false);
  assert.equal(off.deviceCount, 0);
});

test('cron returns 503 safely when server FCM credentials are not enabled', async () => {
  const localFilePath = makeTempStorePath();
  const engine = createNotificationsEngine({
    env: { CRON_SECRET: 'test-secret-only' },
    projectId: 'test-proj',
    localFilePath,
    verifyIdToken: async () => ({ uid: 'u2' }),
  });

  await engine.updatePreferences(
    { headers: { authorization: 'Bearer ok' } },
    { enabled: true, token: 'fcmToken_user2_deviceA:APA91bGXYZ1234567890' }
  );
  const res = await engine.dispatchDaily(
    { headers: { 'x-cron-secret': 'test-secret-only' } },
    { slot: 'evening' }
  );
  assert.equal(res.status, 503);
  assert.equal(res.body.code, 'FCM_ADMIN_NOT_CONFIGURED');
  assert.equal(res.body.sent, 0);
});

test('NotificationPromptModal uses soft prompt only and DashboardView exposes ON/OFF toggle', () => {
  const promptSrc = read('src/components/NotificationPromptModal.tsx')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/.*$/gm, '');
  assert.ok(
    !promptSrc.includes('Notification.requestPermission'),
    'soft prompt must not invoke Notification.requestPermission() directly'
  );
  assert.match(promptSrc, /6:00 AM IST/);
  assert.match(promptSrc, /6:00 PM IST/);

  const dashSrc = read('src/components/DashboardView.tsx');
  assert.match(dashSrc, /role="switch"/);
  assert.match(dashSrc, /Daily Notifications \(6:00 AM &amp; 6:00 PM IST\)/);

  const swSrc = read('public/firebase-messaging-sw.js');
  assert.match(swSrc, /addEventListener\('push'/);
  assert.match(swSrc, /addEventListener\('notificationclick'/);

  const vercelApiSrc = read('api/index.mjs');
  assert.match(vercelApiSrc, /registerNotificationRoutes/);
  assert.match(vercelApiSrc, /createNotificationsEngine/);
});
