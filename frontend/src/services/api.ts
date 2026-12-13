const API_BASE = '/api/v1';

// JWT stays strictly in HttpOnly cookies; localStorage holds non-sensitive UI display profile only.
export function getAuthToken(): string | null {
  return localStorage.getItem('ops_user');
}

export function setAuthToken(_token: string | null, user: any) {
  localStorage.removeItem('ops_token');
  localStorage.setItem('ops_user', JSON.stringify({
    email: user.email,
    full_name: user.full_name,
    role: user.role,
  }));
}

export function getCurrentUser() {
  const user = localStorage.getItem('ops_user');
  return user ? JSON.parse(user) : null;
}

export function clearAuth() {
  localStorage.removeItem('ops_token');
  localStorage.removeItem('ops_user');
}

function getCookieValue(name: string): string {
  const match = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : '';
}

async function request<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const method = (options.method || 'GET').toUpperCase();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> || {})
  };

  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
    const csrf = getCookieValue('ops_csrf_token');
    if (csrf) {
      headers['X-CSRF-Token'] = csrf;
    }
  }

  const response = await fetch(`${API_BASE}${endpoint}`, {
    ...options,
    credentials: 'include',
    headers
  });

  if (response.status === 401) {
    // Session expired or unauthenticated
    if (!endpoint.includes('/auth/login')) {
      clearAuth();
      window.location.href = '/login';
    }
  }

  if (!response.ok) {
    const errorBody = await response.json().catch(() => ({ detail: response.statusText }));
    throw new Error(errorBody.detail || `Request failed with status ${response.status}`);
  }

  return response.json();
}

