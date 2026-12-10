#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const fixturePath = path.resolve(__dirname, '../tests/fixtures/events/night0.json');
const expectedPath = path.resolve(__dirname, '../tests/fixtures/expected/night0.expected.json');

function readJsonFile(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, ''));
}

function canonical(value) {
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map(canonical);
  const ordered = {};
  for (const key of Object.keys(value).sort()) ordered[key] = canonical(value[key]);
  return ordered;
}

function canonicalJson(value) {
  return JSON.stringify(canonical(value));
}

function comparableBody(body) {
  if (!body || typeof body !== 'object') return body;
  const copy = { ...body };
  delete copy.explanation;
  return copy;
}

function normalizeBaseUrl(raw) {
  if (!raw) {
    console.error('Usage: npm run replay <PUBLIC_URL>');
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

function buildSendOrder(data) {
  const deliveries = data.deliveries || [];
  const waves = data.waves || [];
  const result = [];
  const handled = new Set();

  for (const delivery of deliveries) {
    if (!delivery.wave || delivery.wave === 'seq') {
      result.push([delivery]);
      continue;
    }

    const key = `${delivery.wave}:${delivery.block || 0}`;
    if (handled.has(key)) continue;
    handled.add(key);

    const group = deliveries.filter(
      (candidate) =>
        candidate.wave === delivery.wave &&
        (candidate.block || 0) === (delivery.block || 0),
    );

    const wave = waves.find((candidate) => candidate.kind === delivery.wave);
    const order = (wave && wave.order) || [];
    group.sort((a, b) => {
      const indexA = order.indexOf(a.event.seq);
      const indexB = order.indexOf(b.event.seq);
      if (indexA === -1 && indexB === -1) return 0;
      if (indexA === -1) return 1;
      if (indexB === -1) return -1;
      return indexA - indexB;
    });

    result.push(group);
  }

  return result;
}

async function sendDelivery(baseUrl, delivery) {
  return requestJson(`${baseUrl}/decide`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(delivery.event),
  });
}

async function sendGroup(baseUrl, group) {
  if (group.length === 1) {
    return [await sendDelivery(baseUrl, group[0])];
  }

  const promises = [];
  for (const delivery of group) {
    promises.push(sendDelivery(baseUrl, delivery));
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  return Promise.all(promises);
}

async function main() {
  const baseUrl = normalizeBaseUrl(process.argv[2]);
  const data = readJsonFile(fixturePath);
  const expected = readJsonFile(expectedPath);

  console.log(`Night Watch Night 0 replay -> ${baseUrl}`);

  const health = await requestJson(`${baseUrl}/health`, {}, 90000);
  if (health.status !== 200 || !health.body || health.body.status !== 'ok') {
    console.error('Health check failed:', health);
    process.exit(1);
  }
  console.log('Health: ok');

  const groups = buildSendOrder(data);
  let failures = 0;
  let checks = 0;

  for (const group of groups) {
    const responses = await sendGroup(baseUrl, group);

    for (let index = 0; index < group.length; index += 1) {
      const delivery = group[index];
      const actual = responses[index];
      const seq = String(delivery.event.seq);
      const expectedEntry = expected.responses[seq];
      checks += 1;

      const statusOk = actual.status === expectedEntry.status;
      const bodyOk =
        canonicalJson(comparableBody(actual.body)) ===
        canonicalJson(comparableBody(expectedEntry.body));

      if (statusOk && bodyOk) {
        console.log(`  seq ${seq} ${delivery.event.type} -> ${actual.status} OK`);
      } else {
        failures += 1;
        console.error(`  seq ${seq} ${delivery.event.type} -> MISMATCH`);
        if (!statusOk) {
          console.error(`    status expected ${expectedEntry.status}, got ${actual.status}`);
        }
        if (!bodyOk) {
          console.error(`    expected: ${JSON.stringify(expectedEntry.body)}`);
          console.error(`    actual:   ${JSON.stringify(actual.body)}`);
        }
      }
    }
  }

  console.log(`\n${checks - failures}/${checks} deliveries matched (explanation ignored)`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error('Replay failed:', error);
  process.exit(1);
});
