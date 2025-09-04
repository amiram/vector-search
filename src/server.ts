import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { DatabaseService } from './database';
import { EmbeddingService } from './embeddings';
// Snippet generation utilities
interface SnippetResult {
  snippet: string;
  highlightedSnippet: string;
  hasMatch: boolean;
}

function generateContextualSnippet(
  text: string, 
  searchTerm: string, 
  maxLength: number = 300,
  isHtml: boolean = false
): SnippetResult {
  if (!text || !searchTerm) {
    const truncated = text ? text.substring(0, maxLength) + (text.length > maxLength ? '...' : '') : '';
    return {
      snippet: truncated,
      highlightedSnippet: truncated,
      hasMatch: false
    };
  }

  const lowerText = text.toLowerCase();
  const lowerSearchTerm = searchTerm.toLowerCase();
  const index = lowerText.indexOf(lowerSearchTerm);

  if (index === -1) {
    const truncated = text.substring(0, maxLength) + (text.length > maxLength ? '...' : '');
    return {
      snippet: truncated,
      highlightedSnippet: truncated,
      hasMatch: false
    };
  }

  const start = Math.max(0, index - Math.floor((maxLength - searchTerm.length) / 2));
  const end = Math.min(text.length, start + maxLength);
  
  let snippet = text.substring(start, end);
  if (start > 0) snippet = '...' + snippet;
  if (end < text.length) snippet = snippet + '...';

  const regex = new RegExp(`(${escapeRegex(searchTerm)})`, 'gi');
  const highlightedSnippet = isHtml 
    ? snippet.replace(regex, '<mark>$1</mark>')
    : snippet.replace(regex, '**$1**');

  return {
    snippet,
    highlightedSnippet,
    hasMatch: true
  };
}

function generateAtlasHighlightSnippet(
  highlights: any[],
  originalText: string,
  maxLength: number = 300,
  isHtml: boolean = false
): SnippetResult {
  if (!highlights || highlights.length === 0) {
    const truncated = originalText.substring(0, maxLength) + (originalText.length > maxLength ? '...' : '');
    return {
      snippet: truncated,
      highlightedSnippet: truncated,
      hasMatch: false
    };
  }

  let highlightedText = '';
  let hasMatch = false;

  for (const highlight of highlights) {
    if (highlight.texts && highlight.texts.length > 0) {
      for (const textObj of highlight.texts) {
        if (textObj.type === 'hit') {
          highlightedText += isHtml ? `<mark>${textObj.value}</mark>` : `**${textObj.value}**`;
          hasMatch = true;
        } else {
          highlightedText += textObj.value;
        }
      }
      highlightedText += ' ';
    }
  }

  if (highlightedText.length > maxLength) {
    highlightedText = highlightedText.substring(0, maxLength) + '...';
  }

  return {
    snippet: highlightedText.replace(/<mark>|<\/mark>|\*\*/g, ''),
    highlightedSnippet: highlightedText.trim(),
    hasMatch
  };
}