export const api = {
  // Auth
  getDemoConfig: () => request<any>('/auth/demo-config'),
  getUsers: () => request<any[]>('/auth/users'),
  login: (email: string, password: string) =>
    request<any>('/auth/login/json', {
      method: 'POST',
      body: JSON.stringify({ email, password })
    }),
  logout: () =>
    request<any>('/auth/logout', { method: 'POST' }),
  getMe: () => request<any>('/auth/me'),

  // Dashboard & Overview
  getDashboardOverview: () => request<any>('/dashboard/overview'),
  getValueReport: () => request<any>('/dashboard/value-report'),
  getHealth: () => request<any>('/health/health'),
  getIntegrations: () => request<any>('/health/integrations'),

  // Services
  getServices: (tier?: string, status?: string) => {
    const params = new URLSearchParams();
    if (tier) params.append('tier', tier);
    if (status) params.append('status', status);
    return request<any[]>(`/services/?${params.toString()}`);
  },
  getServiceDetails: (slug: string) => request<any>(`/services/${slug}`),

  // Incidents
  getIncidents: (statusFilter?: string, severityFilter?: string) => {
    const params = new URLSearchParams();
    if (statusFilter) params.append('status_filter', statusFilter);
    if (severityFilter) params.append('severity_filter', severityFilter);
    return request<any[]>(`/incidents/?${params.toString()}`);
  },
  getIncident: (id: number) => request<any>(`/incidents/${id}`),
  createIncident: (data: { title: string; service_id: number; severity: string; description?: string }) =>
    request<any>('/incidents/', {
      method: 'POST',
      body: JSON.stringify(data)
    }),

  // Agent & Investigations
  getInvestigations: () => request<any[]>('/investigations/'),
  getInvestigation: (id: number) => request<any>(`/investigations/${id}`),
  runInvestigation: (incidentId: number) =>
    request<any>('/agent/investigate', {
      method: 'POST',
      body: JSON.stringify({ incident_id: incidentId })
    }),
  getAgentStatus: () => request<any>('/agent/status'),
  getAgentHealth: () => request<any>('/agent/health'),
  getAgentMemory: () => request<any>('/agent/memory'),
  askOpsAssistant: (question: string, service_slug?: string) =>
    request<any>('/agent/assistant', {
      method: 'POST',
      body: JSON.stringify({ question, service_slug })
    }),
  generatePostmortem: (incidentId: number) =>
    request<any>(`/agent/postmortem/${incidentId}`, { method: 'POST' }),
  editPostmortem: (postmortemId: number, markdown_content: string, notes?: string) =>
    request<any>(`/agent/postmortems/${postmortemId}/edit`, {
      method: 'POST',
      body: JSON.stringify({ markdown_content, notes })
    }),
  submitFeedback: (payload: { investigation_id?: number; action_id?: number; is_correct_root_cause?: boolean; corrected_root_cause?: string; notes?: string }) =>
    request<any>('/agent/feedback', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  dedupeAlerts: (alerts: any[]) =>
    request<any>('/agent/alerts/dedupe', {
      method: 'POST',
      body: JSON.stringify({ alerts })
    }),

  // Actions & Approvals
  getActions: (statusFilter?: string) => {
    const params = new URLSearchParams();
    if (statusFilter) params.append('status_filter', statusFilter);
    return request<any[]>(`/actions/?${params.toString()}`);
  },
  dryRunAction: (actionId: number) =>
    request<any>(`/actions/${actionId}/dry-run`, { method: 'POST' }),
  proposeAction: (data: { action_type: string; target_resource: string; parameters: any; incident_id?: number; investigation_id?: number }) =>
    request<any>('/actions/', {
      method: 'POST',
      body: JSON.stringify(data)
    }),
  approveAction: (actionId: number, approved: boolean, reason?: string) =>
    request<any>(`/actions/${actionId}/approve`, {
      method: 'POST',
      body: JSON.stringify({ approved, rejection_reason: reason })
    }),
  executeAction: (actionId: number) =>
    request<any>(`/actions/${actionId}/execute`, {
      method: 'POST'
    }),

  // Observability & Telemetry
  getMetrics: (slug: string, limit: number = 30) =>
    request<any[]>(`/observability/metrics?service_slug=${slug}&limit=${limit}`),
  getLogs: (slug?: string, level?: string, search?: string) => {
    const params = new URLSearchParams();
    if (slug) params.append('service_slug', slug);
    if (level) params.append('level', level);
    if (search) params.append('search', search);
    return request<any[]>(`/observability/logs?${params.toString()}`);
  },

  // Deployments
  getDeployments: (slug?: string) => {
    const params = new URLSearchParams();
    if (slug) params.append('service_slug', slug);
    return request<any[]>(`/deployments/?${params.toString()}`);
  },
  getPullRequests: (slug?: string) => {
    const params = new URLSearchParams();
    if (slug) params.append('service_slug', slug);
    return request<any[]>(`/deployments/pull-requests?${params.toString()}`);
  },

  // Security Intelligence
  getSecurityFindings: (severity?: string, status?: string) => {
    const params = new URLSearchParams();
    if (severity) params.append('severity', severity);
    if (status) params.append('status', status);
    return request<any[]>(`/security/findings?${params.toString()}`);
  },
  getIAMEvents: (suspiciousOnly: boolean = false) =>
    request<any[]>(`/security/iam-events?suspicious_only=${suspiciousOnly}`),

  // ML Models
  getMLInfo: () => request<any>('/ml/info'),
  detectAnomaly: (data: any) =>
    request<any>('/ml/anomaly/detect', {
      method: 'POST',
      body: JSON.stringify(data)
    }),
  predictSeverity: (data: any) =>
    request<any>('/ml/severity/predict', {
      method: 'POST',
      body: JSON.stringify(data)
    }),
  predictDeploymentRisk: (data: any) =>
    request<any>('/ml/deployment-risk/predict', {
      method: 'POST',
      body: JSON.stringify(data)
    }),

  // Knowledge & RAG
  getDocuments: (category?: string) => {
    const params = new URLSearchParams();
    if (category) params.append('category', category);
    return request<any[]>(`/knowledge/documents?${params.toString()}`);
  },
  searchKnowledge: (query: string, limit: number = 4) =>
    request<any>('/knowledge/search', {
      method: 'POST',
      body: JSON.stringify({ query, limit })
    }),

  // Evaluation
  getEvaluationRuns: () => request<any[]>('/evaluation/runs'),
  runEvaluationSuite: () =>
    request<any>('/evaluation/run-suite', {
      method: 'POST'
    }),

  // Security Analyst Dedicated Operations
  getThreatGraph: () => request<any>('/security/threat-graph'),
  quarantineWorkload: (service_slug: string, reason: string, isolate_network: boolean = true) =>
    request<any>('/security/quarantine-workload', {
      method: 'POST',
      body: JSON.stringify({ service_slug, reason, isolate_network })
    }),
  revokeIdentity: (principal: string, reason: string, terminate_active_sessions: boolean = true) =>
    request<any>('/security/revoke-identity', {
      method: 'POST',
      body: JSON.stringify({ principal, reason, terminate_active_sessions })
    }),
  triageCVE: (cve_id: string, status: string, analyst_notes: string, is_exploitable?: boolean) =>
    request<any>('/security/cve-triage', {
      method: 'POST',
      body: JSON.stringify({ cve_id, status, analyst_notes, is_exploitable })
    }),

  // Administrator Governance & Killswitches
  toggleEmergencyFreeze: (freeze: boolean, reason?: string) =>
    request<any>(`/actions/emergency-freeze?freeze=${freeze}&reason=${encodeURIComponent(reason || '')}`, {
      method: 'POST'
    }),
  getFreezeStatus: () => request<any>('/actions/freeze-status'),
  getAuditStream: (limit: number = 50) => request<any>(`/actions/audit-stream?limit=${limit}`),

  // Engineer & SRE Operations
  getCanaryTelemetry: (serviceSlug: string = 'order-processing') =>
    request<any>(`/deployments/canary-telemetry?service_slug=${serviceSlug}`),
  proposeRollback: (service_slug: string, target_version: string, reason: string) =>
    request<any>('/deployments/propose-rollback', {
      method: 'POST',
      body: JSON.stringify({ service_slug, target_version, reason })
    }),

  // Workspace Plans & Usage
  getPricing: () => request<any>('/plan/pricing'),
  getCurrentPlan: () => request<any>('/plan/current'),
  switchPlan: (plan: string) =>
    request<any>('/plan/switch', {
      method: 'POST',
      body: JSON.stringify({ plan }),
    }),
  resetDemoData: () =>
    request<any>('/plan/reset-demo', {
      method: 'POST',
    }),

  // Drishti AI Incident Copilot
  getDrishtiStatus: () => request<any>('/assistant/status'),
  getDrishtiConversations: () => request<any[]>('/assistant/conversations'),
  sendDrishtiFeedback: (message_id: number, rating: 1 | -1, notes?: string) =>
    request<any>('/assistant/feedback', {
      method: 'POST',
      body: JSON.stringify({ message_id, rating, notes })
    }),
  streamDrishtiChat: async (
    payload: {
      question: string;
      conversation_id?: number | null;
      context_service_slug?: string | null;
      context_incident_id?: number | null;
    },
    handlers: {
      onMeta?: (meta: any) => void;
      onTool?: (tool: any) => void;
      onToken?: (text: string) => void;
      onVerified?: (finalPayload: any) => void;
      onError?: (err: string) => void;
    },
    signal?: AbortSignal
  ) => {
    const csrf = getCookieValue('ops_csrf_token');
    const res = await fetch(`${API_BASE}/assistant/chat`, {
      method: 'POST',
      credentials: 'include',
      signal,
      headers: {
        'Content-Type': 'application/json',
        ...(csrf ? { 'X-CSRF-Token': csrf } : {}),
      },
      body: JSON.stringify({ ...payload, stream: true }),
    });

    if (res.status === 401) {
      clearAuth();
      window.location.href = '/login';
      return;
    }
    if (!res.ok || !res.body) {
      const errBody = await res.json().catch(() => ({ detail: res.statusText }));
      throw new Error(errBody.detail || `Drishti stream failed (${res.status})`);
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const events = buffer.split('\n\n');
      buffer = events.pop() || '';
      for (const rawEvt of events) {
        let evtName = 'message';
        let dataLine = '';
        for (const line of rawEvt.split('\n')) {
          if (line.startsWith('event:')) evtName = line.slice(6).trim();
          if (line.startsWith('data:')) dataLine += line.slice(5).trim();
        }
        if (!dataLine) continue;
        try {
          const parsed = JSON.parse(dataLine);
          if (evtName === 'meta') handlers.onMeta?.(parsed);
          else if (evtName === 'tool') handlers.onTool?.(parsed);
          else if (evtName === 'token') handlers.onToken?.(parsed.text || '');
          else if (evtName === 'verified') handlers.onVerified?.(parsed);
        } catch {
          // ignore malformed SSE chunk
        }
      }
    }
  },
};
