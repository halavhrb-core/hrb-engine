FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production PORT=8080
COPY server.mjs ./
COPY dist/ ./dist/
ARG HRB_PLATFORM
ARG VITE_HRB_APP_SCOPE
ARG HRB_SOURCE_SHA
ENV VITE_HRB_APP_SCOPE=${VITE_HRB_APP_SCOPE} HRB_PLATFORM=${HRB_PLATFORM} HRB_SOURCE_SHA=${HRB_SOURCE_SHA}
USER node
RUN node --input-type=module -e "import {createServer} from './server.mjs'; createServer()"
EXPOSE 8080
CMD ["node", "server.mjs"]
