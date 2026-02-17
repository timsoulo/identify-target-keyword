# /identify-target-keyword

A skill for [Claude Code](https://docs.anthropic.com/en/docs/claude-code) and [Claude.ai](https://claude.ai) that identifies the primary SEO keyword a URL is targeting.

## What it does

Give it any URL and it tells you the keyword that page is most likely trying to rank for in Google.

This is useful for SEO professionals who want to:

- **Audit their own pages** — verify that each page has a clear, high-volume target keyword
- **Analyze competitor content** — understand what keyword a competitor's page is going after
- **Content gap analysis** — check if pages are targeting the right keywords or missing better opportunities
- **Bulk keyword mapping** — map target keywords across an entire site section

## How it works

The skill analyzes 7 content signals from each page:

1. **URL slug** — e.g., `/blog/keyword-research/` suggests "keyword research"
2. **Title tag** — cleaned of brand names and separators
3. **H1 heading** — if different from the title
4. **H2/H3 headings** — strong keyword signals from subheadings
5. **Meta description** — first clause often contains the target keyword
6. **Body text n-grams** — most frequently repeated 2-4 word phrases
7. **Bold/strong text** — often emphasizes key concepts

From these signals, it generates keyword candidates, then:

- **Checks search volumes** via Ahrefs Keywords Explorer API
- **Scores candidates** using topic overlap with the URL slug, specificity, and a capped volume bonus
- **Generates variants** — strips adjectives ("ultimate guide to SEO" → "guide to SEO"), years ("SEO trends 2026" → "SEO trends"), and content suffixes
- **Cross-concept combinations** — combines slug terms with content entities to discover non-obvious keywords
- **Picks the best match** — highest-scoring keyword with search volume > 0

## Installation

### Claude Code

Clone the repo and copy into your skills directory:

```bash
git clone https://github.com/timsoulo/identify-target-keyword.git
cp -r identify-target-keyword ~/.claude/skills/identify-target-keyword
```

Or manually copy `SKILL.md`, `script.mjs`, and the `references/` directory into `~/.claude/skills/identify-target-keyword/`.

### Claude.ai

1. Download this repo as a zip file and extract it
2. In Claude.ai, go to **Settings → Features → Skills**
3. Upload the `SKILL.md` and the `references/` folder
4. Add the **Ahrefs connector**: go to **Settings → Features → Connectors**, find "Ahrefs", and connect it

Note: On Claude.ai, a "Lite mode" is used — Claude fetches the page title/slug via web fetch and generates candidates from those signals, rather than running the full 7-signal script.

## Usage

### Claude Code

Type the slash command:

```
/identify-target-keyword
```

Or ask naturally:

- "What keyword is this page targeting? https://ahrefs.com/blog/keyword-research/"
- "Identify target keywords for these URLs" (then paste URLs)
- "Find the target keyword for ahrefs.com/blog/seo-audit/"

### Claude.ai

Just ask naturally (slash commands aren't available on Claude.ai):

- "What keyword is this page targeting? https://ahrefs.com/blog/keyword-research/"
- "Identify target keywords for these URLs"

## Requirements

### Claude Code

- [Claude Code](https://docs.anthropic.com/en/docs/claude-code)
- An [Ahrefs](https://ahrefs.com) account:
  - **MCP method**: any paid plan (Lite, Standard, Advanced, Enterprise)
  - **API method**: Enterprise plan or [standalone API subscription](https://ahrefs.com/api/subscription)

### Claude.ai

- A [Claude.ai](https://claude.ai) Pro, Team, or Enterprise account
- An [Ahrefs](https://ahrefs.com) paid plan (any tier) with the Ahrefs MCP connector enabled

## Limitations

- **Lite mode (Claude.ai)**: Analyzes URL slug and page title (via web fetch when available). Does not run n-gram analysis, cross-concept combinations, or bold text extraction. Results are less comprehensive than Full mode.
- **Full mode (Claude Code)**: Requires fetching each page's HTML, which adds latency. Pages behind authentication or paywalls cannot be analyzed.
- **Search volume accuracy**: Volumes come from Ahrefs' clickstream data and are estimates, not exact numbers.
- **Non-English content**: The scoring heuristics (filler words, structural words, adjective stripping) are optimized for English keywords.
- **API costs**: Each URL typically requires 3-5 API calls (initial candidates, variants, cross-concept combos). Processing many URLs will consume API units.

## License

MIT
