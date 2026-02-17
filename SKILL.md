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
- **Claude.ai (Lite mode)** — Claude analyzes URL slugs manually, generates candidate keywords from slug words, and checks volumes via Ahrefs MCP `keywords-explorer-overview` tool. No page content analysis available in this mode.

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

#### Claude.ai (Lite mode — slug-only analysis)

When `script.mjs` cannot be run (no Bash, or no API key available), perform a simplified analysis:

1. For each URL, extract the slug from the URL path.
2. Generate candidate keywords from the slug:
   - Convert hyphens to spaces: `keyword-research` -> `keyword research`
   - Generate sub-phrases: progressive truncation from front and back
   - Strip droppable adjectives (effective, ultimate, best, complete, etc.)
   - Strip year references (2024, 2025, 2026, etc.)
   - Remove filler words and generate 2-3 word combinations
3. Batch-check volumes via MCP `keywords-explorer-overview` tool:
   ```
   tool: keywords-explorer-overview
   arguments:
     keywords: "keyword research,seo keyword research,keyword,research"
     country: "us"
     select: "keyword,volume,difficulty"
   ```
4. Score candidates using the same logic as the full script:
   - Topic overlap with slug words (highest weight)
   - Reverse overlap (keyword words that come from slug)
   - Specificity (2-4 topic words preferred)
   - Volume bonus (capped at log10)
5. Pick the highest-scoring keyword with volume > 0 as the best match.

**Important**: In Lite mode, inform the user that results are based on slug analysis only — no page content signals are available. The full script (Claude Code) analyzes 7 content signals for more accurate results.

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
