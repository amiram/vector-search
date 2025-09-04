import React, { useState, useEffect } from 'react';
import './App.css';

interface SearchFilters {
  languageCode?: string;
  minWordCount?: number;
}

interface SearchResult {
  _id: string;
  title: string;
  content: string;
  snippet: string;
  publishDate: string;
  languageCode: string;
  authorName: string;
  domain: string;
  wordCount: number;
  topics: string[];
  url?: string;
  score?: number;
  highlights?: string[];
}

interface SearchMethodResult {
  method: string;
  query: any;
  executionTime: number;
  results: SearchResult[];
  totalResults: number;
}

interface SearchResponse {
  searchTerm: string;
  filters: SearchFilters;
  limit: number;
  executionTime: number;
  searchMethods: string[];
  results: {
    mongodb?: SearchMethodResult;
    atlas?: SearchMethodResult;
    vector?: SearchMethodResult;
  };
}

interface Language {
  code: string;
  name: string;
}

interface LanguageBreakdown {
  code: string;
  name: string;
  count: number;
  withEmbeddings: number;
  embeddingProgress: string;
}

interface Stats {
  totalArticles: number;
  articlesWithEmbeddings: number;
  embeddingProgress: string;
  languageBreakdown: LanguageBreakdown[];
}

interface EmbeddingProgress {
  type: string;
  processed?: number;
  total?: number;
  progress?: number;
  message: string;
  error?: string;
}

