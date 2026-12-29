FROM node:22-alpine AS runtime

WORKDIR /app/backend/ingestion-service

COPY backend/ingestion-service/package*.json ./
RUN npm ci --omit=dev

COPY backend/ingestion-service/src ./src
COPY data/schemas /app/data/schemas

RUN chown -R node:node /app
USER node

ENV INGESTION_WORKER_PORT=9100
EXPOSE 9100

HEALTHCHECK --interval=20s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.INGESTION_WORKER_PORT || 9100) + '/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "src/scripts/runKafkaConsumer.js"]
