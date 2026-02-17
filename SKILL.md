---
name: identify-target-keyword
description: Identify the primary SEO keyword a URL is targeting by analyzing page content, generating candidates, and checking search volumes. Trigger on "identify target keyword", "what keyword is this page targeting", "find target keyword", "target keyword for", "what keyword does this rank for", "SEO keyword for this page"
allowed-tools: Bash, Read, Grep, Glob
---

# Identify Target Keyword Skill

Identifies the primary SEO keyword a URL is targeting by analyzing 7 content signals (slug, title, H1, H2s, meta description, body n-grams, bold text), generating keyword candidates, checking Ahrefs search volumes, and scoring results.

## Platform detection

This skill works on both **Claude Code** (CLI) and **Claude.ai** (web). Before starting, detect your environment and adapt:

- **Interactive questions**: If `AskUserQuestion` tool is available, use it. Otherwise, ask the user conversationally and wait for their reply.
- **File system**: If you can read/write files (Read/Write/Bash tools available), use `config.json` for persistent config. Otherwise, hold configuration in memory for the duration of the conversation.
- **Network/curl**: If Bash with `curl` is available (Claude Code), both MCP and direct API methods work. If not (Claude.ai), only the MCP method works — do not attempt curl calls.
- **MCP tools**: Always prefer MCP when available — it works on both platforms.

**Two operating modes:**
- **Claude Code (Full mode)** — runs `script.mjs` via Bash, which fetches page content, extracts 7 content signals, generates candidates, checks volumes via API, and scores results.
- **Claude.ai (Lite mode)** — Claude fetches the page (via web fetch if available), extracts what it can (title, slug), generates candidate keywords, and checks volumes via Ahrefs MCP `keywords-explorer-overview` tool.

Supports two access methods:
- **Ahrefs MCP** — available on all paid plans (Lite, Standard, Advanced, Enterprise)
- **Ahrefs API** — requires Enterprise plan or a standalone API subscription

## Setup (run once per session on Claude.ai, persists on Claude Code)

**If you have file system access** (Claude Code), check if setup is already complete by reading `~/.claude/skills/identify-target-keyword/config.json`.
- **If the file exists and is valid JSON**, setup is done. Read the `method` and relevant fields and proceed to Step 1.
- **If the file does not exist**, run the setup flow below.

**If you don't have file system access** (Claude.ai), always run the setup flow below (config cannot persist between conversations).

### Setup flow

1. **Check if curl/network is available.** If not (Claude.ai), the user can only use MCP — skip the method choice and go directly to step 2 (MCP setup). Tell the user:

   > On Claude.ai, only the Ahrefs MCP method is available. Let's set that up.

   **If curl is available** (Claude Code), present the following text to the user EXACTLY as written (do not rephrase, do not add or change any numbers):

   ---

   This skill needs access to Ahrefs data. You have two options:

   **Ahrefs MCP** — Included with any Ahrefs paid plan. Uses the official Ahrefs MCP server.
   - See plan pricing at https://ahrefs.com/pricing

   **Ahrefs API** — Requires an API key, which is available on:
   - Enterprise Ahrefs plan (includes 2M API units)
   - Standalone API subscription — see pricing at https://ahrefs.com/api/subscription

   ---

   Then ask the user which method they prefer. If `AskUserQuestion` is available, use it with two options:
   - "Ahrefs MCP" — description: "Included with any paid Ahrefs plan. Works on both Claude Code and Claude.ai."
   - "Ahrefs API" — description: "Requires Enterprise plan or a standalone API subscription. Claude Code only."

   Otherwise, ask conversationally and wait for their reply.

