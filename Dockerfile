# syntax=docker/dockerfile:1
# ---------- 1) build the admin panel ----------
FROM node:22-bookworm-slim AS web
WORKDIR /app/web
COPY web/package.json web/package-lock.json ./
# Optional extra CA for networks with TLS inspection: docker build --secret id=ca,src=corp-ca.crt .
RUN --mount=type=secret,id=ca,required=false NODE_EXTRA_CA_CERTS=$( [ -f /run/secrets/ca ] && echo /run/secrets/ca ) npm ci --no-audit --no-fund
COPY web/ ./
RUN npm run build

# ---------- 2) server dependencies ----------
FROM node:22-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN --mount=type=secret,id=ca,required=false NODE_EXTRA_CA_CERTS=$( [ -f /run/secrets/ca ] && echo /run/secrets/ca ) npm ci --omit=dev --no-audit --no-fund

# ---------- 3) runtime ----------
FROM node:22-bookworm-slim
ENV NODE_ENV=production \
    PORT=8080 \
    PRISM_DATA_DIR=/data \
    TZ=Asia/Tehran
WORKDIR /app
# No OS packages needed: Node bundles its CA store and full ICU time-zone data.
RUN mkdir -p /data && chown node:node /data
COPY --from=deps /app/node_modules ./node_modules
COPY package.json ./
COPY server ./server
COPY sdk ./sdk
COPY docs/builder ./docs/builder
COPY docs/guide ./docs/guide
COPY --from=web /app/web/dist ./web/dist
USER node
VOLUME ["/data"]
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
# PID 1 signal handling: run with `docker run --init` (compose sets init: true)
CMD ["node", "--no-warnings=ExperimentalWarning", "server/index.js"]
