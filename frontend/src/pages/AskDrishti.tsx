import React, { useEffect, useState } from 'react';
import { AlertTriangle, History, MessageSquarePlus, Server } from 'lucide-react';
import { api } from '../services/api';
import { DrishtiChatView, DrishtiMessageUI } from '../components/DrishtiChatView';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { PageHeader } from '../components/ui/PageHeader';

export const AskDrishti: React.FC = () => {
  const [conversations, setConversations] = useState<any[]>([]);
  const [selectedConvId, setSelectedConvId] = useState<number | null>(null);
  const [selectedMessages, setSelectedMessages] = useState<DrishtiMessageUI[] | undefined>(
    undefined
  );
  const [resetNonce, setResetNonce] = useState(0);
  const [services, setServices] = useState<any[]>([]);
  const [incidents, setIncidents] = useState<any[]>([]);
  const [contextServiceSlug, setContextServiceSlug] = useState<string>('');
  const [contextIncidentId, setContextIncidentId] = useState<string>('');

  const loadConversations = () => {
    api
      .getDrishtiConversations()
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
    <div className="space-y-5">
      <PageHeader
        title="Ask Drishti"
        description="Read-only operational copilot grounded in project telemetry, deployments, security findings, and docs."
      />

      <div className="min-h-[600px] lg:h-[calc(100vh-13.5rem)] flex flex-col lg:flex-row gap-5">
        {/* Persisted Conversations Sidebar */}
        <Card className="w-full lg:w-72 flex-shrink-0 p-4 flex flex-col gap-3">
          <Button variant="primary" size="md" onClick={handleNewChat} className="w-full">
            <MessageSquarePlus className="w-4 h-4" aria-hidden="true" />
            <span>New conversation</span>
          </Button>

          {/* Context Scoper */}
          <div className="p-3 rounded-card bg-sidebar border border-border space-y-2.5 text-xs">
            <div className="font-medium text-ink-1">Scope Context (Optional)</div>
            <div>
              <label
                htmlFor="drishti-scope-service"
                className="text-ink-2 flex items-center gap-1 mb-1"
              >
                <Server className="w-3.5 h-3.5 text-ink-3" aria-hidden="true" />
                <span>Service</span>
              </label>
              <select
                id="drishti-scope-service"
                value={contextServiceSlug}
                onChange={(e) => setContextServiceSlug(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-card bg-surface border border-border text-xs text-ink-1 focus:outline-none focus:border-accent"
              >
                <option value="">All services</option>
                {services.map((s) => (
                  <option key={s.id} value={s.slug}>
                    {s.slug}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label
                htmlFor="drishti-scope-incident"
                className="text-ink-2 flex items-center gap-1 mb-1"
              >
                <AlertTriangle className="w-3.5 h-3.5 text-ink-3" aria-hidden="true" />
                <span>Incident</span>
              </label>
              <select
                id="drishti-scope-incident"
                value={contextIncidentId}
                onChange={(e) => setContextIncidentId(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-card bg-surface border border-border text-xs text-ink-1 focus:outline-none focus:border-accent"
              >
                <option value="">Any / none</option>
                {incidents.map((inc) => (
                  <option key={inc.id} value={inc.id}>
                    [{inc.severity}] {inc.incident_number}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* History List */}
          <div className="flex-1 overflow-y-auto space-y-1.5 pr-1">
            <div className="text-xs font-medium text-ink-2 flex items-center gap-1.5 mb-1.5">
              <History className="w-3.5 h-3.5 text-ink-3" aria-hidden="true" />
              <span>Saved Sessions ({conversations.length})</span>
            </div>
            {conversations.length === 0 && (
              <div className="text-xs text-ink-3 py-4 text-center">No saved sessions yet.</div>
            )}
            {conversations.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => handleSelectConv(c)}
                className={`w-full text-left p-2.5 rounded-card border text-xs transition-colors duration-150 ${
                  selectedConvId === c.id
                    ? 'bg-accent-tint border-[#C7D7EB] text-ink-1'
                    : 'bg-surface border-border text-ink-2 hover:bg-sidebar hover:text-ink-1'
                }`}
              >
                <div className="font-medium truncate text-ink-1">{c.title}</div>
                <div className="text-xs font-mono text-ink-3 mt-1 flex justify-between tabular-nums">
                  <span>
                    {c.message_count} msgs · {c.mode_last_used}
                  </span>
                  <span>${Number(c.total_cost_usd || 0).toFixed(4)}</span>
                </div>
              </button>
            ))}
          </div>
        </Card>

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
    </div>
  );
};
