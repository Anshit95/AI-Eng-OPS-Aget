# Multi-stage Dockerfile: Frontend Builder + Python Backend
FROM node:22-alpine AS frontend-builder
WORKDIR /app/frontend
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM python:3.12-slim AS runner
WORKDIR /app

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    PORT=8000

# Install system dependencies
RUN apt-get update && apt-get install -y --no-install-recommends \
    curl \
    && rm -rf /var/lib/apt/lists/*

# Create non-root application user
RUN groupadd --system appuser && useradd --system --gid appuser --create-home appuser

# Install pinned Python requirements
COPY backend/requirements.txt backend/requirements.lock ./backend/
RUN pip install --no-cache-dir -r ./backend/requirements.lock

# Copy application code
COPY backend ./backend
COPY eval ./eval
COPY docs ./docs
COPY --from=frontend-builder /app/frontend/dist ./frontend/dist

RUN chown -R appuser:appuser /app

USER appuser

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
    CMD curl -fsS http://127.0.0.1:8000/api/v1/health || exit 1

# Do NOT seed demo users or train models in container startup; run those as one-off jobs.
CMD ["uvicorn", "backend.app.main:app", "--host", "0.0.0.0", "--port", "8000"]
