import React, { useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Sparkles,
  Shield,
  FileText,
  Users,
  Mic,
  Film,
  Mail,
  RotateCcw,
  Globe,
} from 'lucide-react';
import { APP_CONFIG, CHARACTERS } from '../config/appConfig';
import { FAQ_SEO_ITEMS } from '../config/seoConfig';
import {
  SUPPORT_EMAIL,
  SUPPORT_EMAIL_SECONDARY,
  SUPPORT_PHONE,
  SUPPORT_PHONE_HREF,
} from './ContactView';

/* =========================
   1. ABOUT US PAGE
   ========================= */
export const AboutView: React.FC<{
  onOpenStudio: () => void;
  onOpenContact: () => void;
}> = ({ onOpenStudio, onOpenContact }) => {
  return (
    <div className="mx-auto w-full max-w-4xl overflow-x-clip px-3 pt-6 pb-24 sm:px-6 sm:pt-8 lg:px-8 lg:pb-16">
      <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-8 dark:border-slate-800/80 dark:bg-[#131B31]">
        <p className="text-xs font-bold text-[#FF4D3D]">About {APP_CONFIG.APP_NAME}</p>
        <h1
          className="mt-1.5 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-4xl dark:text-white"
          style={{ textWrap: 'balance' }}
        >
          Built for Everyday Creators to Make Expressive 3D Talking Videos in Seconds
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-slate-600 sm:text-base dark:text-slate-300">
          {APP_CONFIG.APP_NAME} एक आधुनिक ब्राउज़र-आधारित 3D टॉकिंग अवतार और वायरल वीडियो स्टूडियो है।
          हमारा मकसद यह है कि कोई भी क्रिएटर—चाहे वह मोबाइल पर हो या लैपटॉप पर—बिना भारी 3D सॉफ्टवेयर
          सीखे अपनी आवाज़ से मज़ेदार 3D कार्टून, जानवरों की कॉमेडी, ब्रेकिंग न्यूज़ और 2-मॉडल डुएट वीडियो
          बना सके।
        </p>

        <div className="mt-6 grid grid-cols-1 gap-4 border-t border-slate-100 pt-6 sm:grid-cols-3 dark:border-slate-800">
          <div>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900 text-white dark:bg-[#7C3AED]">
              <Users className="h-5 w-5" />
            </div>
            <h2 className="mt-3 text-sm font-extrabold text-slate-900 dark:text-white">
              {CHARACTERS.length} Expressive 3D Models
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              12 animated 3D animals (Rooster, Hen, Goat, Parrot, Mouse, Cat, Cow, Dog, Monkey,
              Lion, Elephant, Frog) and 14 human &amp; cartoon characters with 10 real 3D outfits.
            </p>
          </div>
          <div>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#FF4D3D] text-white">
              <Mic className="h-5 w-5" />
            </div>
            <h2 className="mt-3 text-sm font-extrabold text-slate-900 dark:text-white">
              60fps Lip Sync, AI TTS &amp; Duets
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              Real-time formant lip synchronization, Text-to-Talking 3D Avatar AI voices, separate
              dialogues for Left &amp; Right characters, and built-in Voice FX.
            </p>
          </div>
          <div>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900 text-white dark:bg-[#7C3AED]">
              <Film className="h-5 w-5" />
            </div>
            <h2 className="mt-3 text-sm font-extrabold text-slate-900 dark:text-white">
              3D Sets, Tools &amp; Pro HD Export
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              Creator Subscriptions unlock 10 scenic 3D environments (Chabutra, Farm, Charpai,
              Palang), 12 hand-held work tools, Image-to-3D, and watermark-free HD MP4 export.
            </p>
          </div>
        </div>

        <div className="mt-7 flex flex-col gap-2.5 border-t border-slate-100 pt-6 sm:flex-row sm:items-center dark:border-slate-800">
          <button
            type="button"
            onClick={onOpenStudio}
            className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-[#FF4D3D] px-5 text-sm font-bold text-white hover:bg-[#EA3E2E]"
          >
            <Sparkles className="h-4 w-4" />
            Start Creating in Studio
          </button>
          <button
            type="button"
            onClick={onOpenContact}
            className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-5 text-sm font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-100 dark:hover:bg-[#18223D]"
          >
            <Mail className="h-4 w-4" />
            Contact ({SUPPORT_EMAIL})
          </button>
        </div>
      </div>
    </div>
  );
};

/* =========================
   2. FAQ PAGE
   ========================= */
const FAQ_ITEMS = FAQ_SEO_ITEMS;

export const FaqView: React.FC<{
  onOpenContact: () => void;
  onOpenGuide: () => void;
}> = ({ onOpenContact, onOpenGuide }) => {
  const [openIdx, setOpenIdx] = useState<number | null>(0);

  return (
    <div className="mx-auto w-full max-w-4xl overflow-x-clip px-3 pt-6 pb-24 sm:px-6 sm:pt-8 lg:px-8 lg:pb-16">
      <div className="max-w-2xl">
        <p className="text-xs font-bold text-[#FF4D3D]">Frequently Asked Questions · सवाल-जवाब</p>
        <h1
          className="mt-1.5 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-4xl dark:text-white"
          style={{ textWrap: 'balance' }}
        >
          Common Questions &amp; Troubleshooting
        </h1>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
          {APP_CONFIG.APP_NAME} के फीचर्स, Duet डायलॉग, मोबाइल एक्सपोर्ट और यूज़ से जुड़े सबसे ज़रूरी सवाल।
        </p>
      </div>

      <div className="mt-6 space-y-2.5">
        {FAQ_ITEMS.map((item, idx) => {
          const isOpen = openIdx === idx;
          return (
            <div
              key={item.q}
              className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800/80 dark:bg-[#131B31]"
            >
              <button
                type="button"
                onClick={() => setOpenIdx(isOpen ? null : idx)}
                aria-expanded={isOpen}
                className="flex min-h-[56px] w-full items-center justify-between gap-3 px-4 py-3.5 text-left text-sm font-bold text-slate-900 hover:bg-slate-50 sm:px-5 dark:text-white dark:hover:bg-[#18223D]"
              >
                <span>{item.q}</span>
                {isOpen ? (
                  <ChevronUp className="h-4 w-4 shrink-0 text-[#FF4D3D]" />
                ) : (
                  <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" />
                )}
              </button>
              {isOpen && (
                <div className="border-t border-slate-100 px-4 py-3.5 text-xs leading-relaxed text-slate-600 sm:px-5 sm:text-sm dark:border-slate-800 dark:text-slate-300">
                  {item.a}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="mt-8 flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-5 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800/80 dark:bg-[#131B31]">
        <div>
          <p className="text-sm font-bold text-slate-900 dark:text-white">Still need help?</p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Email us anytime at <span className="font-semibold text-slate-800 dark:text-slate-100">{SUPPORT_EMAIL}</span>
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={onOpenGuide}
            className="min-h-[42px] rounded-xl border border-slate-200 bg-white px-4 text-xs font-bold text-slate-800 hover:bg-slate-50 dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-100 dark:hover:bg-[#18223D]"
          >
            Full How-to-Use Guide
          </button>
          <button
            type="button"
            onClick={onOpenContact}
            className="min-h-[42px] rounded-xl bg-[#FF4D3D] px-4 text-xs font-bold text-white hover:bg-[#EA3E2E]"
          >
            Contact Us
          </button>
        </div>
      </div>
    </div>
  );
};

/* =========================
   3. PRIVACY POLICY PAGE
   ========================= */
export const PrivacyPolicyView: React.FC<{ onOpenContact: () => void }> = ({ onOpenContact }) => {
  return (
    <div className="mx-auto w-full max-w-4xl overflow-x-clip px-3 pt-6 pb-24 sm:px-6 sm:pt-8 lg:px-8 lg:pb-16">
      <article className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-8 dark:border-slate-800/80 dark:bg-[#131B31]">
        <div className="flex items-center gap-2 text-[#FF4D3D]">
          <Shield className="h-5 w-5" />
          <span className="text-xs font-bold">Privacy Policy</span>
        </div>
        <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl dark:text-white">
          {APP_CONFIG.APP_NAME} Privacy Policy
        </h1>
        <p className="mt-1 font-mono-tabular text-xs text-slate-500 dark:text-slate-400">
          Last updated: December 2026 · Contact: {SUPPORT_EMAIL}
        </p>

        <div className="mt-6 space-y-5 text-sm leading-relaxed text-slate-700 dark:text-slate-200">
          <section>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">1. Privacy-First Local Processing</h2>
            <p className="mt-1.5">
              {APP_CONFIG.APP_NAME} processes your 3D character rendering, lip-sync analysis, custom
              background photos, voice effects, and MP4/WebM video encoding directly inside your own
              web browser. Your recorded audio clips and exported video files are saved locally in
              your browser storage (IndexedDB) on your device and are not uploaded to external
              servers during video export.
            </p>
          </section>

          <section>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">2. Microphone &amp; File Access</h2>
            <p className="mt-1.5">
              Microphone access is requested only when you actively press Record inside the Studio.
              Audio files and background images you choose to upload are read locally by your
              browser solely to animate your 3D scene and generate your video.
            </p>
          </section>

          <section>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">3. Optional Account &amp; Cloud Sync</h2>
            <p className="mt-1.5">
              Signing in with Google is optional. If you sign in, we use Firebase Authentication and
              Firestore strictly to store your display name, email address, favorite characters,
              recent selections, and saved project metadata (such as clip titles and duration) so
              your workspace stays organized across sessions.
            </p>
          </section>

          <section>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">4. Optional Auto-Subtitle Transcription</h2>
            <p className="mt-1.5">
              If you explicitly click &ldquo;Auto-Generate Subtitles&rdquo; in the Captions tab, your
              audio clip is sent securely to our transcription endpoint solely to return timed
              subtitle text for your clip. You can always type subtitles manually without using
              auto-transcription.
            </p>
          </section>

          <section>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">5. Payments &amp; Razorpay Security</h2>
            <p className="mt-1.5">
              Subscription payments for both domestic (India) and international customers are
              processed securely through Razorpay. {APP_CONFIG.APP_NAME} never stores your credit
              card, debit card, CVV, or banking credentials on our servers. Razorpay may collect
              billing information strictly as needed to authorize transactions, prevent fraud, and
              comply with RBI/FEMA regulations.
            </p>
          </section>

          <section>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">6. Data Deletion &amp; Contact</h2>
            <p className="mt-1.5">
              You can delete any saved project directly from your Dashboard at any time, or clear
              browser storage to remove all local files. For any privacy inquiry or account deletion
              request, email us at{' '}
              <a
                href={`mailto:${SUPPORT_EMAIL}`}
                className="font-semibold text-[#FF4D3D] hover:underline"
              >
                {SUPPORT_EMAIL}
              </a>
              {' / '}
              <a
                href={`mailto:${SUPPORT_EMAIL_SECONDARY}`}
                className="font-semibold text-[#FF4D3D] hover:underline"
              >
                {SUPPORT_EMAIL_SECONDARY}
              </a>{' '}
              or call{' '}
              <a
                href={SUPPORT_PHONE_HREF}
                className="font-semibold text-[#FF4D3D] hover:underline"
              >
                {SUPPORT_PHONE}
              </a>{' '}
              (India).
            </p>
          </section>
        </div>

        <div className="mt-7 border-t border-slate-100 pt-5 dark:border-slate-800">
          <button
            type="button"
            onClick={onOpenContact}
            className="min-h-[42px] rounded-xl bg-slate-900 px-4 text-xs font-bold text-white hover:bg-slate-800 dark:bg-[#7C3AED] dark:hover:bg-[#6D28D9]"
          >
            Contact Privacy Support ({SUPPORT_EMAIL})
          </button>
        </div>
      </article>
    </div>
  );
};

/* =========================
   4. TERMS OF SERVICE PAGE
   ========================= */
export const TermsOfServiceView: React.FC<{ onOpenContact: () => void }> = ({ onOpenContact }) => {
  return (
    <div className="mx-auto w-full max-w-4xl overflow-x-clip px-3 pt-6 pb-24 sm:px-6 sm:pt-8 lg:px-8 lg:pb-16">
      <article className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-8 dark:border-slate-800/80 dark:bg-[#131B31]">
        <div className="flex items-center gap-2 text-[#FF4D3D]">
          <FileText className="h-5 w-5" />
          <span className="text-xs font-bold">Terms of Service</span>
        </div>
        <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl dark:text-white">
          {APP_CONFIG.APP_NAME} Terms of Use
        </h1>
        <p className="mt-1 font-mono-tabular text-xs text-slate-500 dark:text-slate-400">
          Last updated: December 2026 · Contact: {SUPPORT_EMAIL}
        </p>

        <div className="mt-6 space-y-5 text-sm leading-relaxed text-slate-700 dark:text-slate-200">
          <section>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">1. Acceptance of Terms</h2>
            <p className="mt-1.5">
              By using {APP_CONFIG.APP_NAME}, you agree to follow these Terms of Use and all
              applicable local laws. {APP_CONFIG.APP_NAME} provides live 3D stage previews alongside
              paid Monthly (₹299) and Yearly (₹2,999) Creator Subscriptions for HD video export,
              3D outfits, scenic sets, hand tools, AI Voice TTS, and Image-to-3D rigging.
            </p>
          </section>

          <section>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">2. Your Content &amp; Usage Rights</h2>
            <p className="mt-1.5">
              You retain ownership of the voice recordings, uploaded audio, background images, and
              videos you create using {APP_CONFIG.APP_NAME}. You are free to download and share your
              exported 3D avatar videos on YouTube, Instagram Reels, WhatsApp, Facebook, and other
              platforms, provided you own or have permission for any uploaded audio or images.
            </p>
          </section>

          <section>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">3. Responsible Use</h2>
            <p className="mt-1.5">
              You agree not to use {APP_CONFIG.APP_NAME} to create abusive, harassing, fraudulent,
              defamatory, hateful, or illegal content, or to impersonate real individuals with
              malicious intent.
            </p>
          </section>

          <section>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">4. Service Availability</h2>
            <p className="mt-1.5">
              Because 3D rendering and video export run inside your browser using WebGL and
              WebCodecs/MediaRecorder, performance depends on your device hardware and browser
              version. We continuously improve compatibility across mobile and desktop browsers.
            </p>
          </section>

          <section>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              5. Billing, Subscriptions &amp; International Payments
            </h2>
            <p className="mt-1.5">
              Paid Creator plans are billed in INR (₹299 / 30 days or ₹2,999 / 365 days) via
              Razorpay. International customers may pay using supported Visa, Mastercard, or
              American Express cards where enabled by Razorpay; applicable bank FX conversion fees
              are determined by the card issuer, and settlements occur in INR as required by Indian
              regulations.
            </p>
          </section>

          <section>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">6. Contact Information</h2>
            <p className="mt-1.5">
              If you have questions regarding these Terms, copyright notices, billing, or business
              licensing, please email{' '}
              <a
                href={`mailto:${SUPPORT_EMAIL}`}
                className="font-semibold text-[#FF4D3D] hover:underline"
              >
                {SUPPORT_EMAIL}
              </a>
              {' / '}
              <a
                href={`mailto:${SUPPORT_EMAIL_SECONDARY}`}
                className="font-semibold text-[#FF4D3D] hover:underline"
              >
                {SUPPORT_EMAIL_SECONDARY}
              </a>{' '}
              or call{' '}
              <a
                href={SUPPORT_PHONE_HREF}
                className="font-semibold text-[#FF4D3D] hover:underline"
              >
                {SUPPORT_PHONE}
              </a>{' '}
              (India).
            </p>
          </section>
        </div>

        <div className="mt-7 border-t border-slate-100 pt-5 dark:border-slate-800">
          <button
            type="button"
            onClick={onOpenContact}
            className="min-h-[42px] rounded-xl bg-slate-900 px-4 text-xs font-bold text-white hover:bg-slate-800 dark:bg-[#7C3AED] dark:hover:bg-[#6D28D9]"
          >
            Contact Us ({SUPPORT_EMAIL} · {SUPPORT_PHONE})
          </button>
        </div>
      </article>
    </div>
  );
};

/* =========================
   5. REFUND & CANCELLATION POLICY PAGE
   ========================= */
export const RefundPolicyView: React.FC<{ onOpenContact: () => void }> = ({ onOpenContact }) => {
  return (
    <div className="mx-auto w-full max-w-4xl overflow-x-clip px-3 pt-6 pb-24 sm:px-6 sm:pt-8 lg:px-8 lg:pb-16">
      <article className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-8 dark:border-slate-800/80 dark:bg-[#131B31]">
        <div className="flex items-center gap-2 text-[#FF4D3D]">
          <RotateCcw className="h-5 w-5" />
          <span className="text-xs font-bold">Refund &amp; Cancellation Policy</span>
        </div>
        <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl dark:text-white">
          {APP_CONFIG.APP_NAME} Refund &amp; Cancellation Policy
        </h1>
        <p className="mt-1 font-mono-tabular text-xs text-slate-500 dark:text-slate-400">
          Last updated: December 2026 · {SUPPORT_EMAIL} · {SUPPORT_PHONE}
        </p>

        <div className="mt-6 space-y-5 text-sm leading-relaxed text-slate-700 dark:text-slate-200">
          <section>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">1. Automatic Failure Credit Refunds</h2>
            <p className="mt-1.5">
              Whenever a Video Generation or Image-to-3D job fails or is cancelled before
              completion, the 20-credit reservation is automatically released back to your account
              balance immediately.
            </p>
          </section>

          <section>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              2. Duplicate or Failed Razorpay Payments
            </h2>
            <p className="mt-1.5">
              If your card or bank account is debited for a failed transaction or charged twice for
              the same subscription order, we will issue a full refund of the duplicate/failed
              charge to your original payment method. Approved refunds are initiated within 48 hours
              and typically reflect in your account within 5–7 business days (international card
              timelines may vary slightly depending on your issuing bank).
            </p>
          </section>

          <section>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">3. Subscription Cancellations</h2>
            <p className="mt-1.5">
              {APP_CONFIG.APP_NAME} plans are prepaid for a fixed cycle (30 days Monthly or 365 days
              Yearly) and do not auto-debit your card without your approval. You may simply stop
              using or choose not to renew when your cycle ends; your account reverts automatically
              to the Free tier without deleting your saved models.
            </p>
          </section>

          <section>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              4. Refund Requests for Digital Services
            </h2>
            <p className="mt-1.5">
              Because digital credits and Creator features activate immediately upon payment, active
              subscriptions that have already consumed credits are generally non-refundable. If you
              experience a verified technical fault preventing access to paid features, please
              contact us within 7 days of purchase with your Razorpay Order ID and Payment ID.
            </p>
          </section>

          <section>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">5. Billing Support Contact</h2>
            <p className="mt-1.5">
              Email{' '}
              <a
                href={`mailto:${SUPPORT_EMAIL}`}
                className="font-semibold text-[#FF4D3D] hover:underline"
              >
                {SUPPORT_EMAIL}
              </a>
              {' / '}
              <a
                href={`mailto:${SUPPORT_EMAIL_SECONDARY}`}
                className="font-semibold text-[#FF4D3D] hover:underline"
              >
                {SUPPORT_EMAIL_SECONDARY}
              </a>{' '}
              or call{' '}
              <a
                href={SUPPORT_PHONE_HREF}
                className="font-semibold text-[#FF4D3D] hover:underline"
              >
                {SUPPORT_PHONE}
              </a>{' '}
              (India) with your Order ID for any refund or cancellation request.
            </p>
          </section>
        </div>

        <div className="mt-7 border-t border-slate-100 pt-5 dark:border-slate-800">
          <button
            type="button"
            onClick={onOpenContact}
            className="min-h-[42px] rounded-xl bg-slate-900 px-4 text-xs font-bold text-white hover:bg-slate-800 dark:bg-[#7C3AED] dark:hover:bg-[#6D28D9]"
          >
            Contact Billing Support ({SUPPORT_PHONE})
          </button>
        </div>
      </article>
    </div>
  );
};

/* =========================
   6. SHIPPING & DIGITAL DELIVERY POLICY PAGE
   ========================= */
export const ShippingPolicyView: React.FC<{ onOpenContact: () => void }> = ({ onOpenContact }) => {
  return (
    <div className="mx-auto w-full max-w-4xl overflow-x-clip px-3 pt-6 pb-24 sm:px-6 sm:pt-8 lg:px-8 lg:pb-16">
      <article className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-8 dark:border-slate-800/80 dark:bg-[#131B31]">
        <div className="flex items-center gap-2 text-[#FF4D3D]">
          <Globe className="h-5 w-5" />
          <span className="text-xs font-bold">Shipping &amp; Digital Delivery Policy</span>
        </div>
        <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl dark:text-white">
          {APP_CONFIG.APP_NAME} Digital Delivery Policy
        </h1>
        <p className="mt-1 font-mono-tabular text-xs text-slate-500 dark:text-slate-400">
          Last updated: December 2026 · {SUPPORT_EMAIL} · {SUPPORT_PHONE}
        </p>

        <div className="mt-6 space-y-5 text-sm leading-relaxed text-slate-700 dark:text-slate-200">
          <section>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">1. No Physical Shipping</h2>
            <p className="mt-1.5">
              {APP_CONFIG.APP_NAME} is a 100% online, browser-based software service (SaaS). We do
              not sell or ship any physical products, boxes, or merchandise, and zero shipping or
              courier charges apply anywhere in India or internationally.
            </p>
          </section>

          <section>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">2. Instant Digital Activation</h2>
            <p className="mt-1.5">
              Upon successful payment confirmation from Razorpay, your Creator Subscription (1,000
              monthly credits, 3D outfits, scenic backgrounds, tools, AI voices, and HD MP4 export)
              is activated automatically inside your signed-in Google account within seconds (and no
              later than 15 minutes in case of bank network delay).
            </p>
          </section>

          <section>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">3. Global Access</h2>
            <p className="mt-1.5">
              All digital features are accessible worldwide through a modern web browser on mobile
              and desktop devices immediately after activation.
            </p>
          </section>

          <section>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">4. Delayed Activation Support</h2>
            <p className="mt-1.5">
              If your subscription does not appear active within 15 minutes of a successful Razorpay
              payment, refresh the page or reach out with your Order ID at{' '}
              <a
                href={`mailto:${SUPPORT_EMAIL}`}
                className="font-semibold text-[#FF4D3D] hover:underline"
              >
                {SUPPORT_EMAIL}
              </a>
              {' / '}
              <a
                href={`mailto:${SUPPORT_EMAIL_SECONDARY}`}
                className="font-semibold text-[#FF4D3D] hover:underline"
              >
                {SUPPORT_EMAIL_SECONDARY}
              </a>{' '}
              or call{' '}
              <a
                href={SUPPORT_PHONE_HREF}
                className="font-semibold text-[#FF4D3D] hover:underline"
              >
                {SUPPORT_PHONE}
              </a>
              .
            </p>
          </section>
        </div>

        <div className="mt-7 border-t border-slate-100 pt-5 dark:border-slate-800">
          <button
            type="button"
            onClick={onOpenContact}
            className="min-h-[42px] rounded-xl bg-slate-900 px-4 text-xs font-bold text-white hover:bg-slate-800 dark:bg-[#7C3AED] dark:hover:bg-[#6D28D9]"
          >
            Contact Support ({SUPPORT_PHONE})
          </button>
        </div>
      </article>
    </div>
  );
};
