FROM node:24-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY backend ./backend
COPY src/data/public.json ./src/data/public.json
USER node
ENV NODE_ENV=production PORT=3000 BIND_HOST=0.0.0.0 DATABASE_PATH=/data/sorteio.sqlite GOOGLE_CLIENT_SECRET_FILE=/run/secrets/onca_google_client_secret
CMD ["node", "backend/server.mjs"]
