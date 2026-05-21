FROM node:20-alpine AS builder
WORKDIR /app
RUN apk add --no-cache openssl
COPY worker/package*.json worker/tsconfig.json ./
RUN npm ci
COPY api/prisma ./prisma
RUN npx prisma generate
COPY worker/src ./src
RUN npm run build

FROM node:20-alpine AS runner
WORKDIR /app
RUN apk add --no-cache openssl
RUN addgroup -S appgroup && adduser -S appuser -G appgroup
COPY --chown=appuser:appgroup --from=builder /app/node_modules ./node_modules
COPY --chown=appuser:appgroup --from=builder /app/prisma ./prisma
COPY --chown=appuser:appgroup --from=builder /app/dist ./dist
COPY --chown=appuser:appgroup worker/package*.json ./
USER appuser
CMD ["node", "dist/index.js"]
