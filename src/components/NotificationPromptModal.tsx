import React from 'react';
import { Bell, Clock, X } from 'lucide-react';

export interface NotificationPromptModalProps {
  open: boolean;
  isSignedIn: boolean;
  busy?: boolean;
  onEnable: () => void;
  onDismiss: () => void;
}

/**
 * First-visit in-app soft opt-in prompt for daily 6:00 AM & 6:00 PM IST creator notifications.
 * Never triggers the native browser Notification.requestPermission() dialog on mount.
 */
export const NotificationPromptModal: React.FC<NotificationPromptModalProps> = ({
  open,
  isSignedIn,
  busy = false,
  onEnable,
  onDismiss,
}) => {
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="false"
      aria-labelledby="talk3d-notif-prompt-title"
      className="fixed right-3 bottom-18 left-3 z-40 mx-auto max-w-md rounded-2xl border border-slate-200 bg-white p-4 shadow-[0_18px_45px_rgba(15,23,42,0.18)] sm:right-5 sm:bottom-5 sm:left-auto dark:border-slate-800 dark:bg-[#131B31]"
    >
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Close notification prompt"
        className="absolute top-3 right-3 inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-[#18223D] dark:hover:text-white"
      >
        <X className="h-4 w-4" />
      </button>

      <div className="flex items-start gap-3 pr-7">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#7C3AED]/10 text-[#7C3AED] dark:bg-[#8B5CF6]/20 dark:text-[#C4B5FD]">
          <Bell className="h-5 w-5" />
        </div>
        <div className="min-w-0">
          <h3
            id="talk3d-notif-prompt-title"
            className="text-sm font-extrabold text-slate-900 dark:text-white"
          >
            रोज़ 2 फ्री 3D Reel आइडिया पाएं
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            सुबह 6:00 बजे और शाम 6:00 बजे (IST) नया वायरल वीडियो आइडिया रिमाइंडर पाएं। कभी भी
            Dashboard से ON/OFF कर सकते हैं।
          </p>
          <div className="mt-2 flex items-center gap-3 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1">
              <Clock className="h-3.5 w-3.5 text-[#7C3AED] dark:text-[#A78BFA]" />
              6:00 AM IST
            </span>
            <span className="inline-flex items-center gap-1">
              <Clock className="h-3.5 w-3.5 text-indigo-500 dark:text-indigo-400" />
              6:00 PM IST
            </span>
          </div>
          {!isSignedIn && (
            <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
              Enable करने पर पहले Google Sign-In खुलेगा।
            </p>
          )}
        </div>
      </div>

      <div className="mt-3.5 flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={onDismiss}
          className="min-h-[38px] rounded-xl border border-slate-200 px-3.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-[#18223D]"
        >
          बाद में (Later)
        </button>
        <button
          type="button"
          onClick={onEnable}
          disabled={busy}
          className="t3d-btn-primary inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-4 text-xs font-bold disabled:opacity-60"
        >
          <Bell className="h-3.5 w-3.5" />
          {busy ? 'Turning ON...' : isSignedIn ? 'Notifications ON करें' : 'Sign In & ON करें'}
        </button>
      </div>
    </div>
  );
};
