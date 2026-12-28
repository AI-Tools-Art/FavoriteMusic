import React from 'react';
import { CheckCircle2, Info, AlertCircle } from 'lucide-react';
import { useMusic } from '../context/MusicContext';

export const ToastContainer: React.FC = () => {
  const { toasts, dismissToast } = useMusic();

  if (toasts.length === 0) return null;

  return (
    <div className="toast-stack" role="status" aria-live="polite">
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className={`toast-item ${toast.tone}`}
          onClick={() => dismissToast(toast.id)}
        >
          {toast.tone === 'success' && <CheckCircle2 size={16} />}
          {toast.tone === 'error' && <AlertCircle size={16} />}
          {toast.tone === 'info' && <Info size={16} />}
          <span>{toast.text}</span>
        </div>
      ))}
    </div>
  );
};
