import type { Express } from 'express';

export const KOLKATA_TIME_ZONE: string;
export const CREDIT_COST_VIDEO: number;
export const CREDIT_COST_IMAGE_TO_3D: number;
export const FREE_DAILY_CREDITS: number;
export const GUEST_MONTHLY_CREDITS: number;
export const PAID_CYCLE_CREDITS: number;
export const BILLING_CYCLE_DAYS: number;
export const BILLING_CYCLE_MS: number;
export const GUEST_COOKIE_NAME: string;

export function getKolkataDateKey(nowMs?: number): string;
export function getKolkataMonthKey(nowMs?: number): string;
export function getNextKolkataDailyResetIso(nowMs?: number): string;
export function getNextKolkataMonthlyResetIso(nowMs?: number): string;
export function verifyRazorpayPaymentSignature(params: {
  orderId: string;
  paymentId: string;
  signature: string;
  keySecret: string;
}): boolean;
export function verifyRazorpayWebhookSignature(params: {
  rawBody: Buffer | string;
  signature: string;
  webhookSecret: string;
}): boolean;
export function createBillingEngine(options?: {
  dataDir?: string;
  env?: Record<string, string | undefined>;
  now?: () => number;
  verifyIdToken?: (token: string) => Promise<{ uid: string; email?: string; email_verified?: boolean }>;
  razorpayClient?: Record<string, unknown>;
  redisCmd?: (args: string[]) => Promise<unknown>;
}): {
  getPublicPlanConfig: () => Record<string, unknown>;
  checkStorageHealth: () => Promise<{
    ok: boolean;
    storageMode: string;
    storagePersistent: boolean;
    latencyMs?: number;
    error?: string | null;
  }>;
  [key: string]: unknown;
};
export function registerBillingRoutes(
  app: Express,
  billing: Record<string, unknown>,
  expressLib: typeof import('express')
): void;
