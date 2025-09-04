import dotenv from 'dotenv';
import { ArticleModel } from './models/Article';
import { Article } from './types';

dotenv.config();

// Guardian API interfaces
interface GuardianArticle {
  id: string;
  webTitle: string;
  webUrl: string;
  webPublicationDate: string;
  sectionName: string;
  fields?: {
    bodyText?: string;
    wordcount?: string;
    byline?: string;
  };
  tags?: Array<{
    webTitle: string;
    type: string;
  }>;
}

interface GuardianResponse {
  response: {
    status: string;
    results: GuardianArticle[];
  };
}

export class RealArticleFetcher {
  private guardianApiKey: string | undefined;

  constructor() {
    this.guardianApiKey = process.env.GUARDIAN_API_KEY;
  }

  /**
   * Fetch articles from The Guardian API with pagination support
   */
  async fetchFromGuardian(
    query: string = 'technology OR science OR business',
    totalArticles: number = 50
  ): Promise<ArticleModel[]> {
    if (!this.guardianApiKey) {
      throw new Error('GUARDIAN_API_KEY environment variable is required');
    }

    const articles: ArticleModel[] = [];
    const baseUrl = 'https://content.guardianapis.com/search';
    const maxPageSize = 50; // Guardian API limit
    let page = 1;
    
    try {
      console.log(`Fetching ${totalArticles} articles from The Guardian: ${query}`);
      
      while (articles.length < totalArticles) {
        const remainingArticles = totalArticles - articles.length;
        const pageSize = Math.min(maxPageSize, remainingArticles);
        
        const url = new URL(baseUrl);
        url.searchParams.set('q', query);
        url.searchParams.set('page-size', pageSize.toString());
        url.searchParams.set('page', page.toString());
        url.searchParams.set('show-fields', 'bodyText,wordcount,byline');
        url.searchParams.set('show-tags', 'keyword');
        url.searchParams.set('api-key', this.guardianApiKey);

        console.log(`Fetching page ${page} (${pageSize} articles) for: ${query}`);
        const response = await fetch(url.toString());
        
        if (!response.ok) {
          throw new Error(`Guardian API error: ${response.status} ${response.statusText}`);
        }

        const data: GuardianResponse = await response.json() as GuardianResponse;
        
        if (data.response.status !== 'ok') {
          throw new Error(`Guardian API returned status: ${data.response.status}`);
        }

        console.log(`Found ${data.response.results.length} articles on page ${page}`);

        // If no results on this page, break the loop
        if (data.response.results.length === 0) {
          console.log(`No more articles available for query: ${query}`);
          break;
        }

        for (const guardianArticle of data.response.results) {
          if (!guardianArticle.webTitle || !guardianArticle.fields?.bodyText) continue;

          // Extract topics from tags
          const topics = guardianArticle.tags
            ?.filter(tag => tag.type === 'keyword')
            ?.map(tag => tag.webTitle)
            ?.slice(0, 5) || [guardianArticle.sectionName];

          const content = guardianArticle.fields.bodyText;
          const wordCount = content.trim().split(/\s+/).filter(word => word.length > 0).length;

          const articleData: Omit<Article, '_id'> = {
            title: guardianArticle.webTitle,
            content: content,
            publishDate: new Date(guardianArticle.webPublicationDate),
            languageCode: 'en',
            authorName: guardianArticle.fields.byline || 'The Guardian',
            domain: 'theguardian.com',
            wordCount: wordCount,
            topics: topics,
            url: guardianArticle.webUrl
          };

          articles.push(ArticleModel.create(articleData));
          
          // Break if we've reached the target count
          if (articles.length >= totalArticles) {
            break;
          }
        }

        page++;
        
        // Rate limiting delay between pages
        if (articles.length < totalArticles && data.response.results.length > 0) {
          await new Promise(resolve => setTimeout(resolve, 1000));
        }
      }

      console.log(`✅ Successfully fetched ${articles.length} articles for: ${query}`);
      return articles;
    } catch (error) {
      console.error('Error fetching from Guardian API:', error);
      throw error;
    }
  }

