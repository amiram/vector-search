import { Article } from '../types';

export class ArticleModel {
  constructor(private data: Article) {}

  static create(articleData: Omit<Article, '_id'>): ArticleModel {
    return new ArticleModel(articleData);
  }

  static fromDocument(doc: any): ArticleModel {
    return new ArticleModel({
      _id: doc._id?.toString(),
      title: doc.title,
      content: doc.content,
      publishDate: new Date(doc.publishDate),
      languageCode: doc.languageCode,
      authorName: doc.authorName,
      domain: doc.domain,
      wordCount: doc.wordCount,
      topics: doc.topics,
      url: doc.url,
      contentVector: doc.contentVector
    });
  }

  toDocument(): any {
    return {
      ...this.data,
      publishDate: this.data.publishDate.toISOString()
    };
  }

  get title(): string {
    return this.data.title;
  }

  get content(): string {
    return this.data.content;
  }

  get topics(): string[] {
    return this.data.topics;
  }

  get domain(): string {
    return this.data.domain;
  }

  get wordCount(): number {
    return this.data.wordCount;
  }

  get authorName(): string {
    return this.data.authorName;
  }

  get languageCode(): string {
    return this.data.languageCode;
  }

  get publishDate(): Date {
    return this.data.publishDate;
  }

  get contentVector(): number[] | undefined {
    return this.data.contentVector;
  }

  get url(): string | undefined {
    return this.data.url;
  }

  setContentVector(vector: number[]): void {
    this.data.contentVector = vector;
  }

  toString(): string {
    return `Article(title="${this.title.substring(0, 50)}...", domain="${this.domain}", topics=[${this.topics.join(', ')}])`;
  }
}
