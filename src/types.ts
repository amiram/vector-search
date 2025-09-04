export interface Article {
  _id?: string;
  title: string;
  content: string;
  publishDate: Date;
  languageCode: string;
  authorName: string;
  domain: string;
  wordCount: number;
  topics: string[];
  url?: string;
  contentVector?: number[];
}

export interface VectorSearchResult {
  article: Article;
  score: number;
}

export interface SearchQuery {
  text: string;
  limit?: number;
  similarityThreshold?: number;
  languageFilter?: string;
  topicsFilter?: string[];
  domainFilter?: string;
}

export interface EmbeddingResponse {
  vector: number[];
  error?: string;
}
