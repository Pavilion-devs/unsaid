FROM node:22-alpine
WORKDIR /app

COPY config ./config
COPY web ./web

ENV PORT=3000
EXPOSE 3000

CMD ["node", "web/server.mjs"]
