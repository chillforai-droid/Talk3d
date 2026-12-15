import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

function sanitizeBootMessage(raw: string): string {
  return raw
    .replace(/AIza[0-9A-Za-z_-]{20,}/g, '[REDACTED_KEY]')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]')
    .slice(0, 320);
}

function renderFatalBootFallback(title: string, detail: string) {
  const rootEl = document.getElementById('root') || document.body;
  rootEl.textContent = '';

  const wrapper = document.createElement('div');
  wrapper.style.cssText =
    'min-height:100vh;display:flex;align-items:center;justify-content:center;padding:24px;background:#0f172a;color:#f8fafc;font-family:system-ui,-apple-system,sans-serif;';

  const card = document.createElement('div');
  card.style.cssText =
    'max-width:480px;width:100%;background:#1e293b;border:1px solid #334155;border-radius:16px;padding:24px;line-height:1.5;';

  const h1 = document.createElement('h1');
  h1.textContent = title;
  h1.style.cssText = 'margin:0 0 8px;font-size:18px;font-weight:700;color:#fb7185;';

  const p = document.createElement('p');
  p.textContent = sanitizeBootMessage(detail);
  p.style.cssText =
    'margin:8px 0 16px;font-size:13px;color:#cbd5e1;background:#0f172a;padding:12px;border-radius:10px;word-break:break-word;';

  const btn = document.createElement('button');
  btn.textContent = 'Reload TALK3D';
  btn.style.cssText =
    'background:#ff4d3d;color:#ffffff;border:none;border-radius:10px;padding:10px 18px;font-size:14px;font-weight:600;cursor:pointer;';
  btn.onclick = () => window.location.reload();

  card.append(h1, p, btn);
  wrapper.appendChild(card);
  rootEl.appendChild(wrapper);
}

let mounted = false;

window.addEventListener('error', (event) => {
  if (!mounted) {
    renderFatalBootFallback(
      'TALK3D Startup Error',
      event.message || 'An unexpected JavaScript error prevented TALK3D from starting.'
    );
  }
});

window.addEventListener('unhandledrejection', (event) => {
  const reason = event.reason instanceof Error ? event.reason.message : String(event.reason || '');
  if (!mounted && reason) {
    renderFatalBootFallback('TALK3D Startup Error', reason);
  }
});

const rootEl = document.getElementById('root');
if (!rootEl) {
  renderFatalBootFallback('Missing Application Container', 'HTML root element (#root) was not found.');
} else {
  try {
    createRoot(rootEl).render(<App />);
    mounted = true;
  } catch (err) {
    renderFatalBootFallback(
      'TALK3D Failed to Mount',
      err instanceof Error ? err.message : 'Unable to mount the React application.'
    );
  }
}
