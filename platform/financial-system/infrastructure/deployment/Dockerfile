FROM node:24.14.0-alpine AS build

WORKDIR /app
COPY . .
RUN npm ci && npm run build && npm prune --omit=dev

FROM node:24.14.0-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/apps ./apps
COPY --from=build --chown=node:node /app/packages ./packages
COPY --from=build --chown=node:node /app/modules ./modules
USER node

FROM runtime AS api
EXPOSE 3000
CMD ["node", "apps/api/dist/main.js"]

FROM runtime AS worker
EXPOSE 3001
CMD ["node", "apps/worker/dist/main.js"]

FROM runtime AS web
EXPOSE 8080
CMD ["node", "apps/web/dist/main.js"]
