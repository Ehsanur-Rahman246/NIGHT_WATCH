// service/src/utils/deepGet.js
// Owner: Member 2 (banking pipeline)

/**
 * Safe dotted-path lookup: deepGet(event, 'customer.segment').
 * Returns null when the path is absent or its value is null.
 * "", 0 and false are real values and are returned as they are.
 * Array elements cannot be addressed (Rule Language 1.5).
 */
export const deepGet = (obj, path) => {
  let current = obj;

  for (const key of path.split('.')) {
    if (
      current === null ||
      typeof current !== 'object' ||
      Array.isArray(current) ||
      !Object.hasOwn(current, key)
    ) {
      return null;
    }
    current = current[key];
  }

  return current ?? null;
};