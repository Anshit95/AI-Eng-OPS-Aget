from typing import List, Dict, Any, Optional
from pydantic import BaseModel, Field

class EvidenceItem(BaseModel):
    evidence_id: str
    source_type: str  # METRICS, LOG_CLUSTER, DEPLOYMENT, GIT_PR, SECURITY_CVE, IAM_EVENT, RUNBOOK, INCIDENT_MEMORY, DEPENDENCY_GRAPH
    reference: str
    finding: str
    raw_text: str = ""
    signal_strength: float = 0.7

class HypothesisSchema(BaseModel):
    rank: int = Field(ge=1)
    title: str
    description: str
    evidence_ids: List[str] = Field(default_factory=list)
    falsification_test: str = ""
    verified: bool = True
    verification_notes: str = ""

class RecommendationSchema(BaseModel):
    action_type: str
    target_resource: str
    parameters: Dict[str, Any] = Field(default_factory=dict)
    rationale: str
    evidence_ids: List[str] = Field(default_factory=list)
    blast_radius: List[str] = Field(default_factory=list)
    risk_level: str = "MEDIUM"
    requires_approval: bool = True
    urgency: str = "HIGH"
    verified: bool = True

class CriticVerdictSchema(BaseModel):
    agrees_with_top_hypothesis: bool
    counter_evidence_ids: List[str] = Field(default_factory=list)
    critique_summary: str
    alternative_hypothesis: Optional[str] = None
    confidence_adjustment: float = 0.0

class TriageResultSchema(BaseModel):
    category: str  # OPERATIONAL, SECURITY, INFRASTRUCTURE, FALSE_ALARM
    suspected_domain: str
    dedupe_group_id: Optional[str] = None
    priority_focus: str

class InvestigationOutputSchema(BaseModel):
    abstained: bool = False
    abstention_reason: Optional[str] = None
    summary: str
    impact_statement: str
    hypotheses: List[HypothesisSchema] = Field(default_factory=list)
    recommendations: List[RecommendationSchema] = Field(default_factory=list)
    critic_verdict: CriticVerdictSchema
