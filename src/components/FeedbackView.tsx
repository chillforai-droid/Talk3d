import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Mail,
  MessageSquareHeart,
  Send,
  Star,
  Video,
  X,
  ArrowRight,
  ThumbsUp,
} from 'lucide-react';
import { APP_CONFIG } from '../config/appConfig';
import { SUPPORT_EMAIL } from './ContactView';
import type {
  ExportFeedbackContext,
  FeedbackCategory,
  FeedbackEntry,
  FeedbackSubmitPayload,
} from '../types/talk3d';

export const FEEDBACK_CATEGORIES: {
  id: FeedbackCategory;
  label: string;
  hindiLabel: string;
}[] = [
  { id: 'praise', label: 'Appreciation', hindiLabel: 'अच्छा लगा' },
  { id: 'video-quality', label: 'Video Quality', hindiLabel: 'वीडियो क्वालिटी' },
  { id: 'lip-sync', label: 'Lip Sync', hindiLabel: 'लिप-सिंक' },
  { id: 'duet-mode', label: '2-Model Duet', hindiLabel: 'डुएट मोड' },
  { id: 'new-model', label: 'New 3D Model', hindiLabel: 'नया मॉडल आइडिया' },
  { id: 'bug', label: 'Bug / Issue', hindiLabel: 'समस्या बताएं' },
];

export const RATING_LABELS: Record<number, string> = {
  1: 'Needs Work · सुधार की ज़रूरत है',
  2: 'Okay · ठीक-ठाक है',
  3: 'Good · अच्छा है',
  4: 'Very Good · बहुत बढ़िया!',
  5: 'Awesome! · लाजवाब एक्सपीरियंस!',
};

export const QUICK_FEEDBACK_TAGS: string[] = [
  'Lip Sync मस्त है',
  '2-Model Duet बढ़िया है',
  'Fast Video Export',
  'More 3D Models चाहिए',
  'Quality और बेहतर करें',
  'Mobile पर Smooth है',
];

function getCategoryLabel(category: FeedbackCategory): string {
  const found = FEEDBACK_CATEGORIES.find((c) => c.id === category);
  return found ? `${found.label} · ${found.hindiLabel}` : category;
}

