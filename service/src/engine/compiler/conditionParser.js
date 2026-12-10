// service/src/engine/compiler/conditionParser.js
// Owner: Member 3 (rule language & compiler)
//
// Recursive-descent parser for Rule Language §1.7 condition phrasing:
//   - empty lists: { all: [] }, { any: [] }
//   - negation: "it is not the case that ..." -> { not: ... }
//   - grouping: "both ... and ...", "either ... or ...", "all of these: ...",
//     "any one of these: ...", spoken lists ("three things come together: ..."),
//     and top-level ", and " conjunctions.

import { matchLeafPhrase } from './phraseMatcher.js';
import { RuleCompilationError } from './compilerErrors.js';

/** Replace parenthetical remarks "(...)" with __P0__, __P1__, ... so inner "or" never splits. */
function maskParens(text) {
  const parens = [];
  let out = '';
  let depth = 0;
  let start = -1;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === '(') {
      if (depth === 0) start = i;
      depth += 1;
    } else if (ch === ')' && depth > 0) {
      depth -= 1;
      if (depth === 0) {
        const idx = parens.length;
        parens.push(text.slice(start, i + 1));
        out += `__P${idx}__`;
      }
    } else if (depth === 0) {
      out += ch;
    }
  }
  return { masked: out, parens };
}

function unmaskParens(text, parens) {
  return text.replace(/__P(\d+)__/g, (_, i) => parens[Number(i)] ?? '');
}

/**
 * Protect list payloads after "is one of:", "is none of:", "contains any of these...:"
 * so their internal commas and "or" are not treated as boolean combinators.
 */
function maskListPayloads(text) {
  const lists = [];
  const masked = text.replace(
    /(\b(?:is|are)\s+(?:one|none)\s+of(?:\s+(?:these|the\s+following))?\s*:?\s*|\bcontains\s+any\s+of\s+(?:these|the\s+following)(?:\s*,\s*ignoring\s+case)?\s*:?\s*)((?:__Q\d+__|[^.;])+(?:\s*,\s*(?:__Q\d+__|[^.;])+)*(?:\s+(?:or|and)\s+(?:__Q\d+__|[^.;])+)?)/gi,
    (full, prefix, payload) => {
      // Stop payload if ", and <next clause>" starts another clause after a quoted/enum list
      const splitNext = /\s*,\s*(?:and|or)\s+(?=(?:the|this|it|both|either|all|any|on\s+top)\b)/i.exec(
        payload,
      );
      let listPart = payload;
      let trailing = '';
      if (splitNext) {
        listPart = payload.slice(0, splitNext.index);
        trailing = payload.slice(splitNext.index);
      }
      const idx = lists.length;
      lists.push(listPart);
      return `${prefix}__L${idx}__${trailing}`;
    },
  );
  return { masked, lists };
}

function unmaskLists(text, lists) {
  return text.replace(/__L(\d+)__/g, (_, i) => lists[Number(i)] ?? '');
}

function stripFillers(expr) {
  let s = expr.trim().replace(/^[,;]+|[,;.]+$/g, '').trim();
  const fillers = [
    /^on\s+top\s+of\s+(?:both\s+of\s+)?(?:those|that)[,\s]*/i,
    /^in\s+addition[,\s]*/i,
    /^at\s+the\s+same\s+time[,\s]*/i,
    /^the\s+following\s+(?:holds|is\s+true)\s*:\s*/i,
  ];
  let changed = true;
  while (changed) {
    changed = false;
    for (const re of fillers) {
      const m = re.exec(s);
      if (m) {
        s = s.slice(m[0].length).trim();
        changed = true;
      }
    }
  }
  return s;
}

/**
 * Split `expr` on a top-level delimiter (outside both/either pairs and nested colon-lists).
 */
function splitTopLevel(expr, kind) {
  const parts = [];
  let depth = 0;
  let lastIdx = 0;
  let i = 0;

  while (i < expr.length) {
    const rest = expr.slice(i);

    if (/^(?:both|either)\b/i.test(rest) && (i === 0 || /\s/.test(expr[i - 1]))) {
      depth += 1;
      i += rest.match(/^(?:both|either)/i)[0].length;
      continue;
    }

    if (depth > 0) {
      const pairSep = /^\s+(?:and|or)\s+/i.exec(rest);
      if (pairSep) {
        depth -= 1;
        i += pairSep[0].length;
        continue;
      }
    }

    if (depth === 0) {
      if (kind === 'comma_and') {
        const m =
          /^(?:\s*;\s*(?:and\s+)?|\s*,\s+and\s+(?:on\s+top\s+of\s+(?:both\s+of\s+)?(?:those|that)\s+)?) /i.exec(
            rest,
          ) || /^(?:\s*;\s*(?:and\s+)?|\s*,\s*and\s+)/i.exec(rest);
        if (m) {
          parts.push(expr.slice(lastIdx, i));
          i += m[0].length;
          lastIdx = i;
          continue;
        }
      } else if (kind === 'plain_and') {
        const m = /^(?:\s*,\s*and\s+|\s+and\s+)/i.exec(rest);
        if (m) {
          parts.push(expr.slice(lastIdx, i));
          i += m[0].length;
          lastIdx = i;
          continue;
        }
      } else if (kind === 'list_and') {
        const m = /^(?:\s*,\s*and\s+|\s*,\s*|\s+and\s+)/i.exec(rest);
        if (m) {
          parts.push(expr.slice(lastIdx, i));
          i += m[0].length;
          lastIdx = i;
          continue;
        }
      } else if (kind === 'list_or') {
        const m = /^(?:\s*,\s*or\s+|\s*,\s*|\s+or\s+)/i.exec(rest);
        if (m) {
          parts.push(expr.slice(lastIdx, i));
          i += m[0].length;
          lastIdx = i;
          continue;
        }
      }
    }

    i += 1;
  }

  parts.push(expr.slice(lastIdx));
  return parts.map((p) => p.trim()).filter(Boolean);
}

