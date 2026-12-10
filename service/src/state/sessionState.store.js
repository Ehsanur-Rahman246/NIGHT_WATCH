const sessions = new Map();

export function getSession(sessionId) {
  return sessions.get(sessionId) || null;
}

export function hasSession(sessionId) {
  return sessions.has(sessionId);
}

export function setSession(session) {
  sessions.set(session.session_id, session);
  return session;
}

export function deleteSession(sessionId) {
  return sessions.delete(sessionId);
}

export function allSessions() {
  return Array.from(sessions.values());
}

export function resetSessionState() {
  sessions.clear();
}