2. **If user chose MCP (or MCP is the only option):**

   Check if the `keywords-explorer-overview` MCP tool is already available. Try calling it with a minimal test (e.g., `keywords: "test", country: "us", select: "keyword,volume", limit: 1`).
   - If the tool works: save config and proceed.
   - If the tool is not available, show platform-specific setup instructions:

     **Claude Code** — tell the user to add the Ahrefs MCP server:

     Official guide: https://docs.ahrefs.com/docs/mcp/reference/introduction

     Quick setup:
     ```
     npm install --prefix=~/.global-node-modules @ahrefs/mcp -g
     ```
     Then add to their Claude Code MCP settings (via `claude mcp add` or settings file):
     ```json
     {
       "mcpServers": {
         "ahrefs": {
           "command": "npx",
           "args": ["--prefix=~/.global-node-modules", "@ahrefs/mcp"],
           "env": {"API_KEY": "YOUR_AHREFS_API_KEY"}
         }
       }
     }
     ```
     Tell them to restart Claude Code after adding the MCP server, then run `/identify-target-keyword` again.

     **Claude.ai** — tell the user to add the Ahrefs connector:

     1. Go to **Settings > Features > Connectors** in Claude.ai
     2. Find "Ahrefs" and connect it (or add via the Ahrefs MCP integration)
     3. Once connected, start a new conversation and try again

   Config to save: `{ "method": "mcp" }`

3. **If user chose API** (Claude Code only):
   - Ask the user for their Ahrefs API key.
   - Validate it by making a small test call: `curl -s -H "Authorization: Bearer <key>" "https://api.ahrefs.com/v3/keywords-explorer/overview?keywords=test&country=us&select=keyword,volume&output=json"`
   - If the call succeeds (returns JSON with results), save config.
   - If it fails (401, 403, etc.), tell the user the key is invalid and ask them to try again.
   - Config to save: `{ "method": "api", "api_key": "<their key>" }`

4. **Save config:**
   - **If file system is available** (Claude Code): write the config file to `~/.claude/skills/identify-target-keyword/config.json`.
   - **If no file system** (Claude.ai): hold the config values in memory for the rest of the conversation.

After setup is complete, proceed to Step 1.

---

## How to use

### Step 1: Get URLs from user

If the user already provided URLs in their message (e.g., "identify target keyword for https://ahrefs.com/blog/keyword-research/"), use those and skip asking.

Otherwise, ask: "What URL(s) would you like me to analyze?" The user can provide:
- One or more URLs directly
- A file path containing URLs (one per line)

### Step 2: Run analysis

#### Claude Code (Full mode)

1. Read config from `~/.claude/skills/identify-target-keyword/config.json`.
2. Check if `~/.claude/skills/identify-target-keyword/script.mjs` exists. If not, inform the user the script is missing and cannot proceed.
3. **If method is "api"**: Run the script via Bash:
   ```
   AHREFS_API_KEY=<api_key> node ~/.claude/skills/identify-target-keyword/script.mjs <urls>
   ```
   Where `<urls>` is either the file path or individual URLs as arguments.
4. **If method is "mcp"**: You still need an API key to run the script. Ask the user for their Ahrefs API key (it will only be used for this run, passed via environment variable). Then run:
   ```
   AHREFS_API_KEY=<key> node ~/.claude/skills/identify-target-keyword/script.mjs <urls>
   ```
   Alternatively, if the user doesn't want to provide an API key, fall back to Lite mode (slug-only analysis with MCP volume checks — see Claude.ai workflow below).
5. Parse the script output and present clean results (see Step 3).

#### Claude.ai (Lite mode)

When `script.mjs` cannot be run (no Bash, or no API key available), you perform the analysis yourself. This mode uses fewer signals than the full script but can still produce good results.

##### Step 2a: Gather page signals

**Try to fetch the page first.** Use your web fetch / URL reading capability to load the page and extract:
- **Page title** (from `<title>` tag — strip the brand/site name after `|`, `–`, or `-`)
- **H1 heading** (if visible / different from title)
- **Meta description** (if visible)
- **URL slug**

If web fetch is not available or fails, fall back to the URL slug only.

