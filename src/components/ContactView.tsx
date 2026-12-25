import React, { useState } from 'react';
import {
  Mail,
  Phone,
  MapPin,
  Copy,
  Check,
  Send,
  MessageSquare,
  Clock,
  ShieldCheck,
  HelpCircle,
} from 'lucide-react';
import { APP_CONFIG } from '../config/appConfig';

export const SUPPORT_EMAIL = 'chillforai@gmail.com';
export const SUPPORT_EMAIL_SECONDARY = 'talk3d.official@gmail.com';
export const SUPPORT_PHONE = '+91 9835410429';
export const SUPPORT_PHONE_HREF = 'tel:+919835410429';

interface ContactViewProps {
  onOpenGuide: () => void;
  onOpenFaq: () => void;
}

export const ContactView: React.FC<ContactViewProps> = ({ onOpenGuide, onOpenFaq }) => {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [topic, setTopic] = useState('General Support');
  const [message, setMessage] = useState('');
  const [copiedEmail, setCopiedEmail] = useState<string | null>(null);
  const [copiedPhone, setCopiedPhone] = useState(false);
  const [copiedDraft, setCopiedDraft] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const handleCopyEmail = async (address: string) => {
    try {
      await navigator.clipboard.writeText(address);
      setCopiedEmail(address);
      setTimeout(() => setCopiedEmail((prev) => (prev === address ? null : prev)), 2500);
    } catch {
      setCopiedEmail(null);
    }
  };

  const handleCopyPhone = async () => {
    try {
      await navigator.clipboard.writeText(SUPPORT_PHONE);
      setCopiedPhone(true);
      setTimeout(() => setCopiedPhone(false), 2500);
    } catch {
      setCopiedPhone(false);
    }
  };

  const buildMailtoHref = () => {
    const subject = `[${APP_CONFIG.APP_NAME}] ${topic}${name.trim() ? ` - ${name.trim()}` : ''}`;
    const bodyLines = [
      `Name: ${name.trim() || 'TALK3D User'}`,
      `Reply Email: ${email.trim() || 'Not provided'}`,
      `Topic: ${topic}`,
      '',
      message.trim(),
    ];
    return `mailto:${SUPPORT_EMAIL}?cc=${encodeURIComponent(
      SUPPORT_EMAIL_SECONDARY
    )}&subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(bodyLines.join('\n'))}`;
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!name.trim() || !message.trim()) {
      setFormError('कृपया अपना नाम और संदेश लिखें (Please enter your name and message).');
      return;
    }
    setSubmitted(true);
  };

  const handleCopyFullMessage = async () => {
    const text = `To: ${SUPPORT_EMAIL}, ${SUPPORT_EMAIL_SECONDARY}\nSubject: [${APP_CONFIG.APP_NAME}] ${topic}\nFrom: ${name.trim()} (${email.trim() || 'N/A'})\n\n${message.trim()}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedDraft(true);
      setTimeout(() => setCopiedDraft(false), 2500);
    } catch {
      setCopiedDraft(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-5xl overflow-x-clip px-3 pt-6 pb-24 sm:px-6 sm:pt-8 lg:px-8 lg:pb-16">
      <div className="max-w-2xl">
        <p className="text-xs font-bold text-[#FF4D3D]">Contact &amp; Support · संपर्क करें</p>
        <h1
          className="mt-1.5 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-4xl dark:text-white"
          style={{ textWrap: 'balance' }}
        >
          Get in Touch with the {APP_CONFIG.APP_NAME} Team
        </h1>
        <p className="mt-2.5 text-sm leading-relaxed text-slate-600 sm:text-base dark:text-slate-300">
          कोई सुझाव, नया 3D मॉडल रिक्वेस्ट, तकनीकी दिक्कत या बिज़नेस कोलैबोरेशन हो तो सीधे हमारे ऑफिशियल
          Gmail पर मेल करें।
        </p>
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left Column: Direct Gmail Card + Support Info */}
        <div className="space-y-4 lg:col-span-5">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800/80 dark:bg-[#131B31]">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#FF4D3D] text-white">
              <Mail className="h-5 w-5" />
            </div>
            <h2 className="mt-4 text-base font-extrabold text-slate-900 dark:text-white">Official Support Gmail</h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              सीधे ईमेल भेजें या एड्रेस कॉपी करें:
            </p>
            <div className="mt-3 space-y-2.5">
              {[SUPPORT_EMAIL, SUPPORT_EMAIL_SECONDARY].map((addr) => (
                <div
                  key={addr}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50/80 px-3 py-2.5 dark:border-slate-800 dark:bg-[#0E1528]"
                >
                  <a
                    href={`mailto:${addr}`}
                    className="break-all font-mono-tabular text-sm font-extrabold text-[#FF4D3D] hover:underline sm:text-[15px]"
                  >
                    {addr}
                  </a>
                  <button
                    type="button"
                    onClick={() => void handleCopyEmail(addr)}
                    className="inline-flex min-h-[32px] shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-bold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#131B31] dark:text-slate-100 dark:hover:bg-[#18223D]"
                  >
                    {copiedEmail === addr ? (
                      <>
                        <Check className="h-3 w-3 text-emerald-600" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" />
                        Copy
                      </>
                    )}
                  </button>
                </div>
              ))}
            </div>

            <div className="mt-4">
              <a
                href={`mailto:${SUPPORT_EMAIL}?cc=${encodeURIComponent(
                  SUPPORT_EMAIL_SECONDARY
                )}&subject=${encodeURIComponent(`[${APP_CONFIG.APP_NAME}] Support Inquiry`)}`}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 text-xs font-bold text-white hover:bg-slate-800 dark:bg-[#7C3AED] dark:hover:bg-[#6D28D9]"
              >
                <Send className="h-3.5 w-3.5" />
                Open Email App
              </a>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800/80 dark:bg-[#131B31]">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-slate-900 text-white dark:bg-[#7C3AED]">
              <Phone className="h-5 w-5" />
            </div>
            <h2 className="mt-4 text-base font-extrabold text-slate-900 dark:text-white">Support Phone (India)</h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              सीधे कॉल करें या नंबर कॉपी करें (Billing &amp; Support):
            </p>
            <a
              href={SUPPORT_PHONE_HREF}
              className="mt-3 block font-mono-tabular text-base font-extrabold text-slate-900 hover:text-[#FF4D3D] hover:underline sm:text-lg dark:text-white"
            >
              {SUPPORT_PHONE}
            </a>

            <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
              <a
                href={SUPPORT_PHONE_HREF}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#FF4D3D] px-4 text-xs font-bold text-white hover:bg-[#EA3E2E]"
              >
                <Phone className="h-3.5 w-3.5" />
                Call Support
              </a>
              <button
                type="button"
                onClick={handleCopyPhone}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-xs font-bold text-slate-800 hover:bg-slate-50 dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-100 dark:hover:bg-[#18223D]"
              >
                {copiedPhone ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                    Copied!
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    Copy Number
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-800/80 dark:bg-[#131B31]">
            <div className="flex items-start gap-3">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#FF4D3D]" />
              <div>
                <p className="text-xs font-bold text-slate-900 dark:text-white">Operating Location</p>
                <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                  {APP_CONFIG.APP_NAME} · India (Serving creators worldwide)
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3 border-t border-slate-100 pt-3 dark:border-slate-800">
              <Clock className="mt-0.5 h-4 w-4 shrink-0 text-[#FF4D3D]" />
              <div>
                <p className="text-xs font-bold text-slate-900 dark:text-white">Response Time</p>
                <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                  We usually reply within 24–48 hours on {SUPPORT_EMAIL} or via phone at{' '}
                  {SUPPORT_PHONE}.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3 border-t border-slate-100 pt-3 dark:border-slate-800">
              <MessageSquare className="mt-0.5 h-4 w-4 shrink-0 text-[#FF4D3D]" />
              <div>
                <p className="text-xs font-bold text-slate-900 dark:text-white">What You Can Contact Us For</p>
                <p className="mt-0.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  New 3D animal/character requests, bug reports, video export help, domestic &amp;
                  international payment/refund support, creator partnerships, and privacy requests.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3 border-t border-slate-100 pt-3 dark:border-slate-800">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#FF4D3D]" />
              <div>
                <p className="text-xs font-bold text-slate-900 dark:text-white">Quick Self-Help</p>
                <div className="mt-1.5 flex flex-wrap gap-3 text-xs font-semibold text-[#FF4D3D]">
                  <button type="button" onClick={onOpenGuide} className="hover:underline">
                    Read How-to-Use Guide →
                  </button>
                  <button type="button" onClick={onOpenFaq} className="hover:underline">
                    View FAQ →
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: Interactive Message Composer */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 lg:col-span-7 dark:border-slate-800/80 dark:bg-[#131B31]">
          <div className="flex items-center gap-2">
            <HelpCircle className="h-4 w-4 text-[#FF4D3D]" />
            <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
              Send Us a Message · संदेश भेजें
            </h2>
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            अपनी जानकारी भरें—यह सीधे <span className="font-semibold text-slate-700 dark:text-slate-200">{SUPPORT_EMAIL}</span> के लिए तैयार हो जाएगा।
          </p>

          <form onSubmit={handleSubmit} className="mt-4 space-y-4">
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Your Name · आपका नाम *
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    setSubmitted(false);
                  }}
                  placeholder="Enter your name"
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-800/80 dark:bg-[#131B31] dark:text-white dark:focus:border-[#8B5CF6]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Your Email · आपका ईमेल
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    setSubmitted(false);
                  }}
                  placeholder="you@example.com"
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-800/80 dark:bg-[#131B31] dark:text-white dark:focus:border-[#8B5CF6]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                Topic · विषय चुनें
              </label>
              <select
                value={topic}
                onChange={(e) => {
                  setTopic(e.target.value);
                  setSubmitted(false);
                }}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm font-medium text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-800/80 dark:bg-[#131B31] dark:text-white dark:focus:border-[#8B5CF6]"
              >
                <option value="General Support">General Support · सामान्य मदद</option>
                <option value="New 3D Model Request">New 3D Model Request · नया 3D मॉडल रिक्वेस्ट</option>
                <option value="Bug Report">Bug / Technical Issue · तकनीकी समस्या</option>
                <option value="Business & Collaboration">Business / Sponsorship · बिज़नेस संपर्क</option>
                <option value="Privacy & Account">Privacy / Account Request · प्राइवेसी सवाल</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                Message · आपका संदेश *
              </label>
              <textarea
                rows={4}
                value={message}
                onChange={(e) => {
                  setMessage(e.target.value);
                  setSubmitted(false);
                }}
                placeholder="Write your question, feedback, or 3D character idea..."
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white p-3.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-800/80 dark:bg-[#131B31] dark:text-white dark:focus:border-[#8B5CF6]"
              />
            </div>

            {formError && (
              <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
                {formError}
              </p>
            )}

            <button
              type="submit"
              className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#FF4D3D] px-5 text-sm font-bold text-white shadow-sm hover:bg-[#EA3E2E]"
            >
              <Send className="h-4 w-4" />
              Prepare Message for {SUPPORT_EMAIL}
            </button>
          </form>

          {submitted && (
            <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4 dark:border-emerald-500/30 dark:bg-emerald-500/10">
              <p className="text-xs font-extrabold text-emerald-900 dark:text-emerald-200">
                Your message is ready to send to {SUPPORT_EMAIL}!
              </p>
              <p className="mt-1 text-xs text-emerald-800 dark:text-emerald-200">
                नीचे दिए गए बटन से सीधे अपने Gmail / Mail ऐप में भेजें, या मैसेज कॉपी करके मेल करें:
              </p>
              <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                <a
                  href={buildMailtoHref()}
                  className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-4 text-xs font-bold text-white hover:bg-emerald-800"
                >
                  <Mail className="h-3.5 w-3.5" />
                  Send via Gmail / Mail App
                </a>
                <button
                  type="button"
                  onClick={handleCopyFullMessage}
                  className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-emerald-300 bg-white px-4 text-xs font-bold text-emerald-900 hover:bg-emerald-100 dark:bg-[#131B31] dark:text-emerald-200 dark:hover:bg-emerald-500/20"
                >
                  {copiedDraft ? (
                    <>
                      <Check className="h-3.5 w-3.5" />
                      Message Copied!
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Copy Message Text
                    </>
                  )}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
