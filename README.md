# 🦉 owlery

News headlines at the bottom of Claude Code and Codex, to read while they work. There's no app to open and nothing to catch up on.

Every story tells you what it is and why it matters, so you don't need to have heard of it before:

    🦉 Free photo editor Foo can now edit video · Hacker News
    Foo is an open-source alternative to Photoshop that runs in the browser.
    You can cut and caption clips without paying for a second app.

While the agent works, stories play one after another, like a news ticker. Each stays up long enough to read. When it's your turn, one story stays still, with just the headline and what it is.

(That's a made-up story.)

## Turn it on

You need:

- Node 18.17 or newer, on macOS or Linux
- Claude Code, signed in, because it shortens the stories
- for Codex, version 0.171 or newer

With Homebrew:

```
brew install garimatanejaa/tap/owlery
owlery install
```

Or with npm:

```
npm install -g @garimatanejaa/owlery
owlery install
```

Or from the source:

```
git clone https://github.com/garimatanejaa/owlery.git
cd owlery
npm install -g .
owlery install
```

The first time, it asks what you want to read about. Then it adds itself to your status line. Restart Claude Code or Codex, and the news is at the bottom.

## Add it to your status line

### The easy way

| Command | What it does |
| --- | --- |
| `owlery install` | Adds the news to Claude Code and Codex, whichever you have |
| `owlery install claude` | Only Claude Code |
| `owlery install codex` | Only Codex |
| `owlery uninstall` | Takes it out again. Run this before you remove owlery itself |

**Already have a status line in Claude Code?** Keep it. owlery runs yours first and puts the news under it. Your settings are backed up before anything changes.

### By hand, in Claude Code

Add this to `~/.claude/settings.json`:

```json
{
  "statusLine": {
    "type": "command",
    "command": "owlery line",
    "refreshInterval": 5
  },
  "hooks": {
    "UserPromptSubmit": [{ "hooks": [{ "type": "command", "command": "owlery busy", "async": true }] }],
    "Stop": [{ "hooks": [{ "type": "command", "command": "owlery idle", "async": true }] }],
    "StopFailure": [{ "hooks": [{ "type": "command", "command": "owlery idle", "async": true }] }]
  }
}
```

`statusLine` shows the news. The hooks tell owlery when Claude is working, so stories play one after another only then. If you already have hooks, add these next to them.

**To put the news inside your own status line script**, keep your `statusLine` command, set its `refreshInterval` to 5, add the hooks above, and pass your script's input on to owlery:

```bash
#!/bin/bash
input=$(cat)                     # Claude Code sends the session details here
echo "my own status line"        # whatever you show today
echo "$input" | owlery line      # the news, underneath
```

### By hand, in Codex

```
codex features enable tui_extensions_statusline
codex mcp add owlery -- owlery codex-footer
```

Then open Codex, type `/statusline`, choose **Choose a status line provider**, and pick **News headlines**.

## Use it

- **Glance.** While the agent works, a new story comes up every 15 to 30 seconds. When it's your turn, one headline stays put for 3 minutes. Every open window shows the same one.
- **Read more.** Type `!owlery more` in Claude Code, or run `owlery more` in any terminal. It shows the details, and a link to every site that reported it.
- **See the day.** `owlery list` shows today's short list, at most 60 stories.
- **Change your topics.** Run `owlery topics` whenever you like.
- **Change how often it looks for news.** It's every 2 hours unless you say otherwise: `owlery every 1h`, `owlery every 45m`, up to 12 hours.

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

## What it costs

Claude explains the stories, and that uses your own Claude account:

| How you sign in to Claude Code | What you pay |
| --- | --- |
| A Claude plan (Pro, Max, Team) | Nothing extra. It uses a small part of your plan's limits, unless you've gone past them and turned on paid extra usage |
| An API key | About 2 to 5 cents a day, or roughly $1 a month |

That's an estimate for a full working day, with five topics, the standard 2 hours between refreshes, and Claude Haiku 5.5 at its December 2026 price ($0.10 per million tokens in, $0.50 out). With an older Claude Code that still uses Haiku 4.5, expect about ten times as much.

**See your own number** with `owlery cost`. It adds up what Claude reports for each request.

**To spend less,** choose fewer topics, look less often (`owlery every 4h`), or set `OWLERY_AI=off` to use no Claude at all. Showing headlines is free; only explaining new stories costs anything, and only while Claude Code or Codex is open.

## How it works

1. Every 2 hours, or as often as you choose, while Claude Code or Codex is open, owlery reads the latest few stories from each source in the background.
2. If a site only sends titles, as Hacker News does, owlery reads the page each title links to, so there's something to explain.
3. New ones go to Claude Haiku in small batches, through your own `claude` command. It writes a headline, what it is and why it matters, sorts each story by topic, ranks how much it matters and spots repeats. Claude gets no tools in those requests, so text in a story can't make it do anything.
4. The footer reads the saved result, so it never waits for the network.

A story that can't be explained is left out, not guessed at. If a site is down, you keep its earlier stories. If Claude isn't available, you see the sites' own headlines, sorted by site rather than by story, and repeats aren't merged.

Summaries are written by AI and can be wrong. Open the original before you rely on one.

### Claude Code and Codex differ a little

| | Claude Code | Codex |
| --- | --- | --- |
| While working | Headline, what it is and why it matters, all at once | Headline, then the other two one at a time, because Codex allows three footer lines in all |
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
- If headlines look like the site's own wording, Claude's step failed. `owlery list` says why.
- **Claude Code:** a project with its own `statusLine` setting overrides this one, and folders you haven't trusted show no status line.
- **Codex:** open `/statusline`, choose **Choose a status line provider**, then **News headlines**.

## Working on it

New to the code? Start with [how owlery works](docs/HLD.md).

There are no dependencies to install. To run your own copy, clone the repo and run `npm install -g .` in it. Run the tests with `npm test`.

| Where | What |
| --- | --- |
| `src/sources/` | Where news comes from. Built-in sources are in `builtin.js` |
| `src/topics.js`, `src/ask-topics.js` | The topics, and asking for them |
| `src/refresh.js`, `src/article.js`, `src/summarize.js` | Getting stories, reading a linked page when needed, then explaining them with Claude |
| `src/pick.js` | Which stories make the short list, and which one shows now |
| `src/render.js`, `src/codex-footer.js` | How it looks |
| `src/hosts/` | Installing into Claude Code and Codex |
| `src/config.js` | Timings and limits |

owlery isn't affiliated with any of the sites it reads. Headlines link to the original stories.

## License

MIT