##### Step 2b: Generate candidate keywords

Build a list of candidate keywords from the signals you gathered. Follow these rules **exactly** — do not skip steps or improvise:

**From the URL slug:**

1. Convert the slug to a phrase: replace hyphens with spaces, lowercase everything.
   - Example: `keyword-research` → `keyword research`
   - Example: `best-seo-tools-for-beginners` → `best seo tools for beginners`

2. Add the full slug phrase as a candidate.

3. **Strip filler words** (the, a, an, your, my, our, their, this, that, here, just, also, very, really, actually, now) and add the result.
   - Example: `the best seo tools for your website` → `best seo tools website`

4. **Strip droppable adjectives** (effective, ultimate, essential, comprehensive, advanced, complete, powerful, simple, easy, quick, fast, best, top, free, new, latest, perfect, proven, definitive, detailed, practical, important, great, first, last) and add the result.
   - Example: `best seo tools for beginners` → `seo tools for beginners`
   - Example: `ultimate guide to keyword research` → `guide to keyword research`

5. **Strip year references** (2024, 2025, 2026, 2027, and "in 20XX", "for 20XX") and add the result.
   - Example: `seo trends 2026` → `seo trends`
   - Example: `best seo tools for 2025` → `best seo tools`

6. **Progressive truncation** — if the slug has 4+ meaningful words (after removing filler words), generate sub-phrases by removing words from the front and back:
   - Example: meaningful words are `[seo, tools, small, business]`
   - From front: `seo tools small`, `seo tools`
   - From back: `tools small business`, `small business`

7. **Sliding window** — for slugs with 4+ meaningful words, generate all consecutive 2-word and 3-word sub-phrases:
   - Example: meaningful words `[seo, tools, small, business]`
   - 2-word: `seo tools`, `tools small`, `small business`
   - 3-word: `seo tools small`, `tools small business`

**From the page title** (if available):

8. Clean the title: remove the brand/site name (text after the last `|`, `–`, or ` - [Capitalized]`), lowercase.
   - Example: `How to Do Keyword Research – Ahrefs` → `how to do keyword research`

9. Add the cleaned title as a candidate.

10. If the title contains a colon or dash separator, split on it and add each part as a candidate:
    - Example: `Keyword Research: The Beginner's Guide` → `keyword research`, `the beginner's guide`

11. **Strip question/instruction prefixes** and add the result:
    - Remove: "what is ", "what are ", "how to ", "how do you ", "why is ", "why do ", "can you "
    - Example: `how to do keyword research` → `keyword research` (add BOTH the full question form AND the stripped version)

**From the H1 heading** (if available and different from title):

12. Apply the same cleaning as the title (steps 8-11).

**From the meta description** (if available):

13. Take only the **first clause** (text before the first comma, semicolon, colon, or dash). If it's 2-8 words, add it as a candidate.
    - Example: `Learn keyword research from scratch. Discover tools, tips, and strategies...` → `learn keyword research from scratch`

**Deduplication and filtering:**

14. Remove exact duplicates.
15. Remove any candidate that is only 1 word (single words are too broad).
16. Remove any candidate shorter than 5 characters.
17. Remove any candidate longer than 7 words (too long to be a real search query).

##### Step 2c: Check search volumes

Call the Ahrefs MCP `keywords-explorer-overview` tool with your candidates. Send up to 100 keywords per call:

```
tool: keywords-explorer-overview
arguments:
  keywords: "keyword research,seo keyword research,how to do keyword research,keyword research guide,seo tools"
  country: "us"
  select: "keyword,volume,difficulty"
```

If you have more than 100 candidates, split into multiple MCP calls of up to 100 each.

##### Step 2d: Score and rank candidates

For each candidate that came back with volume > 0, score it using these rules (in priority order):

**Scoring rubric** (pick the FIRST rule that matches):

