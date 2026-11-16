FROM node:22-alpine
WORKDIR /app
COPY package.json server.js ./
COPY public ./public
# /data must exist and be owned by the non-root user, otherwise SQLite cannot create its file on a fresh volume
RUN mkdir -p /data && chown node:node /data
ENV NODE_ENV=production PORT=3000 DB_PATH=/data/homeledger.db APP_NAME=HomeLedger
VOLUME /data
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s CMD wget -qO- http://127.0.0.1:3000/healthz || exit 1
USER node
CMD ["node", "--no-warnings", "server.js"]
