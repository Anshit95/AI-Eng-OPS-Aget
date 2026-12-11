import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, FileText, Search, Server, X } from 'lucide-react';
import { api } from '../services/api';
import { Incident, Service } from '../types';
import { Badge } from './ui/Badge';

interface CommandItem {
  id: string;
  category: 'Page' | 'Incident' | 'Service';
  title: string;
  subtitle: string;
  path: string;
}

const STATIC_PAGES: CommandItem[] = [
  { id: 'pg-overview', category: 'Page', title: 'Overview', subtitle: 'Urgent incidents & service health', path: '/' },
  { id: 'pg-services', category: 'Page', title: 'Services', subtitle: 'Microservice catalog & telemetry', path: '/services' },
  { id: 'pg-incidents', category: 'Page', title: 'Incidents', subtitle: 'Active & historical incident queue', path: '/incidents' },
  { id: 'pg-investigation', category: 'Page', title: 'AI Investigation', subtitle: 'Multi-agent root-cause workspace', path: '/investigation' },
  { id: 'pg-drishti', category: 'Page', title: 'Ask Drishti', subtitle: 'Conversational incident copilot', path: '/drishti' },
  { id: 'pg-kb', category: 'Page', title: 'Knowledge Base', subtitle: 'Runbooks & postmortem search', path: '/knowledge' },
  { id: 'pg-reports', category: 'Page', title: 'Reports', subtitle: 'Postmortems & value metrics', path: '/reports' },
  { id: 'pg-approvals', category: 'Page', title: 'Approval Queue', subtitle: 'Pending remediations & audit log', path: '/approvals' },
  { id: 'pg-deployments', category: 'Page', title: 'Deployment Risk', subtitle: 'ML release scoring & rollbacks', path: '/deployments' },
  { id: 'pg-security', category: 'Page', title: 'Security Intelligence', subtitle: 'CVEs & IAM anomaly hunting', path: '/security' },
  { id: 'pg-activity', category: 'Page', title: 'Agent Activity', subtitle: 'Traces, latency & cost telemetry', path: '/agent-activity' },
  { id: 'pg-models', category: 'Page', title: 'Model Evaluation', subtitle: 'ML benchmarks & eval suites', path: '/models' },
  { id: 'pg-settings', category: 'Page', title: 'User Management', subtitle: 'Workspace roles & directory', path: '/settings' },
];

export const CommandPalette: React.FC<{ open: boolean; onClose: () => void }> = ({
  open,
  onClose,
}) => {
  const navigate = useNavigate();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [query, setQuery] = useState('');
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActiveIndex(0);
    setTimeout(() => inputRef.current?.focus(), 20);
    Promise.all([
      api.getIncidents().catch(() => [] as Incident[]),
      api.getServices().catch(() => [] as Service[]),
    ]).then(([incData, svcData]) => {
      setIncidents(incData);
      setServices(svcData);
    });
  }, [open]);

  const items = useMemo(() => {
    const all: CommandItem[] = [
      ...STATIC_PAGES,
      ...incidents.map((inc) => ({
        id: `inc-${inc.id}`,
        category: 'Incident' as const,
        title: `${inc.incident_number}: ${inc.title}`,
        subtitle: `${inc.severity} · ${inc.status} · ${inc.service_slug || ''}`,
        path: `/incidents/${inc.id}`,
      })),
      ...services.map((svc) => ({
        id: `svc-${svc.id}`,
        category: 'Service' as const,
        title: svc.name,
        subtitle: `${svc.tier} · ${svc.status} · ${svc.active_version}`,
        path: `/services`,
      })),
    ];
    const q = query.trim().toLowerCase();
    if (!q) return all.slice(0, 12);
    return all
      .filter(
        (item) =>
          item.title.toLowerCase().includes(q) ||
          item.subtitle.toLowerCase().includes(q) ||
          item.category.toLowerCase().includes(q)
      )
      .slice(0, 14);
  }, [query, incidents, services]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  if (!open) return null;

  const handleSelect = (item: CommandItem) => {
    onClose();
    navigate(item.path);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (items.length ? (prev + 1) % items.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (items.length ? (prev - 1 + items.length) % items.length : 0));
    } else if (e.key === 'Enter' && items[activeIndex]) {
      e.preventDefault();
      handleSelect(items[activeIndex]);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Quick search"
      className="fixed inset-0 z-50 bg-black/40 flex items-start justify-center pt-20 px-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl bg-surface border border-border rounded-card shadow-popover overflow-hidden"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        <div className="flex items-center gap-2.5 px-4 py-3 border-b border-border">
          <Search className="w-4 h-4 text-ink-3 flex-shrink-0" aria-hidden="true" />
          <label htmlFor="cmd-palette-input" className="sr-only">
            Search pages, incidents, and services
          </label>
          <input
            id="cmd-palette-input"
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search pages, incidents, or services..."
            className="flex-1 bg-transparent text-sm text-ink-1 placeholder-ink-3 focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close search"
            className="p-1 rounded hover:bg-subtle text-ink-3 hover:text-ink-1"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <ul role="listbox" className="max-h-80 overflow-y-auto divide-y divide-border">
          {items.length === 0 ? (
            <li className="px-4 py-8 text-center text-xs text-ink-2">
              No matching pages, incidents, or services.
            </li>
          ) : (
            items.map((item, idx) => {
              const Icon =
                item.category === 'Incident'
                  ? AlertTriangle
                  : item.category === 'Service'
                  ? Server
                  : FileText;
              const active = idx === activeIndex;
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={active}
                    onClick={() => handleSelect(item)}
                    className={`w-full px-4 py-2.5 text-left flex items-center justify-between gap-3 transition-colors ${
                      active ? 'bg-accent-tint' : 'hover:bg-sidebar'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Icon className="w-4 h-4 text-ink-3 flex-shrink-0" aria-hidden="true" />
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-ink-1 truncate">{item.title}</div>
                        <div className="text-xs text-ink-3 truncate">{item.subtitle}</div>
                      </div>
                    </div>
                    <Badge variant={item.category === 'Incident' ? 'warning' : 'neutral'}>
                      {item.category}
                    </Badge>
                  </button>
                </li>
              );
            })
          )}
        </ul>

        <div className="px-4 py-2 bg-sidebar border-t border-border flex items-center justify-between text-xs text-ink-3">
          <span>Use ↑↓ to navigate, Enter to open</span>
          <span className="font-mono">Esc to close</span>
        </div>
      </div>
    </div>
  );
};
