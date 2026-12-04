import React, { useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'header' | 'card';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ variant = 'header' }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleAction = async () => {
    if (isInstallable) {
      await install();
    } else {
      setShowGuide(true);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleAction}
        className={
          variant === 'card'
            ? 'inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer'
            : 'inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-700/70 bg-[#111528] hover:border-cyan-500/50 hover:text-cyan-300 text-slate-200 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer'
        }
      >
        <Download className="w-4 h-4 text-cyan-400" />
        <span>{isIOS ? 'Install on iOS' : 'Install App'}</span>
      </button>

      {showGuide && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-install-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
        >
          <div className="w-full max-w-md rounded-2xl bg-[#111424] border border-slate-700/60 p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-cyan-500/15 border border-cyan-400/30 flex items-center justify-center text-cyan-300">
                  <Smartphone className="w-5 h-5" />
                </div>
                <div>
                  <h3 id="pwa-install-title" className="font-display text-lg font-semibold text-slate-100">
                    Install CIRCLE CHAT
                  </h3>
                  <p className="text-xs text-slate-400">Add as a standalone app on your device</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Close install instructions"
                className="p-2 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800/60 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="mt-5 space-y-3 text-sm text-slate-300">
                <li className="flex gap-3">
                  <span className="font-mono text-cyan-400 font-semibold">01.</span>
                  <span>Tap the Share icon in Safari&apos;s toolbar.</span>
                </li>
                <li className="flex gap-3">
                  <span className="font-mono text-cyan-400 font-semibold">02.</span>
                  <span>Scroll down and select &quot;Add to Home Screen&quot;.</span>
                </li>
                <li className="flex gap-3">
                  <span className="font-mono text-cyan-400 font-semibold">03.</span>
                  <span>Tap &quot;Add&quot; to launch CIRCLE CHAT in full-screen standalone mode.</span>
                </li>
              </ol>
            ) : (
              <div className="mt-5 space-y-3 text-sm text-slate-300">
                <p>
                  Your browser supports installing CIRCLE CHAT as a Progressive Web App. Use the
                  install icon in your browser&apos;s address bar or browser menu (&quot;Install CIRCLE
                  CHAT&quot; / &quot;Add to Home screen&quot;).
                </p>
                <p className="text-xs text-slate-400">
                  Note: Inside embedded previews, browser install prompts are restricted—open the app
                  URL directly in Chrome, Edge, or Safari to trigger native installation.
                </p>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-6 w-full py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 text-sm font-medium transition-colors cursor-pointer"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </>
  );
};
