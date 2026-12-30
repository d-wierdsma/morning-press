export const DEFAULT_SECTIONS = [
  {
    id: 'canada',
    name: 'Canada & Toronto',
    shortName: 'Canada',
    description: 'Canadian national stories, Ontario & Toronto news, and local life.',
    enabled: true,
    feeds: [
      {
        id: 'globe-canada',
        name: 'The Globe and Mail',
        url: 'https://www.theglobeandmail.com/arc/outboundfeeds/rss/category/canada/',
        enabled: true,
      },
      {
        id: 'global-canada',
        name: 'Global News Canada',
        url: 'https://globalnews.ca/canada/feed/',
        enabled: true,
      },
      {
        id: 'citynews-toronto',
        name: 'CityNews Toronto',
        url: 'https://toronto.citynews.ca/feed/',
        enabled: true,
      },
      {
        id: 'macleans',
        name: "Maclean's",
        url: 'https://macleans.ca/feed/',
        enabled: true,
      },
    ],
  },
  {
    id: 'world',
    name: 'World News',
    shortName: 'World',
    description: 'Calm international reporting from outside the US cable-news cycle.',
    enabled: true,
    feeds: [
      {
        id: 'bbc-world',
        name: 'BBC World',
        url: 'https://feeds.bbci.co.uk/news/world/rss.xml',
        enabled: true,
      },
      {
        id: 'globe-world',
        name: 'Globe and Mail World',
        url: 'https://www.theglobeandmail.com/arc/outboundfeeds/rss/category/world/',
        enabled: true,
      },
      {
        id: 'guardian-world',
        name: 'The Guardian World',
        url: 'https://www.theguardian.com/world/rss',
        enabled: true,
      },
    ],
  },
  {
    id: 'sports',
    name: 'Toronto Sports, NHL & MLB',
    shortName: 'Sports',
    description: 'Maple Leafs, Blue Jays, Raptors, NHL, and MLB — including The Athletic.',
    enabled: true,
    feeds: [
      {
        id: 'athletic-toronto',
        name: 'The Athletic — Toronto',
        url: 'https://www.nytimes.com/athletic/rss/toronto/',
        enabled: true,
        subscriberOnly: true,
      },
      {
        id: 'athletic-nhl',
        name: 'The Athletic — NHL',
        url: 'https://www.nytimes.com/athletic/rss/nhl/',
        enabled: true,
        subscriberOnly: true,
      },
      {
        id: 'athletic-mlb',
        name: 'The Athletic — MLB',
        url: 'https://www.nytimes.com/athletic/rss/mlb/',
        enabled: true,
        subscriberOnly: true,
      },
      {
        id: 'leafs-nation',
        name: 'The Leafs Nation',
        url: 'https://theleafsnation.com/feed',
        enabled: true,
      },
      {
        id: 'blue-jays-nation',
        name: 'Blue Jays Nation',
        url: 'https://bluejaysnation.com/feed',
        enabled: true,
      },
      {
        id: 'raptors-republic',
        name: 'Raptors Republic',
        url: 'https://www.raptorsrepublic.com/feed/',
        enabled: true,
      },
      {
        id: 'mlb-trade-rumors',
        name: 'MLB Trade Rumors',
        url: 'https://www.mlbtraderumors.com/feed',
        enabled: true,
      },
      {
        id: 'daily-faceoff',
        name: 'Daily Faceoff (NHL)',
        url: 'https://www.dailyfaceoff.com/feed/',
        enabled: true,
      },
    ],
  },
  {
    id: 'books',
    name: 'Books & Reading',
    shortName: 'Books',
    description: 'New releases, literary essays, author interviews, and reading lists.',
    enabled: true,
    feeds: [
      { id: 'lithub', name: 'Literary Hub', url: 'https://lithub.com/feed/', enabled: true },
      { id: 'book-riot', name: 'Book Riot', url: 'https://bookriot.com/feed/', enabled: true },
      { id: 'guardian-books', name: 'The Guardian Books', url: 'https://www.theguardian.com/books/rss', enabled: true },
      { id: 'five-books', name: 'Five Books', url: 'https://fivebooks.com/feed/', enabled: true },
    ],
  },
  {
    id: 'tech',
    name: 'Tech & AI',
    shortName: 'Tech',
    description: 'Software, hardware, AI breakthroughs, and thoughtful tech reporting.',
    enabled: true,
    feeds: [
      { id: 'ars-technica', name: 'Ars Technica', url: 'https://feeds.arstechnica.com/arstechnica/index', enabled: true },
      { id: 'the-verge', name: 'The Verge', url: 'https://www.theverge.com/rss/index.xml', enabled: true },
      { id: 'hn-front', name: 'Hacker News', url: 'https://hnrss.org/frontpage?count=12', enabled: true },
      { id: 'mit-tech', name: 'MIT Tech Review', url: 'https://www.technologyreview.com/feed/', enabled: true },
    ],
  },
  {
    id: 'science',
    name: 'Science & Longreads',
    shortName: 'Longreads',
    description: 'Deep reporting, Canadian essays, discoveries, and ideas that reward slow reading.',
    enabled: true,
    feeds: [
      { id: 'the-walrus', name: 'The Walrus', url: 'https://thewalrus.ca/feed/', enabled: true },
      { id: 'quanta', name: 'Quanta Magazine', url: 'https://api.quantamagazine.org/feed/', enabled: true },
      { id: 'aeon', name: 'Aeon Essays', url: 'https://aeon.co/feed.rss', enabled: true },
      { id: 'smithsonian', name: 'Smithsonian', url: 'https://www.smithsonianmag.com/rss/latest_articles/', enabled: true },
    ],
  },
  {
    id: 'entertainment',
    name: 'Entertainment & Gaming',
    shortName: 'Culture',
    description: 'Film, TV, music, video games, and pop culture.',
    enabled: true,
    feeds: [
      { id: 'eurogamer', name: 'Eurogamer', url: 'https://www.eurogamer.net/feed', enabled: true },
      { id: 'polygon', name: 'Polygon', url: 'https://www.polygon.com/rss/index.xml', enabled: true },
      { id: 'ign-all', name: 'IGN', url: 'https://feeds.feedburner.com/ign/all', enabled: true },
      { id: 'npr-pop', name: 'NPR Pop Culture', url: 'https://feeds.npr.org/1008/rss.xml', enabled: true },
    ],
  },
];

