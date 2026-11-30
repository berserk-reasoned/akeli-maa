FROM node:20-alpine

WORKDIR /app

# Install production dependencies first for fast layer caching
COPY package.json ./
RUN npm install --omit=dev --no-audit --no-fund

# Copy application source
COPY server ./server
COPY public ./public
COPY test ./test
COPY .env.example ./

# Ensure writable data directory for local persistence
RUN mkdir -p /app/data && chown -R node:node /app

USER node

ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=3000

EXPOSE 3000

HEALTHCHECK --interval=15s --timeout=5s --start-period=5s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/api/health || exit 1

CMD ["node", "server/index.js"]
