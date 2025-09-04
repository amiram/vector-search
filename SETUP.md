# MongoDB Atlas Setup Guide

## 1. Create MongoDB Atlas Account

1. Go to [MongoDB Atlas](https://cloud.mongodb.com/)
2. Sign up for a free account
3. Create a new cluster (free tier works fine)
4. Wait for cluster to be provisioned

## 2. Configure Database Access

1. Go to **Database Access** in the left sidebar
2. Click **Add New Database User**
3. Create a user with **Read and write to any database** privileges
4. Note down the username and password

## 3. Configure Network Access

1. Go to **Network Access** in the left sidebar
2. Click **Add IP Address**
3. Either add your current IP or click **Allow Access from Anywhere** (0.0.0.0/0) for development

## 4. Get Connection String

1. Go to **Clusters** and click **Connect** on your cluster
2. Choose **Connect your application**
3. Copy the connection string
4. Replace `<password>` with your database user password
5. Replace `<dbname>` with `vector-search`

Your connection string should look like:
```
mongodb+srv://username:password@cluster0.abc123.mongodb.net/vector-search?retryWrites=true&w=majority
```

## 5. Create Search Indexes

### Vector Search Index

1. Go to your cluster and click **Search**
2. Click **Create Search Index**
3. Choose **Vector Search**
4. Select your database: `vector-search`
5. Select your collection: `articles`
6. Use this configuration:

```json
{
  "fields": [
    {
      "numDimensions": 384,
      "path": "contentVector",
      "similarity": "cosine",
      "type": "vector"
    },
    {
      "path": "languageCode",
      "type": "filter"
    },
    {
      "path": "wordCount",
      "type": "filter"
    }
  ]
}
```

7. Name it: `vector_index`
8. Click **Create Search Index**

### Atlas Search Index

1. In the same **Search** section, click **Create Search Index**
2. Choose **Atlas Search**
3. Select your database: `vector-search`
4. Select your collection: `articles`
5. Use this configuration:

```json
{
  "mappings": {
    "dynamic": false,
    "fields": {
      "title": {
        "type": "text",
        "analyzer": "lucene.standard"
      },
      "content": {
        "type": "text",
        "analyzer": "lucene.standard"
      },
      "languageCode": {
        "type": "token"
      },
      "wordCount": {
        "type": "number"
      }
    }
  }
}
```

6. Name it: `search-index`
7. Click **Create Search Index**

## 6. Wait for Indexes

Both indexes will take a few minutes to build. You can check their status in the **Search** tab.

## 7. Configure Environment

Create a `.env` file in your project root:

```env
MONGODB_URI=mongodb+srv://username:password@cluster0.abc123.mongodb.net/vector-search?retryWrites=true&w=majority
GUARDIAN_API_KEY=your-guardian-api-key-here
```

## 8. Get Guardian API Key (Optional)

1. Go to [The Guardian Open Platform](https://open-platform.theguardian.com/)
2. Click **Register for an API key**
3. Fill out the form (it's free)
4. You'll receive an API key by email
5. Add it to your `.env` file

## 9. Test Your Setup

Run the application:

```bash
npm run dev
```

- Go to http://localhost:3000
- Check the **Admin** tab to see if it connects to MongoDB
- If you have articles, try a search
- If you have a Guardian API key, try fetching some articles

## Troubleshooting

### Connection Issues
- Check your IP whitelist in Network Access
- Verify username/password in connection string
- Ensure the database name is `vector-search`

### Search Not Working
- Wait for indexes to finish building (check Search tab in Atlas)
- Verify index names match exactly: `vector_index` and `search-index`
- Check that you have articles with embeddings generated

### No Search Results
- Try generating embeddings in the Admin tab
- Verify articles exist by checking the statistics
- Try different search terms

## MongoDB Atlas Free Tier Limits

- 512 MB storage
- Shared cluster
- No backup/restore
- Perfect for development and small demos

This is sufficient for thousands of articles with embeddings!