  /**
   * Fetch articles from Guardian API
   */
  async fetchRealArticles(totalCount: number = 10000, topic?: string): Promise<ArticleModel[]> {
    if (!this.guardianApiKey) {
      throw new Error('GUARDIAN_API_KEY environment variable is required');
    }

    const articles: ArticleModel[] = [];
    
    // Use provided topic or default queries
    const queries = topic ? [topic] : [
      'artificial intelligence',
      'machine learning', 
      'web development',
      'cybersecurity',
      'climate change',
      'renewable energy',
      'cryptocurrency',
      'startup business',
      'health technology',
      'space exploration',
      'biotechnology',
      'robotics',
      'blockchain',
      'quantum computing',
      'electric vehicles'
    ];

    try {
      if (topic) {
        // For a specific topic, fetch all requested articles for that topic
        const topicInfo = `for topic "${topic}"`;
        console.log(`🔍 Fetching ${totalCount} articles from Guardian API ${topicInfo}...`);
        
        try {
          const guardianArticles = await this.fetchFromGuardian(topic, totalCount);
          articles.push(...guardianArticles);
          console.log(`✅ Got ${guardianArticles.length} Guardian articles for topic: ${topic}`);
        } catch (error) {
          console.warn(`Failed to fetch Guardian articles for ${topic}:`, error instanceof Error ? error.message : error);
        }
      } else {
        // For multiple topics, distribute articles across different queries
        const maxQueries = Math.min(queries.length, Math.ceil(totalCount / 50));
        
        console.log(`🔍 Fetching ${totalCount} articles from Guardian API with ${maxQueries} queries...`);
        
        for (let i = 0; i < maxQueries && articles.length < totalCount; i++) {
          const query = queries[i % queries.length];
          const batchSize = Math.min(50, totalCount - articles.length);
          
          console.log(`Fetching ${batchSize} Guardian articles for: ${query}`);
          
          try {
            const guardianArticles = await this.fetchFromGuardian(query, batchSize);
            articles.push(...guardianArticles);
            console.log(`✅ Got ${guardianArticles.length} Guardian articles (total: ${articles.length})`);
          } catch (error) {
            console.warn(`Failed to fetch Guardian articles for ${query}:`, error instanceof Error ? error.message : error);
          }
          
          // Rate limiting delay between different queries
          if (articles.length < totalCount) {
            await new Promise(resolve => setTimeout(resolve, 1500));
          }
        }
      }
    } catch (error) {
      console.error('Guardian API failed:', error);
      throw error;
    }

    // Remove duplicates based on title similarity
    const uniqueArticles = this.removeDuplicates(articles);
    
    console.log(`Fetched ${uniqueArticles.length} unique articles from Guardian API`);
    
    if (uniqueArticles.length < totalCount * 0.5) {
      console.log(`⚠️  Warning: Only got ${uniqueArticles.length} articles out of ${totalCount} requested (${(uniqueArticles.length/totalCount*100).toFixed(1)}%)`);
      console.log(`💡 The Guardian API may have rate limits or the topic might have limited articles`);
    }
    
    return uniqueArticles.slice(0, totalCount);
  }

  /**
   * Extract domain from URL
   */
  private extractDomain(url: string): string {
    try {
      const urlObj = new URL(url);
      return urlObj.hostname.replace('www.', '');
    } catch {
      return 'unknown.com';
    }
  }

  /**
   * Extract topics from text using simple keyword matching
   */
  private extractTopics(text: string): string[] {
    const topicKeywords: { [key: string]: string[] } = {
      'Technology': ['technology', 'tech', 'software', 'app', 'digital', 'computer', 'internet'],
      'Artificial Intelligence': ['ai', 'artificial intelligence', 'machine learning', 'neural', 'algorithm'],
      'Business': ['business', 'company', 'startup', 'entrepreneur', 'market', 'economy'],
      'Health': ['health', 'medical', 'medicine', 'hospital', 'doctor', 'patient'],
      'Science': ['science', 'research', 'study', 'discovery', 'experiment'],
      'Environment': ['climate', 'environment', 'green', 'renewable', 'carbon', 'sustainability'],
      'Finance': ['finance', 'bank', 'money', 'investment', 'crypto', 'bitcoin'],
      'Politics': ['government', 'politics', 'election', 'policy', 'law'],
      'Sports': ['sport', 'game', 'team', 'player', 'match', 'championship'],
      'Entertainment': ['movie', 'music', 'celebrity', 'entertainment', 'film']
    };

    const lowerText = text.toLowerCase();
    const detectedTopics: string[] = [];

    for (const [topic, keywords] of Object.entries(topicKeywords)) {
      if (keywords.some(keyword => lowerText.includes(keyword))) {
        detectedTopics.push(topic);
      }
    }

    return detectedTopics.length > 0 ? detectedTopics.slice(0, 4) : ['General'];
  }

  /**
   * Remove duplicate articles based on title similarity
   */
  private removeDuplicates(articles: ArticleModel[]): ArticleModel[] {
    const unique: ArticleModel[] = [];
    const seenTitles = new Set<string>();

    for (const article of articles) {
      const normalizedTitle = article.title.toLowerCase().replace(/[^\w\s]/g, '').trim();
      
      if (!seenTitles.has(normalizedTitle)) {
        seenTitles.add(normalizedTitle);
        unique.push(article);
      }
    }

    return unique;
  }
}

// CLI functionality
async function main() {
  const fetcher = new RealArticleFetcher();
  
  try {
    const count = process.argv[2] ? parseInt(process.argv[2]) : 100;
    const articles = await fetcher.fetchRealArticles(count);
    
    console.log(`\nSuccessfully fetched ${articles.length} real articles`);
    console.log('\nSample articles:');
    articles.slice(0, 3).forEach((article, index) => {
      console.log(`\n${index + 1}. ${article.toString()}`);
      console.log(`   Content preview: ${article.content.substring(0, 100)}...`);
    });
    
  } catch (error) {
    console.error('Failed to fetch real articles:', error);
    console.log('\nTo use real articles, add your Guardian API key to your .env file:');
    console.log('GUARDIAN_API_KEY=your_guardian_api_key_here');
  }
}

if (require.main === module) {
  main().catch(console.error);
}
