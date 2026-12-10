import inshorts from './inshorts.js';
import { feed } from './rss.js';

const FINSHOTS_ROUNDUPS = new Set(['Weekly', 'Sunny Side Up']); // recaps of stories already shown

// `topics` decides who a source is read for. Claude then sorts each story on its own.
export const builtin = [
  feed({
    name: 'Finshots',
    url: 'https://finshots.in/rss/',
    topics: ['business'],
    // Titles are often questions and the summary is a teaser, so Claude gets the article
    // itself. Without Claude, the teaser still says more than the title.
    tidy: (s) =>
      FINSHOTS_ROUNDUPS.has(s.category) ? null : { ...s, body: s.fullText.slice(0, 6000), line: s.teaser || s.title, rank: 4 },
  }),
  inshorts,
  feed({ name: 'NDTV', url: 'https://feeds.feedburner.com/ndtvnews-top-stories', topics: ['india'] }),
  feed({ name: 'NDTV Profit', url: 'https://feeds.feedburner.com/ndtvprofit-latest', topics: ['business'] }),
  feed({ name: 'NDTV Movies', url: 'https://feeds.feedburner.com/ndtvmovies-latest', topics: ['movies'] }),
  feed({ name: 'BBC', url: 'https://feeds.bbci.co.uk/news/world/rss.xml', topics: ['world'] }),
  feed({ name: 'BBC Science', url: 'https://feeds.bbci.co.uk/news/science_and_environment/rss.xml', topics: ['science'] }),
  feed({ name: 'BBC Sport', url: 'https://feeds.bbci.co.uk/sport/rss.xml', topics: ['sports'] }),
  feed({ name: 'ESPNcricinfo', url: 'https://www.espncricinfo.com/rss/content/story/feeds/0.xml', topics: ['sports'] }),
  feed({ name: 'MediaNama', url: 'https://www.medianama.com/feed/', topics: ['tech'] }),
  feed({ name: 'Inc42', url: 'https://inc42.com/feed/', topics: ['startups'] }),
  feed({ name: 'TechCrunch', url: 'https://techcrunch.com/category/artificial-intelligence/feed/', topics: ['ai'] }),
  feed({
    name: 'Hacker News',
    url: 'https://news.ycombinator.com/rss',
    topics: ['tech'],
    // It only sends titles (the summary is the word "Comments"), so owlery reads the linked page.
    tidy: (s) => ({ ...s, teaser: '', body: '' }),
  }),
];
