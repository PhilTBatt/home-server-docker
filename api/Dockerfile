FROM node:26-alpine@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33 AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci && npx tsc --version || (npm ci && npx tsc --version)
COPY tsconfig.json ./
COPY src ./src
RUN npx tsc

FROM node:26-alpine@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33
RUN apk add --no-cache curl
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev || npm ci --omit=dev
COPY --from=build /app/dist ./dist
COPY src/modules/sky/DATA-LICENCES.txt ./dist/modules/sky/DATA-LICENCES.txt
USER node
CMD ["node", "--max-semi-space-size=8", "dist/server.js"]