function formatFeedbackDate(ms: number): string {
  try {
    return new Date(ms).toLocaleDateString(undefined, {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return '';
  }
}

interface FeedbackViewProps {
  feedbackList: FeedbackEntry[];
  defaultAuthorName?: string;
  isSignedIn: boolean;
  onSubmitFeedback: (payload: FeedbackSubmitPayload) => Promise<void> | void;
  onOpenStudio: () => void;
  onOpenContact: () => void;
}

export const FeedbackView: React.FC<FeedbackViewProps> = ({
  feedbackList,
  defaultAuthorName = '',
  isSignedIn,
  onSubmitFeedback,
  onOpenStudio,
  onOpenContact,
}) => {
  const [rating, setRating] = useState<number>(5);
  const [hoverRating, setHoverRating] = useState<number>(0);
  const [category, setCategory] = useState<FeedbackCategory>('praise');
  const [authorName, setAuthorName] = useState<string>(defaultAuthorName);
  const [message, setMessage] = useState<string>('');
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [lastSubmitted, setLastSubmitted] = useState<FeedbackSubmitPayload | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (defaultAuthorName && !authorName) {
      setAuthorName(defaultAuthorName);
    }
  }, [defaultAuthorName, authorName]);

  const activeStars = hoverRating || rating;

  const toggleTag = (tag: string) => {
    setSelectedTags((prev) => {
      if (prev.includes(tag)) return prev.filter((t) => t !== tag);
      if (prev.length >= 6) return prev;
      return [...prev, tag];
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (rating < 1 || rating > 5) {
      setFormError('कृपया 1 से 5 स्टार चुनें (Please choose a star rating).');
      return;
    }
    if (!message.trim() && selectedTags.length === 0) {
      setFormError(
        'कृपया अपना फीडबैक लिखें या नीचे से कोई क्विक टैग चुनें (Please write a short comment or pick a quick tag).'
      );
      return;
    }

    setSubmitting(true);
    try {
      const payload: FeedbackSubmitPayload = {
        rating,
        category,
        authorName: authorName.trim().slice(0, 80),
        message: message.trim().slice(0, 1000),
        quickTags: selectedTags.slice(0, 6),
        source: 'page',
        projectTitle: '',
        characterName: '',
      };
      await onSubmitFeedback(payload);
      setLastSubmitted(payload);
      setMessage('');
      setSelectedTags([]);
      setRating(5);
      setCategory('praise');
    } catch {
      setFormError('Feedback save करने में समस्या आई। कृपया फिर से कोशिश करें।');
    } finally {
      setSubmitting(false);
    }
  };

  const buildEmailForwardHref = (entry: FeedbackSubmitPayload) => {
    const subject = encodeURIComponent(
      `[${APP_CONFIG.APP_NAME} Feedback - ${entry.rating}★] ${getCategoryLabel(entry.category)}`
    );
    const body = encodeURIComponent(
      [
        `Rating: ${entry.rating} / 5`,
        `Category: ${getCategoryLabel(entry.category)}`,
        entry.authorName ? `Name: ${entry.authorName}` : '',
        entry.quickTags.length > 0 ? `Tags: ${entry.quickTags.join(', ')}` : '',
        '',
        'Feedback:',
        entry.message || '(Quick tags selected)',
      ]
        .filter(Boolean)
        .join('\n')
    );
    return `mailto:${SUPPORT_EMAIL}?subject=${subject}&body=${body}`;
  };

  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6 lg:px-8">
      {/* Page Header */}
      <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-6 sm:flex-row sm:items-end dark:border-slate-800/80">
        <div>
          <p className="text-xs font-bold tracking-wider text-[#FF4D3D] uppercase">
            Feedback · यूजर फीडबैक
          </p>
          <h1 className="mt-1 font-display text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl dark:text-white">
            अपना फीडबैक और सुझाव दें
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-slate-600 dark:text-slate-300">
            TALK3D को और बेहतर बनाने के लिए आपका अनुभव, नया 3D मॉडल आइडिया, Lip-Sync या Duet से जुड़ा
            कोई भी सुझाव यहाँ लिखें।
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenStudio}
          className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 text-xs font-bold text-white transition-colors hover:bg-slate-800 dark:bg-[#7C3AED] dark:hover:bg-[#6D28D9]"
        >
          <Video className="h-4 w-4 text-[#FF4D3D]" />
          Open Voice Studio
        </button>
      </div>

      {/* Clean Single-Column Feedback Form */}
      <section className="mt-6">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6 dark:border-slate-800/80 dark:bg-[#131B31]">
            <div className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#FF4D3D]/10 text-[#FF4D3D]">
                <MessageSquareHeart className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
                  Write Your Feedback · फीडबैक लिखें
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {isSignedIn
                    ? 'Synced to your TALK3D account & this device'
                    : 'Saved on this device · Sign in anytime to sync to cloud'}
                </p>
              </div>
            </div>

            {lastSubmitted && (
              <div className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 p-4 dark:border-emerald-500/30 dark:bg-emerald-500/10">
                <div className="flex items-start gap-2.5">
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-emerald-900 dark:text-emerald-200">
                      धन्यवाद! आपका फीडबैक सेव हो गया है।
                    </p>
                    <p className="mt-0.5 text-xs text-emerald-800 dark:text-emerald-200">
                      Thank you for rating TALK3D {lastSubmitted.rating}★! Your feedback helps us
                      build better 3D models and lip-sync.
                    </p>
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <a
                        href={buildEmailForwardHref(lastSubmitted)}
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-emerald-700 px-3 text-xs font-bold text-white hover:bg-emerald-800"
                      >
                        <Mail className="h-3.5 w-3.5" />
                        Also Email to {SUPPORT_EMAIL}
                      </a>
                      <button
                        type="button"
                        onClick={() => setLastSubmitted(null)}
                        className="inline-flex min-h-[36px] items-center rounded-lg border border-emerald-300 bg-white px-3 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 dark:bg-[#131B31] dark:text-emerald-200 dark:hover:bg-emerald-500/20"
                      >
                        Dismiss
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-5 space-y-5">
              {/* 1. Star Rating */}
              <div>
                <label className="block text-xs font-bold text-slate-800 dark:text-slate-100">
                  1. Rating चुनें · Rate Your Experience
                </label>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <div className="flex items-center gap-1">
                    {[1, 2, 3, 4, 5].map((star) => {
                      const filled = star <= activeStars;
                      return (
                        <button
                          key={star}
                          type="button"
                          onClick={() => setRating(star)}
                          onMouseEnter={() => setHoverRating(star)}
                          onMouseLeave={() => setHoverRating(0)}
                          aria-label={`Rate ${star} out of 5 stars`}
                          className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 transition-all hover:scale-105 hover:border-amber-300 hover:bg-amber-50 dark:border-slate-800/80 dark:bg-[#0E1528]"
                        >
                          <Star
                            className={`h-6 w-6 transition-colors ${
                              filled
                                ? 'fill-amber-400 text-amber-400'
                                : 'text-slate-300'
                            }`}
                          />
                        </button>
                      );
                    })}
                  </div>
                  <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                    {RATING_LABELS[activeStars] || ''}
                  </span>
                </div>
              </div>

              {/* 2. Category */}
              <div>
                <label className="block text-xs font-bold text-slate-800 dark:text-slate-100">
                  2. विषय चुनें · Feedback Topic
                </label>
                <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {FEEDBACK_CATEGORIES.map((cat) => {
                    const selected = category === cat.id;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setCategory(cat.id)}
                        className={`flex min-h-[44px] flex-col items-start justify-center rounded-xl border px-3 py-2 text-left transition-all ${
                          selected
                            ? 'border-[#FF4D3D] bg-[#FF4D3D]/10 text-slate-900 dark:text-white'
                            : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50 dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-300 dark:hover:border-slate-600 dark:hover:bg-[#18223D]'
                        }`}
                      >
                        <span className="text-xs font-bold leading-tight">{cat.label}</span>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400">{cat.hindiLabel}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 3. Quick Tags */}
              <div>
                <label className="block text-xs font-bold text-slate-800 dark:text-slate-100">
                  3. Quick Tags (Optional · 1-Tap चुनें)
                </label>
                <div className="mt-2 flex flex-wrap gap-2">
                  {QUICK_FEEDBACK_TAGS.map((tag) => {
                    const active = selectedTags.includes(tag);
                    return (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => toggleTag(tag)}
                        className={`inline-flex min-h-[36px] items-center gap-1 rounded-xl border px-3 text-xs font-semibold transition-colors ${
                          active
                            ? 'border-slate-900 bg-slate-900 text-white dark:bg-[#7C3AED]'
                            : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300 hover:bg-slate-100 dark:border-slate-800/80 dark:bg-[#0E1528] dark:text-slate-200 dark:hover:border-slate-600 dark:hover:bg-[#1E293B]'
                        }`}
                      >
                        <ThumbsUp className="h-3 w-3" />
                        {tag}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 4. Name */}
              <div>
                <label
                  htmlFor="feedback-name"
                  className="block text-xs font-bold text-slate-800 dark:text-slate-100"
                >
                  4. आपका नाम · Your Name (Optional)
                </label>
                <input
                  id="feedback-name"
                  type="text"
                  maxLength={80}
                  value={authorName}
                  onChange={(e) => setAuthorName(e.target.value)}
                  placeholder="e.g. Rahul, Priya, Creator..."
                  className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:bg-white focus:outline-none dark:border-slate-800/80 dark:bg-[#0E1528] dark:text-white dark:placeholder:text-slate-500 dark:focus:border-[#8B5CF6]"
                />
              </div>

              {/* 5. Message */}
              <div>
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="feedback-message"
                    className="block text-xs font-bold text-slate-800 dark:text-slate-100"
                  >
                    5. अपना फीडबैक लिखें · Your Message
                  </label>
                  <span className="text-[11px] font-medium text-slate-400">
                    {message.length} / 1000
                  </span>
                </div>
                <textarea
                  id="feedback-message"
                  rows={4}
                  maxLength={1000}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="बताएं आपको वीडियो जनरेशन, Lip-Sync, Duet या नए 3D मॉडल के बारे में क्या अच्छा लगा या क्या नया फीचर चाहिए..."
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:bg-white focus:outline-none dark:border-slate-800/80 dark:bg-[#0E1528] dark:text-white dark:placeholder:text-slate-500 dark:focus:border-[#8B5CF6]"
                />
              </div>

              {formError && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200">
                  {formError}
                </div>
              )}

              <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-[#FF4D3D] px-6 text-sm font-extrabold text-white shadow-sm transition-colors hover:bg-[#e84233] disabled:opacity-60"
                >
                  <Send className="h-4 w-4" />
                  {submitting ? 'Saving...' : 'Submit Feedback · फीडबैक भेजें'}
                </button>

                <button
                  type="button"
                  onClick={onOpenContact}
                  className="inline-flex min-h-[40px] items-center justify-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
                >
                  <Mail className="h-3.5 w-3.5" />
                  Direct Support ({SUPPORT_EMAIL})
                </button>
              </div>
            </form>
          </div>
      </section>

      {/* Clean Visible User Feedback Cards */}
      {feedbackList.length > 0 && (
        <section className="mt-8">
          <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
            User Feedback · यूज़र फीडबैक
          </h2>
          <div className="mt-4 space-y-3">
            {feedbackList.map((item) => {
              const displayName = item.authorName?.trim() || 'Creator';
              const initial = displayName.charAt(0).toUpperCase();
              return (
                <article
                  key={item.id}
                  className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5 dark:border-slate-800/80 dark:bg-[#131B31]"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-900 text-xs font-extrabold text-white dark:bg-[#7C3AED]">
                        {initial}
                      </div>
                      <div>
                        <p className="text-sm font-bold text-slate-900 dark:text-white">{displayName}</p>
                        <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          {getCategoryLabel(item.category)}
                        </p>
                      </div>
                    </div>

                    <div className="text-right">
                      <div className="flex items-center justify-end gap-0.5">
                        {[1, 2, 3, 4, 5].map((s) => (
                          <Star
                            key={s}
                            className={`h-3.5 w-3.5 ${
                              s <= item.rating
                                ? 'fill-amber-400 text-amber-400'
                                : 'text-slate-200'
                            }`}
                          />
                        ))}
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-400">
                        {formatFeedbackDate(item.createdAtMs)}
                      </p>
                    </div>
                  </div>

                  {item.quickTags.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {item.quickTags.map((tag) => (
                        <span
                          key={tag}
                          className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700 dark:border-slate-800/80 dark:bg-[#0E1528] dark:text-slate-200"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}

                  {item.message && (
                    <p className="mt-2.5 whitespace-pre-wrap text-sm leading-relaxed text-slate-700 dark:text-slate-200">
                      {item.message}
                    </p>
                  )}
                </article>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};

interface PostExportFeedbackModalProps {
  open: boolean;
  context: ExportFeedbackContext | null;
  defaultAuthorName?: string;
  onClose: () => void;
  onSubmitFeedback: (payload: FeedbackSubmitPayload) => Promise<void> | void;
  onOpenFeedbackPage: () => void;
}

export const PostExportFeedbackModal: React.FC<PostExportFeedbackModalProps> = ({
  open,
  context,
  defaultAuthorName = '',
  onClose,
  onSubmitFeedback,
  onOpenFeedbackPage,
}) => {
  const [rating, setRating] = useState<number>(0);
  const [hoverRating, setHoverRating] = useState<number>(0);
  const [category, setCategory] = useState<FeedbackCategory>('video-quality');
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [message, setMessage] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Reset modal fresh on every new successful generation!
  useEffect(() => {
    if (open && context) {
      setRating(0);
      setHoverRating(0);
      setCategory(context.isDuet ? 'duet-mode' : 'video-quality');
      setSelectedTags([]);
      setMessage('');
      setSubmitting(false);
      setSubmitted(false);
      setError(null);
    }
  }, [open, context]);

  useEffect(() => {
    if (!submitted) return;
    const timer = window.setTimeout(() => {
      onClose();
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [submitted, onClose]);

  if (!open || !context) return null;

  const activeStars = hoverRating || rating;

  const toggleTag = (tag: string) => {
    setSelectedTags((prev) => {
      if (prev.includes(tag)) return prev.filter((t) => t !== tag);
      if (prev.length >= 6) return prev;
      return [...prev, tag];
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (rating < 1) {
      setError('कृपया पहले 1 से 5 स्टार चुनें (Please tap a star rating).');
      return;
    }

    setSubmitting(true);
    try {
      await onSubmitFeedback({
        rating,
        category,
        authorName: defaultAuthorName.trim().slice(0, 80),
        message: message.trim().slice(0, 1000),
        quickTags: selectedTags.slice(0, 6),
        source: 'post-export',
        projectTitle: context.projectTitle.slice(0, 120),
        characterName: context.characterName.slice(0, 80),
      });
      setSubmitted(true);
    } catch {
      setError('फीडबैक सेव नहीं हो सका, कृपया फिर से कोशिश करें।');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="post-export-feedback-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/60 p-0 backdrop-blur-xs sm:items-center sm:p-4"
    >
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-slate-200 bg-white shadow-2xl sm:rounded-2xl dark:border-slate-800/80 dark:bg-[#131B31]">
        {/* Top Success Banner */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 bg-emerald-50/80 px-5 py-4 dark:border-slate-800">
          <div className="flex items-start gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white">
              <CheckCircle2 className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="post-export-feedback-title"
                className="text-sm font-extrabold text-emerald-950 sm:text-base dark:text-emerald-100"
              >
                वीडियो तैयार है! · Video Generated!
              </h2>
              <p className="mt-0.5 truncate text-xs font-medium text-emerald-800 dark:text-emerald-200">
                {context.characterName} · {context.aspectRatio} · {context.format.toUpperCase()} ·{' '}
                {context.durationSec.toFixed(1)}s
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close feedback prompt"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-slate-500 hover:bg-white hover:text-slate-900 dark:text-slate-400 dark:hover:bg-[#18223D] dark:hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {submitted ? (
          <div className="px-6 py-8 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-600">
              <MessageSquareHeart className="h-7 w-7" />
            </div>
            <h3 className="mt-3 text-lg font-extrabold text-slate-900 dark:text-white">
              धन्यवाद! Feedback Saved
            </h3>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
              आपका फीडबैक मिल गया है। अब आप अपना वीडियो डाउनलोड या शेयर कर सकते हैं!
            </p>
            <button
              type="button"
              onClick={onClose}
              className="mt-5 inline-flex min-h-[44px] items-center justify-center rounded-xl bg-slate-900 px-6 text-xs font-bold text-white hover:bg-slate-800 dark:bg-[#7C3AED] dark:hover:bg-[#6D28D9]"
            >
              Back to Video Download
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4 p-5">
            <div>
              <p className="text-sm font-extrabold text-slate-900 dark:text-white">
                यह वीडियो जनरेशन कैसा लगा? अपना फीडबैक दें
              </p>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Rate this video generation — takes 5 seconds!
              </p>

              {/* Stars */}
              <div className="mt-3 flex items-center justify-center gap-2 rounded-2xl border border-slate-100 bg-slate-50 py-3 dark:border-slate-800 dark:bg-[#0E1528]">
                {[1, 2, 3, 4, 5].map((star) => {
                  const filled = star <= activeStars;
                  return (
                    <button
                      key={star}
                      type="button"
                      onClick={() => {
                        setRating(star);
                        setError(null);
                      }}
                      onMouseEnter={() => setHoverRating(star)}
                      onMouseLeave={() => setHoverRating(0)}
                      aria-label={`Rate ${star} stars`}
                      className="flex h-11 w-11 items-center justify-center rounded-xl transition-transform hover:scale-110 active:scale-95"
                    >
                      <Star
                        className={`h-8 w-8 transition-colors ${
                          filled ? 'fill-amber-400 text-amber-400' : 'text-slate-300'
                        }`}
                      />
                    </button>
                  );
                })}
              </div>
              <p className="mt-1.5 text-center text-xs font-bold text-slate-700 dark:text-slate-200">
                {activeStars > 0
                  ? RATING_LABELS[activeStars]
                  : '1 से 5 स्टार पर टैप करें (Tap a star to rate)'}
              </p>
            </div>

            {/* Quick Category Row */}
            <div>
              <p className="text-[11px] font-bold text-slate-600 dark:text-slate-300">Topic · विषय</p>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {FEEDBACK_CATEGORIES.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setCategory(cat.id)}
                    className={`min-h-[34px] rounded-lg border px-2.5 text-[11px] font-bold transition-colors ${
                      category === cat.id
                        ? 'border-[#FF4D3D] bg-[#FF4D3D]/10 text-[#FF4D3D]'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-300 dark:hover:bg-[#18223D]'
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Quick Tags */}
            <div>
              <p className="text-[11px] font-bold text-slate-600 dark:text-slate-300">Quick Tags (Optional)</p>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {QUICK_FEEDBACK_TAGS.map((tag) => {
                  const active = selectedTags.includes(tag);
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => toggleTag(tag)}
                      className={`min-h-[34px] rounded-lg border px-2.5 text-[11px] font-semibold transition-colors ${
                        active
                          ? 'border-slate-900 bg-slate-900 text-white dark:bg-[#7C3AED]'
                          : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-800/80 dark:bg-[#0E1528] dark:text-slate-200 dark:hover:bg-[#1E293B]'
                      }`}
                    >
                      {tag}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Optional Comment */}
            <div>
              <textarea
                rows={2}
                maxLength={1000}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="कुछ लिखना चाहते हैं? (Lip-sync, quality या नया आइडिया बताएं...)"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:bg-white focus:outline-none dark:border-slate-800/80 dark:bg-[#0E1528] dark:text-white dark:placeholder:text-slate-500 dark:focus:border-[#8B5CF6]"
              />
            </div>

            {error && (
              <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
                {error}
              </p>
            )}

            {/* Actions */}
            <div className="flex flex-col gap-2 pt-1 sm:flex-row">
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#FF4D3D] px-4 text-xs font-extrabold text-white transition-colors hover:bg-[#e84233] disabled:opacity-60"
              >
                <Send className="h-3.5 w-3.5" />
                {submitting ? 'Saving...' : 'Submit Feedback · भेजें'}
              </button>
              <button
                type="button"
                onClick={onClose}
                className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-200 bg-white px-4 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-200 dark:hover:bg-[#18223D]"
              >
                Later / Download Video
              </button>
            </div>

            <div className="flex items-center justify-center border-t border-slate-100 pt-2.5 dark:border-slate-800">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenFeedbackPage();
                }}
                className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
              >
                Open Full Feedback Page · पूरा फीडबैक पेज खोलें
                <ArrowRight className="h-3 w-3" />
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
