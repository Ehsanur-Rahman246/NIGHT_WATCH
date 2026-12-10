// service/src/engine/compiler/phraseMatcher.js
// Owner: Member 3 (rule language & compiler)
//
// Matches a single atomic English clause to { fact, op, value }.
// Covers all 12 event types, 36 event.* fields, 8 built-in facts, and 49 f.* features.
// Any unrecognized concept or undefined window maps to fact "unknown" (missing).

import { resolveLiteralPlaceholder } from '../language/normalization.js';
import {
  AGE_BAND_SYNONYMS,
  ENTRY_MODE_SYNONYMS,
  EVENT_TYPE_PLAIN,
  RAIL_VALUES,
  SEGMENT_SYNONYMS,
  VERDICT_SYNONYMS,
  matchPlainEnum,
} from '../language/vocabulary.js';
import { RuleCompilationError } from './compilerErrors.js';

const OUT_COUNT_WINDOWS = new Set([10, 15, 20, 25, 30]);
const OUT_SUM_WINDOWS = new Set([15, 30, 60, 90]);
const FAILED_LOGIN_WINDOWS = new Set([20, 30, 45, 60]);

// ---------- value parsing ----------

export function parseTypedValue(raw, literals, hintFact = null) {
  const s = raw.trim().replace(/\s+(?:taka|minutes?|mins?|days?|times?)$/i, '').trim();

  // Explicit type overrides (Rule Language §1.7): "the number 1", "the string __Q0__"
  const numOverride = /^the\s+number\s+(-?\d+)$/i.exec(s);
  if (numOverride) return Number(numOverride[1]);

  const strOverride = /^the\s+string\s+(__Q\d+__)$/i.exec(s);
  if (strOverride) return resolveLiteralPlaceholder(strOverride[1], literals);

  const boolOverride = /^the\s+boolean\s+(true|false)$/i.exec(s);
  if (boolOverride) return boolOverride[1].toLowerCase() === 'true';

  if (/^__Q\d+__$/.test(s)) {
    return resolveLiteralPlaceholder(s, literals);
  }
  if (/^-?\d+$/.test(s)) {
    return Number(s);
  }
  if (/^true$/i.test(s)) return true;
  if (/^false$/i.test(s)) return false;
  if (/^null$/i.test(s)) return null;

  // Plain enum values (Rule Language §1.7)
  if (!hintFact || hintFact === 'event.rail') {
    const upper = s.toUpperCase();
    if (RAIL_VALUES.includes(upper)) return upper;
  }
  if (!hintFact || hintFact === 'event.customer.segment') {
    const seg = matchPlainEnum(s, SEGMENT_SYNONYMS);
    if (seg) return seg;
  }
  if (!hintFact || hintFact === 'event.customer.age_band') {
    const band = matchPlainEnum(s, AGE_BAND_SYNONYMS);
    if (band) return band;
  }
  if (!hintFact || hintFact === 'event.entry_mode') {
    const mode = matchPlainEnum(s, ENTRY_MODE_SYNONYMS);
    if (mode) return mode;
  }
  if (!hintFact || hintFact === 'event.verdict') {
    const verdict = matchPlainEnum(s, VERDICT_SYNONYMS);
    if (verdict) return verdict;
  }
  if (!hintFact || hintFact === 'event.type') {
    const upper = s.toUpperCase();
    if (['LOGIN', 'DEVICE_CHANGE', 'SIM_SWAP', 'PASSWORD_RESET', 'BENEFICIARY_ADD', 'TRANSFER', 'MFS_CASHOUT', 'CARD_TXN', 'BILL_PAY', 'SALARY_CREDIT', 'REMITTANCE_IN', 'ANALYST_VERDICT'].includes(upper)) {
      return upper;
    }
    const evType = matchPlainEnum(s, EVENT_TYPE_PLAIN);
    if (evType) return evType;
  }

  return s;
}

export function parseValueList(rawList, literals, hintFact = null) {
  const s = rawList.trim();
  if (/^(?:an\s+)?empty\s+list\b/i.test(s) || /\bempty\s+list\s+of\s+values\b/i.test(s)) {
    return [];
  }

  // Split by comma or trailing " or " / " and " outside quotes
  const parts = s
    .split(/\s*,\s*|\s+\bor\b\s+|\s+\band\b\s+/i)
    .map((p) => p.trim())
    .filter((p) => p.length > 0 && !/^(?:or|and)$/i.test(p));

  return parts.map((p) => parseTypedValue(p, literals, hintFact));
}

