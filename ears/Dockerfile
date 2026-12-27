FROM node:26-trixie-slim@sha256:a74d637856659a6f5bb7e8e815a0c9c0be1901711ae0d0279c1e8a53e8d0c27e AS build
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
RUN npm ci && npx tsc --version || (npm ci && npx tsc --version)
COPY tsconfig.json ./
COPY src ./src
RUN npx tsc && node dist/fetch-model-run.js /app/models/silero_vad.onnx && node dist/fetch-model-run.js /app/models/voice-id.onnx voice && npm prune --omit=dev && cd node_modules/onnxruntime-node/bin/napi-v6 && rm -rf win32 darwin && find linux -mindepth 1 -maxdepth 1 ! -name "$(node -p process.arch)" -exec rm -rf {} +

FROM node:26-trixie-slim@sha256:a74d637856659a6f5bb7e8e815a0c9c0be1901711ae0d0279c1e8a53e8d0c27e
RUN apt-get update && apt-get install -y --no-install-recommends alsa-utils && rm -rf /var/lib/apt/lists/*
ENV ORT_DISABLE_TELEMETRY=1
WORKDIR /app
COPY package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/models ./models
COPY --from=build /app/dist ./dist
USER node
CMD ["node", "dist/main.js"]