1. **Exact slug match**: If the candidate exactly matches the full slug phrase (hyphens→spaces) AND has volume > 0, this is almost certainly the target keyword. **Score: 10.**

2. **All slug topic words present**: If the candidate contains ALL the topic words from the slug (ignoring filler/structural words like "how", "to", "what", "is", "for", "in", "with", "the", "a"), score based on specificity:
   - Candidate adds NO extra topic words beyond the slug → **Score: 8** (tight match)
   - Candidate adds 1 extra topic word → **Score: 7** (good long-tail variant)
   - Candidate adds 2+ extra topic words → **Score: 5** (related but diverging)

3. **Most slug topic words present** (at least half): **Score: 4.**

4. **Few slug topic words present** (less than half): **Score: 2.**

5. **No slug topic words present**: **Score: 0** (discard — not relevant).

**Tie-breaking** (when two candidates have the same score): prefer the one with **higher search volume**.

**What are "topic words"?** All words EXCEPT these structural/filler words: how, to, what, is, are, do, does, can, will, should, would, could, why, when, where, which, with, for, in, on, by, at, from, of, not, no, vs, and, or, your, my, our, their, the, a, an.
- Example: slug `how-to-do-keyword-research` → topic words are `[keyword, research]` (not "how", "to", "do")
- Example: slug `best-seo-tools-for-beginners` → topic words are `[seo, tools, beginners]` (not "best", "for")
  - Note: "best" is also a droppable adjective, so it's excluded from topic words.

##### Step 2e: Pick the best match

The candidate with the highest score is the target keyword. If multiple candidates share the top score, pick the one with the higher search volume.

**Edge case — comparison queries**: If the slug contains "vs" or "versus" (e.g., `yoast-vs-rank-math`), strongly prefer candidates that contain both sides of the comparison AND the word "vs". Give these an extra +2 bonus to their score.

**Important**: After presenting results, note to the user: "Results are based on Lite mode (slug + title analysis). For more accurate results with full page content analysis (7 signals, n-grams, cross-concept discovery), use Claude Code."

### Step 3: Present results

For each URL, present a clean results table:

```
## Target Keyword Analysis

| URL | Target Keyword | Volume | KD |
|-----|---------------|--------|-----|
| /blog/keyword-research/ | keyword research | 12,000 | 87 |
| /blog/seo-audit/ | seo audit | 4,500 | 62 |
```

Then for each URL, show the top 5 runner-up keywords (with volume) in a collapsed detail:

```
**ahrefs.com/blog/keyword-research/**
Best match: "keyword research" (vol: 12,000, KD: 87)

Runner-up keywords:
1. "seo keyword research" — vol: 2,400, KD: 72
2. "how to do keyword research" — vol: 1,900, KD: 65
3. "keyword research tool" — vol: 8,100, KD: 90
4. "keyword analysis" — vol: 1,200, KD: 55
5. "find keywords" — vol: 800, KD: 45
```

If any URLs returned no keyword with search volume, note: "No keyword with search volume found — likely not SEO-driven content."

### Step 4: Offer follow-up

After presenting results, ask if the user wants to:
- Analyze more URLs
- See full details for any specific URL (all candidates, n-grams, cross-concept discoveries)
- Export results

## Important notes

- **Environment variable only**: The script reads `AHREFS_API_KEY` from the environment. Never hardcode API keys.
- **Batching**: The script batches keyword checks in groups of 100 to stay within API limits.
- **Rate limiting**: Built-in retry with exponential backoff for 429 responses.
- **7 content signals** (Full mode only): URL slug, title tag, H1, H2/H3 headings, meta description, body text n-grams, bold/strong text.
- **Scoring**: Combines topic overlap with slug, reverse overlap, specificity, and a capped volume bonus. Comparison queries (X vs Y) get a bonus when both sides match.
- **Cross-concept combinations**: The script combines slug terms with content entities to discover keywords that aren't literal n-grams from the page.
