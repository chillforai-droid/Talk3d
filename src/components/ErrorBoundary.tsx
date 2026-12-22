import React from 'react';
import { AlertTriangle, RefreshCw, RotateCcw } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
  category: 'webgl' | 'firebase' | 'model' | 'runtime';
}

function classifyError(rawMessage: string): State['category'] {
  const lower = rawMessage.toLowerCase();
  if (lower.includes('webgl') || lower.includes('context') || lower.includes('shader')) {
    return 'webgl';
  }
  if (lower.includes('firebase') || lower.includes('firestore') || lower.includes('auth/')) {
    return 'firebase';
  }
  if (lower.includes('gltf') || lower.includes('glb') || lower.includes('three')) {
    return 'model';
  }
  return 'runtime';
}

function sanitizeErrorMessage(raw: string): string {
  // Never expose API keys or tokens in UI error diagnostics
  return raw
    .replace(/AIza[0-9A-Za-z_-]{20,}/g, '[REDACTED_KEY]')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]')
    .slice(0, 320);
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  State
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '', category: 'runtime' };
  }

  static getDerivedStateFromError(error: Error): State {
    const raw = error?.message || 'An unexpected runtime error occurred.';
    return {
      hasError: true,
      message: sanitizeErrorMessage(raw),
      category: classifyError(raw),
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('[TALK3D ErrorBoundary]', error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      const titles: Record<State['category'], string> = {
        webgl: '3D Graphics (WebGL) Unavailable',
        firebase: 'Cloud Sync Configuration Notice',
        model: '3D Character Loading Error',
        runtime: 'TALK3D Encountered an Error',
      };
      const hints: Record<State['category'], string> = {
        webgl:
          'Enable hardware acceleration in your browser settings or close extra tabs to free graphics memory.',
        firebase:
          'Firebase cloud sync could not initialize. Reload to continue in local Guest Mode.',
        model:
          'A 3D avatar asset failed to initialize. Tap Try Again to reload the default 3D studio.',
        runtime:
          'Try recovering the view below or reload the page. Your locally saved recordings remain safe.',
      };

      return (
        <div className="flex min-h-[70vh] flex-col items-center justify-center bg-[#F7F8FC] p-6 text-center dark:bg-[#0B1020]">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-[#131B31]">
            <AlertTriangle className="mx-auto mb-3 h-9 w-9 text-[#FF4D3D]" />
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">{titles[this.state.category]}</h2>
            <p className="mt-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              {hints[this.state.category]}
            </p>
            <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-left font-mono text-xs break-words text-slate-700 dark:border-slate-700 dark:bg-[#0E1528] dark:text-slate-300">
              {this.state.message}
            </div>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() => this.setState({ hasError: false, message: '', category: 'runtime' })}
                className="t3d-btn-primary inline-flex min-h-[44px] items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold transition-colors"
              >
                <RefreshCw className="h-4 w-4" />
                Try again
              </button>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0E1528] dark:text-slate-100 dark:hover:bg-[#18223D]"
              >
                <RotateCcw className="h-4 w-4" />
                Reload page
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
