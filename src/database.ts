import { MongoClient, Db, Collection, InsertManyResult, ObjectId } from 'mongodb';
import { Article, VectorSearchResult, SearchQuery } from './types';
import { ArticleModel } from './models/Article';

export class DatabaseService {
  private client: MongoClient;
  private db: Db | null = null;
  private articlesCollection: Collection<any> | null = null;

  constructor(connectionString: string) {
    this.client = new MongoClient(connectionString);
  }

  /**
   * Connect to MongoDB Atlas
   */
  async connect(): Promise<void> {
    try {
      await this.client.connect();
      console.log('Connected to MongoDB Atlas');
      
      const dbName = process.env.DATABASE_NAME || 'vector_demo';
      const collectionName = process.env.COLLECTION_NAME || 'articles';
      
      this.db = this.client.db(dbName);
      this.articlesCollection = this.db.collection(collectionName);
    } catch (error) {
      console.error('Failed to connect to MongoDB:', error);
      throw error;
    }
  }

  /**
   * Disconnect from MongoDB
   */
  async disconnect(): Promise<void> {
    await this.client.close();
    console.log('Disconnected from MongoDB');
  }

  /**
   * Insert articles into the collection
   */
  async insertArticles(articles: ArticleModel[]): Promise<InsertManyResult> {
    if (!this.articlesCollection) {
      throw new Error('Database not connected');
    }

    const documents = articles.map(article => article.toDocument());
    return await this.articlesCollection.insertMany(documents);
  }

  /**
   * Update articles with their embedding vectors
   */
  async updateArticleEmbeddings(articleId: string, vector: number[]): Promise<void> {
    if (!this.articlesCollection) {
      throw new Error('Database not connected');
    }
  
    const res = await this.articlesCollection.updateOne(
      { _id: new ObjectId(articleId)},
      { $set: { contentVector: vector } }
    );
    console.log(`Updated embedding for article: ${articleId}`, vector.length);
  }

  /**
   * Create vector search index
   */
  async createVectorSearchIndex(): Promise<void> {
    if (!this.db) {
      throw new Error('Database not connected');
    }

    const indexName = 'vector_index';
    const collectionName = process.env.COLLECTION_NAME || 'articles';

    try {
      await this.db.command({
        createSearchIndexes: collectionName,
        indexes: [
          {
            name: indexName,
            definition: {
              mappings: {
                dynamic: false,
                fields: {
                  contentVector: {
                    type: 'knnVector',
                    dimensions: 384,
                    similarity: 'cosine'
                  },
                  languageCode: {
                    type: 'token'
                  },
                  topics: {
                    type: 'token'
                  },
                  domain: {
                    type: 'token'
                  }
                }
              }
            }
          }
        ]
      });
      console.log(`Vector search index '${indexName}' created successfully`);
    } catch (error) {
      if (error instanceof Error && error.message.includes('already exists')) {
        console.log(`Vector search index '${indexName}' already exists`);
      } else {
        console.error('Failed to create vector search index:', error);
        throw error;
      }
    }
  }

  /**
   * Perform vector search using MongoDB Atlas Vector Search
   */
  async vectorSearch(query: SearchQuery, queryVector: number[]): Promise<VectorSearchResult[]> {
    if (!this.articlesCollection) {
      throw new Error('Database not connected');
    }

    const pipeline: any[] = [
      {
        $vectorSearch: {
          index: 'vector_index',
          path: 'contentVector',
          queryVector: queryVector,
          numCandidates: (query.limit || 10) * 10,
          limit: query.limit || 10
        }
      }
    ];

    // Add filters if specified
    const matchFilters: any = {};
    
    if (query.languageFilter) {
      matchFilters.languageCode = query.languageFilter;
    }
    
    if (query.topicsFilter && query.topicsFilter.length > 0) {
      matchFilters.topics = { $in: query.topicsFilter };
    }
    
    if (query.domainFilter) {
      matchFilters.domain = query.domainFilter;
    }

    if (Object.keys(matchFilters).length > 0) {
      pipeline.push({ $match: matchFilters });
    }

    // Add score and article data
    pipeline.push({
      $addFields: {
        score: { $meta: 'vectorSearchScore' }
      }
    });

    // Filter by similarity threshold if specified
    if (query.similarityThreshold) {
      pipeline.push({
        $match: {
          score: { $gte: query.similarityThreshold }
        }
      });
    }

    const results = await this.articlesCollection.aggregate(pipeline).toArray();

    return results.map(doc => ({
      article: ArticleModel.fromDocument(doc).toDocument(),
      score: doc.score
    }));
  }

