FROM node:22-alpine AS builder

WORKDIR /app
COPY package.json package-lock.json* .npmrc ./
RUN npm install --ignore-scripts

COPY . .
ARG VITE_FIREBASE_API_KEY
ENV VITE_FIREBASE_API_KEY=$VITE_FIREBASE_API_KEY
RUN npm run build

FROM node:22-alpine AS runner

WORKDIR /app
ENV NODE_ENV=production
ENV PORT=8000

COPY package.json package-lock.json* .npmrc ./
RUN npm install --omit=dev --ignore-scripts

COPY --from=builder /app/dist ./dist
COPY --from=builder /app/server.ts ./server.ts
COPY --from=builder /app/src ./src
COPY --from=builder /app/public ./public
COPY --from=builder /app/deploy ./deploy
COPY --from=builder /app/README.md ./README.md
COPY --from=builder /app/.env.example ./.env.example

RUN addgroup -S mcp && adduser -S mcp -G mcp
USER mcp

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8000/health || exit 1

CMD ["node", "server.ts"]
