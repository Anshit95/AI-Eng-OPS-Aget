import json
from pathlib import Path
from typing import List, Tuple
from sqlalchemy.orm import Session

from backend.app.models.knowledge import Document, DocumentChunk, DocumentCategory

PROJECT_GUIDE_DOCS: List[Tuple[str, DocumentCategory, str]] = [
    (
        "Project Guide: Using the Application & Navigation Pages",
        DocumentCategory.ARCHITECTURE,
        """# How to Use This App: Navigation Pages & Features
Start on **Overview** for active P0/P1 incidents and telemetry, browse **Services** for microservice health and dependencies, triage alerts on **Incidents** and **AI Investigation**, ask **Drishti** via the floating widget or Ask Drishti page, inspect CVEs/IAM on **Security Intelligence**, check **Deployment Risk**, approve changes in **Approval Queue**, and export postmortems on **Reports**.

## Overview Page
The Overview page shows system-wide telemetry cards, live event streams, active P0/P1 incidents, and role-specific operational highlights for Viewer, Engineer, Security Analyst, and Administrator personas.

## Services & Dependency Topology
The Services page displays all microservices (payments-service, auth-service, order-processing, notification-service, catalog-service), their current active version, health status, and upstream/downstream dependencies.

## Incidents & AI Investigation Workspace
The Incidents and AI Investigation pages let Engineers, Security Analysts, and Administrators inspect timeline alerts and run multi-agent root-cause analysis (Triage, Investigator, Security, Planner, Critic) with evidence_id citations and abstention checks.

## Security Intelligence Page
The Security Intelligence page displays open CVEs with CVSS scores and exploitability flags, suspicious IAM privilege-escalation events outside corporate subnets, workload quarantine controls, and identity revocation actions.

## Deployment Risk & Canary Telemetry Page
The Deployment Risk page evaluates pull requests before merge using the Gradient Boosting risk estimator, displays canary latency/memory trends, and enables engineers to propose rollbacks.

## Agent Activity & Memory Page
The Agent Activity page shows Drishti & orchestrator runtime mode (LIVE_GENAI vs LIMITED_MODE / DETERMINISTIC_FALLBACK), latency, token cost, unsupported-claim rates, OpenTelemetry-style spans, and IncidentMemory episodes.

## Reports & Postmortems Page
The Reports page generates evidence-verified Markdown postmortems where every statement cites evidence_ids, supports engineer editing as feedback, and exports Markdown or PDF.""",
    ),
    (
        "Project Guide: Controlled Remediation & Rollback Approval Workflow",
        DocumentCategory.POLICY,
        """# Controlled Remediation & Rollback Approval Workflow
## How Rollback Approval Works
1. Neither Drishti nor the Investigation Agent can execute production changes directly.
2. An Engineer, Security Analyst, or Administrator proposes a remediation action (ROLLBACK, ROTATE_CREDENTIALS, or APPLY_HOTFIX) with status PENDING_APPROVAL.
3. On the Approval Queue page (/approvals), reviewers can run a Dry-Run Preview to inspect downstream blast radius and reversibility before deciding.
4. Only an Administrator can Approve or Reject a pending action (enforced via RBAC on POST /api/v1/actions/{id}/approve). Viewer accounts are strictly read-only.
5. Once APPROVED, an Engineer or Administrator clicks Execute & Verify Outcome (POST /api/v1/actions/{id}/execute). The adapter switches state and reads fresh telemetry through AgentTools to verify recovery independently (or marks FAILED_VERIFICATION / VERIFICATION_TIMEOUT).
6. Every proposal, approval, rejection, and execution is recorded in the immutable SHA-256 hash-chained Audit Log, and Administrators can halt mutations via the Global Emergency Freeze Killswitch.""",
    ),
    (
        "API Reference & Drishti Copilot Architecture",
        DocumentCategory.ARCHITECTURE,
        """# Drishti Copilot & API Reference
## What Drishti Is (and Is Not)
Drishti ("sees the incident, proves the cause") is a conversational ops copilot built on Google Gemini (google-genai) and grounded in NexaTech's telemetry, logs, deployments, CVEs, IAM events, and runbooks via typed read-only tools. Drishti is NOT a custom-trained model. When GEMINI_API_KEY is unset, Drishti runs in Limited mode using deterministic tool lookups + hybrid BM25/vector RAG with zero token cost.

## Key API Endpoints
- POST /api/v1/assistant/chat: Streaming SSE conversational endpoint with tool execution traces and deterministic verification.
- GET /api/v1/assistant/conversations: Lists persisted Drishti conversations per user.
- GET /api/v1/assistant/status: Reports true mode (LIVE_GENAI vs LIMITED_MODE), routed models, and accumulated tokens/cost.
- POST /api/v1/assistant/feedback: Records thumbs up/down feedback on answers.
- /api/v1/investigations, /api/v1/actions, /api/v1/security, /api/v1/observability, /api/v1/knowledge: Core platform REST endpoints.""",
    ),
]


def ensure_project_docs_indexed(db: Session) -> int:
    """
    Idempotently seed project-help docs (including README sections when present)
    into Document / DocumentChunk so Drishti answers app-usage questions with citations.
    """
    added = 0
    docs_to_check = list(PROJECT_GUIDE_DOCS)

    readme_path = Path(__file__).resolve().parents[3] / "README.md"
    if readme_path.is_file():
        try:
            raw_readme = readme_path.read_text(encoding="utf-8")
            # Strip badge image markdown lines so retrieval surfaces informative sections cleanly
            cleaned_lines = [ln for ln in raw_readme.splitlines() if not ln.strip().startswith("[![") and not ln.strip().startswith("<img ")]
            readme_text = "\n".join(cleaned_lines)[:6000]
            docs_to_check.append((
                "Repository README Overview & Quickstart",
                DocumentCategory.ARCHITECTURE,
                readme_text,
            ))
        except Exception:
            pass

    for title, category, content in docs_to_check:
        existing = db.query(Document).filter(Document.title == title).first()
        if existing:
            continue
        doc = Document(
            title=title,
            category=category,
            service_id=None,
            content=content.strip(),
            metadata_json=json.dumps({"source": "project_docs", "scope": "help"}),
        )
        db.add(doc)
        db.flush()

        sections = [p.strip() for p in content.strip().split("\n\n") if p.strip()]
        for idx, sec in enumerate(sections):
            db.add(DocumentChunk(
                document_id=doc.id,
                chunk_index=idx,
                content=sec,
                embedding_json=None,
            ))
        added += 1

    if added > 0:
        db.commit()
    return added
