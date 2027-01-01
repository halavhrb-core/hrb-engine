FROM node:24-bookworm-slim AS builder
WORKDIR /opt/office
COPY package.json build.mjs index.html styles.css app.js office-services.mjs app.test.js assistant.test.js ./
RUN node build.mjs && node --test app.test.js assistant.test.js

FROM node:24-bookworm-slim
ARG HRB_SOURCE_SHA
ENV HRB_PLATFORM=office HRB_SOURCE_SHA=${HRB_SOURCE_SHA} APP_SCOPE=office HRB_APP_SCOPE=office
WORKDIR /opt/office
COPY --from=builder /opt/office/dist ./dist
COPY serve.mjs ./
USER node
EXPOSE 8080
CMD ["node","serve.mjs"]
