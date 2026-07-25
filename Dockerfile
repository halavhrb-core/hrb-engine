# HRB ENGINE V6.5 — Production Dockerfile (Full-Stack: Express + React)
FROM node:22-alpine AS builder

WORKDIR /app

# Install pnpm
RUN corepack enable && corepack prepare pnpm@latest --activate

# Copy package files AND patches before install
COPY package.json pnpm-lock.yaml ./
COPY patches/ ./patches/
RUN pnpm install --frozen-lockfile 2>/dev/null || pnpm install

# Copy source
COPY . .

# Build (Vite frontend + esbuild backend)
RUN pnpm run build

# Production stage
FROM node:22-alpine AS production

WORKDIR /app

RUN corepack enable && corepack prepare pnpm@latest --activate

# Copy package files and install production deps only
COPY package.json pnpm-lock.yaml ./
COPY patches/ ./patches/
RUN pnpm install --prod --frozen-lockfile 2>/dev/null || pnpm install --prod

# Copy built output
COPY --from=builder /app/dist ./dist

EXPOSE 3000

ENV NODE_ENV=production
CMD ["node", "dist/index.js"]
