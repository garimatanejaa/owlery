// Invented stories in the same shape the two sites use.
const NOW = Date.UTC(2026, 11, 9, 12);
export const now = NOW;

const rssItem = (title, desc, cat, slug, date, body) => `<item><title><![CDATA[${title}]]></title><description><![CDATA[${desc}]]></description><link>https://finshots.in/archive/${slug}/</link><guid isPermaLink="false">x</guid><category><![CDATA[${cat}]]></category><pubDate>${date}</pubDate><media:content url="https://x/y.jpg" medium="image"/><content:encoded><![CDATA[<p>${body}</p>]]></content:encoded></item>`;
export const rss = `<?xml version="1.0"?><rss><channel><title><![CDATA[Finshots]]></title>${[
  rssItem('Is your chai getting costlier?', 'Why tea prices rose 18% &amp; what comes next.', 'Business', 'chai', 'Wed, 09 Dec 2026 01:30:00 GMT', 'Join our webinar tonight! Tea prices rose 18%&#xA0;this year after floods in Assam cut output by a fifth. Packaged tea makers plan to raise retail prices by ₹20 a kilo from January.'),
  rssItem('This week in review', 'Recap', 'Weekly', 'weekly', 'Wed, 09 Dec 2026 01:30:00 GMT', 'Recap'),
  rssItem('Old story', 'Old', 'Business', 'old', 'Tue, 01 Dec 2026 01:30:00 GMT', 'Old'),
].join('')}</channel></rss>`;

const entry = (id, title, content, hoursAgo) => ({ news_type: 'NEWS', news_obj: { hash_id: id, old_hash_id: `${id}-slug`, title, content, created_at: NOW - hoursAgo * 3600e3 } });
export const page = (entries) => `<html><script>window.__STATE__ = ${JSON.stringify({ news_list: { list: entries } })}; if (a) { b = "}" }</script></html>`;
export const entries = [
  entry('a1', 'Metro fares in Pune to rise from January 1', 'Pune Metro fares will rise by ₹5 on every ticket from January 1, the operator said. Monthly passes will not change. It said "costs are up {12%}".', 1),
  { type: 'AD' },
  entry('b2', 'Actor spotted at airport in ₹2 lakh sneakers', 'An actor was photographed at Mumbai airport wearing sneakers said to cost ₹2 lakh.', 2),
];
export const later = [entry('c3', 'Bank holiday list for 2027 released', 'The list of bank holidays for 2027 has been released.', 0)];

export const atom = `<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom"><title>Example Blog</title><entry><title type="html">Why Vec&amp;lt;T&amp;gt; is fast</title><link rel="self" href="https://example.com/self"/><link rel="alternate" href="https://example.com/vec?a=1&amp;b=2"/><updated>2026-12-09T10:00:00Z</updated><summary>A look inside.</summary></entry><entry><title>No link</title><updated>2026-12-09T10:00:00Z</updated></entry></feed>`;
export const unsafe = '<rss><item><title>Bad</title><link>javascript:alert(1)</link><pubDate>Wed, 09 Dec 2026 10:00:00 GMT</pubDate></item></rss>';
