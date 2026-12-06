import React, { useState, useMemo } from 'react';
import { useLocation, Link } from 'react-router-dom';
import { X, Maximize2 } from 'lucide-react';
import { DrishtiChatView } from './DrishtiChatView';

export const DrishtiWidget: React.FC = () => {
  const [open, setOpen] = useState(false);
  const location = useLocation();

  // Route-based context awareness (pre-scope to active incident or service)
  const { contextIncidentId, contextServiceSlug } = useMemo(() => {
    const path = location.pathname;
    const incMatch = path.match(/^\/incidents\/(\d+)/);
    const params = new URLSearchParams(location.search);
    const incParam = params.get('incident_id');
    const svcParam = params.get('service');

    return {
      contextIncidentId: incMatch ? Number(incMatch[1]) : incParam ? Number(incParam) : null,
      contextServiceSlug: svcParam || (path.startsWith('/deployments') ? 'order-processing' : null),
    };
  }, [location.pathname, location.search]);

  // Hide widget when already on the full-screen /drishti page
  if (location.pathname === '/drishti') {
    return null;
  }

  return (
    <div className="fixed bottom-5 right-5 z-50 flex flex-col items-end gap-3">
      {open && (
        <div className="w-[390px] max-w-[calc(100vw-2rem)] h-[560px] shadow-2xl relative">
          <div className="absolute -top-9 right-0 flex items-center gap-1.5">
            <Link
              to="/drishti"
              onClick={() => setOpen(false)}
              className="px-2.5 py-1 rounded-lg bg-slate-900/95 border border-teal-400/30 text-[11px] font-mono text-teal-300 hover:bg-slate-800 flex items-center gap-1"
              title="Open full Ask Drishti workspace"
            >
              <Maximize2 className="w-3 h-3" /> Full Page
            </Link>
            <button
              onClick={() => setOpen(false)}
              className="p-1 rounded-lg bg-slate-900/95 border border-white/15 text-slate-300 hover:text-white"
              title="Close Drishti"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <DrishtiChatView
            compact
            contextIncidentId={contextIncidentId}
            contextServiceSlug={contextServiceSlug}
          />
        </div>
      )}

      <button
        onClick={() => setOpen((o) => !o)}
        aria-label="Ask Drishti AI Copilot"
        className="group flex items-center gap-2.5 p-1.5 pr-4 rounded-full border border-teal-300/40 shadow-glow-drishti transition-transform hover:scale-105"
        style={{ background: 'linear-gradient(135deg, #1e1b4b 0%, #0f766e 100%)' }}
      >
        <img src="/drishti-icon.svg" alt="Drishti" className="w-10 h-10 rounded-full" />
        <div className="text-left">
          <div className="text-xs font-bold text-white leading-tight">Ask Drishti</div>
          <div className="text-[10px] font-mono text-teal-300 leading-tight">
            {contextIncidentId ? `Scoped: INC #${contextIncidentId}` : 'AI Ops Copilot'}
          </div>
        </div>
      </button>
    </div>
  );
};
