FROM node:20-alpine

LABEL io.modelcontextprotocol.server.name="io.github.ApatheticMioz/clawguard"

COPY bin/ /app/bin/
COPY src/ /app/src/
COPY package.json /app/
COPY entrypoint.sh /app/entrypoint.sh

RUN apk add --no-cache git \
 && chmod +x /app/entrypoint.sh && sed -i 's/\r$//' /app/entrypoint.sh

WORKDIR /app
ENTRYPOINT ["/app/entrypoint.sh"]