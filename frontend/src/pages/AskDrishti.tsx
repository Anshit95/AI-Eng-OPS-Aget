import React, { useEffect, useState } from 'react';
import { MessageSquarePlus, History, Server, AlertTriangle } from 'lucide-react';
import { api } from '../services/api';
import { DrishtiChatView, DrishtiMessageUI } from '../components/DrishtiChatView';

export const AskDrishti: React.FC = () => {
  const [conversations, setConversations] = useState<any[]>([]);
  const [selectedConvId, setSelectedConvId] = useState<number | null>(null);
  const [selectedMessages, setSelectedMessages] = useState<DrishtiMessageUI[] | undefined>(undefined);
  const [resetNonce, setResetNonce] = useState(0);
  const [services, setServices] = useState<any[]>([]);
  const [incidents, setIncidents] = useState<any[]>([]);
  const [contextServiceSlug, setContextServiceSlug] = useState<string>('');
  const [contextIncidentId, setContextIncidentId] = useState<string>('');

  const loadConversations = () => {
    api.getDrishtiConversations()
      .then((data) => setConversations(data || []))
      .catch(console.error);
  };

  useEffect(() => {
    loadConversations();
    api.getServices().then(setServices).catch(() => {});
    api.getIncidents().then(setIncidents).catch(() => {});
  }, []);

  const handleSelectConv = (c: any) => {
    setSelectedConvId(c.id);
    setSelectedMessages(c.messages || []);
    setContextServiceSlug(c.context_service_slug || '');
    setContextIncidentId(c.context_incident_id ? String(c.context_incident_id) : '');
  };

  const handleNewChat = () => {
    setSelectedConvId(null);
    setSelectedMessages(undefined);
    setResetNonce((n) => n + 1);
  };

  return (
    <div className="max-w-7xl mx-auto h-[calc(100vh-8.5rem)] flex flex-col lg:flex-row gap-5">
      {/* Persisted Conversations Sidebar */}
      <div className="w-full lg:w-72 flex-shrink-0 bg-slate-900/90 border border-white/10 rounded-2xl p-4 flex flex-col gap-3">
        <button
          onClick={handleNewChat}
          className="w-full py-2.5 px-3 rounded-xl text-xs font-semibold text-white flex items-center justify-center gap-2 border border-teal-300/30 shadow-glow-drishti"
          style={{ background: 'linear-gradient(135deg, #1e1b4b 0%, #0f766e 100%)' }}
        >
          <MessageSquarePlus className="w-4 h-4 text-teal-300" />
          New Drishti Conversation
        </button>

        {/* Context Scoper */}
        <div className="p-3 rounded-xl bg-slate-950/80 border border-white/10 space-y-2 text-[11px] font-mono">
          <div className="text-[10px] text-teal-300 uppercase tracking-wider">Scope Context (Optional)</div>
          <label className="block">
            <span className="text-slate-400 flex items-center gap-1 mb-1"><Server className="w-3 h-3" /> Service</span>
            <select
              value={contextServiceSlug}
              onChange={(e) => setContextServiceSlug(e.target.value)}
              className="w-full px-2 py-1.5 rounded-lg bg-slate-900 border border-white/10 text-slate-200"
            >
              <option value="">All services</option>
              {services.map((s) => (
                <option key={s.id} value={s.slug}>{s.slug}</option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="text-slate-400 flex items-center gap-1 mb-1"><AlertTriangle className="w-3 h-3" /> Incident</span>
            <select
              value={contextIncidentId}
              onChange={(e) => setContextIncidentId(e.target.value)}
              className="w-full px-2 py-1.5 rounded-lg bg-slate-900 border border-white/10 text-slate-200"
            >
              <option value="">Any / none</option>
              {incidents.map((inc) => (
                <option key={inc.id} value={inc.id}>
                  [{inc.severity}] {inc.incident_number}
                </option>
              ))}
            </select>
          </label>
        </div>

        {/* History List */}
        <div className="flex-1 overflow-y-auto space-y-1.5 pr-1">
          <div className="text-[10px] font-mono text-slate-400 uppercase tracking-wider flex items-center gap-1.5 mb-1">
            <History className="w-3 h-3" /> Saved Sessions ({conversations.length})
          </div>
          {conversations.length === 0 && (
            <div className="text-[11px] font-mono text-slate-500 py-4 text-center">
              No saved sessions yet.
            </div>
          )}
          {conversations.map((c) => (
            <button
              key={c.id}
              onClick={() => handleSelectConv(c)}
              className={`w-full text-left p-2.5 rounded-xl border text-xs transition ${
                selectedConvId === c.id
                  ? 'bg-teal-950/50 border-teal-400/40 text-white'
                  : 'bg-slate-950/60 border-white/5 text-slate-300 hover:border-white/15'
              }`}
            >
              <div className="font-medium truncate">{c.title}</div>
              <div className="text-[10px] font-mono text-slate-400 mt-1 flex justify-between">
                <span>{c.message_count} msgs • {c.mode_last_used}</span>
                <span>${Number(c.total_cost_usd || 0).toFixed(4)}</span>
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Main Drishti Chat Canvas */}
      <div className="flex-1 min-h-0">
        <DrishtiChatView
          conversationId={selectedConvId}
          initialMessages={selectedMessages}
          resetNonce={resetNonce}
          contextServiceSlug={contextServiceSlug || null}
          contextIncidentId={contextIncidentId ? Number(contextIncidentId) : null}
          onConversationCreated={(cid) => {
            setSelectedConvId(cid);
            loadConversations();
          }}
        />
      </div>
    </div>
  );
};
