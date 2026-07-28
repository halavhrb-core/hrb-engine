# HRB ENGINE — Existing React/Vite frontend only.
# The sovereign FastAPI backend remains the single backend on 127.0.0.1:8081.
FROM node:22-alpine

WORKDIR /app

RUN corepack enable && corepack prepare pnpm@10.4.1 --activate

COPY package.json pnpm-lock.yaml ./
COPY patches/ ./patches/
RUN pnpm install --frozen-lockfile

COPY . .
ENV NEXT_PUBLIC_ENABLE_LIVE_GPS=false
ENV VITE_ENABLE_GPS=false
ENV VITE_API_BASE_URL=/api/v1
RUN pnpm run build:frontend

EXPOSE 3000

ENV NODE_ENV=production
ENV VITE_PROXY_TARGET=http://host.docker.internal:8081

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/ >/dev/null || exit 1

CMD ["pnpm", "run", "start:frontend"]
