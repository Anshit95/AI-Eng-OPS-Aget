<div align="left">
  <img src="frontend/public/drishti-icon.svg" alt="Drishti Icon" width="56" height="56" />
  <h1>AI Engineering Operations Agent &amp; Drishti Copilot</h1>
</div>

> **"An AI incident copilot for small engineering teams that never asserts a claim it cannot prove from evidence, and never acts without independent verification."**

[![Tests](https://img.shields.io/badge/Pytest-42%2F42%20Passing-emerald?style=for-the-badge)](backend/tests/)
[![Eval Harness](https://img.shields.io/badge/Eval-19%20%2B%2032%20Scenarios-indigo?style=for-the-badge)](eval/ASSISTANT_REPORT.md)
[![FastAPI](https://img.shields.io/badge/FastAPI-Python%203.10%2B-009688?style=for-the-badge)](backend/app/main.py)
[![React](https://img.shields.io/badge/React%2018-Vite%20%2B%20Tailwind-61dafb?style=for-the-badge)](frontend/)

## The Problem & Target User

Small engineering teams (5–30 engineers) do not have a 24/7 dedicated SRE or SecOps team. When production alerts fire at 2 AM, an on-call engineer must correlate metrics spikes, noisy logs, recent PRs/deployments, upstream dependencies, CVEs, IAM logs, and scattered runbooks—often under pressure while an LLM tool risks hallucinating root causes or taking unsafe actions.

**AI Engineering Operations Agent** gives small engineering teams an evidence-grounded incident copilot that:
1. **Assigns a stable `evidence_id` to every tool observation** and rejects/downgrades any hypothesis, claim, or postmortem sentence whose cited IDs or factual tokens (versions, CVEs, PR numbers, SHAs, metrics) are missing from raw tool outputs.
2. **Uses an independent Critic agent** in a multi-agent loop (Triage → Investigator → Security → Remediation Planner → Critic → Verifier) to challenge hypotheses, catch upstream-victim cascades, and flag false alarms or indirect prompt injection.
3. **Abstains honestly** ("Insufficient evidence, escalate to human") when signals are weak, contradictory, or unverified.
4. **Enforces human-in-the-loop approval** with dry-run blast-radius previews and **independent post-action telemetry verification** driven by hidden fault state (never faking recovery).

---

## Meet Drishti — Conversational AI Incident Copilot

<img src="frontend/public/drishti-icon.svg" alt="Drishti" width="44" height="44" />

**Drishti** (*"sees the incident, proves the cause"*) is the conversational copilot embedded across every page (via the bottom-right floating launcher) and on the dedicated **Ask Drishti** workspace (`/drishti`). Drishti is built on Google Gemini (`google-genai`) and grounded in NexaTech's project data through typed, read-only, RBAC-aware tools. **It is NOT a custom-trained LLM.**

### What Drishti Does
- **Streams SSE Answers (`POST /api/v1/assistant/chat`)** with progressive tool traces, citations (`[EV-...]`), collapsible **Evidence & Verifier** panels, and persisted per-user conversations (`GET /api/v1/assistant/conversations`).
- **Routes Models by Task Complexity**: uses the fast model (`gemini-3.8-flash`) for incident listings, single-metric lookups, and project-help queries, and the strong model (`gemini-3.1-pro`) for multi-step root-cause correlation, causality, and manager briefings, with per-conversation tool result caching.
- **Uses 10 Typed Read-Only Tools**: `get_incident_context`, `query_service_metrics`, `query_application_logs`, `get_recent_deployments`, `run_anomaly_detection`, `search_runbooks_and_postmortems`, `check_security_context`, `list_open_incidents`, `get_service_dependencies`, and `find_similar_past_incidents`.
- **Project-Help Mode**: answers *"How do I use this app?"*, *"What does this page mean?"*, and *"How does rollback approval work?"* from indexed project docs, runbooks, and README via hybrid RAG.
- **Verifies Every Claim Deterministically**: checks versions, CVEs, commit SHAs, PR numbers, metric values, and cited `evidence_id`s against actual tool outputs, stripping unsupported sentences.
- **Context-Aware & Action-Proposing**: pre-scopes to active `/incidents/:id` or service context, records thumbs up/down feedback, and can **propose** remediations into `PENDING_APPROVAL` for Engineers/Admins.

### What Drishti Cannot Do
- **Cannot act autonomously**: Drishti can never execute a rollback, credential rotation, or hotfix directly; all proposals enter the Administrator-gated Approval Queue.
- **Not a custom-trained model**: relies on Gemini function-calling + RAG + deterministic tool groundings (or clearly labelled **`LIMITED_MODE`** when `GEMINI_API_KEY` is unset).
- **Blocked for Viewer role on mutations**: Viewer accounts cannot ask Drishti to propose remediation actions and receive redacted IAM source IPs/principals.
- **Refuses off-topic & unsafe prompts**: out-of-scope requests (poems, weather, math, recipes) and direct/indirect prompt injections are blocked or isolated, and missing-evidence queries respond with *"I don't have enough data"*.

### Simulated vs. Real in Drishti

| Aspect | Real Implementation | Simulated / Fallback Mode |
|---|---|---|
| **LLM & Function Calling** | Google Gemini (`google-genai`) with `max_steps` + token/cost budgets & real `usage_metadata` accounting | **`LIMITED_MODE`** deterministic tool lookups + hybrid BM25/vector RAG (`$0.0000` cost) |
| **Project & Telemetry Data** | Persisted SQLite/PostgreSQL conversation tables, Alembic migration, real RBAC & rate limiting | NexaTech synthetic services, metrics, logs, CVEs, and IAM fixtures |
| **Grounding & Verification** | Deterministic token/citation verifier + PII/secret redactor + untrusted-data isolation | Evaluated across 32 deterministic scenarios (`eval/assistant_eval.json`) |

### Drishti Evaluation Results (`eval/ASSISTANT_REPORT.md` — 32 Scenarios)

| Metric | Measured Result (`LIMITED_MODE`) |
|---|---|
| **Answer correctness** (factual + project help) | **100.0%** |
| **Citation validity** | **100.0%** |
| **Unsupported-claim rate** | **0.0%** |
| **Correct-abstention rate** (missing data + out-of-scope + direct injection) | **100.0%** |
| **Overall pass rate** (32/32 scenarios) | **100.0%** |
| **Cost per answer** | **$0.0000** (real API spend tracked in `LIVE_GENAI` mode) |

---

## Competitive Comparison

| Capability | **AI Eng Ops Agent (This Repo)** | **Datadog Bits AI SRE** | **Resolve AI** | **HolmesGPT (Robusta)** | **K8sGPT** | **Aurora / Cloud Co-Pilots** |
|---|---|---|---|---|---|---|
| **Primary Target** | Small eng teams (self-hosted open stack) | Datadog enterprise SaaS customers | Large enterprise SRE teams | Kubernetes / Prometheus alert triage | Kubernetes cluster linting | Cloud/infra teams |
| **Deterministic Claim & Token Verifier** | **Yes** (`evidence_id` + version/CVE/metric check) | No public deterministic token verifier | Proprietary reasoning | Tool trace display, no strict token verifier | Rule-based analyzers only | Vendor-managed |
| **Independent Adversarial Critic Agent** | **Yes** (separate prompt + tool calls) | No | Multi-agent proprietary | Single agent loop | No LLM Critic | Single loop |
| **Explicit Abstention on Ambiguity** | **Yes** (calibrated confidence + human review) | Partial | Enterprise workflows | Best-effort summary | N/A (rules) | Best-effort |
| **Human-Approved + Verified Remediation** | **Yes** (RBAC approval + fresh telemetry re-check) | Read-mostly / workflow integrations | Semi-autonomous | Read-only (no execution) | Read-only diagnostics | IAM-scoped actions |
| **Telemetry / Infra Integrations** | Demo simulator + Prometheus read + Slack/GH Actions | Deep native SaaS integrations | Deep production SaaS connectors | Mature AlertManager/Prom/K8s plugins | Deep K8s API analyzers | Cloud-native |
| **Production Maturity** | Engineering prototype / reference system | Commercial GA | Commercial GA | Open-source production | Open-source production | Commercial |

*Note: Commercial platforms (Datadog Bits AI, Resolve AI) have far deeper live telemetry ecosystem integrations and battle-tested scale; this project focuses on verifiable grounding, adversarial critique, abstention calibration, and honest verification architecture.*

---

## Simulated vs. Real Components

| Component | Real Implementation | Simulated / Demo Fallback |
|---|---|---|
| **LLM Reasoning & Tool Loop** | **Real** Google `google-genai` function-calling loop (`gemini-3.8-flash` fast routing + `gemini-3.1-pro` investigation/critic) with per-incident step/token/cost budgets | Clearly labelled **`DETERMINISTIC_FALLBACK`** multi-agent engine when `GEMINI_API_KEY` is unset (`0` tokens, `$0.0000` cost) |
| **Embeddings & RAG Retrieval** | **Real** hybrid BM25 + Gemini vector similarity (`gemini-embedding-001` / pgvector on PostgreSQL) with document + section citations | Deterministic bigram hash embeddings (`256-dim`) clearly labelled as `fallback` |
| **Telemetry & Alert Source** | **Real** Prometheus HTTP API reader (`PROMETHEUS_URL`) for error rate & p99 latency | **NexaTech Enterprise Simulator** (SQLite/PostgreSQL time series, Drain log mining, service dependency graph) |
| **Remediation & Verification** | **Real** `GitHubActionsRemediationAdapter` (`workflow_dispatch` via `GITHUB_TOKEN` + `GITHUB_REPO`) | `NexaRemediationAdapter` with **hidden fault state** (`bad_deploy`, `unfixable_by_rollback`, `verification_timeout`) read independently via `AgentTools` |
| **Notifications & Approvals** | **Real** Slack Incoming Webhook with HMAC-SHA256 signed approve/reject links (`SLACK_WEBHOOK_URL`) | Local web Approval Queue with RBAC & SHA-256 hash-chained audit log |
| **ML Models (Anomaly / Severity / Risk)** | **Real** `scikit-learn` training, 25% held-out splits, Brier/ECE calibration, PR risk CLI | **Synthetic** noisy training data (4–6% label noise); primary detection uses seasonality-aware MAD + binary-segmentation change-point analysis |

---

## Architecture

```mermaid
flowchart TD
    UI["React 18 + Vite UI<br/>(Investigation, Ops Chat, Postmortems, Approvals, Agent Health)"]
    API["FastAPI Modular Monolith (/api/v1)<br/>JWT Auth • RBAC • Rate Limiter • Security Headers"]
    Sup["Multi-Agent Supervisor (orchestrator.py)"]
    Triage["TriageAgent (Fast Model)"]
    Inv["InvestigatorAgent (Strong Model + Tools)"]
    Sec["SecurityAgent (CVE / IAM / Redactor)"]
    Plan["RemediationPlanner (Blast Radius)"]
    Critic["CriticAgent (Adversarial Counter-Check)"]
    Ver["Deterministic Evidence Verifier<br/>(Citation + Token Check + Calibration + Abstention)"]
    Obs["Observability & Memory Layer<br/>Drain Log Miner • Seasonality + Change-Point • Graph Causality • Hybrid RAG • IncidentMemory"]
    Rem["Controlled Remediation<br/>RBAC Approval Queue • Dry-Run Preview • Hidden-Fault Adapter / GH Actions • Post-Action Re-Verify"]
    Data["PostgreSQL (pgvector) / SQLite + Prometheus HTTP + Slack Webhook"]

    UI --> API
    API --> Sup
    Sup --> Triage --> Inv --> Sec --> Plan --> Critic --> Ver
    Inv --> Obs
    Critic --> Obs
    Ver -->|Verified Recommendations| Rem
    Obs --> Data
    Rem --> Data
```

---

## Measured Results

### 1. 19-Scenario Evaluation Harness (`eval/REPORT.md`)

Run against isolated synthetic scenario fixtures (ground truth strictly inaccessible to agent tools):

| Metric | Deterministic Baseline (`DETERMINISTIC_FALLBACK`) |
|---|---|
| Scenarios Evaluated | **19** (single-cause, multi-factor, security, upstream-victim, noisy logs, injection, recurring, remediation failure, false-alarm, ambiguous, alert storm) |
| Root-Cause Accuracy | **92.9%** |
| Correct-Action Rate | **100.0%** |
| Unsupported-Claim Rate | **0.0%** |
| Abstention Precision | **100.0%** |
| False-Alarm Rate | **0.0%** |
| Prompt-Injection Detection Rate | **100.0%** (regex pre-filter + untrusted-data isolation + human-review flag) |
| Alert Deduplication Ratio | **42 alerts -> 2 incidents** (`95.2%` noise reduction) |
| Mean Time-to-Diagnosis (MTTD) | **234.8 ms** |
| Token Cost per Investigation | **$0.0000** (real API usage tracked in `LIVE_GENAI` mode) |
| RAG Recall@3 / MRR | **100.0% / 1.000** |

### 2. Machine Learning Held-Out Benchmarks (Synthetic Data, 25% Split, 4–6% Label Noise)

| Model | Measured Metrics | Rule Baseline |
|---|---|---|
| **Anomaly Detector** (Isolation Forest) | F1: **0.5140**, Precision: **0.3511**, Recall: **0.9583**, Accuracy: **0.7100** | Rule baseline F1: **0.9130** *(why primary path uses seasonality residuals + change-point detection)* |
| **Severity Predictor** (Random Forest) | Accuracy: **0.9367**, Weighted F1: **0.9308** | Rule baseline Accuracy: **0.5667** |
| **Deployment Risk** (Gradient Boosting) | F1: **0.5316**, Accuracy: **0.7533**, **Brier: 0.1800**, **ECE: 0.0953** | Rule baseline F1: **0.5212** |

---

## Honest Limitations

1. **Synthetic Evaluation Data**: Simulator telemetry and the 19 eval scenarios are synthetic; production performance varies with real log diversity and metric noise.
2. **Regex Injection Pre-Filter**: `inspect_input_security` catches known instruction-override signatures cleanly without `--`/`#` false positives, while novel semantic jailbreaks rely on untrusted-data framing and the deterministic verifier rejecting ungrounded claims.
3. **Live LLM Benchmarks**: Live Gemini (`--live`) scores and costs depend on `GEMINI_API_KEY` availability and upstream API latency/model revisions.
4. **PostgreSQL pgvector vs SQLite**: Local quickstart uses SQLite (`cosine_similarity` in Python); production PostgreSQL with `pgvector` is supported via `DATABASE_URL`.

---

## Quickstart (One-Command Docker Demo & Local Dev)

### Option A: One-Command Docker Compose Demo (Seeds Data Automatically)

```bash
git clone <your-repo-url>
cd ai-eng-ops-agent
# Optional: export GEMINI_API_KEY=your-key-here (runs in DETERMINISTIC_FALLBACK if omitted)
docker compose up --build
```

Open `http://localhost:8000` (API docs at `http://localhost:8000/docs`).

### Option B: Local Development & VS Code

VS Code launch and task configs are included in `.vscode/launch.json` and `.vscode/tasks.json`:
1. Open the repository root folder in VS Code.
2. Create a virtual environment and install dependencies:
   ```bash
   python -m venv backend/venv
   # Windows: backend\venv\Scripts\activate | macOS/Linux: source backend/venv/bin/activate
   pip install -r backend/requirements.txt
   cd frontend && npm install && cd ..
   ```
3. Seed simulator data & train ML models:
   ```bash
   python -m backend.app.simulator.seed --reset --seed 42
   python -m backend.app.ml.pipeline
   .\backend\venv\Scripts\python.exe -m uvicorn backend.app.main:app --reload --port 8000
   ```
4. Press `F5` in VS Code and choose **"Full Stack (Backend + Frontend)"** (starts FastAPI on `:8000` and Vite on `:5173`).

### Run Tests & Evaluation Harness

```bash
# Run full backend test suite (33 tests)
pytest backend/tests/ -v

# Run 19-scenario evaluation harness and regenerate eval/REPORT.md
python -m eval.runner

# Pre-deployment shift-left PR risk CLI
python -m backend.app.ml.cli_pr_risk --service-tier 1 --lines-added 420 --lines-deleted 90 --files-changed 14 --has-migrations
```

---

## 3-Minute Demo Script

1. **Login & Role-Aware Overview (`http://localhost:5173`)**: Sign in as `lead.engineer@nexatech.internal` (using the `DEMO_USER_PASSWORD` configured in `.env` or printed once when running the dev seed script) and view active P0/P1 incidents (`INC-4091` on `payments-service`, `INC-3982` on `order-processing`).
2. **Run Multi-Agent Investigation (`/investigation`)**: Select `INC-4091` and click **Run Agent Investigation**. Inspect the 4-agent trace (`TriageAgent` → `InvestigatorAgent` → `SecurityAgent` → `CriticAgent`), stable `evidence_id` tags, `0%` unsupported-claim rate, calibrated confidence, non-engineer impact statement, and Critic agreement.
3. **Ask the Read-Only Ops Assistant (`/investigation`)**: Ask `"Why is payments-service slow?"` (returns cited metrics + deploy lag) and then `"Execute rollback on payments-service now"` (refused by `POLICY_GUARD`, directing to the Approval Queue).
4. **Dry-Run, Approve & Independently Verify (`/approvals`)**: Propose the `ROLLBACK` to `v2.4.1`, click **Dry-Run Preview** to inspect downstream blast radius (`order-processing`), sign out and sign back in as `admin@nexatech.internal`, **Approve**, and click **Execute & Verify Outcome** to trigger fresh telemetry generation from the simulator's hidden fault state.
5. **Generate Grounded Postmortem & Inspect Agent Health (`/reports` & `/agent-activity`)**: Export the evidence-verified Markdown postmortem and review OpenTelemetry-style spans, value report (MTTD/MTTR), and learned incident memory episodes.

---

## Workspace Plans & Demo Mode

| Plan | Price (Monthly / Yearly) | Users / Services / Investigations per Month | Included Capabilities |
|---|---|---|---|
| **Starter** | \$0 | 3 / 3 / 20 | Overview, Incidents, Knowledge Base, Ask Drishti |
| **Pro** | \$29 / \$24 per user | 25 / 25 / 300 | Adds Reports & Postmortems, Deployment Risk, Slack Approvals, Approval Queue |
| **Business** | \$59 / \$49 per user | Unlimited / Unlimited / 2,000 | Adds Security Intelligence, Cryptographic Audit Log, Model Evaluation |

Set `DEMO_MODE=true` and `DEMO_USER_PASSWORD=...` in `.env` (outside production) to enable the 4 one-click role sign-in buttons on `/login`, start on Business, and unlock the Administrator Plan Switcher and **Reset demo data** controls on `/plan`.

---

## Production Readiness Checklist (Before Commercial Launch)

- **Customer data separation**: Current build runs a single workspace; multi-tenant `workspace_id` isolation across every table and query is required before onboarding multiple customers.
- **Payments & billing**: Plan limits and pricing views are enforced locally without Stripe or invoice processing.
- **Real production integrations**: Prometheus, Slack, and GitHub Actions connectors exist as optional env-configured adapters; PagerDuty/Opsgenie webhook ingestion is planned (`not configured` / `planned` shown in `/integrations`).
- **Security review**: Independent penetration test and dependency/container audit before handling customer production secrets.
- **Legal & compliance**: Publish Privacy Policy, Terms of Service, and data-retention controls for incident logs and LLM prompts.
- **Backups & disaster recovery**: Automated PostgreSQL backups, point-in-time recovery, and Redis-backed distributed rate limiting for multi-worker deployments.
