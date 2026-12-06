import math
import hashlib
from typing import List, Dict
from backend.app.core.config import settings

EMBEDDING_DIM = 256

class EmbeddingsProvider:
    def __init__(self):
        self.api_key = settings.GEMINI_API_KEY
        self.client = None
        self._cache: Dict[str, List[float]] = {}
        if self.api_key:
            try:
                from google import genai
                self.client = genai.Client(api_key=self.api_key)
            except Exception:
                self.client = None

    @property
    def mode(self) -> str:
        return "GEMINI_EMBEDDINGS" if self.client else "DETERMINISTIC_HASH_FALLBACK"

    def get_embedding(self, text: str) -> List[float]:
        """Generate L2-normalized embedding vector with in-memory caching."""
        ckey = hashlib.sha256(text.encode("utf-8")).hexdigest()
        if ckey in self._cache:
            return self._cache[ckey]

        if self.client:
            try:
                response = self.client.models.embed_content(
                    model=settings.EMBEDDING_MODEL,
                    contents=text
                )
                emb_obj = getattr(response, "embedding", None) or (
                    response.embeddings[0] if getattr(response, "embeddings", None) else None
                )
                raw_vec = emb_obj.values
                norm = math.sqrt(sum(x * x for x in raw_vec)) or 1.0
                vec = [round(x / norm, 6) for x in raw_vec[:EMBEDDING_DIM]]
                self._cache[ckey] = vec
                return vec
            except Exception:
                pass

        # Deterministic hashed token + bigram projection fallback
        vec = [0.0] * EMBEDDING_DIM
        tokens = text.lower().replace("\n", " ").split()
        ngrams = list(tokens) + [f"{tokens[i]}_{tokens[i+1]}" for i in range(len(tokens) - 1)]
        for tok in ngrams:
            h = int(hashlib.md5(tok.encode("utf-8")).hexdigest(), 16)
            idx = h % EMBEDDING_DIM
            sign = 1.0 if ((h >> 8) & 1) else -1.0
            vec[idx] += sign * (1.0 + math.log(1.0 + len(tok)))

        norm = math.sqrt(sum(x * x for x in vec)) or 1.0
        out = [round(x / norm, 6) for x in vec]
        self._cache[ckey] = out
        return out

embeddings_provider = EmbeddingsProvider()

def cosine_similarity(v1: List[float], v2: List[float]) -> float:
    """Compute cosine similarity between two unit-normalized vectors."""
    if not v1 or not v2 or len(v1) != len(v2):
        return 0.0
    dot = sum(a * b for a, b in zip(v1, v2))
    return max(-1.0, min(1.0, dot))
