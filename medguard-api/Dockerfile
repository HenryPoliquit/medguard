# MedGuard API — Cloud Run image.
# Cloud Run sets PORT; server.js already reads process.env.PORT and binds 0.0.0.0.
FROM node:20-slim

WORKDIR /app

# Install production deps only (deterministic).
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY . .

ENV NODE_ENV=production
EXPOSE 8080

CMD ["node", "server.js"]
