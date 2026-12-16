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
} from 'lucide-react';
import { APP_CONFIG, CHARACTERS } from '../config/appConfig';
import { SUPPORT_EMAIL } from './ContactView';

/* =========================
   1. ABOUT US PAGE
   ========================= */
export const AboutView: React.FC<{
  onOpenStudio: () => void;
  onOpenContact: () => void;
}> = ({ onOpenStudio, onOpenContact }) => {
  return (
    <div className="mx-auto w-full max-w-4xl overflow-x-clip px-3 pt-6 pb-24 sm:px-6 sm:pt-8 lg:px-8 lg:pb-16">
      <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-8">
        <p className="text-xs font-bold text-[#FF4D3D]">About {APP_CONFIG.APP_NAME}</p>
        <h1
          className="mt-1.5 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-4xl"
          style={{ textWrap: 'balance' }}
        >
          Built for Everyday Creators to Make Expressive 3D Talking Videos in Seconds
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-slate-600 sm:text-base">
          {APP_CONFIG.APP_NAME} एक आधुनिक ब्राउज़र-आधारित 3D टॉकिंग अवतार और वायरल वीडियो स्टूडियो है।
          हमारा मकसद यह है कि कोई भी क्रिएटर—चाहे वह मोबाइल पर हो या लैपटॉप पर—बिना भारी 3D सॉफ्टवेयर
          सीखे अपनी आवाज़ से मज़ेदार 3D कार्टून, जानवरों की कॉमेडी, ब्रेकिंग न्यूज़ और 2-मॉडल डुएट वीडियो
          बना सके।
        </p>

        <div className="mt-6 grid grid-cols-1 gap-4 border-t border-slate-100 pt-6 sm:grid-cols-3">
          <div>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900 text-white">
              <Users className="h-5 w-5" />
            </div>
            <h2 className="mt-3 text-sm font-extrabold text-slate-900">
              {CHARACTERS.length} Expressive 3D Models
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              12 animated 3D animals (Rooster, Hen, Goat, Parrot, Mouse, Cat, Cow, Dog, Monkey,
              Lion, Elephant, Frog) and 8 expressive human characters with 10 live reactions.
            </p>
          </div>
          <div>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#FF4D3D] text-white">
              <Mic className="h-5 w-5" />
            </div>
            <h2 className="mt-3 text-sm font-extrabold text-slate-900">
              60fps Lip Sync &amp; 2-Model Dialogues
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              Real-time formant lip synchronization, separate dialogues for Left &amp; Right
              characters, and built-in Voice FX so one person can perform full comedy skits.
            </p>
          </div>
          <div>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900 text-white">
              <Film className="h-5 w-5" />
            </div>
            <h2 className="mt-3 text-sm font-extrabold text-slate-900">
              Direct On-Device HD Export
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              Export 9:16 Reels, 1:1 Feed, or 16:9 YouTube MP4/WebM videos directly inside your
              browser with custom photo backgrounds, karaoke subtitles, and viral overlays.
            </p>
          </div>
        </div>

        <div className="mt-7 flex flex-col gap-2.5 border-t border-slate-100 pt-6 sm:flex-row sm:items-center">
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
            className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-5 text-sm font-semibold text-slate-800 hover:bg-slate-50"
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
const FAQ_ITEMS = [
  {
    q: 'क्या TALK3D बिल्कुल फ्री में इस्तेमाल कर सकते हैं? (Is TALK3D free to use?)',
    a: 'हाँ! आप बिना साइन-इन किए भी सभी 20 3D मॉडल्स, 10 रिएक्शन, 2-मॉडल डुएट, अलग-अलग डायलॉग, कस्टम बैकग्राउंड और HD वीडियो एक्सपोर्ट का पूरा इस्तेमाल कर सकते हैं।',
  },
  {
    q: '2-मॉडल Duet में दोनों कैरेक्टर के अलग-अलग डायलॉग कैसे बनाएं?',
    a: 'Studio में "+ Choose 2nd Model" से अपना दूसरा मॉडल चुनें। फिर Voice सेक्शन में "अलग-अलग डायलॉग" चुनें, "Record Left 1" से पहले मॉडल का डायलॉग और "Record Right 2" से दूसरे मॉडल का जवाब रिकॉर्ड करें। आप हर डायलॉग की आवाज़ (Normal / Cute / Cartoon / Deep / Chipmunk) भी अलग रख सकते हैं।',
  },
  {
    q: 'क्या मैं अपने खुद के बैकग्राउंड फोटो या MP3 ऑडियो लगा सकता हूँ?',
    a: 'जी हाँ! Scene टैब में जाकर "Upload Background Image" से आप कोई भी PNG/JPG/WEBP फोटो लगा सकते हैं। और Voice सेक्शन में "Upload Audio" से कोई भी MP3, WAV, M4A या WebM ऑडियो डालकर ऑटोमैटिक लिप-सिंक कर सकते हैं।',
  },
  {
    q: 'क्या TALK3D से बने वीडियो Instagram Reels, YouTube Shorts और WhatsApp पर डाल सकते हैं?',
    a: 'बिल्कुल! आपकी आवाज़ और आपके द्वारा बनाए गए 3D वीडियो आप Instagram Reels, YouTube Shorts, Facebook और WhatsApp Status पर बेझिझक शेयर और पब्लिश कर सकते हैं।',
  },
  {
    q: 'अगर मोबाइल पर वीडियो एक्सपोर्ट स्लो हो या अटक जाए तो क्या करें?',
    a: 'Export टैब में "720p Standard" चुनें और Audio/3D सेटिंग्स में Render Quality को "Auto" या "Low Power" रखें। इससे कम RAM वाले Android और iPhone डिवाइस पर भी वीडियो बहुत तेज़ और बिना क्रैश के एक्सपोर्ट होता है।',
  },
  {
    q: 'माइक्रोफोन काम नहीं कर रहा है तो क्या करें?',
    a: 'कृपया अपने ब्राउज़र (Chrome/Safari) के एड्रेस बार में ताला/परमिशन आइकन पर टैप करके Microphone की अनुमति (Allow) दें, या आप अपने फोन के रिकॉर्डर से आवाज़ रिकॉर्ड करके "Upload Audio" से सीधे अपलोड कर सकते हैं।',
  },
  {
    q: 'नए 3D जानवर या फीचर की रिक्वेस्ट कहाँ भेजें?',
    a: `आप हमें सीधे ${SUPPORT_EMAIL} पर ईमेल कर सकते हैं या Contact पेज से अपना सुझाव भेज सकते हैं।`,
  },
];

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
          className="mt-1.5 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-4xl"
          style={{ textWrap: 'balance' }}
        >
          Common Questions &amp; Troubleshooting
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          {APP_CONFIG.APP_NAME} के फीचर्स, Duet डायलॉग, मोबाइल एक्सपोर्ट और यूज़ से जुड़े सबसे ज़रूरी सवाल।
        </p>
      </div>

      <div className="mt-6 space-y-2.5">
        {FAQ_ITEMS.map((item, idx) => {
          const isOpen = openIdx === idx;
          return (
            <div
              key={item.q}
              className="overflow-hidden rounded-2xl border border-slate-200 bg-white"
            >
              <button
                type="button"
                onClick={() => setOpenIdx(isOpen ? null : idx)}
                aria-expanded={isOpen}
                className="flex min-h-[56px] w-full items-center justify-between gap-3 px-4 py-3.5 text-left text-sm font-bold text-slate-900 hover:bg-slate-50 sm:px-5"
              >
                <span>{item.q}</span>
                {isOpen ? (
                  <ChevronUp className="h-4 w-4 shrink-0 text-[#FF4D3D]" />
                ) : (
                  <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" />
                )}
              </button>
              {isOpen && (
                <div className="border-t border-slate-100 px-4 py-3.5 text-xs leading-relaxed text-slate-600 sm:px-5 sm:text-sm">
                  {item.a}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="mt-8 flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-sm font-bold text-slate-900">Still need help?</p>
          <p className="text-xs text-slate-500">
            Email us anytime at <span className="font-semibold text-slate-800">{SUPPORT_EMAIL}</span>
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={onOpenGuide}
            className="min-h-[42px] rounded-xl border border-slate-200 bg-white px-4 text-xs font-bold text-slate-800 hover:bg-slate-50"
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
      <article className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-8">
        <div className="flex items-center gap-2 text-[#FF4D3D]">
          <Shield className="h-5 w-5" />
          <span className="text-xs font-bold">Privacy Policy</span>
        </div>
        <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
          {APP_CONFIG.APP_NAME} Privacy Policy
        </h1>
        <p className="mt-1 font-mono-tabular text-xs text-slate-500">
          Last updated: December 2026 · Contact: {SUPPORT_EMAIL}
        </p>

        <div className="mt-6 space-y-5 text-sm leading-relaxed text-slate-700">
          <section>
            <h2 className="text-base font-bold text-slate-900">1. Privacy-First Local Processing</h2>
            <p className="mt-1.5">
              {APP_CONFIG.APP_NAME} processes your 3D character rendering, lip-sync analysis, custom
              background photos, voice effects, and MP4/WebM video encoding directly inside your own
              web browser. Your recorded audio clips and exported video files are saved locally in
              your browser storage (IndexedDB) on your device and are not uploaded to external
              servers during video export.
            </p>
          </section>

          <section>
            <h2 className="text-base font-bold text-slate-900">2. Microphone &amp; File Access</h2>
            <p className="mt-1.5">
              Microphone access is requested only when you actively press Record inside the Studio.
              Audio files and background images you choose to upload are read locally by your
              browser solely to animate your 3D scene and generate your video.
            </p>
          </section>

          <section>
            <h2 className="text-base font-bold text-slate-900">3. Optional Account &amp; Cloud Sync</h2>
            <p className="mt-1.5">
              Signing in with Google is optional. If you sign in, we use Firebase Authentication and
              Firestore strictly to store your display name, email address, favorite characters,
              recent selections, and saved project metadata (such as clip titles and duration) so
              your workspace stays organized across sessions.
            </p>
          </section>

          <section>
            <h2 className="text-base font-bold text-slate-900">4. Optional Auto-Subtitle Transcription</h2>
            <p className="mt-1.5">
              If you explicitly click &ldquo;Auto-Generate Subtitles&rdquo; in the Captions tab, your
              audio clip is sent securely to our transcription endpoint solely to return timed
              subtitle text for your clip. You can always type subtitles manually without using
              auto-transcription.
            </p>
          </section>

          <section>
            <h2 className="text-base font-bold text-slate-900">5. Data Deletion &amp; Contact</h2>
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
              .
            </p>
          </section>
        </div>

        <div className="mt-7 border-t border-slate-100 pt-5">
          <button
            type="button"
            onClick={onOpenContact}
            className="min-h-[42px] rounded-xl bg-slate-900 px-4 text-xs font-bold text-white hover:bg-slate-800"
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
      <article className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-8">
        <div className="flex items-center gap-2 text-[#FF4D3D]">
          <FileText className="h-5 w-5" />
          <span className="text-xs font-bold">Terms of Service</span>
        </div>
        <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
          {APP_CONFIG.APP_NAME} Terms of Use
        </h1>
        <p className="mt-1 font-mono-tabular text-xs text-slate-500">
          Last updated: December 2026 · Contact: {SUPPORT_EMAIL}
        </p>

        <div className="mt-6 space-y-5 text-sm leading-relaxed text-slate-700">
          <section>
            <h2 className="text-base font-bold text-slate-900">1. Acceptance of Terms</h2>
            <p className="mt-1.5">
              By using {APP_CONFIG.APP_NAME}, you agree to follow these Terms of Use and all
              applicable local laws. {APP_CONFIG.APP_NAME} is provided as a creative 3D talking
              avatar studio for personal, educational, entertainment, and social-media content
              creation.
            </p>
          </section>

          <section>
            <h2 className="text-base font-bold text-slate-900">2. Your Content &amp; Usage Rights</h2>
            <p className="mt-1.5">
              You retain ownership of the voice recordings, uploaded audio, background images, and
              videos you create using {APP_CONFIG.APP_NAME}. You are free to download and share your
              exported 3D avatar videos on YouTube, Instagram Reels, WhatsApp, Facebook, and other
              platforms, provided you own or have permission for any uploaded audio or images.
            </p>
          </section>

          <section>
            <h2 className="text-base font-bold text-slate-900">3. Responsible Use</h2>
            <p className="mt-1.5">
              You agree not to use {APP_CONFIG.APP_NAME} to create abusive, harassing, fraudulent,
              defamatory, hateful, or illegal content, or to impersonate real individuals with
              malicious intent.
            </p>
          </section>

          <section>
            <h2 className="text-base font-bold text-slate-900">4. Service Availability</h2>
            <p className="mt-1.5">
              Because 3D rendering and video export run inside your browser using WebGL and
              WebCodecs/MediaRecorder, performance depends on your device hardware and browser
              version. We continuously improve compatibility across mobile and desktop browsers.
            </p>
          </section>

          <section>
            <h2 className="text-base font-bold text-slate-900">5. Contact Information</h2>
            <p className="mt-1.5">
              If you have questions regarding these Terms, copyright notices, or business licensing,
              please email{' '}
              <a
                href={`mailto:${SUPPORT_EMAIL}`}
                className="font-semibold text-[#FF4D3D] hover:underline"
              >
                {SUPPORT_EMAIL}
              </a>
              .
            </p>
          </section>
        </div>

        <div className="mt-7 border-t border-slate-100 pt-5">
          <button
            type="button"
            onClick={onOpenContact}
            className="min-h-[42px] rounded-xl bg-slate-900 px-4 text-xs font-bold text-white hover:bg-slate-800"
          >
            Contact Us ({SUPPORT_EMAIL})
          </button>
        </div>
      </article>
    </div>
  );
};
