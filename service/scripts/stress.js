#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const fixturePath = path.resolve(__dirname, '../tests/fixtures/events/night0.json');

function readJsonFile(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, ''));
}

function normalizeBaseUrl(raw) {
  if (!raw) {
    console.error('Usage: npm run stress <PUBLIC_URL>');
    process.exit(2);
  }
  return raw.replace(/\/+$/, '');
}

async function requestJson(url, options = {}, timeoutMs = 12000) {
  const response = await fetch(url, {
    ...options,
    signal: AbortSignal.timeout(timeoutMs),
  });
  const text = await response.text();
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    body = { __nonJson: text.slice(0, 200) };
  }
  return { status: response.status, body };
}

function postEvent(baseUrl, event) {
  return requestJson(`${baseUrl}/decide`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(event),
  });
}

async function main() {
  const baseUrl = normalizeBaseUrl(process.argv[2]);
  const data = readJsonFile(fixturePath);
  const deliveries = data.deliveries || [];
  const start = deliveries.find((delivery) => delivery.event.type === 'SESSION_START');
  const template = deliveries.find((delivery) => delivery.event.type === 'LOGIN');

  if (!start || !template) {
    console.error('Fixture is missing SESSION_START or LOGIN');
    process.exit(1);
  }

  const sessionId = `S-STRESS-${Date.now()}`;
  const startEvent = JSON.parse(JSON.stringify(start.event));
  startEvent.session_id = sessionId;
  startEvent.config.gap_timeout_ms = 1500;

  console.log(`Night Watch stress test -> ${baseUrl} (session ${sessionId})`);

  const health = await requestJson(`${baseUrl}/health`, {}, 90000);
  if (health.status !== 200) {
    console.error('Health check failed:', health);
    process.exit(1);
  }

  const startResponse = await postEvent(baseUrl, startEvent);
  if (startResponse.status !== 200) {
    console.error('SESSION_START failed:', startResponse);
    process.exit(1);
  }

  const burstSize = 30;
  const events = [];
  for (let offset = 2; offset < 2 + burstSize; offset += 1) {
    const event = JSON.parse(JSON.stringify(template.event));
    event.session_id = sessionId;
    event.seq = offset;
    events.push(event);
  }

  const startedAt = Date.now();
  const results = await Promise.all(events.map((event) => postEvent(baseUrl, event)));
  const elapsed = Date.now() - startedAt;

  const statusCounts = {};
  let serverErrors = 0;

  for (const result of results) {
    statusCounts[result.status] = (statusCounts[result.status] || 0) + 1;
    if (result.status >= 500) serverErrors += 1;
  }

  console.log(`Burst size: ${burstSize}`);
  console.log(`Elapsed: ${elapsed}ms`);
  console.log(`Status counts: ${JSON.stringify(statusCounts)}`);
  console.log(`429 responses: ${statusCounts[429] || 0}`);
  console.log(`5xx responses: ${serverErrors}`);

  process.exit(serverErrors > 0 || statusCounts[429] ? 1 : 0);
}

main().catch((error) => {
  console.error('Stress test failed:', error);
  process.exit(1);
});
