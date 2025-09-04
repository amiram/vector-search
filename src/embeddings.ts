import dotenv from 'dotenv';
import { pipeline } from '@xenova/transformers';
import OpenAI from 'openai';
import { EmbeddingResponse } from './types';

// Load environment variables
dotenv.config();

export class EmbeddingService {
  private localModel: any = null;
  private openaiClient: OpenAI | null = null;

  constructor() {
    // Initialize OpenAI client if API key is available
    if (process.env.OPENAI_API_KEY) {
      this.openaiClient = new OpenAI({
        apiKey: process.env.OPENAI_API_KEY
      });
    }
  }

  /**
   * Initialize the local embedding model (Xenova Transformers)
   */
  async initializeLocalModel(): Promise<void> {
    if (!this.localModel) {
      console.log('Loading local embedding model...');
      this.localModel = await pipeline(
        'feature-extraction',
        'Xenova/all-MiniLM-L6-v2'
      );
      console.log('Local embedding model loaded successfully');
    }
  }

  /**
   * Generate embeddings using OpenAI API (if available)
   */
  async generateOpenAIEmbedding(text: string): Promise<EmbeddingResponse> {
    if (!this.openaiClient) {
      return { vector: [], error: 'OpenAI API key not configured' };
    }

    try {
      const response = await this.openaiClient.embeddings.create({
        model: 'text-embedding-3-small',
        input: text.substring(0, 8000), // Limit text length
        encoding_format: 'float'
      });

      return {
        vector: response.data[0].embedding
      };
    } catch (error) {
      console.error('OpenAI embedding error:', error);
      return {
        vector: [],
        error: `OpenAI API error: ${error instanceof Error ? error.message : 'Unknown error'}`
      };
    }
  }

  /**
   * Generate embeddings using local model (Xenova Transformers)
   */
  async generateLocalEmbedding(text: string): Promise<EmbeddingResponse> {
    try {
      await this.initializeLocalModel();
      
      if (!this.localModel) {
        return { vector: [], error: 'Failed to initialize local model' };
      }

      // Limit text length for processing
      const processedText = text.substring(0, 512);
      
      const result = await this.localModel(processedText, {
        pooling: 'mean',
        normalize: true
      });

      // Convert tensor to array
      const embedding = Array.from(result.data as Float32Array);
      
      return { vector: embedding };
    } catch (error) {
      console.error('Local embedding error:', error);
      return {
        vector: [],
        error: `Local model error: ${error instanceof Error ? error.message : 'Unknown error'}`
      };
    }
  }

  /**
   * Generate embeddings (tries OpenAI first, falls back to local model)
   */
  async generateEmbedding(text: string): Promise<EmbeddingResponse> {
    // Try OpenAI first if available
    if (this.openaiClient) {
      const openaiResult = await this.generateOpenAIEmbedding(text);
      if (openaiResult.vector.length > 0) {
        return openaiResult;
      }
    }

    // Fallback to local model
    return await this.generateLocalEmbedding(text);
  }

  /**
   * Generate embeddings for multiple texts in batch
   */
  async generateBatchEmbeddings(texts: string[], batchSize: number = 10): Promise<EmbeddingResponse[]> {
    const results: EmbeddingResponse[] = [];
    
    for (let i = 0; i < texts.length; i += batchSize) {
      const batch = texts.slice(i, i + batchSize);
      console.log(`Processing embedding batch ${Math.floor(i / batchSize) + 1}/${Math.ceil(texts.length / batchSize)}`);
      
      const batchPromises = batch.map(text => this.generateEmbedding(text));
      const batchResults = await Promise.all(batchPromises);
      results.push(...batchResults);
      
      // Small delay to avoid overwhelming the API
      if (i + batchSize < texts.length) {
        await new Promise(resolve => setTimeout(resolve, 100));
      }
    }
    
    return results;
  }

  /**
   * Calculate cosine similarity between two vectors
   */
  static cosineSimilarity(vectorA: number[], vectorB: number[]): number {
    if (vectorA.length !== vectorB.length) {
      throw new Error('Vectors must have the same length');
    }

    let dotProduct = 0;
    let normA = 0;
    let normB = 0;

    for (let i = 0; i < vectorA.length; i++) {
      dotProduct += vectorA[i] * vectorB[i];
      normA += vectorA[i] * vectorA[i];
      normB += vectorB[i] * vectorB[i];
    }

    normA = Math.sqrt(normA);
    normB = Math.sqrt(normB);

    if (normA === 0 || normB === 0) {
      return 0;
    }

    return dotProduct / (normA * normB);
  }
}
