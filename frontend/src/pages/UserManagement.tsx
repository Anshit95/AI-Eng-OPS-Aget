import React from 'react';
import { Database } from 'lucide-react';
import { getCurrentUser } from '../services/api';
import { Badge, BadgeVariant } from '../components/ui/Badge';
import { Card } from '../components/ui/Card';
import { DataTable, DataTableColumn } from '../components/ui/DataTable';
import { PageHeader } from '../components/ui/PageHeader';

interface DirectoryUser {
  email: string;
  name: string;
  role: string;
  team: string;
  permissions: string;
}

export const UserManagement: React.FC = () => {
  const currentUser = getCurrentUser();

  const usersList: DirectoryUser[] = [
    {
      email: 'admin@nexatech.internal',
      name: 'Admin User',
      role: 'Administrator',
      team: 'Core Platform',
      permissions: 'Full operational approvals, user admin, emergency freeze',
    },
    {
      email: 'lead.engineer@nexatech.internal',
      name: 'Alex Vance',
      role: 'Engineer',
      team: 'Payments & Billing',
      permissions: 'Investigate incidents, propose rollbacks and service restarts',
    },
    {
      email: 'sec.analyst@nexatech.internal',
      name: 'Jordan Reed',
      role: 'Security Analyst',
      team: 'Identity & Security',
      permissions: 'Triage CVEs, rotate credentials, IAM forensics',
    },
    {
      email: 'ops.viewer@nexatech.internal',
      name: 'Taylor Morgan',
      role: 'Viewer',
      team: 'Order & Fulfillment',
      permissions: 'Read-only access to operational dashboards and telemetry',
    },
    {
      email: 'svc-deploy-worker@nexatech.internal',
      name: 'CI Service Account',
      role: 'Engineer',
      team: 'Core Platform',
      permissions: 'Automated CI/CD deployment pipeline execution',
    },
  ];

  const roleVariant = (role: string): BadgeVariant =>
    role === 'Administrator'
      ? 'accent'
      : role === 'Security Analyst'
      ? 'warning'
      : role === 'Engineer'
      ? 'ok'
      : 'neutral';

  const columns: DataTableColumn<DirectoryUser>[] = [
    {
      key: 'name',
      header: 'Name',
      render: (u) => <span className="font-medium text-ink-1">{u.name}</span>,
    },
    {
      key: 'email',
      header: 'Email',
      render: (u) => <span className="font-mono text-ink-2">{u.email}</span>,
    },
    {
      key: 'role',
      header: 'Role',
      render: (u) => <Badge variant={roleVariant(u.role)}>{u.role}</Badge>,
    },
    {
      key: 'team',
      header: 'Team',
      render: (u) => <span className="text-ink-2">{u.team}</span>,
    },
    {
      key: 'permissions',
      header: 'Permissions Scope',
      render: (u) => <span className="text-ink-2">{u.permissions}</span>,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Access Control & Settings"
        description="Role-Based Access Control (RBAC) directory and NexaTech simulator configuration."
      />

      <Card className="p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="text-xs text-ink-2">Authenticated Identity</div>
          <div className="text-base font-semibold text-ink-1 mt-1">
            {currentUser?.full_name} (<span className="font-mono">{currentUser?.email}</span>)
          </div>
          <div className="text-xs text-accent mt-0.5 font-medium">
            Assigned Role: {currentUser?.role}
          </div>
        </div>
        <Badge variant="ok">Active HttpOnly Session</Badge>
      </Card>

      <section aria-label="Enterprise user directory" className="space-y-3">
        <h2 className="text-base font-semibold text-ink-1">User Directory &amp; Roles</h2>
        <DataTable columns={columns} rows={usersList} rowKey={(u) => u.email} />
      </section>

      <Card className="p-6 space-y-3">
        <h2 className="text-base font-semibold text-ink-1 flex items-center gap-2">
          <Database className="w-4 h-4 text-ink-3" aria-hidden="true" />
          <span>NexaTech Simulator Controls</span>
        </h2>
        <p className="text-xs text-ink-2 leading-relaxed">
          The NexaTech Enterprise Simulator produces reproducible telemetry, deployments, logs, CVE
          findings, and IAM events. To reset or re-seed in development:
        </p>
        <div className="p-3 rounded-card bg-sidebar border border-border text-xs font-mono text-ink-1">
          python -m backend.app.simulator.seed --reset --seed 42
        </div>
      </Card>
    </div>
  );
};
