FROM node:26-bookworm-slim@sha256:91800df00693b328158b9ed5ed77eb28d63afdba500fed37789eed57dc17e214 AS build
WORKDIR /workspace
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/
RUN npm install -g "pnpm@$(node -p 'require("./package.json").packageManager.split("@")[1]')" \
    && pnpm --filter @shelkovo/api install --frozen-lockfile --ignore-scripts
COPY tsconfig.base.json ./
COPY apps/api/tsconfig.json apps/api/
COPY apps/api/src apps/api/src
RUN pnpm --filter @shelkovo/api build \
    && pnpm --filter @shelkovo/api deploy --legacy --prod --ignore-scripts /out

FROM gcr.io/distroless/nodejs26-debian13:nonroot@sha256:1999add58ac3e8267655ac284abb7a518edd4bc39c2d41fa77beb50844421661
WORKDIR /app
COPY --from=build /out/package.json ./
COPY --from=build /out/dist ./dist
COPY --from=build /out/node_modules ./node_modules
ENV NODE_ENV=production API_HOST=0.0.0.0
USER 65532:65532
CMD ["dist/main.js"]
