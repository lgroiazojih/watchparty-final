# WatchParty

Group video watching platform built for Railway Free Tier (512MB RAM, 1 vCPU).

## Tech Stack
- **Frontend:** Next.js 14 + Tailwind CSS + Socket.io-client
- **Backend:** Express.js + Socket.io
- **Database:** SQLite (better-sqlite3)
- **Auth:** JWT + bcryptjs
- **Voice Chat:** PeerJS (WebRTC)
- **Deploy:** Railway (Docker)

## Setup

```bash
# Install all dependencies
npm run install-all

# Set environment variables
export JWT_SECRET=your-secret-key
export PORT=3000

# Build client
cd client && npm run build

# Start server
node server/index.js
```

## Railway Deploy
Push to GitHub and connect to Railway. Set `JWT_SECRET` in Railway environment variables.
