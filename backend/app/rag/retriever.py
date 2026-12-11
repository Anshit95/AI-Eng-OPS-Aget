import json
import math
import re
from collections import Counter
from typing import List, Dict, Any, Optional
from sqlalchemy.orm import Session

from backend.app.core.config import settings
from backend.app.models.knowledge import Document, DocumentChunk
from backend.app.rag.embeddings import embeddings_provider, cosine_similarity

RE_TOKEN = re.compile(r"[a-z0-9_.-]+")
RE_HEADING = re.compile(r"^#{1,4}\s+(.+)$", re.MULTILINE)

def _tokenize(text: str) -> List[str]:
    return RE_TOKEN.findall((text or "").lower())

def _extract_section(content: str, chunk_index: int) -> str:
    m = RE_HEADING.search(content or "")
    if m:
        return m.group(1).strip()
    return f"Section {chunk_index + 1}"

def index_all_documents(db: Session, force_reindex: bool = False) -> int:
    """Compute and persist embeddings for unindexed (or all when force_reindex=True) document chunks."""
    query = db.query(DocumentChunk)
    chunks = query.all() if force_reindex else query.filter(DocumentChunk.embedding_json == None).all()
    count = 0
    for chunk in chunks:
        vec = embeddings_provider.get_embedding(chunk.content)
        chunk.embedding_json = json.dumps(vec)
        count += 1
    if count > 0:
        db.commit()
    return count

def _bm25_scores(query_tokens: List[str], docs_tokens: List[List[str]], k1: float = 1.5, b: float = 0.75) -> List[float]:
    n_docs = len(docs_tokens)
    if n_docs == 0:
        return []
    avgdl = sum(len(d) for d in docs_tokens) / max(1, n_docs)
    df = Counter()
    for d in docs_tokens:
        for t in set(d):
            df[t] += 1

    scores = []
    for d in docs_tokens:
        dl = len(d)
        tf = Counter(d)
        s = 0.0
        for q in query_tokens:
            if q not in tf:
                continue
            idf = math.log(1.0 + (n_docs - df[q] + 0.5) / (df[q] + 0.5))
            freq = tf[q]
            denom = freq + k1 * (1.0 - b + b * (dl / max(1.0, avgdl)))
            s += idf * (freq * (k1 + 1.0)) / max(1e-6, denom)
        scores.append(s)
    return scores

def search_knowledge(
    db: Session,
    query: str,
    category: Optional[str] = None,
    service_id: Optional[int] = None,
    limit: int = 4
) -> List[Dict[str, Any]]:
    """
    Hybrid BM25 + Vector similarity search with lightweight cross-signal reranking.
    Cites both document_title and section for every retrieved chunk.
    """
    index_all_documents(db)
    query_vec = embeddings_provider.get_embedding(query)
    q_tokens = _tokenize(query)

    doc_query = db.query(DocumentChunk).join(Document)
    if category:
        doc_query = doc_query.filter(Document.category == category.upper())
    if service_id:
        doc_query = doc_query.filter(Document.service_id == service_id)

    chunks = doc_query.all()
    if not chunks:
        return []

    docs_tokens = [_tokenize(f"{c.document.title} {c.content}") for c in chunks]
    bm25_raw = _bm25_scores(q_tokens, docs_tokens)
    max_bm25 = max(bm25_raw) if bm25_raw and max(bm25_raw) > 0 else 1.0

    retrieval_backend = (
        "PGVECTOR_HYBRID" if settings.DATABASE_URL.startswith("postgresql")
        else f"HYBRID_BM25_VECTOR ({embeddings_provider.mode})"
    )

    scored_results = []
    q_lower = query.lower()
    for idx, chunk in enumerate(chunks):
        if not chunk.embedding_json:
            continue
        try:
            chunk_vec = json.loads(chunk.embedding_json)
            vec_sim = max(0.0, cosine_similarity(query_vec, chunk_vec))
            bm25_norm = bm25_raw[idx] / max_bm25
            title_boost = 0.15 if any(tok in chunk.document.title.lower() for tok in q_tokens) else 0.0
            hybrid_score = 0.55 * bm25_norm + 0.35 * vec_sim + title_boost
            if q_lower in chunk.content.lower():
                hybrid_score += 0.10

            section = _extract_section(chunk.content, chunk.chunk_index)
            scored_results.append({
                "chunk_id": chunk.id,
                "document_id": chunk.document_id,
                "document_title": chunk.document.title,
                "section": section,
                "citation": f"{chunk.document.title} § {section} (chunk #{chunk.chunk_index})",
                "category": chunk.document.category.value,
                "service_id": chunk.document.service_id,
                "chunk_index": chunk.chunk_index,
                "content": chunk.content,
                "similarity_score": round(float(vec_sim), 4),
                "bm25_score": round(float(bm25_norm), 4),
                "hybrid_score": round(float(hybrid_score), 4),
                "retrieval_backend": retrieval_backend,
                "metadata": json.loads(chunk.document.metadata_json or "{}")
            })
        except Exception:
            continue

    scored_results.sort(key=lambda x: x["hybrid_score"], reverse=True)
    return scored_results[:limit]
