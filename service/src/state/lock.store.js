const tails = new Map();

async function withLock(key, task) {
  const previous = tails.get(key) || Promise.resolve();

  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });

  const tail = previous.then(() => gate);
  tails.set(key, tail);

  try {
    await previous.catch(() => {});
    return await task();
  } finally {
    release();
    if (tails.get(key) === tail) {
      tails.delete(key);
    }
  }
}

function resetLocks() {
  tails.clear();
}

module.exports = {
  withLock,
  resetLocks,
};
