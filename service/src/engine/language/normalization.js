// service/src/engine/language/normalization.js
// Owner: Member 3 (rule language & compiler)
//
// Protects double-quoted literals (English, Banglish, Bangla, numbers inside quotes)
// BEFORE any whitespace or punctuation normalization touches the surrounding English.

const QUOTE_TOKEN_RE = /__Q(\d+)__/g;

/**
 * Replace every "..." double-quoted literal with __Q0__, __Q1__, ...
 * Keeps exact inner characters (case, spacing, Bangla) untouched in `literals`.
 * Returns { masked, literals } or { error } on an unclosed quote.
 */
export function maskQuotedLiterals(text) {
  if (typeof text !== 'string') {
    return { error: 'Rule text must be a string' };
  }

  const literals = [];
  let out = '';
  let i = 0;

  while (i < text.length) {
    const ch = text[i];
    if (ch !== '"') {
      out += ch;
      i += 1;
      continue;
    }

    // Consume double-quoted literal; support backslash-escaped quotes/backslashes.
    let raw = '';
    let closed = false;
    i += 1;
    while (i < text.length) {
      const c = text[i];
      if (c === '\\' && i + 1 < text.length) {
        const next = text[i + 1];
        if (next === '"' || next === '\\') {
          raw += next;
          i += 2;
          continue;
        }
      }
      if (c === '"') {
        closed = true;
        i += 1;
        break;
      }
      raw += c;
      i += 1;
    }

    if (!closed) {
      return { error: 'Unclosed double-quoted literal in rule text' };
    }

    const idx = literals.length;
    literals.push(raw);
    out += `__Q${idx}__`;
  }

  return { masked: out, literals };
}

/**
 * Normalize unquoted English prose (apostrophes, dashes, whitespace) while
 * leaving __Q<n>__ placeholders completely intact.
 */
export function normalizeProse(maskedText) {
  return maskedText
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Lowercase only unquoted prose; placeholders stay exact __Q<n>__. */
export function lowercaseProse(maskedText) {
  return maskedText.replace(/__Q(\d+)__|[^_]+|_/g, (seg) =>
    seg.startsWith('__Q') ? seg : seg.toLowerCase(),
  );
}

/** Resolve a single __Q<n>__ placeholder back to its exact string literal. */
export function resolveLiteralPlaceholder(token, literals) {
  const m = /^__Q(\d+)__$/.exec(token.trim());
  if (!m) return null;
  const idx = Number(m[1]);
  return idx >= 0 && idx < literals.length ? literals[idx] : null;
}

/** Check whether a string contains any masked quote placeholder. */
export function hasQuotePlaceholder(text) {
  QUOTE_TOKEN_RE.lastIndex = 0;
  return QUOTE_TOKEN_RE.test(text);
}

/** Full normalization entry point for the compiler. */
export function normalizeRuleText(text) {
  const res = maskQuotedLiterals(text);
  if (res.error) return res;
  const normalized = normalizeProse(res.masked);
  return {
    masked: normalized,
    lower: lowercaseProse(normalized),
    literals: res.literals,
  };
}
