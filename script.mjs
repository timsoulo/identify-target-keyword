#!/usr/bin/env node

// Identify target SEO keywords for given URLs
// Usage: AHREFS_API_KEY=<key> node script.mjs urls.txt
//    or: AHREFS_API_KEY=<key> node script.mjs "https://example.com/page1" "https://example.com/page2"

const AHREFS_API_KEY = process.env.AHREFS_API_KEY;
if (!AHREFS_API_KEY) {
  console.error('Error: AHREFS_API_KEY environment variable is required.');
  console.error('Usage: AHREFS_API_KEY=<your-key> node script.mjs <urls or file>');
  process.exit(1);
}

const AHREFS_BASE = 'https://api.ahrefs.com/v3';
const COUNTRY = 'us';

// ─── Ahrefs API ─────────────────────────────────────────────────────────────

async function checkSearchVolumes(keywords) {
  const batches = [];
  for (let i = 0; i < keywords.length; i += 100) {
    batches.push(keywords.slice(i, i + 100));
  }

  const results = {};
  for (const batch of batches) {
    const params = new URLSearchParams({
      keywords: batch.join(','),
      country: COUNTRY,
      select: 'keyword,volume,difficulty',
      output: 'json'
    });

    const url = `${AHREFS_BASE}/keywords-explorer/overview?${params}`;
    const res = await fetchWithRetry(url);

    if (res && res.keywords) {
      for (const kw of res.keywords) {
        results[kw.keyword] = { volume: kw.volume || 0, difficulty: kw.difficulty || null };
      }
    }
  }

  return results;
}

async function fetchWithRetry(url, retries = 3) {
  for (let attempt = 0; attempt < retries; attempt++) {
    try {
      const response = await fetch(url, {
        headers: {
          'Authorization': `Bearer ${AHREFS_API_KEY}`,
          'Accept': 'application/json'
        }
      });

      if (response.status === 429) {
        const wait = Math.pow(2, attempt + 1) * 1000;
        console.log(`  Rate limited, waiting ${wait / 1000}s...`);
        await sleep(wait);
        continue;
      }

      if (response.status >= 500) {
        const wait = Math.pow(2, attempt + 1) * 1000;
        console.log(`  Server error ${response.status}, retrying in ${wait / 1000}s...`);
        await sleep(wait);
        continue;
      }

      if (!response.ok) {
        const body = await response.text();
        console.error(`  API error ${response.status}: ${body.slice(0, 200)}`);
        return null;
      }

      return await response.json();
    } catch (err) {
      console.error(`  Fetch error (attempt ${attempt + 1}): ${err.message}`);
      if (attempt < retries - 1) await sleep(2000);
    }
  }
  return null;
}

// ─── Page Fetching & Content Analysis ───────────────────────────────────────

async function fetchPageContent(url) {
  try {
    const response = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
      },
      redirect: 'follow',
      signal: AbortSignal.timeout(15000)
    });

    if (!response.ok) return null;
    const html = await response.text();

    const title = extractTag(html, /<title[^>]*>([\s\S]*?)<\/title>/i);
    const h1 = extractTag(html, /<h1[^>]*>([\s\S]*?)<\/h1>/i);
    const metaDesc = extractMetaContent(html, 'description');

    // Extract H2 and H3 headings
    const h2s = extractAllTags(html, /<h2[^>]*>([\s\S]*?)<\/h2>/gi);
    const h3s = extractAllTags(html, /<h3[^>]*>([\s\S]*?)<\/h3>/gi);

    // Extract body text for n-gram analysis
    const bodyText = extractBodyText(html);

    // Extract bold/strong text
    const boldTexts = extractAllTags(html, /<(?:strong|b)[^>]*>([\s\S]*?)<\/(?:strong|b)>/gi);

    return { title, h1, metaDesc, h2s, h3s, bodyText, boldTexts };
  } catch (err) {
    console.log(`  Could not fetch page: ${err.message}`);
    return null;
  }
}

function extractTag(html, regex) {
  const match = html.match(regex);
  if (!match) return null;
  return match[1].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
}

function extractAllTags(html, regex) {
  const results = [];
  let match;
  while ((match = regex.exec(html)) !== null) {
    const text = match[1].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
    if (text.length > 2) results.push(text);
  }
  return results;
}