// ---------- fact identification ----------

function extractMinutesWindow(text) {
  const m =
    /\b(?:in|within|over)\s+(?:the\s+)?(?:last|past)?\s*(\d+)\s+minutes?\b/i.exec(text) ||
    /\b(\d+)\s+minutes?\s+before\s+this\b/i.exec(text);
  return m ? Number(m[1]) : null;
}

function hasCurrentInclusiveCue(text) {
  return /\b(?:including\s+(?:this|the\s+current)\s+(?:one|event|payment|transfer|cash-?out)|current\s+event\s+(?:also\s+)?counts|also\s+counting\s+this\b)/i.test(
    text,
  );
}

/**
 * Identify the exact Keyword Table fact from a descriptive English phrase.
 * Returns a valid keyword or 'unknown' if the concept/window is not in the table.
 */
export function identifyFact(phrase) {
  const p = phrase
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // Direct code keyword if ever present
  if (/^(?:event\.[a-z0-9_.]+|f\.[a-z0-9_]+|account\.balance|txn\.[a-z0-9_]+|counterparty\.[a-z0-9_]+)$/.test(p)) {
    return p;
  }

  // 1) "minutes ago" / "minutes since" features & built-in
  if (/\badded\s+(?:this\s+)?payee\s+as\s+a\s+beneficiary\b|\bbeneficiary\s+add(?:ed)?\b.*\bminutes?\b/i.test(p)) {
    return 'counterparty.mins_since_beneficiary_add';
  }
  if (/\bsim\b.*\bswap|\bsim\s+card\b.*\breplaced\b/.test(p)) {
    return 'f.mins_since_sim_swap';
  }
  if (/\bdevice\s+change\b|\bmoved\b.*\bdevice\b/.test(p) && /\bminutes?\b|\bsince\b|\bago\b/.test(p)) {
    return 'f.mins_since_device_change';
  }
  if (/\bpassword\s+reset\b|\bpassword\s+was\s+reset\b/.test(p)) {
    if (/\bmethod\b/.test(p)) return 'f.last_reset_method';
    return 'f.mins_since_reset';
  }
  if (/\bfailed\s+login\b|\bfailed\s+to\s+log\s+in\b/.test(p) && /\bsince\b|\bago\b|\blatest\b/.test(p) && !/\b(?:in|last|past|before)\s+\d+\s+minutes?\b/.test(p)) {
    return 'f.mins_since_fail';
  }
  if (/\bsucceeded\b.*\blog\s*in\b|\bsuccessful\s+login\b/.test(p) && /\bsince\b|\bago\b|\blatest\b/.test(p)) {
    return 'f.mins_since_login';
  }
  if (/\boutgoing\s+payment\b/.test(p) && /\bsince\b|\bago\b|\blatest\b/.test(p) && !/\b\d+\s+minutes?\b/.test(p)) {
    return 'f.mins_since_out';
  }

  // 2) Latest value features (f.last_*, f.new_device)
  if (/\b(?:latest|last)\b.*\bnew\s+device\b|\bnew\s+device\s+from\b.*\bdevice\s+change\b/.test(p)) {
    return 'f.new_device';
  }
  if (/\b(?:latest|last)\b.*\breset\s+method\b/.test(p)) {
    return 'f.last_reset_method';
  }
  if (/\b(?:latest|last)\b.*\bmemo\b/.test(p)) {
    if (/\bcash-?out\b|\boutgoing\b/.test(p)) return 'f.last_out_memo';
    return 'f.last_memo';
  }

  // 3) Windowed features (exact windows from keywordTable!)
  const w = extractMinutesWindow(p);
  if (w !== null) {
    // Failed logins
    if (/\bfailed\b.*\blog\s*in|\bfailed\s+to\s+log\s+in|\bfailed\s+logins?\b/.test(p)) {
      if (/\bsame\s+device\b|\bthis\s+device\b/.test(p)) {
        return w === 30 ? 'f.dev_fail_30m' : 'unknown';
      }
      if (w === 25) return 'f.failed_25m';
      return FAILED_LOGIN_WINDOWS.has(w) ? `f.failed_logins_${w}m` : 'unknown';
    }

    // Distinct agents on MFS cashouts
    if (/\bdifferent\b.*\bagents?\b|\bdistinct\b.*\bagents?\b|\bnumber\s+of\s+agents?\b/.test(p)) {
      return w === 90 ? 'f.agents_90m' : 'unknown';
    }

    // Distinct devices / people
    if (/\bdifferent\b.*\bcustomers?\b|\bdistinct\b.*\bcustomers?\b|\bpeople\b/.test(p) && /\bdevice\b/.test(p)) {
      return w === 60 ? 'f.dev_people_60m' : 'unknown';
    }
    if (/\bdifferent\b.*\bdevices?\b|\bdistinct\b.*\bdevices?\b/.test(p) && /\bcustomer\b/.test(p)) {
      return w === 60 ? 'f.devices_60m' : 'unknown';
    }

    // Big transfers/cashouts on same device
    if (/\bdevice\b/.test(p) && /\b10000\b|\blarge\b|\bbig\b/.test(p)) {
      return w === 60 ? 'f.dev_big_60m' : 'unknown';
    }

    // Payee senders (mule patterns)
    if (/\b(?:different|distinct)\b.*\b(?:accounts?|senders?|payers?)\b.*\b(?:payee|recipient)\b|\b(?:senders?|payers?)\s+to\s+(?:the\s+)?(?:same\s+)?payee\b/.test(p)) {
      if (w === 15) return 'f.senders_15m';
      if (w === 30) return 'f.cp_senders_30m';
      if (w === 60) return hasCurrentInclusiveCue(p) ? 'f.senders_to_cp_60m' : 'f.payers_60m';
      return 'unknown';
    }

    // Card features
    if (/\bcard\s+payments?\b|\bsame\s+card\b/.test(p)) {
      if (/\blargest\b|\bmax(?:imum)?\b/.test(p)) {
        if (w === 30) return 'f.card_max_30m';
        if (w === 120) return 'f.card_max_120m';
        return 'unknown';
      }
      if (/\bsmall\b|\b100\b|\bat\s+most\s+100\b/.test(p)) {
        return w === 10 ? 'f.small_card_10m' : 'unknown';
      }
      if (w === 5) return 'f.card_cnt_5m';
      if (w === 10) return 'f.card_count_10m';
      if (w === 15) return 'f.card_txn_15m';
      if (w === 30) return 'f.card_30m';
      return 'unknown';
    }

    // Cashout features
    if (/\bmfs\s+cash-?outs?\b|\bcash-?outs?\b/.test(p) && !/\boutgoing\s+payment\b/.test(p)) {
      if (/\blargest\b|\bmax(?:imum)?\b/.test(p)) {
        return w === 45 ? 'f.cash_max_45m' : 'unknown';
      }
      if (/\bsame\s+customer\b/.test(p) && w === 60) return 'f.cash_count_60m';
      if (/\bsame\s+account\b/.test(p) && w === 10) return 'f.cashouts_10m';
      return 'unknown';
    }

    // Bill pay count
    if (/\bbill\s+payments?\b/.test(p) && !/\boutgoing\s+payment\b/.test(p)) {
      return w === 20 ? 'f.bills_20m' : 'unknown';
    }

    // Customer amount across transfers or logins
    if (/\bsum\b|\btotal\b/.test(p) && /\btransfers?\s+or\s+logins?\b/.test(p)) {
      return w === 60 ? 'f.cust_amt_60m' : 'unknown';
    }

    // Transfer max
    if (/\blargest\b|\bmax(?:imum)?\b/.test(p) && /\btransfers?\b/.test(p) && !/\boutgoing\b/.test(p)) {
      return w === 60 ? 'f.tr_max_60m' : 'unknown';
    }

    // Outgoing sum to new payees
    if (/\bsum\b|\btotal\b/.test(p) && /\bnew\s+payee|\bnever\s+paid\b/.test(p)) {
      return w === 90 ? 'f.out_new_sum_90m' : 'unknown';
    }

    // Outgoing sum
    if (/\bsum\b|\btotal(?:\s+amount)?\b/.test(p) && /\boutgoing\s+payments?\b/.test(p)) {
      if (w === 30 && hasCurrentInclusiveCue(p)) return 'f.out_sum_30m_inc';
      return OUT_SUM_WINDOWS.has(w) ? `f.out_sum_${w}m` : 'unknown';
    }

    // Outgoing count
    if (/\b(?:number|count)\s+of\s+outgoing\s+payments?\b|\boutgoing\s+payments?\b/.test(p)) {
      if (w === 60) return 'f.out_cnt_60m';
      return OUT_COUNT_WINDOWS.has(w) ? `f.out_count_${w}m` : 'unknown';
    }

    // Unrecognized windowed feature
    return 'unknown';
  }

  // 4) Built-in facts
  if (/\bavailable\s+balance\b|\bspendable\s+balance\b|\baccount\s+balance\b/.test(p)) {
    return 'account.balance';
  }
  if (/\bdhaka\s+hour\b|\bhour\b.*\bdhaka\b/.test(p)) {
    return 'txn.hour';
  }
  if (/\bhome\s+(?:city|district|geo|location)\b/.test(p) && /\b(?:whether|same\s+as|matches|from\s+the\s+customer)\b/.test(p)) {
    return 'txn.geo_is_home';
  }
  if (/\bpercentage\s+of\b.*\bmonthly\s+outgoing\b|\bpercent\s+of\b.*\baverage\s+monthly\b/.test(p)) {
    return 'txn.amount_pct_of_monthly_avg';
  }
  if (/\bconfirmed\b.*\bfraud(?:ster)?\b/.test(p)) {
    return 'counterparty.confirmed_fraud';
  }
  if (/\b(?:days\s+ago|how\s+many\s+days)\b.*\bfirst\s+paid\b/.test(p)) {
    return 'counterparty.first_seen_days';
  }
  if (/\bwhether\b.*\bpayee\s+is\s+new\b|\bpayee\s+(?:they|this\s+customer)\s+(?:have|has)\s+never\s+paid\s+before\b|\bnew\s+payee\b/.test(p)) {
    return 'counterparty.is_new';
  }

  // 5) Event fields (event.*)
  if (/\bevent\s+type\b|\btype\s+of\s+(?:the\s+)?event\b/.test(p)) return 'event.type';
  if (/\bcustomer(?:'s)?\s+segment\b|\bsegment\b/.test(p)) return 'event.customer.segment';
  if (/\bage\s+band\b|\bcustomer(?:'s)?\s+age\b/.test(p)) return 'event.customer.age_band';
  if (/\baccount\s+age\b|\bdays\s+since\s+the\s+account\s+was\s+opened\b/.test(p)) return 'event.customer.account_age_days';
  if (/\bdays\s+since\b.*\blast\s+active\b|\blast\s+active\s+days\b/.test(p)) return 'event.customer.last_active_days';
  if (/\baverage\s+monthly\s+outgoing\b/.test(p)) return 'event.customer.avg_monthly_out';
  if (/\bhome\s+(?:city|district|geo)\b/.test(p)) return 'event.customer.home_geo';
  if (/\bcustomer(?:'s)?\s+id\b/.test(p)) return 'event.customer.id';
  if (/\bmerchant(?:'s)?\s+category\b|\bwhat\s+the\s+merchant\s+sells\b/.test(p)) return 'event.merchant.category';
  if (/\bmerchant(?:'s)?\s+country\b/.test(p)) return 'event.merchant.country';
  if (/\bmerchant(?:'s)?\s+id\b|\bthe\s+merchant\b/.test(p)) return 'event.merchant.id';
  if (/\bentry\s+mode\b/.test(p)) return 'event.entry_mode';
  if (/\bbiller\s+category\b|\bkind\s+of\s+bill\b/.test(p)) return 'event.biller_category';
  if (/\bpayee(?:'s)?\s+account\b|\bcounterparty\s+account\b/.test(p)) return 'event.counterparty.account_id';
  if (/\bpayee(?:'s)?\s+bank\b/.test(p)) return 'event.counterparty.bank';
  if (/\bpayee(?:'s)?\s+name\b/.test(p)) return 'event.counterparty.name';
  if (/\bfirst[-\s]seen\s+date\b|\bdate\b.*\bfirst\s+paid\b/.test(p)) return 'event.counterparty.first_seen';
  if (/\bbeneficiary(?:'s)?\s+account\b|\bsaved\s+payee(?:'s)?\s+account\b/.test(p)) return 'event.beneficiary.account_id';
  if (/\bbeneficiary(?:'s)?\s+bank\b|\bsaved\s+payee(?:'s)?\s+bank\b/.test(p)) return 'event.beneficiary.bank';
  if (/\bbeneficiary(?:'s)?\s+name\b|\bsaved\s+payee(?:'s)?\s+name\b/.test(p)) return 'event.beneficiary.name';
  if (/\bmfs\s+agent\b|\bagent\s+id\b/.test(p)) return 'event.agent_id';
  if (/\bcard\s+id\b|\bthe\s+card\b/.test(p)) return 'event.card_id';
  if (/\btransfer\s+rail\b|\brail\b/.test(p)) return 'event.rail';
  if (/\bmemo\b/.test(p)) return 'event.memo';
  if (/\bold\s+device\b|\bdevice\s+before\b/.test(p)) return 'event.old_device_id';
  if (/\bnew\s+device\b|\bdevice\s+after\b/.test(p)) return 'event.new_device_id';
  if (/\bdevice\b/.test(p)) return 'event.device_id';
  if (/\b(?:city|district|location|geo)\b/.test(p)) return 'event.geo';
  if (/\bsalary\s+source\b|\bwho\s+paid\s+the\s+salary\b/.test(p)) return 'event.source';
  if (/\bsource\s+country\b|\bremittance\s+came\s+from\b/.test(p)) return 'event.source_country';
  if (/\breset\s+method\b|\bhow\s+the\s+password\s+was\s+reset\b/.test(p)) return 'event.method';
  if (/\breferenced\s+seq\b|\bseq\s+of\s+the\s+earlier\b/.test(p)) return 'event.ref_seq';
  if (/\bverdict\b/.test(p)) return 'event.verdict';
  if (/\bwhether\s+the\s+login\s+worked\b|\blogin\s+succeeded\b/.test(p)) return 'event.success';
  if (/\baccount\s+id\b|\bthe\s+account\b/.test(p)) return 'event.account_id';
  if (/\bamount\b/.test(p)) return 'event.amount';

  return 'unknown';
}

// ---------- atomic clause matching ----------

export function matchLeafPhrase(rawClause, literals, ruleId = null) {
  const clause = rawClause
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[.,;]+$/, '')
    .trim();
  if (!clause) {
    throw new RuleCompilationError('Empty atomic condition clause', { ruleId, stage: 'matcher' });
  }

  // 1) is_missing: "<fact> is missing or null"
  const missingMatch = /^(.+?)\s+is\s+(?:missing\s+or\s+null|null\s+or\s+missing|missing)$/i.exec(clause);
  if (missingMatch) {
    return { fact: identifyFact(missingMatch[1]), op: 'is_missing', value: null };
  }

  // 2) contains_any: "<fact> contains any of these, ignoring case: <list>" or "<fact> contains (the string) <__Q__>"
  const containsMatch =
    /^(.+?)\s+contains\s+any\s+of\s+(?:these|the\s+following)(?:\s*,\s*ignoring\s+case)?\s*:?\s*(.+)$/i.exec(
      clause,
    );
  if (containsMatch) {
    const fact = identifyFact(containsMatch[1]);
    const list = parseValueList(containsMatch[2], literals, fact).map((v) => String(v));
    return { fact, op: 'contains_any', value: list };
  }

  const containsSingleMatch =
    /^(.+?)\s+contains\s+(?:the\s+string\s+)?(__Q\d+__)$/i.exec(clause);
  if (containsSingleMatch) {
    const fact = identifyFact(containsSingleMatch[1]);
    const val = resolveLiteralPlaceholder(containsSingleMatch[2], literals);
    return { fact, op: 'contains_any', value: [String(val)] };
  }

  // 3) in / not_in: "<fact> is (one|none) of [these]: <list>"
  const inMatch =
    /^(.+?)\s+(?:is|are)\s+(one|none)\s+of(?:\s+(?:these|the\s+following))?\s*:?\s*(.+)$/i.exec(
      clause,
    );
  if (inMatch) {
    const fact = identifyFact(inMatch[1]);
    const op = inMatch[2].toLowerCase() === 'one' ? 'in' : 'not_in';
    const value = parseValueList(inMatch[3], literals, fact);
    return { fact, op, value };
  }

  // 4) Time-ago comparisons: "<factPhrase> <N> minutes ago or less/more" or "at least <N> minutes ago"
  const agoBoundMatch =
    /^(.+?)\s+(\d+)\s+minutes?\s+ago\s+or\s+(less|more)\b(.*)$/i.exec(clause) ||
    /^(.+?)\s+(at\s+least|no\s+more\s+than|more\s+than|less\s+than)\s+(\d+)\s+minutes?\s+ago\b(.*)$/i.exec(
      clause,
    );
  if (agoBoundMatch) {
    if (/^\d+$/.test(agoBoundMatch[2])) {
      const fact = identifyFact(agoBoundMatch[1]);
      const op = agoBoundMatch[3].toLowerCase() === 'less' ? 'lte' : 'gte';
      return { fact, op, value: Number(agoBoundMatch[2]) };
    }
    const fact = identifyFact(agoBoundMatch[1]);
    const phraseOp = agoBoundMatch[2].toLowerCase();
    const op =
      phraseOp === 'at least'
        ? 'gte'
        : phraseOp === 'no more than'
          ? 'lte'
          : phraseOp === 'more than'
            ? 'gt'
            : 'lt';
    return { fact, op, value: Number(agoBoundMatch[3]) };
  }

  // 5) "<fact> <opPhrase> <N> <unit> (in/within/over ... W minutes ...)"
  // e.g., "the customer has failed to log in 2 or more times in the 45 minutes before this event"
  // or    "this account already made at least 1 outgoing payment in the 10 minutes before this one"
  const countInWindowMatch =
    /^(.+?)\s+(?:(at\s+least|no\s+more\s+than|more\s+than|less\s+than)\s+(-?\d+)|(-?\d+)\s+or\s+(more|less))(?:\s+(times?|outgoing\s+payments?|card\s+payments?|bill\s+payments?|mfs\s+cash-?outs?|cash-?outs?|payments?|transfers?|failed\s+logins?|logins?|different\s+\w+|distinct\s+\w+|taka))?\s+((?:in|within|over)\s+(?:the\s+)?(?:last\s+|past\s+)?\d+\s+minutes?.*)$/i.exec(
      clause,
    );
  if (countInWindowMatch) {
    const unit = countInWindowMatch[6] || '';
    const subj = `${countInWindowMatch[1]} ${unit} ${countInWindowMatch[7]}`.replace(/\s+/g, ' ').trim();
    const fact = identifyFact(subj);
    let op;
    let num;
    if (countInWindowMatch[2]) {
      const kw = countInWindowMatch[2].toLowerCase();
      op =
        kw === 'at least'
          ? 'gte'
          : kw === 'no more than'
            ? 'lte'
            : kw === 'more than'
              ? 'gt'
              : 'lt';
      num = Number(countInWindowMatch[3]);
    } else {
      op = countInWindowMatch[5].toLowerCase() === 'more' ? 'gte' : 'lte';
      num = Number(countInWindowMatch[4]);
    }
    return { fact, op, value: num };
  }

  // 6) Standard comparison operators (gte, lte, gt, lt, neq, eq)
  const cmpPatterns = [
    {
      re: /^(.+?)\s+(?:is\s+)?not\s+equal\s+to\s+(.+)$/i,
      op: 'neq',
    },
    {
      re: /^(.+?)\s+(?:is\s+)?something\s+other\s+than\s+(.+)$/i,
      op: 'neq',
    },
    {
      re: /^(.+?)\s+(?:is\s+)?(?:equal\s+to|equals)\s+(.+)$/i,
      op: 'eq',
    },
    {
      re: /^(.+?)\s+(?:is\s+|was\s+)?at\s+least\s+(-?\d+)(?:\s*(?:taka|minutes?|days?))?$/i,
      op: 'gte',
    },
    {
      re: /^(.+?)\s+(?:is\s+|was\s+)?(-?\d+)(?:\s*(?:taka|minutes?|days?))?\s+or\s+more$/i,
      op: 'gte',
    },
    {
      re: /^(.+?)\s+(?:is\s+|was\s+)?(?:no\s+more\s+than|at\s+most)\s+(-?\d+)(?:\s*(?:taka|minutes?|days?))?$/i,
      op: 'lte',
    },
    {
      re: /^(.+?)\s+(?:is\s+|was\s+)?(-?\d+)(?:\s*(?:taka|minutes?|days?))?\s+or\s+less$/i,
      op: 'lte',
    },
    {
      re: /^(.+?)\s+(?:is\s+|was\s+)?(?:more\s+than|greater\s+than)\s+(-?\d+)(?:\s*(?:taka|minutes?|days?))?$/i,
      op: 'gt',
    },
    {
      re: /^(.+?)\s+(?:is\s+|was\s+)?(?:less\s+than|fewer\s+than)\s+(-?\d+)(?:\s*(?:taka|minutes?|days?))?$/i,
      op: 'lt',
    },
  ];

  for (const { re, op } of cmpPatterns) {
    const m = re.exec(clause);
    if (m) {
      const fact = identifyFact(m[1]);
      const value = parseTypedValue(m[2], literals, fact);
      return { fact, op, value };
    }
  }

  // 7) Shorthand natural phrases from §1.7 & §2
  if (/^(?:(?:it(?:'s|\s+is)|this\s+is)\s+a\s+transfer\s+to\s+a\s+payee\s+(?:they|the\s+customer|this\s+customer)\s+(?:have|has)\s+never\s+paid\s+before|(?:the\s+)?payee\s+is\s+new)$/i.test(clause)) {
    return { fact: 'counterparty.is_new', op: 'eq', value: true };
  }
  if (/^(?:the\s+)?payee\s+is\s+not\s+new$/i.test(clause)) {
    return { fact: 'counterparty.is_new', op: 'eq', value: false };
  }
  if (/^(?:the\s+)?payee\s+is\s+(?:a\s+)?confirmed\s+fraud(?:ster)?$/i.test(clause)) {
    return { fact: 'counterparty.confirmed_fraud', op: 'eq', value: true };
  }
  if (/\bsent\s+by\s+(npsb|beftn|rtgs|internal)\b/i.test(clause)) {
    const m = /\bsent\s+by\s+(npsb|beftn|rtgs|internal)\b/i.exec(clause);
    return { fact: 'event.rail', op: 'eq', value: m[1].toUpperCase() };
  }
  if (/^(?:the\s+)?customer\s+is\s+(?:an?\s+)?(elderly|student|salaried|business|general|expat\s*family)(?:\s+customer)?$/i.test(clause)) {
    const seg = matchPlainEnum(clause, SEGMENT_SYNONYMS);
    return { fact: 'event.customer.segment', op: 'eq', value: seg };
  }
  if (/^(?:the\s+)?customer\s+is\s+(aged?\s+60\s+or\s+(?:more|older|above)|(?:18-25|26-35|36-45|46-59|60\+))$/i.test(clause)) {
    const band = matchPlainEnum(clause, AGE_BAND_SYNONYMS);
    return { fact: 'event.customer.age_band', op: 'eq', value: band };
  }
  if (/^(?:it(?:'s|\s+is)|this(?:\s+event)?\s+is|the\s+(?:event|transaction)\s+is)\s+(?:an?\s+)?(.+)$/i.test(clause)) {
    const m = /^(?:it(?:'s|\s+is)|this(?:\s+event)?\s+is|the\s+(?:event|transaction)\s+is)\s+(?:an?\s+)?(.+)$/i.exec(clause);
    const evType = matchPlainEnum(m[1], EVENT_TYPE_PLAIN);
    if (evType) {
      return { fact: 'event.type', op: 'eq', value: evType };
    }
    const mode = matchPlainEnum(m[1], ENTRY_MODE_SYNONYMS);
    if (mode) {
      return { fact: 'event.entry_mode', op: 'eq', value: mode };
    }
  }
  if (/^(?:the\s+)?login\s+succeeded$/i.test(clause)) {
    return { fact: 'event.success', op: 'eq', value: true };
  }
  if (/^(?:the\s+)?login\s+failed$/i.test(clause)) {
    return { fact: 'event.success', op: 'eq', value: false };
  }

  // 8) Generic "<fact> is <value>" / "<fact> is not <value>"
  const isNotMatch = /^(.+?)\s+(?:is|was)\s+not\s+(.+)$/i.exec(clause);
  if (isNotMatch) {
    const fact = identifyFact(isNotMatch[1]);
    const value = parseTypedValue(isNotMatch[2], literals, fact);
    return { fact, op: 'neq', value };
  }

  const isMatch = /^(.+?)\s+(?:is|was)\s+(.+)$/i.exec(clause);
  if (isMatch) {
    const fact = identifyFact(isMatch[1]);
    const value = parseTypedValue(isMatch[2], literals, fact);
    return { fact, op: 'eq', value };
  }

  // 9) Unrecognized concept fallback ("unknown") if clause has descriptive text
  return { fact: 'unknown', op: 'eq', value: true };
}
