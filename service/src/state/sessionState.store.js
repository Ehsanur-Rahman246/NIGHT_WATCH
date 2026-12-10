const sessions = new Map();

function getSession(sessionId) {
  return sessions.get(sessionId) || null;
}

function hasSession(sessionId) {
  return sessions.has(sessionId);
}

function setSession(session) {
  sessions.set(session.session_id, session);
  return session;
}

function deleteSession(sessionId) {
  return sessions.delete(sessionId);
}

function allSessions() {
  return Array.from(sessions.values());
}

function resetSessionState() {
  sessions.clear();
}

module.exports = {
  getSession,
  hasSession,
  setSession,
  deleteSession,
  allSessions,
  resetSessionState,
};
