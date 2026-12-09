# 🦉 owlery

News headlines at the bottom of Claude Code and Codex, to read while they work. There's no app to open and nothing to catch up on.

When it's your turn, you see one headline and who reported it:

    🦉 Pune Metro fares go up by ₹5 from January 1 · NDTV, Inshorts

While the agent works, the stories play one after another, like a news ticker. Each one stays up long enough to read, then the next comes in:

    🦉 Pune Metro fares go up by ₹5 from January 1 · NDTV, Inshorts
    Every ticket will cost ₹5 more from January 1, the operator says.
    Monthly passes stay at the same price.

(That's a made-up story.)

## Turn it on

You need:

- Node 18.17 or newer, on macOS or Linux
- Claude Code, signed in, because it shortens the stories
- for Codex, version 0.171 or newer

```
git clone https://github.com/garimatanejaa/owlery.git
cd owlery
npm install -g .
owlery install
```

The first time, it asks what you want to read about. Then it sets up whichever of the two you have. For just one, use `owlery install claude` or `owlery install codex`. Then restart it. `owlery uninstall` turns it off.

## Use it

- **Glance.** While the agent works, a new story comes up every 15 to 30 seconds. When it's your turn, one headline stays put for 3 minutes. Every open window shows the same one.
- **Read more.** Type `!owlery more` in Claude Code, or run `owlery more` in any terminal. It shows the story, and a link to every site that reported it.
- **See the day.** `owlery list` shows today's short list, at most 15 stories.
- **Change your topics.** Run `owlery topics` whenever you like.

## Topics

Choose up to five: India, World, Business, Startups, Tech, AI, Science, Sports and Movies.

    owlery topics                       see them all and choose
    owlery topics india ai sports       set them in one go

You only see stories about your topics, and owlery only reads the sites that cover them.

## Sources

| Topic | Sources |
| --- | --- |
| India | NDTV, Inshorts |
| World | BBC, Inshorts |
| Business | Finshots, NDTV Profit, Inshorts |
| Startups | Inc42 |
| Tech | MediaNama, Hacker News |
| AI | TechCrunch |
| Science | BBC Science |
| Sports | ESPNcricinfo, BBC Sport, Inshorts |
| Movies | NDTV Movies, Inshorts |

A source can bring in stories for your other topics too, because each story is sorted on its own.

When several sites report the same thing, you see it once, with all of them credited.

    owlery sources                      see every source and how it's doing
    owlery off NDTV                     stop using one
    owlery on NDTV                      use it again
    owlery add https://example.com/feed "My blog"
    owlery remove My blog

`owlery add` takes the address of any RSS or Atom feed. You always see stories from feeds you add, whatever your topics. For example, The Hindu's national news is at `https://www.thehindu.com/news/national/feeder/default.rss`.

## How it works

1. Every 30 minutes, while Claude Code or Codex is open, owlery reads the latest few stories from each source in the background.
2. New ones go to Claude Haiku in one request, through your own `claude` command. It writes the short version, sorts each story by topic, ranks how much it matters and spots repeats. This uses a little of your Claude plan. Claude gets no tools in that request, so text in a story can't make it do anything.
3. The footer reads the saved result, so it never waits for the network.

If a site is down, you keep its earlier stories. If Claude isn't available, you see the sites' own headlines, sorted by site rather than by story, and repeats aren't merged.

Summaries are written by AI and can be wrong. Open the original before you rely on one.

### Claude Code and Codex differ a little

| | Claude Code | Codex |
| --- | --- | --- |
| Story while working | Two lines at once | One line at a time, because Codex allows three footer lines in all |
| Your existing status line | Kept, with the news under it | The common built-in items are drawn back. If another add-on draws your footer, owlery leaves it alone |
| How it's connected | Status line, plus hooks that say when a task starts and ends | A small local MCP server. This is an experimental Codex feature, so an update could change it |

### Your files

owlery keeps its data in `~/.owlery`. Before its first change, it copies your settings to `settings.json.before-owlery` (Claude Code) and `config.toml.before-owlery` (Codex).

| Setting | What it does |
| --- | --- |
| `OWLERY_AI=off` | Never calls Claude; shows the sites' own headlines |
| `OWLERY_HOME` | Stores the data somewhere other than `~/.owlery` |

## If no headline shows up

- Run `owlery refresh`. It names the source or step that failed.
- **Claude Code:** a project with its own `statusLine` setting overrides this one, and folders you haven't trusted show no status line.
- **Codex:** open `/statusline`, choose **Choose a status line provider**, then **News headlines**.

## Working on it

There are no dependencies to install. Run the tests with `npm test`.

| Where | What |
| --- | --- |
| `src/sources/` | Where news comes from. Built-in sources are in `builtin.js` |
| `src/topics.js`, `src/ask-topics.js` | The topics, and asking for them |
| `src/refresh.js`, `src/summarize.js` | Getting stories, then shortening them with Claude |
| `src/pick.js` | Which stories make the short list, and which one shows now |
| `src/render.js`, `src/codex-footer.js` | How it looks |
| `src/hosts/` | Installing into Claude Code and Codex |
| `src/config.js` | Timings and limits |

owlery isn't affiliated with any of the sites it reads. Headlines link to the original stories.

## License

MIT