function escapeRegex(string: string): string {
  return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3001;

// Middleware
app.use(cors());
app.use(express.json());

// Services
let dbService: DatabaseService;
let embeddingService: EmbeddingService;


interface SearchFilters {
  languageCode?: string;
  minWordCount?: number;
}

interface SearchResult {
  _id: string;
  title: string;
  content: string;
  snippet: string;
  publishDate: Date;
  languageCode: string;
  authorName: string;
  domain: string;
  wordCount: number;
  topics: string[];
  url?: string;
  score?: number;
  highlights?: string[];
}

interface SearchResponse {
  method: string;
  query: string;
  filters: SearchFilters;
  results: SearchResult[];
  totalResults: number;
  executionTime: number;
}

/**
 * Build MongoDB filter query
 */
function buildMongoFilter(filters: SearchFilters): any {
  const filter: any = {};
  
  if (filters.languageCode) {
    filter.languageCode = filters.languageCode;
  }
  
  if (filters.minWordCount && filters.minWordCount > 0) {
    filter.wordCount = { $gte: filters.minWordCount };
  }
  
  return filter;
}

/**
 * Simple MongoDB regex search with case insensitivity
 */
async function performMongoDBSearch(
  searchTerm: string, 
  filters: SearchFilters,
  limit: number = 10
): Promise<{results: SearchResult[], mongoCommand: any}> {
  if (!dbService['articlesCollection']) {
    throw new Error('Database not connected');
  }

  // Simple case-insensitive regex for the whole search term
  const searchRegex = new RegExp(escapeRegex(searchTerm), 'i');

  // Build filter
  const filter = buildMongoFilter(filters);
  
  // Add text search to filter
  filter.$or = [
    { title: searchRegex },
    { content: searchRegex }
  ];

  // Create the actual MongoDB command that will be sent
  const mongoCommand = {
    find: 'articles',
    filter: filter,
    limit: limit
  };

  const documents = await dbService['articlesCollection']
    .find(filter)
    .limit(limit)
    .toArray();

  const results = documents.map(doc => ({
    _id: doc._id.toString(),
    title: doc.title,
    content: doc.content,
    snippet: generateContextualSnippet(doc.content, searchTerm, 300, true).highlightedSnippet,
    publishDate: doc.publishDate,
    languageCode: doc.languageCode,
    authorName: doc.authorName,
    domain: doc.domain,
    wordCount: doc.wordCount,
    topics: doc.topics || [],
    url: doc.url
  }));

  return { results, mongoCommand };
}

/**
 * Atlas Lucene search with flexible word order and gaps
 */
async function performAtlasSearch(
  searchTerm: string,
  filters: SearchFilters,
  limit: number = 10
): Promise<{results: SearchResult[], mongoCommand: any}> {
  if (!dbService['articlesCollection']) {
    throw new Error('Database not connected');
  }

  // Build aggregation pipeline
  const pipeline: any[] = [
    {
      $search: {
        index: 'search-index',
        compound: {
          must: [
            {
              text: {
                query: searchTerm,
                path: ['title', 'content'],
                fuzzy: {
                  maxEdits: 1
                }
              }
            }
          ],
          filter: []
        },
        highlight: {
          path: ['title', 'content']
        }
      }
    }
  ];

  // Add language filter
  if (filters.languageCode) {
    pipeline[0].$search.compound.filter.push({
      equals: {
        path: 'languageCode',
        value: filters.languageCode
      }
    });
  }

  // Add word count filter
  if (filters.minWordCount && filters.minWordCount > 0) {
    pipeline[0].$search.compound.filter.push({
      range: {
        path: 'wordCount',
        gte: filters.minWordCount
      }
    });
  }

  // Add projection and limit
  pipeline.push(
    {
      $addFields: {
        score: { $meta: 'searchScore' },
        highlights: { $meta: 'searchHighlights' }
      }
    },
    { $limit: limit }
  );

  // Create the actual MongoDB command that will be sent
  const mongoCommand = {
    aggregate: 'articles',
    pipeline: pipeline,
    cursor: {}
  };

  const results = await dbService['articlesCollection'].aggregate(pipeline).toArray();

  const searchResults = results.map(doc => ({
    _id: doc._id.toString(),
    title: doc.title,
    content: doc.content,
    snippet: generateAtlasHighlightSnippet(
      doc.highlights || [],
      doc.content,
      300,
      true
    ).highlightedSnippet,
    publishDate: doc.publishDate,
    languageCode: doc.languageCode,
    authorName: doc.authorName,
    domain: doc.domain,
    wordCount: doc.wordCount,
    topics: doc.topics || [],
    url: doc.url,
    score: doc.score,
    highlights: doc.highlights
  }));

  return { results: searchResults, mongoCommand };
}

/**
 * Vector search with filters
 */
async function performVectorSearch(
  searchTerm: string,
  filters: SearchFilters,
  limit: number = 10
): Promise<{results: SearchResult[], mongoCommand: any}> {
  if (!dbService['articlesCollection']) {
    throw new Error('Database not connected');
  }

  // Generate embedding for search term
  const embedding = await embeddingService.generateEmbedding(searchTerm);
  
  if (!embedding.vector || embedding.vector.length === 0) {
    throw new Error('Failed to generate embedding for search term');
  }

  // Build aggregation pipeline
  const pipeline: any[] = [
    {
      $vectorSearch: {
        index: 'vector_index',
        path: 'contentVector',
        queryVector: embedding.vector,
        numCandidates: 100,
        limit: limit
      }
    }
  ];

  // Add filters after vector search
  const matchFilters: any = {};
  
  if (filters.languageCode) {
    matchFilters.languageCode = filters.languageCode;
  }
  
  if (filters.minWordCount && filters.minWordCount > 0) {
    matchFilters.wordCount = { $gte: filters.minWordCount };
  }

  if (Object.keys(matchFilters).length > 0) {
    pipeline.push({ $match: matchFilters });
  }

  // Add score and limit again after filtering
  pipeline.push(
    {
      $addFields: {
        score: { $meta: 'vectorSearchScore' }
      }
    },
    { $limit: limit }
  );

  // Create the actual MongoDB command that will be sent (with redacted vector)
  const mongoCommand = {
    aggregate: 'articles',
    pipeline: pipeline.map(stage => {
      if (stage.$vectorSearch) {
        return {
          $vectorSearch: {
            ...stage.$vectorSearch,
            queryVector: '[REDACTED - 384 dimensions]'
          }
        };
      }
      return stage;
    }),
    cursor: {}
  };

  const results = await dbService['articlesCollection'].aggregate(pipeline).toArray();

  const searchResults = results.map(doc => ({
    _id: doc._id.toString(),
    title: doc.title,
    content: doc.content,
    snippet: doc.content.substring(0, 300) + (doc.content.length > 300 ? '...' : ''),
    publishDate: doc.publishDate,
    languageCode: doc.languageCode,
    authorName: doc.authorName,
    domain: doc.domain,
    wordCount: doc.wordCount,
    topics: doc.topics || [],
    url: doc.url,
    score: doc.score
  }));

  return { results: searchResults, mongoCommand };
}

/**
 * Main search route
 */
app.get('/api/search', async (req, res) => {
  try {
    const { searchTerm, languageCode, minWordCount, maxResults, methods } = req.query;

    // Validate required parameters
    if (!searchTerm || typeof searchTerm !== 'string') {
      return res.status(400).json({
        error: 'searchTerm is required and must be a string'
      });
    }

    // Parse filters
    const filters: SearchFilters = {};
    
    if (languageCode && typeof languageCode === 'string' && languageCode.trim()) {
      filters.languageCode = languageCode.trim();
    }
    
    if (minWordCount) {
      const parsedMinWordCount = parseInt(minWordCount as string);
      if (!isNaN(parsedMinWordCount) && parsedMinWordCount > 0) {
        filters.minWordCount = parsedMinWordCount;
      }
    }

    // Parse max results
    let limit = 10; // default
    if (maxResults) {
      const parsedMaxResults = parseInt(maxResults as string);
      if (!isNaN(parsedMaxResults) && parsedMaxResults > 0 && parsedMaxResults <= 100) {
        limit = parsedMaxResults;
      }
    }

    // Parse search methods
    const selectedMethods = methods ? (methods as string).split(',') : ['mongodb', 'atlas', 'vector'];
    
    console.log(`🔍 Search request: "${searchTerm}" with filters:`, filters, `methods: ${selectedMethods.join(', ')}`);

    // Perform selected searches sequentially to track execution times
    const startTime = Date.now();
    
    const searchDetails: Array<{method: string, query: any, executionTime: number, results: SearchResult[]}> = [];
    
    if (selectedMethods.includes('mongodb')) {
      const mongoStart = Date.now();
      try {
        const { results, mongoCommand } = await performMongoDBSearch(searchTerm, filters, limit);
        const mongoTime = Date.now() - mongoStart;
        searchDetails.push({
          method: 'mongodb',
          query: {
            type: 'MongoDB Regex',
            mongoCommand,
            searchTerm,
            filters,
            limit
          },
          executionTime: mongoTime,
          results
        });
      } catch (err) {
        console.error('MongoDB search failed:', err);
        searchDetails.push({
          method: 'mongodb',
          query: { type: 'MongoDB Regex', error: err instanceof Error ? err.message : 'Unknown error' },
          executionTime: Date.now() - mongoStart,
          results: []
        });
      }
    }
    
    if (selectedMethods.includes('atlas')) {
      const atlasStart = Date.now();
      try {
        const { results, mongoCommand } = await performAtlasSearch(searchTerm, filters, limit);
        const atlasTime = Date.now() - atlasStart;
        searchDetails.push({
          method: 'atlas',
          query: {
            type: 'Atlas Lucene Search',
            mongoCommand,
            searchTerm,
            filters,
            index: 'search-index',
            limit
          },
          executionTime: atlasTime,
          results
        });
      } catch (err) {
        console.error('Atlas search failed:', err);
        searchDetails.push({
          method: 'atlas',
          query: { type: 'Atlas Lucene Search', error: err instanceof Error ? err.message : 'Unknown error' },
          executionTime: Date.now() - atlasStart,
          results: []
        });
      }
    }
    
    if (selectedMethods.includes('vector')) {
      const vectorStart = Date.now();
      try {
        const { results, mongoCommand } = await performVectorSearch(searchTerm, filters, limit);
        const vectorTime = Date.now() - vectorStart;
        searchDetails.push({
          method: 'vector',
          query: {
            type: 'Vector Semantic Search',
            mongoCommand,
            searchTerm,
            filters,
            index: 'vector_index',
            limit
          },
          executionTime: vectorTime,
          results
        });
      } catch (err) {
        console.error('Vector search failed:', err);
        searchDetails.push({
          method: 'vector',
          query: { type: 'Vector Semantic Search', error: err instanceof Error ? err.message : 'Unknown error' },
          executionTime: Date.now() - vectorStart,
          results: []
        });
      }
    }
    const totalExecutionTime = Date.now() - startTime;

    // Build response based on search details
    const results: any = {};
    
    searchDetails.forEach(detail => {
      results[detail.method] = {
        method: detail.query.type,
        query: detail.query,
        executionTime: detail.executionTime,
        results: detail.results,
        totalResults: detail.results.length
      };
    });

    // Prepare response
    const response = {
      searchTerm,
      filters,
      limit,
      executionTime: totalExecutionTime,
      searchMethods: selectedMethods,
      results
    };

    console.log(`✅ Search completed in ${totalExecutionTime}ms:`);
    searchDetails.forEach(detail => {
      console.log(`   ${detail.method}: ${detail.results.length} results in ${detail.executionTime}ms`);
    });

    res.json(response);

  } catch (error) {
    console.error('Search API error:', error);
    res.status(500).json({
      error: 'Internal server error',
      message: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

/**
 * Health check route
 */
app.get('/api/health', (req, res) => {
  res.json({ 
    status: 'OK', 
    timestamp: new Date().toISOString(),
    services: {
      database: !!dbService,
      embeddings: !!embeddingService
    }
  });
});

/**
 * Get available languages
 */
app.get('/api/languages', async (req, res) => {
  try {
    if (!dbService['articlesCollection']) {
      throw new Error('Database not connected');
    }

    const languages = await dbService['articlesCollection'].distinct('languageCode');
    
    const languageNames: { [key: string]: string } = {
      'en': 'English',
      'es': 'Spanish',
      'fr': 'French',
      'de': 'German',
      'it': 'Italian',
      'pt': 'Portuguese',
      'ru': 'Russian',
      'zh': 'Chinese',
      'ja': 'Japanese',
      'ar': 'Arabic'
    };

    const languageOptions = languages.map(code => ({
      code,
      name: languageNames[code] || code.toUpperCase()
    }));

    res.json(languageOptions);
  } catch (error) {
    console.error('Languages API error:', error);
    res.status(500).json({
      error: 'Failed to fetch languages',
      message: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

/**
 * Get collection statistics
 */
app.get('/api/stats', async (req, res) => {
  try {
    const stats = await dbService.getCollectionStats();
    
    // Get language breakdown
    if (!dbService['articlesCollection']) {
      throw new Error('Database not connected');
    }
    
    const languageStats = await dbService['articlesCollection'].aggregate([
      {
        $group: {
          _id: '$languageCode',
          count: { $sum: 1 },
          withEmbeddings: {
            $sum: {
              $cond: [
                { $and: [
                  { $ne: ['$contentVector', null] },
                  { $ne: ['$contentVector', []] }
                ]},
                1,
                0
              ]
            }
          }
        }
      },
      { $sort: { count: -1 } }
    ]).toArray();

    const languageNames: { [key: string]: string } = {
      'en': 'English',
      'es': 'Spanish',
      'fr': 'French',
      'de': 'German',
      'it': 'Italian',
      'pt': 'Portuguese'
    };

    const languageBreakdown = languageStats.map(stat => ({
      code: stat._id,
      name: languageNames[stat._id] || stat._id.toUpperCase(),
      count: stat.count,
      withEmbeddings: stat.withEmbeddings,
      embeddingProgress: stat.count > 0 ? (stat.withEmbeddings / stat.count * 100).toFixed(1) : '0'
    }));

    res.json({
      ...stats,
      languageBreakdown
    });
  } catch (error) {
    console.error('Stats API error:', error);
    res.status(500).json({
      error: 'Failed to fetch statistics',
      message: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

/**
 * Fetch articles from Guardian API
 */
app.post('/api/fetch-articles', async (req, res) => {
  try {
    const { count = 100, topic } = req.body;

    // Check if Guardian API key is set in environment
    if (!process.env.GUARDIAN_API_KEY) {
      return res.status(400).json({
        error: 'Guardian API key not configured',
        message: 'Please add GUARDIAN_API_KEY to your .env file'
      });
    }

    const topicText = topic ? ` with topic "${topic}"` : '';
    console.log(`🔍 Fetching ${count} articles from Guardian${topicText}...`);

    const { RealArticleFetcher } = await import('./fetch-real-articles');
    const fetcher = new RealArticleFetcher();
    
    const articles = await fetcher.fetchRealArticles(count, topic);
    
    if (articles.length > 0) {
      const insertResult = await dbService.insertArticles(articles);
      
      res.json({
        success: true,
        fetched: articles.length,
        inserted: insertResult.insertedCount,
        message: `Successfully fetched and inserted ${insertResult.insertedCount} articles`
      });
    } else {
      res.json({
        success: false,
        message: 'No articles were fetched. Please check your Guardian API key in the .env file.'
      });
    }

  } catch (error) {
    console.error('Fetch articles API error:', error);
    
    // Provide helpful error messages
    let errorMessage = 'Failed to fetch articles';
    if (error instanceof Error) {
      if (error.message.includes('401') || error.message.includes('Unauthorized')) {
        errorMessage = 'Invalid Guardian API key. Please check your GUARDIAN_API_KEY in the .env file.';
      } else if (error.message.includes('GUARDIAN_API_KEY')) {
        errorMessage = 'Guardian API key not found. Please add GUARDIAN_API_KEY to your .env file.';
      } else {
        errorMessage = error.message;
      }
    }
    
    res.status(500).json({
      error: 'Failed to fetch articles',
      message: errorMessage
    });
  }
});

/**
 * Generate embeddings for articles without vectors
 */
app.post('/api/generate-embeddings', async (req, res) => {
  try {
    const articlesWithoutEmbeddings = await dbService.getArticlesWithoutEmbeddingsCount();
    
    if (articlesWithoutEmbeddings === 0) {
      return res.json({
        success: true,
        message: 'All articles already have embeddings',
        processed: 0
      });
    }

    console.log(`🧠 Generating embeddings for ${articlesWithoutEmbeddings} articles...`);

    let processed = 0;
    const batchSize = 20;

    // Set up Server-Sent Events for real-time progress
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Cache-Control'
    });

    const sendProgress = (data: any) => {
      res.write(`data: ${JSON.stringify(data)}\n\n`);
    };

    sendProgress({
      type: 'start',
      total: articlesWithoutEmbeddings,
      message: `Starting to generate ${articlesWithoutEmbeddings} embeddings...`
    });

    while (true) {
      const articles = await dbService.getArticlesWithoutEmbeddings(batchSize);
      
      if (articles.length === 0) {
        break;
      }

      const contents = articles.map(article => 
        `${article.title}\n\n${article.content.substring(0, 1000)}`
      );

      const embeddings = await embeddingService.generateBatchEmbeddings(contents, 5);

      for (let i = 0; i < articles.length; i++) {
        const article = articles[i];
        const embedding = embeddings[i];

        if (embedding.vector && embedding.vector.length > 0) {
          await dbService.updateArticleEmbeddings(
            article.toDocument()._id,
            embedding.vector
          );
        }
      }

      processed += articles.length;
      const progress = ((processed / articlesWithoutEmbeddings) * 100).toFixed(1);
      
      sendProgress({
        type: 'progress',
        processed,
        total: articlesWithoutEmbeddings,
        progress: parseFloat(progress),
        message: `Generated embeddings for ${processed}/${articlesWithoutEmbeddings} articles (${progress}%)`
      });

      await new Promise(resolve => setTimeout(resolve, 100));
    }

    sendProgress({
      type: 'complete',
      processed,
      message: `Successfully generated embeddings for ${processed} articles!`
    });

    res.end();

  } catch (error) {
    console.error('Generate embeddings API error:', error);
    res.write(`data: ${JSON.stringify({
      type: 'error',
      error: error instanceof Error ? error.message : 'Unknown error'
    })}\n\n`);
    res.end();
  }
});

/**
 * Initialize services and start server
 */
async function startServer() {
  try {
    // Initialize database service
    const mongoUri = process.env.MONGODB_URI;
    if (!mongoUri) {
      throw new Error('MONGODB_URI environment variable is required');
    }

    dbService = new DatabaseService(mongoUri);
    await dbService.connect();
    console.log('✅ Connected to MongoDB Atlas');

    // Initialize embedding service
    embeddingService = new EmbeddingService();
    console.log('✅ Embedding service initialized');

    // Start server
    app.listen(PORT, () => {
      console.log(`🚀 Server running on http://localhost:${PORT}`);
      console.log(`📊 API endpoints:`);
      console.log(`   GET /api/search?searchTerm=...&languageCode=...&minWordCount=...`);
      console.log(`   GET /api/health`);
      console.log(`   GET /api/languages`);
    });

  } catch (error) {
    console.error('❌ Failed to start server:', error);
    process.exit(1);
  }
}

// Graceful shutdown
process.on('SIGINT', async () => {
  console.log('\n🛑 Shutting down server...');
  
  if (dbService) {
    await dbService.disconnect();
    console.log('✅ Database disconnected');
  }
  
  process.exit(0);
});

// Start the server
if (require.main === module) {
  startServer().catch(console.error);
}

export { app, startServer };
