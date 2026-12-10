# How owlery works

owlery shows news at the bottom of Claude Code and Codex while they work. It has two halves that never wait for each other:

- **Getting the news** happens in the background, every 2 hours unless you change it. It's slow, because it reads websites and asks Claude to explain each story.
- **Showing the news** happens every few seconds. It's instant, because it only reads a file that is already saved.

The two halves meet at one file on your laptop, `stories.json`. There is no server, no database and no API key.

```mermaid
flowchart TB
  subgraph get [Getting the news: in the background, every 2 hours]
    direction LR
    sites[News sites<br/>latest 6 stories from each] --> refresh[Refresh<br/>drops old stories, opens the page<br/>if a site sends only titles]
    refresh --> claude[Claude Haiku<br/>explains, sorts, ranks,<br/>spots repeats]
  end
  subgraph show [Showing the news: every few seconds]
    direction LR
    picker[Picker<br/>a list of 15 at most] --> cc[Claude Code<br/>status line]
    picker --> codex[Codex<br/>footer]
  end
  claude -- explained stories --> file[(stories.json)]
  refresh -. if Claude fails: the site's own words .-> file
  file --> picker
```

## The journey of one story

Take a story that Hacker News lists as just "Qwen-SVG":

1. **Wake up.** Claude Code redraws its status line. owlery sees the last check was over 2 hours ago and starts a refresh in the background.
2. **Read the sites.** It reads the sites that cover your topics and takes the latest 6 stories from each. Anything over a day old is dropped.
3. **Fill the gaps.** Hacker News sends only the title, so owlery opens the linked page and reads the first part of it.
4. **Explain.** New stories go to Claude 8 at a time. For each one, Claude writes a headline, what it is and why it matters. It also picks the topic and gives it a rank from 1 to 5.
5. **Filter.** A story that can't be explained, or is ranked 1 (gossip, ads, a single local crime), is never shown.
6. **Merge repeats.** Claude compares the headlines. If several sites report the same event, you see it once, with all of them credited.
7. **Save.** The result goes into `stories.json`.
8. **Choose.** The picker keeps the 15 best, most important first, and shares the places out so one busy site can't fill the list.
9. **Show.** While the agent works, a new story comes up every 15 to 30 seconds. When it's your turn, one stays still.

## When Claude's step fails

owlery doesn't write the explanations itself. It asks Claude through the `claude` command. If no answer comes back, it still has the title and summary the site sent.

- Each batch of 8 stands alone, so one failing doesn't affect the others.
- The site's own words only show if Claude couldn't explain any story at all.
- owlery tries again after 30 minutes, not the full wait.
- `owlery refresh` and `owlery list` say what went wrong.

## Claude Code and Codex

| | Claude Code | Codex |
| --- | --- | --- |
| How it plugs in | A command that prints the status line | A small local MCP server that Codex asks for its footer |
| How it knows the agent is working | Hooks, when you send a prompt and when Claude stops | Codex says so each time it asks |
| While working | Headline, what and why, all at once | Headline, then what and why one at a time, because the footer allows only three lines |

## Files owlery keeps in `~/.owlery`

| File | What's in it |
| --- | --- |
| `stories.json` | The last day's stories, and any problems from the last refresh |
| `shown.json` | Which story is on screen, and which you've already seen |
| `topics.json` | The topics you chose |
| `sources.json` | Sites you turned off or added |
| `settings.json` | How often to look for news |
| `cost.json` | What Claude reported for each day's requests |
| `working.json` | Which Claude Code windows are busy right now |
| `previous-statusline.json` | The Claude Code status line you had before, if any |
| `codex-install.json` | What `owlery install` changed in Codex, so it can be undone |

## Why it's built this way

| Choice | Why | What it costs |
| --- | --- | --- |
| Two halves joined by a file | The screen never waits for a website or for Claude | News can be up to 2 hours old, or whatever you set |
| Uses your own `claude` command | No API key to set up, and no server to pay for | Uses a little of your Claude plan |
| Claude gets no tools when reading stories | A web page can't trick it into running something | It only knows what the story says |
| Hides what it can't explain | No mystery names | You miss a few stories |
