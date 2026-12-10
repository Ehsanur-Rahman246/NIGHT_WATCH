# Night Watch

Night Watch is the real-time fraud rule engine for Byte City Bank. The service accepts one
JSON event per request on `POST /decide`, puts each event into its session's `seq` order,
runs the live spoken-English ruleset through the compiler/evaluator, applies the banking
pipeline, and returns the exact decision synchronously.

## Service layout

```text
NIGHT_WATCH/
├── README.md
├── .gitignore
└── service/
    ├── package.json
    ├── .env.example
    ├── nodemon.json
    ├── vitest.config.js
    ├── src/
    │   ├── app.js, server.js
    │   ├── config/        env, database, redis, rate limiter
    │   ├── routes/        health + decide
    │   ├── controllers/   decide controller
    │   ├── middleware/    error handler, request logger, rate limit
    │   ├── validators/    15 event types + SESSION_START config
    │   ├── models/        Session, Event, Account, Hold, Ruleset
    │   ├── repositories/  non-blocking MongoDB writes
    │   ├── services/      event, session, sequencing, idempotency (+ banking/compiler)
    │   ├── state/         session state, out-of-order buffer, per-session lock
    │   ├── constants/     event types, error codes (+ decisions/reason codes)
    │   ├── engine/        rule compiler, evaluator, facts/features
    │   └── utils/         stable hash, response factory (+ compare/date time/deep get)
    ├── tests/
    │   ├── unit/          validator + engine unit tests
    │   ├── integration/   health, decide, sequencing, idempotency, isolation
    │   └── fixtures/      Night 0 events and expected responses
    └── scripts/           check-env, replay-night0, stress (+ compile-check)
```

Member 1 owns the API, sequencing, validation, idempotency, persistence and delivery files.
Member 2 owns the banking pipeline/ledger/facts/features. Member 3 owns the rule language
compiler/evaluator. The frozen cross-module contracts are:

- Member 1 calls `processEventInSequence(session, ev, compiled)` from Member 2.
- Member 1 calls `compileAndPrepareRuleset(rawRuleset)` from Member 3.
- Member 2 calls `evaluateRules`, `applyCompiledRuleset` and `build*Response` helpers.
- Member 3 calls the fact resolvers exported by Member 2.

## HTTP contract

| Method | Path | Response |
| :--- | :--- | :--- |
| `GET` | `/health` | `200 {"status":"ok"}` (never rate limited) |
| `POST` | `/decide` | Raw JSON event in, one JSON decision/ACK/error out |

Every request is answered within the 8 second budget. Parsing, validation and duplicate
errors return JSON only:

```json
{ "error": "MALFORMED_JSON" }
```

The supported error codes are `MALFORMED_JSON`, `MISSING_FIELD`, `INVALID_FIELD`,
`UNKNOWN_TYPE`, `UNKNOWN_SESSION`, `UNKNOWN_ACCOUNT`, `PAYLOAD_MISMATCH`, `STALE_SEQ` and
`COMPILATION_FAILED`.

## Sequencing and idempotency

- Only `seq` orders events; `received_at` is never used for ordering.
- Each session has an independent lock, state, response store and out-of-order buffer.
- `SESSION_START` and `RULES_UPDATE` start compiling as soon as they pass validation, before
  waiting for their `seq` turn.
- A gap waits `config.gap_timeout_ms` (1500 ms in grading). On timeout the buffered events are
  drained in `seq` order and the skipped slots become `409 STALE_SEQ` if they arrive late.
- Canonical SHA-256 hashes power idempotency. A duplicate `(session_id, seq)` with the same
  payload always receives the exact original response; a different payload receives
  `409 PAYLOAD_MISMATCH`.
- Responses are stored in memory as the source of truth. MongoDB writes are best effort and
  never block the HTTP response.

## Setup

```bash
cd service
npm install
cp .env.example .env      # fill MONGODB_URI / Upstash values if you want persistence
npm start                 # production (never nodemon)
```

The service boots and serves `/health` even when MongoDB or Redis is unavailable. Rate
limiting is disabled by default so grading bursts are never rejected.

## Commands

```bash
cd service
npm run check:env
npm run test:m1           # Member 1 API/sequencing/validation suite
npm run replay <PUBLIC_URL>
npm run stress <PUBLIC_URL>
```

`npm test` runs every suite. Until the Member 2 and Member 3 test files are implemented,
use `npm run test:m1` to run the API, sequencing, idempotency and validation suites.

`npm run replay` sends the downloaded Night 0 practice night (including its out-of-order
wave) and reports every status/body mismatch. `npm run stress` sends a 30-request burst and
counts `429`/`5xx` responses.

## Deployment

Deploy the `service/` folder as the root directory. Build command `npm install`, start
command `npm start`, and expose the HTTPS URL. Keep `COMPILER_MODE` other than `fixture`,
leave `RATE_LIMIT_ENABLED=false` during evaluation, and verify `/health` returns
`{"status":"ok"}` before the first night.
