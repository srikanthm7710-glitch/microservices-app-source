# ---- Stage 1: build the React app ----
FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# Set by CI to the Git commit, shown in the page footer.
ARG APP_VERSION=dev
ENV VITE_APP_VERSION=$APP_VERSION
RUN npm run build

# ---- Stage 2: serve the static files with nginx (runs as non-root on port 8080) ----
FROM nginxinc/nginx-unprivileged:1.31-alpine
# Pull in security fixes released after the base image was built, then drop back to non-root.
USER root
RUN apk upgrade --no-cache
USER 101
COPY nginx.conf /etc/nginx/templates/default.conf.template
COPY --from=build /app/dist /usr/share/nginx/html
# Where /api calls are forwarded. Overridden in Kubernetes by the ConfigMap.
ENV BACKEND_URL=http://backend:5000
EXPOSE 8080

HEALTHCHECK --interval=15s --timeout=3s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8080/healthz || exit 1
