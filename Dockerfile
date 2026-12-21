FROM node:24-slim
WORKDIR /app
# ffmpeg : les vidéos envoyées par les robots Telegram sont remises au format MP4 standard
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg && rm -rf /var/lib/apt/lists/*
COPY package*.json ./
RUN npm install --omit=dev --no-audit --no-fund
COPY . .
ENV NODE_ENV=production
ENV DB_PATH=/data/app.db
EXPOSE 3000
CMD ["node", "--no-warnings", "server.js"]
