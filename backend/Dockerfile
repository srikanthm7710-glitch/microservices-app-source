# ---- Stage 1: install production dependencies only ----
FROM node:24-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

# ---- Stage 2: small runtime image ----
FROM node:24-alpine
ENV NODE_ENV=production \
    PORT=5000 \
    KAFKAJS_NO_PARTITIONER_WARNING=1
WORKDIR /app

COPY --from=deps --chown=node:node /app/node_modules ./node_modules
COPY --chown=node:node package.json ./
COPY --chown=node:node src ./src

# Set by CI to the Git commit, shown in the UI and /api/health.
ARG APP_VERSION=dev
ENV APP_VERSION=$APP_VERSION

# Run as the built-in unprivileged "node" user, not root.
USER node
EXPOSE 5000

HEALTHCHECK --interval=15s --timeout=3s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:5000/api/health/live || exit 1

CMD ["node", "src/server.js"]
