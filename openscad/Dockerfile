FROM node:26-alpine@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33
RUN apk add --no-cache 'openscad=~2021.01'
WORKDIR /app
COPY server.mjs ./
USER node
CMD ["node", "/app/server.mjs"]
