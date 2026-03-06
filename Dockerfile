FROM node:20-alpine

# Install claude CLI
RUN npm install -g @anthropic-ai/claude-code

WORKDIR /app

# Install app dependencies
COPY package.json package-lock.json* ./
RUN npm ci --omit=dev

# Copy app source
COPY src ./src
COPY telegram-claude.js daily-review.js CLAUDE.md ./
COPY docker-entrypoint.sh /docker-entrypoint.sh
RUN chmod +x /docker-entrypoint.sh

# Default data dir (override via DATA_DIR env)
ENV DATA_DIR=/app/data
RUN mkdir -p /app/data/logs /app/data/reviews

ENTRYPOINT ["/docker-entrypoint.sh"]
CMD ["node", "telegram-claude.js", "--dangerously-skip-permissions"]