function App() {
  // Search state
  const [searchTerm, setSearchTerm] = useState('');
  const [languageCode, setLanguageCode] = useState('');
  const [minWordCount, setMinWordCount] = useState('');
  const [maxResults, setMaxResults] = useState('10');
  const [searchMethods, setSearchMethods] = useState(['mongodb', 'atlas', 'vector']);
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<SearchResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [languages, setLanguages] = useState<Language[]>([]);

  // Admin state
  const [currentTab, setCurrentTab] = useState<'search' | 'admin'>('search');
  const [stats, setStats] = useState<Stats | null>(null);
  const [articleCount, setArticleCount] = useState('100');
  const [articleTopic, setArticleTopic] = useState('');
  const [fetchingArticles, setFetchingArticles] = useState(false);
  const [generatingEmbeddings, setGeneratingEmbeddings] = useState(false);
  const [embeddingProgress, setEmbeddingProgress] = useState<EmbeddingProgress | null>(null);

  // Load initial data
  useEffect(() => {
    fetchLanguages();
    fetchStats();
  }, []);

  const fetchLanguages = async () => {
    try {
      const response = await fetch('/api/languages');
      if (response.ok) {
        const data = await response.json();
        setLanguages(data);
      }
    } catch (err) {
      console.error('Failed to fetch languages:', err);
    }
  };

  const fetchStats = async () => {
    try {
      const response = await fetch('/api/stats');
      if (response.ok) {
        const data = await response.json();
        setStats(data);
      }
    } catch (err) {
      console.error('Failed to fetch stats:', err);
    }
  };

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!searchTerm.trim()) {
      setError('Please enter a search term');
      return;
    }

    setLoading(true);
    setError(null);
    setResults(null);

    try {
      const params = new URLSearchParams({
        searchTerm: searchTerm.trim(),
        methods: searchMethods.join(',')
      });

      if (languageCode) {
        params.append('languageCode', languageCode);
      }

      if (minWordCount && parseInt(minWordCount) > 0) {
        params.append('minWordCount', minWordCount);
      }

      if (maxResults && parseInt(maxResults) > 0) {
        params.append('maxResults', maxResults);
      }

      const response = await fetch(`/api/search?${params}`);
      
      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.message || 'Search failed');
      }

      const data: SearchResponse = await response.json();
      setResults(data);

    } catch (err) {
      setError(err instanceof Error ? err.message : 'An error occurred');
    } finally {
      setLoading(false);
    }
  };

  const handleFetchArticles = async () => {
    setFetchingArticles(true);
    setError(null);

    try {
      const response = await fetch('/api/fetch-articles', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          count: parseInt(articleCount) || 100,
          topic: articleTopic.trim() || undefined
        }),
      });

      const data = await response.json();
      
      if (data.success) {
        alert(`Successfully fetched ${data.inserted} articles!`);
        fetchStats(); // Refresh stats
      } else {
        setError(data.message || 'Failed to fetch articles');
      }

    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch articles');
    } finally {
      setFetchingArticles(false);
    }
  };

  const handleGenerateEmbeddings = async () => {
    setGeneratingEmbeddings(true);
    setEmbeddingProgress(null);
    setError(null);

    try {
      const response = await fetch('/api/generate-embeddings', {
        method: 'POST',
      });

      if (!response.ok) {
        throw new Error('Failed to start embedding generation');
      }

      // Handle Server-Sent Events for progress
      const reader = response.body?.getReader();
      const decoder = new TextDecoder();

      if (reader) {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          const chunk = decoder.decode(value);
          const lines = chunk.split('\n');

          for (const line of lines) {
            if (line.startsWith('data: ')) {
              try {
                const data = JSON.parse(line.slice(6));
                setEmbeddingProgress(data);
                
                if (data.type === 'complete') {
                  fetchStats(); // Refresh stats when complete
                }
              } catch (e) {
                // Ignore parsing errors
              }
            }
          }
        }
      }

    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate embeddings');
    } finally {
      setGeneratingEmbeddings(false);
    }
  };

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric'
    });
  };

  const renderSearchMethod = (methodKey: string, methodData: SearchMethodResult, index: number) => {
    const bgColors = ['bg-blue-50', 'bg-green-50', 'bg-purple-50'];
    const borderColors = ['border-blue-200', 'border-green-200', 'border-purple-200'];
    const titleColors = ['text-blue-700', 'text-green-700', 'text-purple-700'];

    return (
      <div key={methodKey} className={`${bgColors[index % 3]} ${borderColors[index % 3]} border-2 rounded-lg p-6`}>
        <h3 className={`text-xl font-bold mb-2 ${titleColors[index % 3]}`}>
          {methodData.method}
        </h3>
        <div className="mb-4">
          <div className="flex justify-between items-center mb-3 text-sm text-gray-600">
            <span>Found {methodData.totalResults} result{methodData.totalResults !== 1 ? 's' : ''}</span>
            <span className="font-medium">⏱️ {methodData.executionTime}ms</span>
          </div>
          
          {/* MongoDB Command Display */}
          {methodData.query.mongoCommand && (
            <div className="mb-3">
              <h4 className="text-sm font-semibold text-gray-700 mb-2">📊 MongoDB Command:</h4>
              <div className="p-3 bg-gray-900 text-green-400 rounded text-xs font-mono overflow-x-auto">
                <pre>{JSON.stringify(methodData.query.mongoCommand, null, 2)}</pre>
              </div>
            </div>
          )}
          
          {/* Additional Query Info */}
          {!methodData.query.mongoCommand && (
            <div className="mb-3 p-3 bg-gray-100 rounded text-xs text-gray-600">
              <strong>Query Type:</strong> {methodData.query.type}<br/>
              <strong>Search Term:</strong> "{methodData.query.searchTerm}"<br/>
              <strong>Limit:</strong> {methodData.query.limit}
              {methodData.query.error && (
                <>
                  <br/><strong className="text-red-600">Error:</strong> {methodData.query.error}
                </>
              )}
            </div>
          )}
        </div>
        
        <div className="space-y-4">
          {methodData.results.map((result) => (
            <div key={result._id} className="bg-white rounded-lg p-4 shadow-sm border">
              <div className="flex justify-between items-start mb-2">
                <h4 className="text-lg font-semibold text-gray-900">
                  {result.url ? (
                    <a
                      href={result.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-blue-600 hover:text-blue-800 hover:underline"
                    >
                      {result.title}
                    </a>
                  ) : (
                    result.title
                  )}
                </h4>
                {result.score && (
                  <span className="text-sm text-gray-500 bg-gray-100 px-2 py-1 rounded">
                    Score: {result.score.toFixed(3)}
                  </span>
                )}
              </div>
              
              <div className="text-sm text-gray-600 mb-2">
                <span className="inline-block mr-4">📅 {formatDate(result.publishDate)}</span>
                <span className="inline-block mr-4">🌐 {result.languageCode.toUpperCase()}</span>
                <span className="inline-block mr-4">📝 {result.wordCount} words</span>
                <span className="inline-block mr-4">👤 {result.authorName}</span>
                <span className="inline-block">🌍 {result.domain}</span>
              </div>
              
              <div className="text-gray-700 mb-3">
                <div dangerouslySetInnerHTML={{ __html: result.snippet }} />
              </div>
              
              {result.topics.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {result.topics.map((topic, idx) => (
                    <span
                      key={idx}
                      className="inline-block bg-gray-200 text-gray-700 text-xs px-2 py-1 rounded"
                    >
                      {topic}
                    </span>
                  ))}
                </div>
              )}
            </div>
          ))}
          
          {methodData.results.length === 0 && (
            <div className="text-center text-gray-500 py-8">
              No results found with this search method
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="container mx-auto px-4 py-8">
        {/* Header */}
        <div className="text-center mb-8">
          <h1 className="text-4xl font-bold text-gray-900 mb-2">
            🔍 Vector Search Demo
          </h1>
          <p className="text-xl text-gray-600">
            Compare MongoDB, Atlas Lucene, and Vector Semantic Search
          </p>
        </div>

        {/* Tab Navigation */}
        <div className="max-w-4xl mx-auto mb-8">
          <div className="flex border-b border-gray-200">
            <button
              onClick={() => setCurrentTab('search')}
              className={`px-6 py-3 text-sm font-medium border-b-2 ${
                currentTab === 'search'
                  ? 'border-blue-500 text-blue-600'
                  : 'border-transparent text-gray-500 hover:text-gray-700'
              }`}
            >
              🔍 Search
            </button>
            <button
              onClick={() => setCurrentTab('admin')}
              className={`px-6 py-3 text-sm font-medium border-b-2 ${
                currentTab === 'admin'
                  ? 'border-blue-500 text-blue-600'
                  : 'border-transparent text-gray-500 hover:text-gray-700'
              }`}
            >
              ⚙️ Admin
            </button>
          </div>
        </div>

        {currentTab === 'search' ? (
          <>
            {/* Search Form */}
            <div className="max-w-4xl mx-auto mb-8">
              <form onSubmit={handleSearch} className="bg-white rounded-lg shadow-lg p-6">
                <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
                  {/* Search Term */}
                  <div className="md:col-span-4">
                    <label htmlFor="searchTerm" className="block text-sm font-medium text-gray-700 mb-2">
                      Search Term *
                    </label>
                    <input
                      type="text"
                      id="searchTerm"
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      placeholder="Enter your search query..."
                      className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                      required
                    />
                  </div>

                  {/* Language Filter */}
                  <div>
                    <label htmlFor="languageCode" className="block text-sm font-medium text-gray-700 mb-2">
                      Language (Optional)
                    </label>
                    <select
                      id="languageCode"
                      value={languageCode}
                      onChange={(e) => setLanguageCode(e.target.value)}
                      className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    >
                      <option value="">All Languages</option>
                      {languages.map((lang) => (
                        <option key={lang.code} value={lang.code}>
                          {lang.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Min Word Count */}
                  <div>
                    <label htmlFor="minWordCount" className="block text-sm font-medium text-gray-700 mb-2">
                      Min Word Count (Optional)
                    </label>
                    <input
                      type="number"
                      id="minWordCount"
                      value={minWordCount}
                      onChange={(e) => setMinWordCount(e.target.value)}
                      placeholder="e.g. 100"
                      min="0"
                      className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    />
                  </div>

                  {/* Max Results */}
                  <div>
                    <label htmlFor="maxResults" className="block text-sm font-medium text-gray-700 mb-2">
                      Max Results
                    </label>
                    <input
                      type="number"
                      id="maxResults"
                      value={maxResults}
                      onChange={(e) => setMaxResults(e.target.value)}
                      placeholder="10"
                      min="1"
                      max="100"
                      className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    />
                  </div>

                  {/* Search Button */}
                  <div className="flex items-end">
                    <button
                      type="submit"
                      disabled={loading}
                      className="w-full bg-blue-600 text-white py-2 px-6 rounded-lg hover:bg-blue-700 focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                    >
                      {loading ? (
                        <span className="flex items-center justify-center">
                          <svg className="animate-spin -ml-1 mr-3 h-5 w-5 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 714 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                          </svg>
                          Searching...
                        </span>
                      ) : (
                        'Search'
                      )}
                    </button>
                  </div>
                </div>

                {/* Search Methods Selection */}
                <div className="border-t pt-4">
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Search Methods
                  </label>
                  <div className="flex flex-wrap gap-4">
                    <label className="flex items-center">
                      <input
                        type="checkbox"
                        checked={searchMethods.includes('mongodb')}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setSearchMethods([...searchMethods, 'mongodb']);
                          } else {
                            setSearchMethods(searchMethods.filter(m => m !== 'mongodb'));
                          }
                        }}
                        className="mr-2"
                      />
                      MongoDB Regex
                    </label>
                    <label className="flex items-center">
                      <input
                        type="checkbox"
                        checked={searchMethods.includes('atlas')}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setSearchMethods([...searchMethods, 'atlas']);
                          } else {
                            setSearchMethods(searchMethods.filter(m => m !== 'atlas'));
                          }
                        }}
                        className="mr-2"
                      />
                      Atlas Lucene
                    </label>
                    <label className="flex items-center">
                      <input
                        type="checkbox"
                        checked={searchMethods.includes('vector')}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setSearchMethods([...searchMethods, 'vector']);
                          } else {
                            setSearchMethods(searchMethods.filter(m => m !== 'vector'));
                          }
                        }}
                        className="mr-2"
                      />
                      Vector Semantic
                    </label>
                  </div>
                </div>
              </form>
            </div>

            {/* Error Display */}
            {error && (
              <div className="max-w-4xl mx-auto mb-8">
                <div className="bg-red-50 border border-red-200 rounded-lg p-4">
                  <div className="flex">
                    <div className="flex-shrink-0">
                      <span className="text-red-400">⚠️</span>
                    </div>
                    <div className="ml-3">
                      <h3 className="text-sm font-medium text-red-800">Error</h3>
                      <div className="mt-2 text-sm text-red-700">{error}</div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Results */}
            {results && (
              <div className="max-w-7xl mx-auto">
                {/* Results Summary */}
                <div className="mb-6 text-center">
                  <h2 className="text-2xl font-bold text-gray-900 mb-2">
                    Search Results for "{results.searchTerm}"
                  </h2>
                  <div className="text-gray-600">
                    <span>Executed in {results.executionTime}ms</span>
                    <span className="ml-4">Max Results: {results.limit}</span>
                    <span className="ml-4">Methods: {results.searchMethods.join(', ')}</span>
                    {results.filters.languageCode && (
                      <span className="ml-4">Language: {results.filters.languageCode.toUpperCase()}</span>
                    )}
                    {results.filters.minWordCount && (
                      <span className="ml-4">Min Words: {results.filters.minWordCount}</span>
                    )}
                  </div>
                </div>

                {/* Search Method Results */}
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                  {Object.entries(results.results).map(([key, methodData], index) => 
                    renderSearchMethod(key, methodData, index)
                  )}
                </div>
              </div>
            )}
          </>
        ) : (
          <>
            {/* Admin Panel */}
            <div className="max-w-4xl mx-auto">
              {/* Statistics */}
              <div className="bg-white rounded-lg shadow-lg p-6 mb-8">
                <h2 className="text-2xl font-bold text-gray-900 mb-4">📊 Collection Statistics</h2>
                
                {stats ? (
                  <div>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
                      <div className="bg-blue-50 rounded-lg p-4">
                        <div className="text-2xl font-bold text-blue-600">{stats.totalArticles}</div>
                        <div className="text-sm text-gray-600">Total Articles</div>
                      </div>
                      <div className="bg-green-50 rounded-lg p-4">
                        <div className="text-2xl font-bold text-green-600">{stats.articlesWithEmbeddings}</div>
                        <div className="text-sm text-gray-600">With Embeddings</div>
                      </div>
                      <div className="bg-purple-50 rounded-lg p-4">
                        <div className="text-2xl font-bold text-purple-600">{stats.embeddingProgress}%</div>
                        <div className="text-sm text-gray-600">Embedding Progress</div>
                      </div>
                    </div>

                    <div className="border-t pt-4">
                      <h3 className="text-lg font-semibold mb-3">Language Breakdown</h3>
                      <div className="space-y-2">
                        {stats.languageBreakdown.map((lang) => (
                          <div key={lang.code} className="flex justify-between items-center py-2 border-b">
                            <span className="font-medium">{lang.name}</span>
                            <div className="text-right text-sm">
                              <div>{lang.count} articles</div>
                              <div className="text-gray-500">{lang.embeddingProgress}% with embeddings</div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="text-center py-8">
                    <div className="animate-spin h-8 w-8 border-b-2 border-blue-600 mx-auto"></div>
                    <p className="mt-2 text-gray-600">Loading statistics...</p>
                  </div>
                )}

                <button
                  onClick={fetchStats}
                  className="mt-4 bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700"
                >
                  🔄 Refresh Stats
                </button>
              </div>

              {/* Fetch Articles */}
              <div className="bg-white rounded-lg shadow-lg p-6 mb-8">
                <h2 className="text-2xl font-bold text-gray-900 mb-4">📰 Fetch Articles</h2>
                
                <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 mb-4">
                  <div className="flex items-start">
                    <div className="flex-shrink-0">
                      <svg className="h-5 w-5 text-blue-400" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor">
                        <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a1 1 0 000 2v3a1 1 0 001 1h1a1 1 0 100-2v-3a1 1 0 00-1-1H9z" clipRule="evenodd" />
                      </svg>
                    </div>
                    <div className="ml-3">
                      <h3 className="text-sm font-medium text-blue-800">Guardian API Key Required</h3>
                      <div className="mt-2 text-sm text-blue-700">
                        <p>To fetch articles, add your Guardian API key to the <code className="bg-blue-100 px-1 rounded text-blue-800">.env</code> file:</p>
                        <pre className="mt-2 bg-blue-100 p-2 rounded text-blue-800 text-xs">GUARDIAN_API_KEY=your_api_key_here</pre>
                        <p className="mt-2">
                          Get your free API key at: <a href="https://open-platform.theguardian.com/" target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:text-blue-800 underline">open-platform.theguardian.com</a>
                        </p>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
                  <div>
                    <label htmlFor="articleCount" className="block text-sm font-medium text-gray-700 mb-2">
                      Number of Articles
                    </label>
                    <input
                      type="number"
                      id="articleCount"
                      value={articleCount}
                      onChange={(e) => setArticleCount(e.target.value)}
                      placeholder="100"
                      min="1"
                      max="1000"
                      className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    />
                  </div>
                  <div>
                    <label htmlFor="articleTopic" className="block text-sm font-medium text-gray-700 mb-2">
                      Topic (optional)
                    </label>
                    <input
                      type="text"
                      id="articleTopic"
                      value={articleTopic}
                      onChange={(e) => setArticleTopic(e.target.value)}
                      placeholder="e.g., technology, climate, sports..."
                      className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    />
                  </div>
                </div>

                <button
                  onClick={handleFetchArticles}
                  disabled={fetchingArticles}
                  className="bg-green-600 text-white px-6 py-2 rounded-lg hover:bg-green-700 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {fetchingArticles ? (
                    <span className="flex items-center">
                      <svg className="animate-spin -ml-1 mr-3 h-5 w-5 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                      </svg>
                      Fetching...
                    </span>
                  ) : (
                    '📥 Fetch Articles'
                  )}
                </button>

                <div className="mt-4 text-sm text-gray-600">
                  <p>🌍 All articles are fetched from The Guardian in English and automatically include URLs to the original articles.</p>
                </div>
              </div>

              {/* Generate Embeddings */}
              <div className="bg-white rounded-lg shadow-lg p-6">
                <h2 className="text-2xl font-bold text-gray-900 mb-4">🧠 Generate Embeddings</h2>
                
                <p className="text-gray-600 mb-4">
                  Generate vector embeddings for articles that don't have them yet. This enables semantic search functionality.
                </p>

                <button
                  onClick={handleGenerateEmbeddings}
                  disabled={generatingEmbeddings}
                  className="bg-purple-600 text-white px-6 py-2 rounded-lg hover:bg-purple-700 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {generatingEmbeddings ? (
                    <span className="flex items-center">
                      <svg className="animate-spin -ml-1 mr-3 h-5 w-5 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                      </svg>
                      Generating...
                    </span>
                  ) : (
                    '🚀 Generate Embeddings'
                  )}
                </button>

                {/* Embedding Progress */}
                {embeddingProgress && (
                  <div className="mt-4 p-4 bg-gray-50 rounded-lg">
                    <div className="flex justify-between items-center mb-2">
                      <span className="text-sm font-medium text-gray-700">Progress</span>
                      {embeddingProgress.progress && (
                        <span className="text-sm text-gray-500">{embeddingProgress.progress.toFixed(1)}%</span>
                      )}
                    </div>
                    
                    {embeddingProgress.progress && (
                      <div className="w-full bg-gray-200 rounded-full h-2 mb-2">
                        <div 
                          className="bg-purple-600 h-2 rounded-full transition-all duration-300"
                          style={{ width: `${embeddingProgress.progress}%` }}
                        ></div>
                      </div>
                    )}
                    
                    <p className="text-sm text-gray-600">{embeddingProgress.message}</p>
                    
                    {embeddingProgress.error && (
                      <p className="text-sm text-red-600 mt-2">Error: {embeddingProgress.error}</p>
                    )}
                  </div>
                )}
              </div>
            </div>
          </>
        )}

        {/* Info Footer */}
        <div className="max-w-4xl mx-auto mt-12 text-center text-gray-500 text-sm">
          <p>
            🔍 <strong>MongoDB Regex:</strong> Keyword-based search with stop word filtering<br />
            📊 <strong>Atlas Lucene:</strong> Full-text search with fuzzy matching and flexible word order<br />
            🧠 <strong>Vector Semantic:</strong> AI-powered semantic understanding of context and meaning
          </p>
        </div>
      </div>
    </div>
  );
}

export default App;