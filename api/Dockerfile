FROM node:20-alpine AS builder
WORKDIR /app
RUN apk add --no-cache openssl
COPY package*.json tsconfig.json tsconfig.seed.json tsconfig.test.json ./
RUN npm ci
COPY prisma ./prisma
RUN npx prisma generate
COPY src ./src
RUN npm run build

FROM node:20-alpine AS runner
WORKDIR /app
RUN apk add --no-cache openssl
RUN addgroup -S appgroup && adduser -S appuser -G appgroup
COPY --chown=appuser:appgroup --from=builder /app/node_modules ./node_modules
COPY --chown=appuser:appgroup --from=builder /app/prisma ./prisma
COPY --chown=appuser:appgroup --from=builder /app/dist ./dist
COPY --chown=appuser:appgroup --from=builder /app/src ./src
COPY --chown=appuser:appgroup package*.json tsconfig.json tsconfig.seed.json tsconfig.test.json ./
COPY --chown=appuser:appgroup jest.config.ts ./
COPY --chown=appuser:appgroup .env.test ./
COPY --chown=appuser:appgroup tests ./tests
USER appuser
EXPOSE 3000
CMD ["sh", "-c", "node node_modules/.bin/prisma db push && node dist/index.js"]
