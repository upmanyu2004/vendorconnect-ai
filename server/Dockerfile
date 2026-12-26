FROM python:3.13-slim AS core
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 PIP_DISABLE_PIP_VERSION_CHECK=1 HF_HOME=/opt/models
WORKDIR /app
COPY server/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
FROM core AS semantic
RUN pip install --no-cache-dir --index-url https://download.pytorch.org/whl/cpu torch && pip install --no-cache-dir 'sentence-transformers>=5,<7'
RUN python -c "from sentence_transformers import SentenceTransformer; SentenceTransformer('sentence-transformers/all-MiniLM-L6-v2')"
FROM node:24-alpine AS ui
WORKDIR /ui
COPY web/package*.json ./
RUN npm ci
COPY web/ ./
ENV VITE_SERVER=true
RUN npm run build
FROM core AS worker
COPY server /app/server
USER 10001
FROM semantic AS web
ENV HF_HUB_OFFLINE=1
COPY server /app/server
COPY --from=ui /ui/dist /app/dist
USER 10001
CMD ["python","-m","uvicorn","server.main:app","--host","0.0.0.0","--port","8000","--no-access-log"]
