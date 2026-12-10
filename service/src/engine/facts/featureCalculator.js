// src/engine/facts/featureCalculator.js
import { FEATURE_REGISTRY } from './featureRegistry.js';

const MIN_MS = 60000;

// ---------- small local helpers ----------
function get(obj, path) {
  if (obj === null || obj === undefined || !path) return undefined;
  let cur = obj;
  for (const part of path.split('.')) {
    if (cur === null || cur === undefined || typeof cur !== 'object') return undefined;
    cur = cur[part];
  }
  return cur;
}

const isPresent = (v) => v !== undefined && v !== null;
const toMs = (ev) => Date.parse(ev.ts);

// Values of different types are different: 1 and "1" are not the same.
const distinctKey = (v) => `${typeof v}:${String(v)}`;

// Does an event qualify for this feature, ignoring the time window?
// Checks: event type, same key value as the current event, optional filter.
function qualifies(ev, def, keyValue) {
  if (!def.types.includes(ev.type)) return false;
  const k = get(ev, def.key);
  if (!isPresent(k) || k !== keyValue) return false; // no key => never counts
  return def.filter ? def.filter(ev) === true : true;
}

// Latest qualifying earlier event (history is in seq order, ts rises with seq).
function latestQualifying(def, history, keyValue) {
  for (let i = history.length - 1; i >= 0; i--) {
    if (qualifies(history[i], def, keyValue)) return history[i];
  }
  return null;
}

// ---------- main calculator ----------
export function computeFeature(def, event, history) {
  if (!def) return undefined;

  // Current event has no value at the feature's key => feature is missing.
  const keyValue = get(event, def.key);
  if (!isPresent(keyValue)) return null;

  const hist = Array.isArray(history) ? history : [];

  // last: field of the latest earlier qualifying event (no fallback to older ones)
  if (def.kind === 'last') {
    const h = latestQualifying(def, hist, keyValue);
    if (!h) return null;
    const v = get(h, def.field);
    return isPresent(v) ? v : null;
  }

  // since: whole minutes (rounded down) from the latest earlier qualifying event
  if (def.kind === 'since') {
    const h = latestQualifying(def, hist, keyValue);
    if (!h) return null;
    return Math.floor((toMs(event) - toMs(h)) / MIN_MS);
  }

  // windowed kinds: count | sum | distinct | max, window is [t - W, t] inclusive
  const t = toMs(event);
  const lo = def.window === null || def.window === undefined ? -Infinity : t - def.window * MIN_MS;

  const pool = [];
  for (const h of hist) {
    if (!qualifies(h, def, keyValue)) continue;
    const ms = toMs(h);
    if (ms >= lo && ms <= t) pool.push(h);
  }
  if (def.includeCurrent && qualifies(event, def, keyValue)) pool.push(event);

  switch (def.kind) {
    case 'count':
      return pool.length;

    case 'sum': {
      let total = 0;
      for (const e of pool) {
        const v = get(e, def.field);
        if (typeof v === 'number') total += v; // events without amount are skipped
      }
      return total;
    }

    case 'distinct': {
      const seen = new Set();
      for (const e of pool) {
        const v = get(e, def.field);
        if (isPresent(v)) seen.add(distinctKey(v));
      }
      return seen.size;
    }

    case 'max': {
      let best = null;
      for (const e of pool) {
        const v = get(e, def.field);
        if (typeof v === 'number' && (best === null || v > best)) best = v;
      }
      return best; // null when nothing counts
    }

    default:
      return null;
  }
}

// resolveFeature(keyword, event, history)
//   -> value | null (valid feature, missing value) | undefined (not a feature)
export function resolveFeature(keyword, event, history) {
  const def = FEATURE_REGISTRY.get(keyword);
  if (!def) return undefined;
  return computeFeature(def, event, history);
}