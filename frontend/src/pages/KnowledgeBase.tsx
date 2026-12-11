import React, { useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import { api } from '../services/api';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { PageHeader } from '../components/ui/PageHeader';
import { ErrorBanner, PageSkeleton } from '../components/ui/Skeleton';

export const KnowledgeBase: React.FC = () => {
  const [documents, setDocuments] = useState<any[]>([]);
  const [searchQuery, setSearchQuery] = useState('payments rollback procedure');
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [searching, setSearching] = useState(false);
  const [loadingDocs, setLoadingDocs] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDocuments = () => {
    setLoadingDocs(true);
    setError(null);
    api
      .getDocuments()
      .then(setDocuments)
      .catch((e: any) => setError(e.message || 'Failed to load knowledge documents'))
      .finally(() => setLoadingDocs(false));
  };

  useEffect(() => {
    loadDocuments();
    handleSearch();
  }, []);

  const handleSearch = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!searchQuery.trim()) return;
    setSearching(true);
    setError(null);
    try {
      const res = await api.searchKnowledge(searchQuery, 4);
      setSearchResults(res.chunks || []);
    } catch (err: any) {
      setError(err.message || 'Knowledge search failed');
    } finally {
      setSearching(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Knowledge Base & Runbooks"
        description="Semantic retrieval across operational runbooks, postmortems, and security policies."
      />

      {error && <ErrorBanner message={error} onRetry={loadDocuments} />}
      {loadingDocs && documents.length === 0 ? <PageSkeleton rows={3} /> : null}

      <Card className="p-6 space-y-4">
        <h2 className="text-base font-semibold text-ink-1 flex items-center gap-2">
          <Search className="w-4 h-4 text-ink-3" aria-hidden="true" />
          <span>Semantic Vector Search</span>
        </h2>

        <form onSubmit={handleSearch} className="flex flex-col sm:flex-row gap-2.5">
          <label htmlFor="kb-search-input" className="sr-only">
            Search operational documentation
          </label>
          <input
            id="kb-search-input"
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search operational documentation, rollback steps, or CVE guidance..."
            className="flex-1 px-3 py-2 bg-surface border border-border rounded-card text-sm text-ink-1 placeholder-ink-3 focus:outline-none focus:border-accent"
          />
          <Button type="submit" variant="primary" size="md" loading={searching}>
            {searching ? 'Searching...' : 'Search'}
          </Button>
        </form>

        {searchResults.length > 0 && (
          <div className="pt-2 space-y-3">
            <div className="text-xs text-ink-2 tabular-nums">
              Top {searchResults.length} retrieved chunks (cosine similarity ranked):
            </div>
            {searchResults.map((r, idx) => (
              <div key={idx} className="p-4 rounded-card bg-sidebar border border-border space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Badge variant="accent">{r.category}</Badge>
                    <span className="text-sm font-medium text-ink-1">{r.document_title}</span>
                  </div>
                  <span className="text-xs font-mono text-semantic-ok font-medium tabular-nums">
                    Similarity: {r.similarity_score}
                  </span>
                </div>
                <p className="text-xs text-ink-2 line-clamp-3">{r.content}</p>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Card className="p-6 space-y-4">
        <h2 className="text-base font-semibold text-ink-1">
          Indexed Runbooks &amp; Policies ({documents.length})
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {documents.map((d) => (
            <div key={d.id} className="p-4 rounded-card bg-sidebar border border-border space-y-2">
              <div className="flex items-center justify-between gap-2">
                <Badge variant="neutral">{d.category}</Badge>
                <span className="text-xs font-mono text-ink-3 tabular-nums">
                  {new Date(d.created_at).toLocaleDateString()}
                </span>
              </div>
              <h3 className="text-sm font-semibold text-ink-1">{d.title}</h3>
              <p className="text-xs text-ink-2 line-clamp-3">{d.content}</p>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
};
