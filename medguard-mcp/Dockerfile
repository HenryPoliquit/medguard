# MedGuard MCP server — Cloud Run image.
# Cloud Run sets PORT; bin/http.js reads process.env.PORT and binds 0.0.0.0.
# Pinned to a specific patch tag for reproducible builds — bump deliberately.
FROM node:24.21.0-slim

WORKDIR /app

# Install production deps only (deterministic).
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY . .

ENV NODE_ENV=production
EXPOSE 8080

# Drop root — the official node image ships a non-root "node" user.
USER node

CMD ["node", "bin/http.js"]
