// src/services/decision.service.js
// Owner: Member 2 (banking pipeline)
//
// processEventInSequence(session, ev, compiled) -> [status, body]
//
// Called by Member 1 only for a valid, new event, when its seq's turn has come.
// `compiled` is the result of compileAndPrepareRuleset() and is used only for
// SESSION_START and RULES_UPDATE.
//
// Money-out pipeline (Problem Statement §10.2):
//   2 frozen -> 3 funds -> 4 rules -> 5 hold capacity -> 6 freeze -> 7 apply money
// Money-in skips everything (step 1). Every processed event is appended to
// history AFTER processing, so "earlier" never includes the current event.

import { getAccount, getLedger } from '../state/ledger.store.js';
import { appendHistory } from '../state/history.store.js';
import { evaluateRules } from '../engine/evaluator/ruleEvaluator.js';
import { applyCompiledRuleset } from './ruleset.service.js';
import { applyMoneyIn, applyMoneyOut, getAvailableBalance } from './ledger.service.js';
import { consumeHoldCapacity, isHoldCapacityExceeded } from './hold.service.js';
import { applyFreeze, isFrozen } from './freeze.service.js';
import { applyAnalystVerdict } from './analyst.service.js';

const MONEY_IN = new Set(['SALARY_CREDIT', 'REMITTANCE_IN']);
const MONEY_OUT = new Set(['TRANSFER', 'MFS_CASHOUT', 'CARD_TXN', 'BILL_PAY']);

// ---------- response helpers ----------

const ackBody = () => ({
  decision: 'ACK',
  reason_codes: ['NONE'],
  matched_rules: [],
  actions: [],
});

function moneyBody({ decision, reasonCodes, matchedRules, actions, balanceAfter, facts, explanation }) {
  const body = {
    decision,
    reason_codes: reasonCodes.length > 0 ? reasonCodes : ['NONE'],
    matched_rules: matchedRules,
    actions,
    balance_after: balanceAfter,
    explanation,
  };
  if (facts) body.facts = facts; // only when the event reached the rule engine
  return body;
}

function explainRules(decision, reasonCodes, matchedRules, facts) {
  const by = matchedRules.length > 0 ? matchedRules.join(', ') : 'the default';
  const reasons = reasonCodes.length > 0 ? reasonCodes.join(', ') : 'NONE';
  const factText = Object.entries(facts ?? {})
    .map(([name, value]) => `${name}=${value}`)
    .join(', ');
  return `${decision} by ${by} (${reasons})${factText ? `; facts: ${factText}` : ''}.`;
}

/** Every processed event goes to history, then the response is returned. */
function done(session, ev, status, body) {
  appendHistory(session, ev);
  return [status, body];
}

// ---------- SESSION_START / RULES_UPDATE ----------

function processRulesEvent(session, ev, compiled) {
  if (ev.type === 'SESSION_START') {
    // The night exists even if its rules fail to compile (Rule Language §1.8).
    session.config ??= ev.config;
    getLedger(session); // create the ledger from config.accounts
  }

  // Member 3 installs the ruleset (or keeps the previous / empty one on failure).
  const ok = applyCompiledRuleset(session, ev, compiled);
  if (!ok) return done(session, ev, 422, { error: 'COMPILATION_FAILED' });
  return done(session, ev, 200, ackBody());
}

// ---------- step 1: money in ----------

function processMoneyIn(session, ev) {
  if (!getAccount(session, ev.account_id)) return [400, { error: 'UNKNOWN_ACCOUNT' }];

  const balanceAfter = applyMoneyIn(session, ev); // credits even a frozen account
  return done(
    session,
    ev,
    200,
    moneyBody({
      decision: 'APPROVE',
      reasonCodes: ['NONE'],
      matchedRules: [],
      actions: [],
      balanceAfter,
      explanation: `APPROVE: ${ev.type} of ${ev.amount} credited to ${ev.account_id}; no rules apply to money coming in.`,
    }),
  );
}

// ---------- steps 2-7: money out ----------

function processMoneyOut(session, ev) {
  if (!getAccount(session, ev.account_id)) return [400, { error: 'UNKNOWN_ACCOUNT' }];

  // Step 2: frozen account. No rules, no facts.
  if (isFrozen(session, ev.account_id)) {
    return done(
      session,
      ev,
      200,
      moneyBody({
        decision: 'DECLINE',
        reasonCodes: ['ACCOUNT_FROZEN'],
        matchedRules: [],
        actions: [],
        balanceAfter: getAvailableBalance(session, ev.account_id),
        explanation: `DECLINE: account ${ev.account_id} is frozen.`,
      }),
    );
  }

  // Step 3: funds. No rules, no facts.
  const available = getAvailableBalance(session, ev.account_id);
  if (available < ev.amount) {
    return done(
      session,
      ev,
      200,
      moneyBody({
        decision: 'DECLINE',
        reasonCodes: ['INSUFFICIENT_FUNDS'],
        matchedRules: [],
        actions: [],
        balanceAfter: available,
        explanation: `DECLINE: available balance ${available} is lower than the amount ${ev.amount}.`,
      }),
    );
  }

  // Step 4: rule engine (facts are read now: before the money effect, before history append).
  const result = evaluateRules(ev, session.ruleset, session);
  let decision = result.decision;
  let reasonCodes = [...(result.reasonCodes ?? [])];
  const matchedRules = [...(result.matchedRules ?? [])];

  // Step 5: hold capacity. matched_rules does not change.
  if (decision === 'HOLD' && isHoldCapacityExceeded(session, ev)) {
    decision = 'APPROVE';
    reasonCodes = ['HOLD_CAPACITY_EXCEEDED'];
  }
  if (decision === 'HOLD') consumeHoldCapacity(session, ev); // only final HOLDs use capacity

  // Step 6: freeze (final DECLINE + a matched DECLINE rule with freeze: true).
  const actions = applyFreeze(session, ev, decision, result.freeze);

  // Step 7: money effect and balance_after.
  const balanceAfter = applyMoneyOut(session, ev, decision);

  return done(
    session,
    ev,
    200,
    moneyBody({
      decision,
      reasonCodes,
      matchedRules,
      actions,
      balanceAfter,
      facts: result.facts ?? {},
      explanation: explainRules(decision, reasonCodes, matchedRules, result.facts),
    }),
  );
}

// ---------- entry point ----------

export function processEventInSequence(session, ev, compiled) {
  if (ev.type === 'SESSION_START' || ev.type === 'RULES_UPDATE') {
    return processRulesEvent(session, ev, compiled);
  }
  if (MONEY_IN.has(ev.type)) return processMoneyIn(session, ev);
  if (MONEY_OUT.has(ev.type)) return processMoneyOut(session, ev);

  // ANALYST_VERDICT has a money effect on a held event, but its own answer is a plain ACK.
  if (ev.type === 'ANALYST_VERDICT') applyAnalystVerdict(session, ev);

  // LOGIN, DEVICE_CHANGE, SIM_SWAP, PASSWORD_RESET, BENEFICIARY_ADD, SESSION_END
  return done(session, ev, 200, ackBody());
}