export const DEFAULT_MUTED_KEYWORDS =
  'trump, donald trump, maga, white house, mar-a-lago, truth social, gop primary, congressional gridlock';

export const DEFAULT_INTERESTS =
  'Canada, Toronto, Toronto Blue Jays, Toronto Maple Leafs, Toronto Raptors, MLB, NHL, books, science, technology';

export function createDefaultConfig() {
  return {
    paperTitle: 'The Morning Press',
    subtitle: 'Your Daily Canadian & Curated Edition',
    interests: DEFAULT_INTERESTS,
    mutedKeywords: DEFAULT_MUTED_KEYWORDS,
    toneNote:
      'Keep news calm, grounded, and constructive. Avoid depressing US Trump/partisan political drama and prioritize Canadian perspectives, Toronto sports (Blue Jays, Maple Leafs, Raptors), MLB/NHL, books, tech, and great longreads.',
    tasteProfile: {
      likedTopics: [],
      dislikedTopics: [],
      likedSources: [],
      dislikedSources: [],
      hiddenStoryIds: [],
    },
    maxStoriesPerSection: 5,
    scheduleEnabled: true,
    scheduleCron: process.env.EDITION_CRON || '30 6 * * *',
    timezone: process.env.EDITION_TIMEZONE || 'America/Toronto',
    geminiApiKey: '',
    geminiModel: process.env.GEMINI_MODEL || 'gemini-helium',
    kindle: {
      email: process.env.KINDLE_EMAIL || '',
      autoSend: process.env.KINDLE_AUTO_SEND === 'true',
      includeFullText: true,
      smtpHost: process.env.SMTP_HOST || 'smtp.gmail.com',
      smtpPort: Number(process.env.SMTP_PORT || 587),
      smtpSecure: process.env.SMTP_SECURE === 'true',
      smtpUser: process.env.SMTP_USER || '',
      smtpPass: '',
      smtpFrom: process.env.SMTP_FROM || '',
    },
    sections: structuredClone(DEFAULT_SECTIONS),
  };
}
