import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { Layout } from './components/Layout';
import { PlanGate, PlanProvider } from './components/PlanContext';
import { ThemeProvider } from './components/ThemeContext';
import { getAuthToken } from './services/api';

// Pages
import { Login } from './pages/Login';
import { Landing } from './pages/Landing';
import { Integrations } from './pages/Integrations';
import { Pricing } from './pages/Pricing';
import { PlanUsage } from './pages/PlanUsage';
import { Overview } from './pages/Overview';
import { Services } from './pages/Services';
import { Incidents } from './pages/Incidents';
import { IncidentDetail } from './pages/IncidentDetail';
import { InvestigationWorkspace } from './pages/InvestigationWorkspace';
import { SecurityIntelligence } from './pages/SecurityIntelligence';
import { DeploymentRisk } from './pages/DeploymentRisk';
import { AgentActivity } from './pages/AgentActivity';
import { ApprovalQueue } from './pages/ApprovalQueue';
import { Reports } from './pages/Reports';
import { ModelEvaluation } from './pages/ModelEvaluation';
import { KnowledgeBase } from './pages/KnowledgeBase';
import { UserManagement } from './pages/UserManagement';
import { AskDrishti } from './pages/AskDrishti';

interface ProtectedRouteProps {
  children: React.ReactNode;
}

const ProtectedRoute: React.FC<ProtectedRouteProps> = ({ children }) => {
  const token = getAuthToken();
  if (!token) {
    return <Navigate to="/login" replace />;
  }
  return <Layout>{children}</Layout>;
};

export const App: React.FC = () => {
  return (
    <ThemeProvider>
      <PlanProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route path="/welcome" element={<Landing />} />
            <Route
              path="/pricing"
              element={
                getAuthToken() ? (
                  <ProtectedRoute><Pricing /></ProtectedRoute>
                ) : (
                  <main className="min-h-screen bg-canvas p-6 sm:p-10"><Pricing /></main>
                )
              }
            />

            <Route
              path="/"
              element={
                getAuthToken() ? (
                  <ProtectedRoute><Overview /></ProtectedRoute>
                ) : (
                  <Landing />
                )
              }
            />
            <Route path="/integrations" element={<ProtectedRoute><Integrations /></ProtectedRoute>} />
            <Route path="/services" element={<ProtectedRoute><Services /></ProtectedRoute>} />
            <Route path="/incidents" element={<ProtectedRoute><Incidents /></ProtectedRoute>} />
            <Route path="/incidents/:id" element={<ProtectedRoute><IncidentDetail /></ProtectedRoute>} />
            <Route path="/investigation" element={<ProtectedRoute><InvestigationWorkspace /></ProtectedRoute>} />
            <Route path="/drishti" element={<ProtectedRoute><AskDrishti /></ProtectedRoute>} />
            <Route path="/security" element={<ProtectedRoute><PlanGate feature="security_intelligence"><SecurityIntelligence /></PlanGate></ProtectedRoute>} />
            <Route path="/deployments" element={<ProtectedRoute><PlanGate feature="deployment_risk"><DeploymentRisk /></PlanGate></ProtectedRoute>} />
            <Route path="/agent-activity" element={<ProtectedRoute><AgentActivity /></ProtectedRoute>} />
            <Route path="/approvals" element={<ProtectedRoute><PlanGate feature="approval_queue"><ApprovalQueue /></PlanGate></ProtectedRoute>} />
            <Route path="/reports" element={<ProtectedRoute><PlanGate feature="reports"><Reports /></PlanGate></ProtectedRoute>} />
            <Route path="/models" element={<ProtectedRoute><PlanGate feature="model_evaluation"><ModelEvaluation /></PlanGate></ProtectedRoute>} />
            <Route path="/knowledge" element={<ProtectedRoute><KnowledgeBase /></ProtectedRoute>} />
            <Route path="/plan" element={<ProtectedRoute><PlanUsage /></ProtectedRoute>} />
            <Route path="/settings" element={<ProtectedRoute><UserManagement /></ProtectedRoute>} />

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </PlanProvider>
    </ThemeProvider>
  );
};

export default App;
