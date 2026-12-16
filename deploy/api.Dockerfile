# FixiT API container. Build from the repository root:
#   docker build -f deploy/api.Dockerfile -t fixit-api .
# Run (see deploy/CLAUDE.md for every variable):
#   docker run -p 3000:3000 -e DATABASE_URL=... -e JWT_SECRET=... -e OTP_MODE=sms -e CORS_ORIGINS=... -e PUBLIC_URL=... -v fixit-uploads:/data/uploads fixit-api
# First start of a new database:
#   docker run --rm -e DATABASE_URL=... -e JWT_SECRET=... -e OTP_MODE=sms -e BOOTSTRAP_ADMIN_EMAIL=... -e BOOTSTRAP_ADMIN_PASSWORD=... fixit-api node node_modules/tsx/dist/cli.mjs src/bootstrap-cli.ts

FROM node:24-alpine AS deps
RUN corepack enable
WORKDIR /app
# .dockerignore keeps this to the API, the contract package, and the other workspace members'
# package.json files, which pnpm needs to match the lockfile.
COPY . .
RUN pnpm install --frozen-lockfile --filter "@fixit/api..." --prod

FROM node:24-alpine
ENV NODE_ENV=production \
    PORT=3000 \
    HOST=0.0.0.0 \
    UPLOAD_DIR=/data/uploads \
    TZ=Asia/Kolkata
WORKDIR /app
COPY --from=deps /app/package.json /app/pnpm-workspace.yaml /app/tsconfig.base.json ./
COPY --from=deps /app/node_modules ./node_modules
COPY --from=deps /app/packages/api-client ./packages/api-client
COPY --from=deps /app/apps/api ./apps/api
RUN mkdir -p /data/uploads && chown -R node:node /data /app
USER node
WORKDIR /app/apps/api
EXPOSE 3000
VOLUME ["/data/uploads"]
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
# The API runs its TypeScript source through tsx (a runtime dependency); there is no build step.
CMD ["node", "node_modules/tsx/dist/cli.mjs", "src/server.ts"]
