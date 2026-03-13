FROM node:20-alpine

# Install openssh-client so we can generate host keys automatically
RUN apk add --no-cache openssh-client

WORKDIR /app

# Copy package files and install dependencies
COPY package*.json ./
RUN npm install

# Copy application source
COPY . .

# Expose the SSH game server port
EXPOSE 2222

# Generate a new host RSA key if one doesn't exist, then start the server
CMD if [ ! -f host.key ]; then ssh-keygen -t rsa -b 2048 -f host.key -N ""; fi && node server.js
