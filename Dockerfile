FROM node:22-alpine
ENV NODE_ENV=production PORT=8080 DATA_DIR=/data TRUST_PROXY=1
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY server.js ./
COPY lib ./lib
COPY public ./public
RUN mkdir -p /data && chown node:node /data
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s CMD wget -qO- "http://127.0.0.1:${PORT}/api/status" || exit 1
# Starts as root only so the server can take ownership of a mounted data disk;
# server.js then switches to the unprivileged "node" user before opening the database.
CMD ["node", "--no-warnings", "server.js"]
