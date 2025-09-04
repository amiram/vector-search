# Deployment Guide

## 🚀 Quick Deployment Options

### 1. Local Development
```bash
npm run dev
```
- Server: http://localhost:3001
- Frontend: http://localhost:3000

### 2. Production Build
```bash
# Build both backend and frontend
npm run build
npm run build-frontend

# Start production server
npm start
```

### 3. Railway (Recommended)
1. Connect your GitHub repository to [Railway](https://railway.app)
2. Set environment variables:
   - `MONGODB_URI`: Your MongoDB Atlas connection string
   - `GUARDIAN_API_KEY`: Your Guardian API key (optional)
3. Deploy automatically from your repository

### 4. Render
1. Connect your GitHub repository to [Render](https://render.com)
2. Create a new Web Service
3. Build command: `npm run build && npm run build-frontend`
4. Start command: `npm start`
5. Set environment variables in dashboard

### 5. Vercel (Full-stack)
1. Install Vercel CLI: `npm i -g vercel`
2. Run: `vercel`
3. Follow the prompts
4. Set environment variables in Vercel dashboard

### 6. Docker Deployment
Create a `Dockerfile`:

```dockerfile
FROM node:18-alpine

WORKDIR /app

# Copy package files
COPY package*.json ./
COPY frontend/package*.json ./frontend/

# Install dependencies
RUN npm install
RUN cd frontend && npm install

# Copy source code
COPY . .

# Build application
RUN npm run build
RUN npm run build-frontend

# Expose port
EXPOSE 3001

# Start application
CMD ["npm", "start"]
```

Build and run:
```bash
docker build -t vector-search .
docker run -p 3001:3001 -e MONGODB_URI="your-mongo-uri" vector-search
```

## 🔧 Environment Variables

### Required
- `MONGODB_URI`: MongoDB Atlas connection string
- `GUARDIAN_API_KEY`: For fetching articles from The Guardian (required for article fetching functionality)

### Optional
- `PORT`: Server port (default: 3001)
- `NODE_ENV`: Set to 'production' for production builds

## 📦 Static File Serving

The production server automatically serves the React build files from `/frontend/build/`. No additional web server needed.

## 🔒 Security Considerations

1. **Environment Variables**: Never commit `.env` files
2. **CORS**: Configure for your production domain
3. **MongoDB**: Use MongoDB Atlas IP whitelist in production
4. **API Keys**: Secure your Guardian API key
5. **HTTPS**: Use SSL/TLS in production

## 📊 Performance Tips

1. **MongoDB Indexes**: Ensure indexes are built before going live
2. **Connection Pooling**: MongoDB driver handles this automatically
3. **Caching**: Consider Redis for search result caching
4. **CDN**: Use a CDN for static assets in production

## 🔍 Health Checks

Use `/api/health` endpoint for monitoring:
```bash
curl https://your-domain.com/api/health
```

Response:
```json
{
  "status": "OK",
  "timestamp": "2025-01-01T00:00:00.000Z",
  "services": {
    "database": true,
    "embeddings": true
  }
}
```

## 🐛 Troubleshooting

### Build Failures
- Check Node.js version (16+ required)
- Clear node_modules and reinstall
- Check TypeScript compilation errors

### Runtime Issues
- Verify MongoDB connection string
- Check MongoDB Atlas IP whitelist
- Ensure search indexes are built
- Check server logs for embedding generation issues

### Search Not Working
- Verify you have articles in the database
- Generate embeddings via Admin panel
- Check that search indexes exist in Atlas

## 🎯 Go Live Checklist

- [ ] MongoDB Atlas cluster configured
- [ ] Vector and Atlas search indexes created
- [ ] Environment variables set
- [ ] Application builds successfully
- [ ] Health check endpoint responds
- [ ] Search functionality tested
- [ ] Article fetching tested (if using Guardian API)
- [ ] Embedding generation tested
- [ ] HTTPS configured
- [ ] Domain configured
- [ ] Monitoring set up

Ready to deploy your vector search application! 🚀
