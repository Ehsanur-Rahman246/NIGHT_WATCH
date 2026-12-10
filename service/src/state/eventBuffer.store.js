const buffers = new Map();

function getBufferMap(sessionId) {
  let buffer = buffers.get(sessionId);
  if (!buffer) {
    buffer = new Map();
    buffers.set(sessionId, buffer);
  }
  return buffer;
}

function getBuffered(sessionId, seq) {
  const buffer = buffers.get(sessionId);
  return (buffer && buffer.get(seq)) || null;
}

function hasBuffered(sessionId, seq) {
  return Boolean(getBuffered(sessionId, seq));
}

function setBuffered(sessionId, seq, entry) {
  getBufferMap(sessionId).set(seq, entry);
  return entry;
}

function deleteBuffered(sessionId, seq) {
  const buffer = buffers.get(sessionId);
  if (!buffer) return false;
  return buffer.delete(seq);
}

function bufferedSeqs(sessionId) {
  const buffer = buffers.get(sessionId);
  if (!buffer) return [];
  return Array.from(buffer.keys()).sort((a, b) => a - b);
}

function bufferedCount(sessionId) {
  const buffer = buffers.get(sessionId);
  return buffer ? buffer.size : 0;
}

function clearBuffer(sessionId) {
  const buffer = buffers.get(sessionId);
  if (!buffer) return;
  for (const entry of buffer.values()) {
    if (entry && entry.timer) clearTimeout(entry.timer);
  }
  buffers.delete(sessionId);
}

function resetEventBuffers() {
  for (const sessionId of buffers.keys()) {
    clearBuffer(sessionId);
  }
  buffers.clear();
}

module.exports = {
  getBufferMap,
  getBuffered,
  hasBuffered,
  setBuffered,
  deleteBuffered,
  bufferedSeqs,
  bufferedCount,
  clearBuffer,
  resetEventBuffers,
};
