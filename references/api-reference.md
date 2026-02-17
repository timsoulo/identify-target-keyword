# Ahrefs API Reference: Keywords Explorer Overview

## MCP Tool (preferred method)

**Tool name:** `keywords-explorer-overview`

The Ahrefs MCP server (`@ahrefs/mcp`) exposes this as a native tool. When available, use it directly — no curl or API key needed.

**Parameters:**

| Parameter | Required | Description |
|-----------|----------|-------------|
| `keywords` | Yes | Comma-separated list of keywords to check |
| `country` | Yes | Country code (e.g., `us`, `uk`, `de`) |
| `select` | Yes | Comma-separated column list |
| `limit` | No | Max rows to return (integer) |

**Example MCP call:**
```
tool: keywords-explorer-overview
arguments:
  keywords: "keyword research,seo tools,backlink checker"
  country: "us"
  select: "keyword,volume,difficulty"
```

The MCP tool returns JSON results directly. Authentication is handled by the MCP server via the `API_KEY` environment variable configured at setup.

---

## Direct API (fallback)

### Endpoint

```
GET https://api.ahrefs.com/v3/keywords-explorer/overview
```

### Authentication

```
Authorization: Bearer <api_key>
```

### Key Parameters

| Parameter | Description |
|-----------|-------------|
| `keywords` | Comma-separated list of keywords (max 100 per request) |
| `country` | Country code (e.g., `us`) |
| `select` | Comma-separated column list |
| `output` | `json` or `csv` |

### Available Columns

- `keyword` — the keyword string
- `volume` — estimated monthly search volume
- `difficulty` — keyword difficulty score (0-100)
- `cpc` — cost per click estimate
- `clicks` — estimated clicks
- `global_volume` — global search volume across all countries

### Response Format

```json
{
  "keywords": [
    {
      "keyword": "keyword research",
      "volume": 12000,
      "difficulty": 87
    },
    {
      "keyword": "seo tools",
      "volume": 8100,
      "difficulty": 90
    }
  ]
}
```

### Batching

The API accepts up to 100 keywords per request. For larger lists, split into batches of 100 and make multiple requests.

### Known Quirks

1. **100 keyword limit per request**: Always batch keywords in groups of 100. The API may silently truncate or error with larger batches.

2. **Case insensitive**: Keywords are case-insensitive — "SEO Tools" and "seo tools" return the same data.

3. **Missing keywords**: If a keyword has no data, it may be omitted from the response entirely (not returned with volume: 0). Always check for missing keywords client-side.

4. **Rate limits**: Enterprise plan allows high throughput, but 429 responses can still occur under heavy load. Implement exponential backoff retry.

5. **Comma in keywords**: If a keyword contains a literal comma, it cannot be distinguished from the separator. Avoid keywords with commas.
