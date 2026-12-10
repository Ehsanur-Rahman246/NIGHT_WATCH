function getStoredResponse(session, seq) {
  if (!session || !session.responses) return null;
  return session.responses.get(seq) || null;
}

function storeResponse(session, seq, hash, status, body) {
  session.responses.set(seq, { hash, status, body });
  return session.responses.get(seq);
}

function isSamePayload(storedResponse, hash) {
  return Boolean(storedResponse && storedResponse.hash === hash);
}

function duplicateResult(storedResponse, hash) {
  if (!storedResponse) return null;
  if (storedResponse.hash === hash) {
    return { status: storedResponse.status, body: storedResponse.body };
  }
  return { status: 409, body: { error: 'PAYLOAD_MISMATCH' } };
}

module.exports = {
  getStoredResponse,
  storeResponse,
  isSamePayload,
  duplicateResult,
};
