const buffers = new Map();

export function getBufferMap(sessionId) {
  let buffer = buffers.get(sessionId);
  if (!buffer) {
    buffer = new Map();
    buffers.set(sessionId, buffer);
  }
  return buffer;
}

export function getBuffered(sessionId, seq) {
  const buffer = buffers.get(sessionId);
  return (buffer && buffer.get(seq)) || null;
}

export function hasBuffered(sessionId, seq) {
  return Boolean(getBuffered(sessionId, seq));
}

export function setBuffered(sessionId, seq, entry) {
  getBufferMap(sessionId).set(seq, entry);
  return entry;
}

export function deleteBuffered(sessionId, seq) {
  const buffer = buffers.get(sessionId);
  if (!buffer) return false;
  return buffer.delete(seq);
}

export function bufferedSeqs(sessionId) {
  const buffer = buffers.get(sessionId);
  if (!buffer) return [];
  return Array.from(buffer.keys()).sort((a, b) => a - b);
}

export function bufferedCount(sessionId) {
  const buffer = buffers.get(sessionId);
  return buffer ? buffer.size : 0;
}

export function clearBuffer(sessionId) {
  const buffer = buffers.get(sessionId);
  if (!buffer) return;
  for (const entry of buffer.values()) {
    if (entry && entry.timer) clearTimeout(entry.timer);
  }
  buffers.delete(sessionId);
}

export function resetEventBuffers() {
  for (const sessionId of buffers.keys()) {
    clearBuffer(sessionId);
  }
  buffers.clear();
}