/** Split `both A and B` or `either A or B` at matching depth 0. */
function splitBinaryPaired(expr, openWord, sepWord) {
  const openRe = new RegExp(`^${openWord}\\s+`, 'i');
  const mOpen = openRe.exec(expr);
  if (!mOpen) return null;

  const inner = expr.slice(mOpen[0].length);
  let depth = 0;
  let i = 0;

  while (i < inner.length) {
    const rest = inner.slice(i);
    const isWordBoundary = i === 0 || /\s/.test(inner[i - 1]);

    if (isWordBoundary && /^(?:both|either)\b/i.test(rest)) {
      depth += 1;
      i += rest.match(/^(?:both|either)/i)[0].length;
      continue;
    }

    if (depth > 0) {
      const innerSep = /^\s+(?:and|or)\s+/i.exec(rest);
      if (innerSep) {
        depth -= 1;
        i += innerSep[0].length;
        continue;
      }
    }

    if (depth === 0) {
      const sepRe = new RegExp(`^\\s*,?\\s*${sepWord}\\s+`, 'i');
      const sepMatch = sepRe.exec(rest);
      if (sepMatch) {
        return [
          inner.slice(0, i).trim(),
          inner.slice(i + sepMatch[0].length).trim(),
        ];
      }
    }

    i += 1;
  }

  return null;
}

function parseNode(rawExpr, ctx) {
  const expr = stripFillers(rawExpr);
  if (!expr) {
    throw new RuleCompilationError('Empty condition expression', {
      ruleId: ctx.ruleId,
      stage: 'condition',
    });
  }

  // Empty lists (Rule Language §1.7)
  if (/^(?:all\s+of\s+)?an?\s+empty\s+list\s+of\s+conditions\b/i.test(expr) ||
      /\bempty\s+list\s+of\s+conditions\b.*\balways\s+true\b/i.test(expr)) {
    return { all: [] };
  }
  if (/^(?:any|one)\s+of\s+an?\s+empty\s+list\s+of\s+conditions\b/i.test(expr) ||
      /\bempty\s+list\s+of\s+conditions\b.*\balways\s+false\b/i.test(expr)) {
    return { any: [] };
  }

  // Colon-introduced spoken lists
  const allListMatch =
    /^(?:all\s+of\s+(?:these|the\s+following)|(?:two|three|four|five|six|seven|eight|nine|ten|\d+)\s+things(?:\s+come\s+together|\s+are\s+true|\s+hold)?)\s*:\s*(.+)$/i.exec(
      expr,
    );
  if (allListMatch) {
    const items = splitTopLevel(allListMatch[1], 'list_and');
    return { all: items.map((item) => parseNode(item, ctx)) };
  }

  const anyListMatch =
    /^(?:any\s+(?:one\s+)?of\s+(?:these|the\s+following)|at\s+least\s+one\s+of\s+(?:these|the\s+following))\s*:\s*(.+)$/i.exec(
      expr,
    );
  if (anyListMatch) {
    const items = splitTopLevel(anyListMatch[1], 'list_or');
    return { any: items.map((item) => parseNode(item, ctx)) };
  }

  // Top-level ", and " conjunctions (checked before unary `not` unless `not` covers a paired/colon group)
  const topAndParts = splitTopLevel(expr, 'comma_and');
  if (topAndParts.length > 1) {
    return { all: topAndParts.map((part) => parseNode(part, ctx)) };
  }

  // Unary negation: "it is not the case that ..."
  const notMatch = /^it\s+is\s+not\s+the\s+case\s+that\s+(.+)$/i.exec(expr);
  if (notMatch) {
    return { not: parseNode(notMatch[1], ctx) };
  }

  // "both A and B"
  const bothPair = splitBinaryPaired(expr, 'both', 'and');
  if (bothPair) {
    return { all: bothPair.map((side) => parseNode(side, ctx)) };
  }

  // "either A or B"
  const eitherPair = splitBinaryPaired(expr, 'either', 'or');
  if (eitherPair) {
    return { any: eitherPair.map((side) => parseNode(side, ctx)) };
  }

  // Plain "A and B" (at depth 0 when not part of a range/list/phrase like "X or less")
  const plainAnd = splitTopLevel(expr, 'plain_and');
  if (plainAnd.length > 1) {
    return { all: plainAnd.map((part) => parseNode(part, ctx)) };
  }

  // Atomic leaf
  const restored = unmaskLists(unmaskParens(expr, ctx.parens), ctx.lists);
  return matchLeafPhrase(restored, ctx.literals, ctx.ruleId);
}

/** Parse a normalized masked `conditionText` into a condition AST. */
export function parseCondition(conditionText, literals, ruleId = null) {
  const parenRes = maskParens(conditionText);
  const listRes = maskListPayloads(parenRes.masked);
  return parseNode(listRes.masked, {
    parens: parenRes.parens,
    lists: listRes.lists,
    literals,
    ruleId,
  });
}