  /**
   * Get articles without embeddings
   */
  async getArticlesWithoutEmbeddings(limit: number = 100): Promise<ArticleModel[]> {
    if (!this.articlesCollection) {
      throw new Error('Database not connected');
    }

    const documents = await this.articlesCollection
      .find({
        $or: [
          { contentVector: { $exists: false } },
          { contentVector: null },
          { contentVector: [] }
        ]
      })
      .limit(limit)
      .toArray();

    return documents.map(doc => ArticleModel.fromDocument(doc));
  }

  /**
   * Check if collection has any articles
   */
  async hasArticles(): Promise<boolean> {
    if (!this.articlesCollection) {
      throw new Error('Database not connected');
    }

    const count = await this.articlesCollection.countDocuments({}, { limit: 1 });
    return count > 0;
  }

  /**
   * Get count of articles without embeddings
   */
  async getArticlesWithoutEmbeddingsCount(): Promise<number> {
    if (!this.articlesCollection) {
      throw new Error('Database not connected');
    }

    return await this.articlesCollection.countDocuments({
      $or: [
        { contentVector: { $exists: false } },
        { contentVector: null },
        { contentVector: [] }
      ]
    });
  }

  /**
   * Get collection statistics
   */
  async getCollectionStats(): Promise<any> {
    if (!this.articlesCollection) {
      throw new Error('Database not connected');
    }

    const totalCount = await this.articlesCollection.countDocuments();
    const withEmbeddings = await this.articlesCollection.countDocuments({
      contentVector: { $exists: true, $ne: null, $not: { $size: 0 } }
    });

    const languageStats = await this.articlesCollection.aggregate([
      { $group: { _id: '$languageCode', count: { $sum: 1 } } },
      { $sort: { count: -1 } }
    ]).toArray();

    const domainStats = await this.articlesCollection.aggregate([
      { $group: { _id: '$domain', count: { $sum: 1 } } },
      { $sort: { count: -1 } },
      { $limit: 10 }
    ]).toArray();

    return {
      totalArticles: totalCount,
      articlesWithEmbeddings: withEmbeddings,
      embeddingProgress: totalCount > 0 ? (withEmbeddings / totalCount * 100).toFixed(1) : '0',
      languageDistribution: languageStats,
      topDomains: domainStats
    };
  }

  /**
   * Get articles by language with pagination
   */
  async getArticlesByLanguage(
    languageCode: string, 
    limit: number = 50, 
    skip: number = 0
  ): Promise<ArticleModel[]> {
    if (!this.articlesCollection) {
      throw new Error('Database not connected');
    }

    const documents = await this.articlesCollection
      .find({ languageCode })
      .skip(skip)
      .limit(limit)
      .toArray();

    return documents.map(doc => ArticleModel.fromDocument(doc));
  }

  /**
   * Get count of articles by language
   */
  async getArticleCountByLanguage(languageCode: string): Promise<number> {
    if (!this.articlesCollection) {
      throw new Error('Database not connected');
    }

    return await this.articlesCollection.countDocuments({ languageCode });
  }

  /**
   * Clear all articles from the collection
   */
  async clearArticles(): Promise<void> {
    if (!this.articlesCollection) {
      throw new Error('Database not connected');
    }

    await this.articlesCollection.deleteMany({});
    console.log('All articles cleared from the collection');
  }
}