function extractMetaContent(html, name) {
  const regex = new RegExp(`<meta[^>]+name=["']${name}["'][^>]+content=["']([^"']+)["']`, 'i');
  const match = html.match(regex);
  if (match) return match[1].trim();
  const regex2 = new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+name=["']${name}["']`, 'i');
  const match2 = html.match(regex2);
  return match2 ? match2[1].trim() : null;
}

function extractBodyText(html) {
  // Try to find the article/main content area
  let content = html;

  // Try to isolate article content
  const articleMatch = content.match(/<article[^>]*>([\s\S]*?)<\/article>/i);
  if (articleMatch) {
    content = articleMatch[1];
  } else {
    const mainMatch = content.match(/<main[^>]*>([\s\S]*?)<\/main>/i);
    if (mainMatch) content = mainMatch[1];
  }

  // Remove scripts, styles, nav, header, footer, aside
  content = content
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<nav[\s\S]*?<\/nav>/gi, '')
    .replace(/<header[\s\S]*?<\/header>/gi, '')
    .replace(/<footer[\s\S]*?<\/footer>/gi, '')
    .replace(/<aside[\s\S]*?<\/aside>/gi, '');

  // Decode HTML entities before stripping tags
  content = content
    .replace(/&#x27;/g, "'")
    .replace(/&#x2F;/g, '/')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#\d+;/g, ' ')
    .replace(/&[a-zA-Z]+;/g, ' ');

  // Strip all tags and clean whitespace
  return content
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

// ─── N-gram Frequency Analysis ──────────────────────────────────────────────

function extractTopNgrams(text, minN = 2, maxN = 4, topK = 20) {
  // Tokenize: split on non-alphanumeric, keep hyphens within words
  const words = text
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter(w => w.length > 1);

  const ngramCounts = {};

  for (let n = minN; n <= maxN; n++) {
    for (let i = 0; i <= words.length - n; i++) {
      const gram = words.slice(i, i + n).join(' ');
      // Skip if it's all stop words
      const gramWords = gram.split(' ');
      if (gramWords.every(w => STOP_WORDS_NGRAM.has(w))) continue;
      // Skip if starts/ends with a stop word (often not real phrases)
      if (STOP_WORDS_NGRAM.has(gramWords[0]) && STOP_WORDS_NGRAM.has(gramWords[gramWords.length - 1])) continue;

      ngramCounts[gram] = (ngramCounts[gram] || 0) + 1;
    }
  }

  // Sort by frequency, return top K that appear 3+ times
  return Object.entries(ngramCounts)
    .filter(([, count]) => count >= 3)
    .sort((a, b) => b[1] - a[1])
    .slice(0, topK)
    .map(([gram, count]) => ({ phrase: gram, count }));
}

// Stop words for n-gram filtering (more aggressive than FILLER_WORDS)
const STOP_WORDS_NGRAM = new Set([
  'the', 'a', 'an', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for',
  'of', 'with', 'by', 'from', 'is', 'are', 'was', 'were', 'be', 'been',
  'being', 'have', 'has', 'had', 'do', 'does', 'did', 'will', 'would',
  'could', 'should', 'may', 'might', 'can', 'this', 'that', 'these',
  'those', 'it', 'its', 'you', 'your', 'we', 'our', 'they', 'their',
  'he', 'she', 'his', 'her', 'not', 'no', 'if', 'as', 'so', 'than',
  'more', 'most', 'also', 'just', 'about', 'up', 'out', 'all',
]);

// ─── Keyword Candidate Generation ───────────────────────────────────────────

const BRANDS = ['semrush', 'ahrefs', 'moz', 'hubspot', 'shopify', 'wix', 'neil patel', 'backlinko'];
const CONTENT_SUFFIXES = ['study', 'report', 'guide', 'tutorial', 'checklist', 'template', 'examples', 'tips'];

const FILLER_WORDS = new Set([
  'the', 'a', 'an', 'and', 'or', 'but', 'your', 'my', 'our', 'their',
  'its', 'this', 'that', 'here', 'heres', "here's", 'there',
  'we', 'you', 'they', 'he', 'she', 'it',
  'just', 'also', 'very', 'really', 'actually', 'now',
  'one', '000', '8', '8000'
]);

// Structural words: query syntax but not topic-defining
const STRUCTURAL_WORDS = new Set([
  'how', 'to', 'what', 'is', 'are', 'do', 'does', 'can', 'will',
  'should', 'would', 'could', 'why', 'when', 'where', 'which',
  'with', 'for', 'in', 'on', 'by', 'at', 'from', 'of',
  'not', 'no', 'vs', 'and', 'or',
  'your', 'my', 'our', 'their', 'the', 'a', 'an'
]);

// Adjectives/modifiers that can be dropped to find simpler, higher-volume parent keywords
// E.g., "how to write an effective summary" -> "how to write a summary"
const DROPPABLE_ADJECTIVES = new Set([
  'effective', 'ultimate', 'essential', 'comprehensive', 'advanced', 'modern',
  'complete', 'powerful', 'simple', 'easy', 'quick', 'fast', 'best', 'top',
  'free', 'paid', 'new', 'latest', 'perfect', 'proven', 'actionable',
  'definitive', 'detailed', 'practical', 'important', 'key', 'critical',
  'great', 'amazing', 'awesome', 'right', 'better', 'good', 'bad',
  'last-minute', 'last', 'first',
]);

// Year/time patterns to strip for evergreen keyword variants
const YEAR_PATTERN = /\b(20\d{2})\b/g;
const TIME_MODIFIERS = [
  'in 2024', 'in 2025', 'in 2026', 'in 2027',
  'for 2024', 'for 2025', 'for 2026', 'for 2027',
  '2024', '2025', '2026', '2027',
];

function generateCandidates(url, pageData) {
  const slug = extractSlug(url);
  const slugPhrase = slug.replace(/-/g, ' ').trim().toLowerCase();

  const candidateSet = new Set();

  // ── Source 1: URL slug ──
  addPhraseCandidates(slugPhrase, candidateSet);

  // ── Source 2: Title tag ──
  if (pageData?.title) {
    const cleanTitle = cleanTitleTag(pageData.title);
    if (cleanTitle) {
      addPhraseCandidates(cleanTitle, candidateSet);
      // Split on colons/dashes for sub-sections
      const parts = cleanTitle.split(/\s*[:–—]\s*/).filter(p => p.length > 3);
      for (const part of parts) addPhraseCandidates(part.trim(), candidateSet);
    }
  }

  // ── Source 3: H1 (if different from title) ──
  if (pageData?.h1 && pageData.h1 !== pageData?.title) {
    const cleanH1 = cleanTitleTag(pageData.h1);
    if (cleanH1) addPhraseCandidates(cleanH1, candidateSet);
  }

  // ── Source 4: Meta description ──
  if (pageData?.metaDesc) {
    // Extract meaningful phrases from meta description
    const cleanMeta = pageData.metaDesc.toLowerCase()
      .replace(/[?!.]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    // Meta descriptions often contain the target keyword in the first clause
    const firstClause = cleanMeta.split(/[,;:–—]/).map(p => p.trim())[0];
    if (firstClause && firstClause.split(' ').length >= 2 && firstClause.split(' ').length <= 8) {
      addPhraseCandidates(firstClause, candidateSet);
    }
  }

  // ── Source 5: H2/H3 headings — strong keyword signals ──
  if (pageData?.h2s) {
    for (const h2 of pageData.h2s) {
      const cleaned = cleanHeading(h2);
      if (cleaned) addPhraseCandidates(cleaned, candidateSet);
    }
  }
  if (pageData?.h3s) {
    for (const h3 of pageData.h3s) {
      const cleaned = cleanHeading(h3);
      if (cleaned) addPhraseCandidates(cleaned, candidateSet);
    }
  }

  // ── Source 6: Top n-grams from body text (most repeated phrases) ──
  if (pageData?.bodyText) {
    const topNgrams = extractTopNgrams(pageData.bodyText, 2, 4, 20);
    for (const { phrase } of topNgrams) {
      candidateSet.add(phrase);
    }
  }

  // ── Source 7: Bold/strong text — often emphasizes key concepts ──
  if (pageData?.boldTexts) {
    for (const bold of pageData.boldTexts.slice(0, 15)) {
      const cleaned = bold.toLowerCase().replace(/[?!:.,;'"]/g, '').trim();
      if (cleaned.split(' ').length >= 2 && cleaned.split(' ').length <= 5) {
        candidateSet.add(cleaned);
      }
    }
  }

  // Deduplicate, clean, and filter
  return [...candidateSet]
    .map(k => k.toLowerCase().replace(/[?!:.,;'"]/g, '').replace(/\s+/g, ' ').trim())
    .filter(k => {
      const words = k.split(' ');
      if (words.length < 2 || words.length > 7) return false;
      if (k.length < 5) return false;
      if (words.every(w => FILLER_WORDS.has(w))) return false;
      return true;
    })
    .filter((k, i, arr) => arr.indexOf(k) === i);
}

function cleanTitleTag(title) {
  let cleaned = title
    .replace(/\s*[\|–—]\s*[^|–—]+$/, '')
    .replace(/\s*-\s*[A-Z][^-]*$/, '')
    .trim()
    .toLowerCase();

  for (const brand of BRANDS) {
    cleaned = cleaned.replace(new RegExp(`\\b${brand}\\b`, 'gi'), '').trim();
  }
  cleaned = cleaned
    .replace(/\s*\bwith\s*$/, '')
    .replace(/\s*\bfor\s*$/, '')
    .replace(/\s*\busing\s*$/, '')
    .replace(/\s+/g, ' ')
    .trim();

  return cleaned;
}

function cleanHeading(heading) {
  let cleaned = heading.toLowerCase()
    .replace(/^\d+[\.\)]\s*/, '')     // Remove numbering "1. " or "1) "
    .replace(/[?!:]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  // Remove brand names
  for (const brand of BRANDS) {
    cleaned = cleaned.replace(new RegExp(`\\b${brand}\\b`, 'gi'), '').replace(/\s+/g, ' ').trim();
  }

  // Skip very long or very short headings
  const wordCount = cleaned.split(' ').length;
  if (wordCount < 2 || wordCount > 8) return null;
  if (cleaned.length < 5) return null;

  return cleaned;
}

function addPhraseCandidates(phrase, candidates) {
  const words = phrase.split(' ').filter(w => w.length > 0);
  if (words.length < 2) return;

  candidates.add(phrase);

  // Remove question/instruction prefixes
  const prefixPatterns = [
    /^what is /i, /^what are /i, /^what's /i,
    /^how to /i, /^how do you /i, /^how do i /i,
    /^is your /i, /^is it /i, /^are /i,
    /^why is /i, /^why do /i, /^why /i,
    /^can you /i, /^can i /i,
    /^we analyzed \S+ /i,
  ];

  for (const pattern of prefixPatterns) {
    if (pattern.test(phrase)) {
      const withoutPrefix = phrase.replace(pattern, '').trim();
      if (withoutPrefix.split(' ').length >= 2) {
        candidates.add(withoutPrefix);
        removeTrailingModifiers(withoutPrefix, candidates);
      }
      break;
    }
  }

  removeTrailingModifiers(phrase, candidates);

  // Remove content-type suffixes
  for (const suffix of CONTENT_SUFFIXES) {
    if (phrase.endsWith(' ' + suffix)) {
      const core = phrase.slice(0, -(suffix.length + 1)).trim();
      if (core.split(' ').length >= 2) {
        candidates.add(core);
        removeTrailingModifiers(core, candidates);
      }
    }
  }

  // Remove brand mentions
  for (const brand of BRANDS) {
    if (phrase.includes(brand)) {
      let cleaned = phrase.replace(new RegExp(`\\b${brand}\\b`, 'gi'), '').replace(/\s+/g, ' ').trim();
      cleaned = cleaned.replace(/^(with|for|in|using|on|by|from) /, '').replace(/ (with|for|in|using|on|by|from)$/, '').trim();
      if (cleaned.split(' ').length >= 2) {
        candidates.add(cleaned);
        removeTrailingModifiers(cleaned, candidates);
      }
    }
  }

  // Strip adjectives for simpler variants
  stripAdjectives(phrase, candidates);

  // Strip year/time references for evergreen variants
  stripYears(phrase, candidates);

  // Progressive truncation — both from front and back
  const meaningfulWords = words.filter(w => !FILLER_WORDS.has(w));
  if (meaningfulWords.length > 3) {
    for (let n = meaningfulWords.length - 1; n >= 2; n--) {
      candidates.add(meaningfulWords.slice(0, n).join(' '));
    }
    for (let n = meaningfulWords.length - 1; n >= 2; n--) {
      candidates.add(meaningfulWords.slice(-n).join(' '));
    }
  }

  // Sliding window: all consecutive 2-3 word sub-phrases from meaningful words
  // Catches middle sub-phrases like "black friday seo" from "last minute black friday seo prepping..."
  if (meaningfulWords.length > 3) {
    for (let n = 2; n <= 3; n++) {
      for (let i = 0; i <= meaningfulWords.length - n; i++) {
        candidates.add(meaningfulWords.slice(i, i + n).join(' '));
      }
    }
  }
}

function removeTrailingModifiers(phrase, candidates) {
  const prepPattern = / (?:with|for|in|using|on|by|from|through|via|at|to) .+$/;
  const match = phrase.match(prepPattern);
  if (match) {
    const trimmed = phrase.slice(0, match.index).trim();
    if (trimmed.split(' ').length >= 2) {
      candidates.add(trimmed);
    }
  }
}

// Strip adjectives/modifiers to find simpler parent keywords
// E.g., "effective summary" -> "summary", "how to write an effective summary" -> "how to write a summary"
function stripAdjectives(phrase, candidates) {
  const words = phrase.split(' ');
  if (words.length < 2) return;

  // Try removing all droppable adjectives at once
  const stripped = words.filter(w => !DROPPABLE_ADJECTIVES.has(w));
  if (stripped.length >= 2 && stripped.length < words.length) {
    const result = cleanArticles(stripped.join(' '));
    if (result.length >= 5) {
      candidates.add(result);
    }
  }

  // Also try removing one adjective at a time (for phrases with multiple)
  for (let i = 0; i < words.length; i++) {
    if (DROPPABLE_ADJECTIVES.has(words[i])) {
      const partial = [...words.slice(0, i), ...words.slice(i + 1)];
      const result = cleanArticles(partial.join(' '));
      if (result.split(' ').length >= 2 && result.length >= 5) {
        candidates.add(result);
      }
    }
  }
}

// Fix dangling articles after word removal:
// "an summary" -> "a summary", "a effective" -> "an effective"
// Also drop orphaned articles at end of phrase
function cleanArticles(phrase) {
  return phrase
    .replace(/\ban\s+(?=[^aeiou\s])/gi, 'a ')   // "an summary" -> "a summary"
    .replace(/\ba\s+(?=[aeiou])/gi, 'an ')        // "a effective" -> "an effective"
    .replace(/\s+(a|an)\s*$/i, '')                 // trailing orphan article
    .replace(/\s+/g, ' ')
    .trim();
}

// Strip year/time references to find evergreen keyword
// E.g., "seo predictions 2026" -> "seo predictions", "seo tools for 2025" -> "seo tools"
function stripYears(phrase, candidates) {
  let stripped = phrase;
  for (const tm of TIME_MODIFIERS) {
    if (stripped.includes(tm)) {
      stripped = stripped.replace(tm, '').replace(/\s+/g, ' ').trim();
    }
  }
  // Also strip any remaining standalone year
  stripped = stripped.replace(YEAR_PATTERN, '').replace(/\s+/g, ' ').trim();

  // Remove dangling prepositions after stripping
  stripped = stripped
    .replace(/\s+(for|in|of)\s*$/i, '')
    .replace(/^\s*(for|in|of)\s+/i, '')
    .trim();

  if (stripped !== phrase && stripped.split(' ').length >= 2 && stripped.length >= 5) {
    candidates.add(stripped);
    // Also strip adjectives from the year-stripped version
    stripAdjectives(stripped, candidates);
    // Also generate sub-phrases from year-stripped version (truncation + trailing modifiers)
    removeTrailingModifiers(stripped, candidates);
    const strippedWords = stripped.split(' ').filter(w => !FILLER_WORDS.has(w));
    if (strippedWords.length > 3) {
      for (let n = strippedWords.length - 1; n >= 2; n--) {
        candidates.add(strippedWords.slice(0, n).join(' '));
      }
      for (let n = strippedWords.length - 1; n >= 2; n--) {
        candidates.add(strippedWords.slice(-n).join(' '));
      }
    }
  }
}

function extractSlug(url) {
  try {
    const pathname = new URL(url).pathname;
    const segments = pathname.split('/').filter(Boolean);
    return segments[segments.length - 1] || '';
  } catch {
    return '';
  }
}

// ─── Cross-Concept Combination (Round 2) ────────────────────────────────────
// Combines key terms from the slug with concepts found in the content
// to generate plausible search queries that aren't literal n-grams.
// E.g., slug has "bing ai", content mentions "webmaster tools" -> "bing webmaster tools"

function extractKeyEntities(pageData) {
  const entities = new Set();

  // 1. Top single words by frequency (the core concepts of the page)
  if (pageData?.bodyText) {
    const wordFreq = {};
    const words = pageData.bodyText
      .replace(/[^a-z0-9\s-]/g, ' ')
      .split(/\s+/)
      .filter(w => w.length > 2 && !STOP_WORDS_NGRAM.has(w) && !/^\d+$/.test(w) && !/x\d+/.test(w));

    for (const w of words) {
      wordFreq[w] = (wordFreq[w] || 0) + 1;
    }

    // Top 25 words by frequency
    const topWords = Object.entries(wordFreq)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 25)
      .map(([word]) => word);

    for (const w of topWords) entities.add(w);
  }

  // 2. Key terms from headings (1-3 word meaningful chunks)
  const allHeadings = [...(pageData?.h2s || []), ...(pageData?.h3s || [])];
  for (const heading of allHeadings) {
    const cleaned = heading.toLowerCase()
      .replace(/^\d+[\.\)]\s*/, '')
      .replace(/[?!:,]/g, '')
      .replace(/\s+/g, ' ')
      .trim();

    const hWords = cleaned.split(' ').filter(w => w.length > 2 && !STOP_WORDS_NGRAM.has(w));

    // Add 1-2 word terms from headings
    for (const w of hWords) entities.add(w);
    for (let i = 0; i < hWords.length - 1; i++) {
      entities.add(hWords[i] + ' ' + hWords[i + 1]);
    }
  }

  // 3. Key terms from bold text
  if (pageData?.boldTexts) {
    for (const bold of pageData.boldTexts.slice(0, 20)) {
      const cleaned = bold.toLowerCase().replace(/[?!:.,;'"]/g, '').trim();
      const bWords = cleaned.split(' ').filter(w => w.length > 2 && !STOP_WORDS_NGRAM.has(w));
      if (bWords.length >= 1 && bWords.length <= 3) {
        entities.add(bWords.join(' '));
      }
    }
  }

  return [...entities].filter(e => e.length > 2);
}

function generateCrossConceptCandidates(pageData, slugPhrase) {
  if (!pageData?.bodyText) return [];

  const entities = extractKeyEntities(pageData);
  const candidates = new Set();

  // Slug terms: meaningful 1-2 word chunks from the slug
  const slugWords = slugPhrase.split(' ').filter(w => w.length > 2 && !STRUCTURAL_WORDS.has(w));
  const slugChunks = [];
  for (const w of slugWords) slugChunks.push(w);
  for (let i = 0; i < slugWords.length - 1; i++) {
    slugChunks.push(slugWords[i] + ' ' + slugWords[i + 1]);
  }

  // Content entities that bring NEW concepts (not just slug words repeated)
  const contentEntities = entities.filter(e => {
    const eWords = e.split(' ');
    return eWords.some(w => !slugWords.includes(w));
  });

  // Only use top ~30 content entities to limit combos
  const limitedEntities = contentEntities.slice(0, 30);

  // Primary combos: slug chunk + content entity (must include at least 1 slug word)
  for (const sc of slugChunks) {
    for (const ce of limitedEntities) {
      const scWords = sc.split(' ');
      const ceWords = ce.split(' ');
      if (ceWords.every(w => scWords.includes(w))) continue;
      if (scWords.every(w => ceWords.includes(w))) continue;

      const combo1 = `${sc} ${ce}`;
      const combo2 = `${ce} ${sc}`;

      if (combo1.split(' ').length <= 4) candidates.add(combo1);
      if (combo2.split(' ').length <= 4) candidates.add(combo2);
    }
  }

  // Secondary: top 10 content entity pairs (no slug required — for pure content keywords)
  const topSingleEntities = limitedEntities
    .filter(e => e.split(' ').length === 1)
    .slice(0, 10);

  for (let i = 0; i < topSingleEntities.length; i++) {
    for (let j = i + 1; j < topSingleEntities.length; j++) {
      candidates.add(`${topSingleEntities[i]} ${topSingleEntities[j]}`);
      candidates.add(`${topSingleEntities[j]} ${topSingleEntities[i]}`);
    }
  }

  const result = [...candidates]
    .map(c => c.toLowerCase().trim())
    .filter(c => {
      const ws = c.split(' ');
      if (ws.length < 2 || ws.length > 4) return false;
      if (c.length < 5) return false;
      if (ws.every(w => STRUCTURAL_WORDS.has(w) || STOP_WORDS_NGRAM.has(w))) return false;
      return true;
    })
    .filter((c, i, arr) => arr.indexOf(c) === i);

  // Cap at 200 to keep API costs reasonable
  return result.slice(0, 200);
}

// ─── Variant Generation (Round 3) ───────────────────────────────────────────

function generateVariants(keyword, slugWords) {
  const variants = new Set();
  const words = keyword.split(' ');

  const overlap = words.filter(w => slugWords.includes(w));
  if (overlap.length < Math.min(2, slugWords.length)) return [];

  // Remove stop words
  const stopWords = new Set(['the', 'a', 'an', 'is', 'are', 'was', 'were', 'be', 'to', 'of', 'your', 'my', 'our']);
  const withoutStop = words.filter(w => !stopWords.has(w));
  if (withoutStop.length >= 2 && withoutStop.length < words.length) {
    variants.add(withoutStop.join(' '));
  }

  if (words.length > 2) {
    variants.add(words.slice(1).join(' '));
    variants.add(words.slice(0, -1).join(' '));
  }

  // Strip adjectives to find simpler parent keyword
  stripAdjectives(keyword, variants);

  // Strip years/time for evergreen variant
  stripYears(keyword, variants);

  // Try adding question prefixes
  if (words.length >= 2 && words.length <= 4 && !['how', 'what', 'why', 'when', 'where'].includes(words[0])) {
    variants.add('how to ' + keyword);
    variants.add('what is ' + keyword);
  }

  return [...variants]
    .map(v => v.toLowerCase().trim())
    .filter(v => v !== keyword && v.length >= 5 && v.split(' ').length >= 2)
    .filter((v, i, arr) => arr.indexOf(v) === i);
}

// ─── Scoring ────────────────────────────────────────────────────────────────

function scoreKeyword(keyword, slugTopicWords, volume, slugPhrase = '') {
  const kwWords = keyword.split(' ');
  const kwTopicWords = kwWords.filter(w => !STRUCTURAL_WORDS.has(w));

  // Topic overlap: what fraction of slug's topic words appear in this keyword?
  const overlapCount = slugTopicWords.filter(sw => kwTopicWords.includes(sw)).length;
  const topicOverlap = slugTopicWords.length > 0 ? overlapCount / slugTopicWords.length : 0;

  // Reverse overlap: what fraction of keyword's topic words come from the slug?
  const kwTopicInSlug = kwTopicWords.filter(kw => slugTopicWords.includes(kw)).length;
  const reverseOverlap = kwTopicWords.length > 0 ? kwTopicInSlug / kwTopicWords.length : 0;

  // Specificity: based on topic word count
  const topicWordCount = kwTopicWords.length;
  let specificityScore;
  if (topicWordCount <= 0) specificityScore = 0;
  else if (topicWordCount === 1) specificityScore = 0.3;
  else if (topicWordCount === 2) specificityScore = 0.8;
  else if (topicWordCount === 3) specificityScore = 1.0;
  else if (topicWordCount === 4) specificityScore = 1.0;
  else specificityScore = 0.7;

  // Comparison bonus: if slug has "X vs Y" and keyword matches both sides
  let comparisonBonus = 0;
  if (slugPhrase && /\bvs\b|\bversus\b/i.test(slugPhrase)) {
    const vsParts = slugPhrase.split(/\s+(?:vs|versus)\s+/);
    if (vsParts.length === 2) {
      const leftTopicWords = vsParts[0].split(' ')
        .filter(w => !STRUCTURAL_WORDS.has(w) && !FILLER_WORDS.has(w) && !DROPPABLE_ADJECTIVES.has(w) && !/^20\d{2}$/.test(w));
      const rightTopicWords = vsParts[1].split(' ')
        .filter(w => !STRUCTURAL_WORDS.has(w) && !FILLER_WORDS.has(w) && !DROPPABLE_ADJECTIVES.has(w) && !/^20\d{2}$/.test(w));

      const leftCore = leftTopicWords.length <= 2
        ? leftTopicWords
        : leftTopicWords.slice(-1);
      const rightCore = rightTopicWords.slice(0, 3);

      const hasLeft = leftCore.every(w => kwWords.includes(w));
      const hasRight = rightCore.every(w => kwWords.includes(w));
      const hasVs = /\bvs\b|\bversus\b/i.test(keyword);

      if (hasVs && hasLeft && hasRight) {
        comparisonBonus = 2.0;
      }
    }
  }

  // Volume: small bonus, capped so extremely high-volume generic terms don't dominate
  const volumeScore = volume > 0 ? Math.min(Math.log10(volume + 1), 4) : 0;

  // Penalty: if ALL topic words are structural
  const isStructuralOnly = kwTopicWords.length === 0;

  const score = isStructuralOnly ? 0 :
    (topicOverlap * 4 + reverseOverlap * 2 + specificityScore + volumeScore * 0.3 + comparisonBonus);

  return { score, topicOverlap, reverseOverlap, specificityScore, volumeScore };
}

// ─── Output Formatting ─────────────────────────────────────────────────────

function formatResults(urlResults) {
  const lines = [];

  for (const result of urlResults) {
    lines.push('');
    lines.push('='.repeat(80));
    lines.push(`URL: ${result.url}`);
    if (result.title) lines.push(`Title: ${result.title}`);
    if (result.h1 && result.h1 !== result.title) lines.push(`H1: ${result.h1}`);
    lines.push('-'.repeat(80));

    if (result.bestMatch) {
      lines.push(`>> LIKELY TARGET: "${result.bestMatch.keyword}" (volume: ${result.bestMatch.volume.toLocaleString()}, KD: ${result.bestMatch.difficulty ?? 'n/a'})`);
    } else {
      lines.push(`>> No keyword with search volume found (likely not SEO-driven content)`);
    }

    const withVolume = result.keywords.filter(k => k.volume > 0).sort((a, b) => b.score - a.score);
    if (withVolume.length > 0) {
      lines.push('');
      lines.push('  Keywords with volume (ranked by relevance):');
      for (const kw of withVolume.slice(0, 10)) {
        const mark = kw.keyword === result.bestMatch?.keyword ? '>>' : '  ';
        lines.push(`  ${mark} "${kw.keyword}" — vol: ${kw.volume.toLocaleString()}, KD: ${kw.difficulty ?? 'n/a'}, relevance: ${kw.score.toFixed(1)}`);
      }
    }

    const zeroVol = result.keywords.filter(k => k.volume === 0 && k.score > 3).sort((a, b) => b.score - a.score);
    if (zeroVol.length > 0) {
      lines.push('');
      lines.push('  High-relevance candidates with zero volume:');
      for (const kw of zeroVol.slice(0, 5)) {
        lines.push(`     "${kw.keyword}" — no volume (relevance: ${kw.score.toFixed(1)})`);
      }
    }

    // Show cross-concept discoveries
    const crossHits = result.keywords
      .filter(k => k.source === 'cross-concept' && k.volume > 0)
      .sort((a, b) => b.volume - a.volume);
    if (crossHits.length > 0) {
      lines.push('');
      lines.push('  Cross-concept keywords discovered:');
      for (const kw of crossHits.slice(0, 10)) {
        lines.push(`     "${kw.keyword}" — vol: ${kw.volume.toLocaleString()}, KD: ${kw.difficulty ?? 'n/a'}`);
      }
    }

    // Show top n-grams from content
    if (result.topNgrams && result.topNgrams.length > 0) {
      lines.push('');
      lines.push('  Top repeated phrases from page content:');
      for (const ng of result.topNgrams.slice(0, 8)) {
        const vol = result.ngramVolumes?.[ng.phrase];
        const volStr = vol && vol.volume > 0 ? `vol: ${vol.volume.toLocaleString()}` : 'no volume';
        lines.push(`     "${ng.phrase}" (${ng.count}x) — ${volStr}`);
      }
    }
  }

  return lines.join('\n');
}

// ─── Main Workflow ──────────────────────────────────────────────────────────

async function processUrl(url) {
  console.log(`\nProcessing: ${url}`);

  const slug = extractSlug(url);
  const slugPhrase = slug.replace(/-/g, ' ').trim().toLowerCase();
  const slugWords = slugPhrase.split(' ').filter(w => !FILLER_WORDS.has(w));

  // Detect trailing attribution in slug (e.g., "by yoast experts", "from our team")
  // Words after these prepositions describe who/source, not the core topic
  const trailingPrepPattern = /\b(by|from|featuring|via)\s+.+$/;
  const trailingMatch = slugPhrase.match(trailingPrepPattern);
  const trailingAttrWords = new Set();
  if (trailingMatch) {
    const modWords = trailingMatch[0].split(' ').slice(1); // skip preposition
    for (const w of modWords) trailingAttrWords.add(w.toLowerCase());
  }

  // Exclude structural words, droppable adjectives, years, and trailing attribution
  const slugTopicWords = slugWords.filter(w =>
    !STRUCTURAL_WORDS.has(w) && !DROPPABLE_ADJECTIVES.has(w) &&
    !/^20\d{2}$/.test(w) && !trailingAttrWords.has(w)
  );

  // Step 1: Fetch and analyze page content
  console.log('  Fetching page content...');
  const pageData = await fetchPageContent(url);
  if (pageData) {
    console.log(`  Title: ${pageData.title || '(none)'}`);
    console.log(`  H2s found: ${pageData.h2s?.length || 0}`);
    console.log(`  Body text: ${pageData.bodyText?.length || 0} chars`);
  }

  // Step 2: Extract top n-grams from content
  let topNgrams = [];
  if (pageData?.bodyText) {
    topNgrams = extractTopNgrams(pageData.bodyText, 2, 4, 20);
    if (topNgrams.length > 0) {
      console.log(`  Top n-grams: ${topNgrams.slice(0, 5).map(n => `"${n.phrase}" (${n.count}x)`).join(', ')}`);
    }
  }

  // Step 3: Generate keyword candidates from all sources
  const candidates = generateCandidates(url, pageData);
  console.log(`  Generated ${candidates.length} candidates`);

  // Step 4: Check search volumes
  console.log('  Checking search volumes...');
  const volumes = await checkSearchVolumes(candidates);

  let keywordResults = candidates.map(k => {
    const vol = volumes[k]?.volume || 0;
    const diff = volumes[k]?.difficulty || null;
    const { score } = scoreKeyword(k, slugTopicWords, vol, slugPhrase);
    return { keyword: k, volume: vol, difficulty: diff, score, source: 'initial' };
  });

  // Step 5: Generate variants for high-relevance zero-volume keywords
  const alreadyChecked = new Set(candidates);
  const highRelevanceZero = keywordResults
    .filter(k => k.volume === 0 && k.score > 2)
    .sort((a, b) => b.score - a.score)
    .slice(0, 10);

  const allVariants = new Set();
  for (const kw of highRelevanceZero) {
    const variants = generateVariants(kw.keyword, slugWords);
    for (const v of variants) {
      if (!alreadyChecked.has(v)) {
        allVariants.add(v);
        alreadyChecked.add(v);
      }
    }
  }

  if (allVariants.size > 0) {
    const variantList = [...allVariants];
    console.log(`  Checking ${variantList.length} variants...`);
    const variantVolumes = await checkSearchVolumes(variantList);

    for (const v of variantList) {
      const vol = variantVolumes[v]?.volume || 0;
      const diff = variantVolumes[v]?.difficulty || null;
      const { score } = scoreKeyword(v, slugTopicWords, vol, slugPhrase);
      keywordResults.push({ keyword: v, volume: vol, difficulty: diff, score, source: 'variant' });
    }
  }

  // Step 6: Cross-concept combinations — combine slug terms with content concepts
  const crossConcepts = generateCrossConceptCandidates(pageData, slugPhrase)
    .filter(c => !alreadyChecked.has(c));

  if (crossConcepts.length > 0) {
    console.log(`  Checking ${crossConcepts.length} cross-concept combos...`);
    const crossVolumes = await checkSearchVolumes(crossConcepts);

    for (const c of crossConcepts) {
      alreadyChecked.add(c);
      const vol = crossVolumes[c]?.volume || 0;
      const diff = crossVolumes[c]?.difficulty || null;
      const { score } = scoreKeyword(c, slugTopicWords, vol, slugPhrase);
      keywordResults.push({ keyword: c, volume: vol, difficulty: diff, score, source: 'cross-concept' });
    }

    const crossHits = crossConcepts.filter(c => (crossVolumes[c]?.volume || 0) > 0);
    if (crossHits.length > 0) {
      console.log(`  Found ${crossHits.length} cross-concept keywords with volume`);
    }
  }

  // Step 7: Pick best match
  const withVolume = keywordResults.filter(k => k.volume > 0).sort((a, b) => b.score - a.score);
  const bestMatch = withVolume.length > 0 ? withVolume[0] : null;

  // Also track n-gram volumes for display
  const ngramVolumes = {};
  for (const ng of topNgrams) {
    ngramVolumes[ng.phrase] = volumes[ng.phrase] || { volume: 0 };
  }

  return {
    url,
    title: pageData?.title || null,
    h1: pageData?.h1 || null,
    bestMatch,
    keywords: keywordResults,
    topNgrams,
    ngramVolumes
  };
}

async function main() {
  const args = process.argv.slice(2);
  if (args.length === 0) {
    console.log('Usage: AHREFS_API_KEY=<key> node script.mjs urls.txt');
    console.log('   or: AHREFS_API_KEY=<key> node script.mjs "https://..." "https://..."');
    process.exit(1);
  }

  let urls;
  if (args[0].startsWith('http')) {
    urls = args;
  } else {
    const fs = await import('fs');
    const content = fs.readFileSync(args[0], 'utf-8');
    urls = content.split('\n').map(l => l.trim()).filter(l => l && l.startsWith('http'));
  }

  console.log(`Processing ${urls.length} URLs...\n`);

  const results = [];
  for (const url of urls) {
    const result = await processUrl(url);
    results.push(result);
    await sleep(300);
  }

  console.log('\n' + '='.repeat(80));
  console.log('RESULTS');
  console.log(formatResults(results));

  const fs = await import('fs');
  const outputPath = args[0].startsWith('http')
    ? 'keyword-results.json'
    : args[0].replace(/\.\w+$/, '-results.json');
  fs.writeFileSync(outputPath, JSON.stringify(results, null, 2));
  console.log(`\nResults saved to: ${outputPath}`);
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

main().catch(err => {
  console.error('Fatal error:', err);
  process.exit(1);
});
