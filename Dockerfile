# Use official Node.js LTS (version 20) image based on Alpine Linux
FROM node:20-alpine

# Set working directory
WORKDIR /app

# Set production environment
ENV NODE_ENV=production

# Copy package dependency definitions first to leverage Docker layer caching
COPY package*.json ./

# Install only production dependencies
RUN npm ci --omit=dev && npm cache clean --force

# Copy application source code
COPY . .

# Ensure data directory exists and assign permissions to the non-root 'node' user
RUN mkdir -p /app/data && chown -R node:node /app

# Switch to non-root user for security
USER node

# Declare volume for persistent SQLite storage
VOLUME ["/app/data"]

# Start the application
CMD ["node", "index.js"]

