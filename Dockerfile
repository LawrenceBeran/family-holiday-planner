# syntax=docker/dockerfile:1

# Build stage: install everything, run the tests, build the app.
FROM node:24-bookworm-slim AS build
WORKDIR /src
COPY package.json package-lock.json ./
COPY packages/rules/package.json packages/rules/
COPY app/package.json app/
# better-sqlite3 ships prebuilt binaries; skipping scripts stops npm trying to compile it.
RUN npm ci --ignore-scripts
COPY . .
# The commit shown in the page footer (.git is not copied into the image).
ARG GIT_SHA=unknown
ENV GIT_SHA=$GIT_SHA
RUN npm test && npm run build

# Runtime stage: the built server plus the one native dependency.
FROM node:24-bookworm-slim
LABEL org.opencontainers.image.title="Family holiday planner" \
      org.opencontainers.image.source="https://github.com/LawrenceBeran/family-holiday-planner"
# BODY_SIZE_LIMIT lets a backup file larger than the default 512 KB be uploaded on the restore form.
ENV NODE_ENV=production \
    PORT=3000 \
    DATABASE_PATH=/data/planner.db \
    BODY_SIZE_LIMIT=64M
WORKDIR /app
COPY --from=build /src/app/build ./build
COPY --from=build /src/app/scripts/backup.mjs ./scripts/backup.mjs
COPY --from=build /src/node_modules/better-sqlite3 ./node_modules/better-sqlite3
COPY --from=build /src/node_modules/node-addon-api ./node_modules/node-addon-api
RUN echo '{"type":"module"}' > package.json \
    && mkdir -p /data && chown node:node /data
USER node
VOLUME ["/data"]
EXPOSE 3000
HEALTHCHECK --interval=60s --timeout=5s --start-period=10s \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "build"]
