import Parser from 'rss-parser';

export interface NewsItem {
  title: string;
  link: string;
  source: string;
  contentSnippet?: string;
  pubDate?: string;
}

const parser = new Parser({
  customFields: {
    item: ['content:encoded', 'description'],
  },
});

const DEFAULT_SOURCES = [
  { name: 'OpenAI Blog', rssUrl: 'https://openai.com/blog/rss.xml' },
  { name: '36氪', rssUrl: 'https://36kr.com/feed' },
  { name: 'Yahoo Finance', rssUrl: 'https://finance.yahoo.com/news/rssindex' },
  { name: 'Seeking Alpha', rssUrl: 'https://seekingalpha.com/market_currents.xml' },
  { name: 'ArXiv AI', rssUrl: 'https://rss.arxiv.org/rss/cs.AI' },
  { name: 'Hacker News', rssUrl: 'https://hnrss.org/frontpage' },
  { name: 'CNBC Technology', rssUrl: 'https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=19854910' },
  { name: 'MarketWatch', rssUrl: 'https://feeds.marketwatch.com/marketwatch/topstories' },
];

function getConfiguredSources(): Array<{ name: string; rssUrl: string }> {
  const configured = process.env.NEWS_SOURCES || '';
  if (!configured.trim()) return DEFAULT_SOURCES;

  const names = configured
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);

  return DEFAULT_SOURCES.filter((item) => names.includes(item.name));
}

function normalizeItem(item: any, sourceName: string): NewsItem {
  return {
    title: item.title?.trim() || '无标题',
    link: item.link || item.guid || '',
    source: sourceName,
    contentSnippet: item.contentSnippet || item.summary || item.content || item['content:encoded'] || '',
    pubDate: item.pubDate || item.isoDate || '',
  };
}

async function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchSource(source: { name: string; rssUrl: string }, retries = 2): Promise<NewsItem[]> {
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const feed = await parser.parseURL(source.rssUrl);
      const items = (feed.items || []).slice(0, 8).map((item) => normalizeItem(item, source.name));
      return items;
    } catch (error) {
      const isLastAttempt = attempt === retries;
      if (isLastAttempt) {
        console.warn(`Fetch failed for ${source.name} after ${retries + 1} attempts:`, error instanceof Error ? error.message : String(error));
        return [];
      }
      const delay = Math.min(1000 * 2 ** attempt, 5000);
      console.warn(`Retry ${attempt + 1}/${retries} for ${source.name} in ${delay}ms...`);
      await sleep(delay);
    }
  }
  return [];
}

export async function collectNews(): Promise<NewsItem[]> {
  const sources = getConfiguredSources();
const results = await Promise.all(sources.map((src) => fetchSource(src)));

  const deduped = new Map<string, NewsItem>();
  for (const batch of results) {
    for (const item of batch) {
      const key = `${item.source}-${item.title}-${item.link}`.toLowerCase();
      if (!deduped.has(key)) deduped.set(key, item);
    }
  }

  return Array.from(deduped.values()).sort((a, b) => {
    const aTime = a.pubDate ? new Date(a.pubDate).getTime() : 0;
    const bTime = b.pubDate ? new Date(b.pubDate).getTime() : 0;
    return bTime - aTime;
  });
}
