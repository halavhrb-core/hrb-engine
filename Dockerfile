FROM python:3.12-slim AS builder

WORKDIR /build
COPY requirements.txt .
RUN pip install --no-cache-dir --prefix=/install -r requirements.txt

FROM python:3.12-slim

RUN groupadd -r hrb && useradd -r -g hrb -d /app -s /sbin/nologin hrb

COPY --from=builder /install /usr/local

WORKDIR /app
COPY app/ ./app/
COPY migrations/ ./migrations/
COPY scripts/ ./scripts/

RUN python -m compileall -q app/ scripts/ && \
    chown -R hrb:hrb /app

USER hrb

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD python -c "import os, urllib.request; port=int(os.getenv('PORT') or 8000); r=urllib.request.urlopen(f'http://127.0.0.1:{port}/health'); exit(0 if r.status==200 else 1)"

CMD ["sh", "-c", "exec uvicorn app.main:app --host 0.0.0.0 --port \"${PORT:-8000}\" --workers 2"]
