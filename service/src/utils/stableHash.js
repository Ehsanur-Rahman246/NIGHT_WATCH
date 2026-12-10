const crypto = require('crypto');

function canonicalize(value) {
  if (value === null || typeof value !== 'object') {
    return value;
  }

  if (Array.isArray(value)) {
    return value.map((entry) => canonicalize(entry));
  }

  const ordered = {};
  for (const key of Object.keys(value).sort()) {
    ordered[key] = canonicalize(value[key]);
  }
  return ordered;
}

function canonicalStringify(value) {
  return JSON.stringify(canonicalize(value));
}

function stableHash(value) {
  return crypto.createHash('sha256').update(canonicalStringify(value)).digest('hex');
}

module.exports = {
  canonicalize,
  canonicalStringify,
  stableHash,
};
