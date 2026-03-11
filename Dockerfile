# syntax=docker/dockerfile:1
FROM node:22-alpine AS deps
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev && npm cache clean --force

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
ENV CM_API_CONFIG_PATH=/app/config.json

COPY --from=deps /app/node_modules ./node_modules
COPY src ./src
COPY config.json ./config.json
COPY config.example.json ./config.example.json
COPY schema ./schema
COPY README.md ./README.md

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8000/api/health || exit 1

USER node
CMD ["node", "src/server.js"]
