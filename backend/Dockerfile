FROM node:20-slim

WORKDIR /app

# Copy package files first for layer caching
COPY package.json package-lock.json* ./
RUN npm ci --only=production

# Copy source
COPY src/ ./src/

# Cloud Run sets PORT env var
ENV PORT=8080
ENV NODE_ENV=production

EXPOSE 8080

# Run as non-root
USER node

CMD ["node", "src/index.js"]
