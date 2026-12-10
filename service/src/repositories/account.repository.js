const { isDatabaseReady } = require('../config/database');
const Account = require('../models/Account.model');

async function saveAccount(sessionId, account) {
  if (!isDatabaseReady()) return false;
  try {
    await Account.updateOne(
      { session_id: sessionId, account_id: account.account_id },
      {
        $set: {
          customer_id: account.customer_id,
          opening_balance: account.openingBalance ?? account.balance,
          ledger_balance: account.ledgerBalance ?? account.balance,
          available_balance: account.availableBalance ?? account.balance,
          reserved_amount: account.reservedAmount ?? 0,
          frozen: Boolean(account.frozen),
        },
      },
      { upsert: true }
    );
    return true;
  } catch (error) {
    return false;
  }
}

async function saveAccounts(sessionId, accounts) {
  if (!isDatabaseReady() || !accounts) return false;
  try {
    const operations = Array.from(accounts.values ? accounts.values() : accounts).map((account) => ({
      updateOne: {
        filter: { session_id: sessionId, account_id: account.account_id },
        update: {
          $set: {
            customer_id: account.customer_id,
            opening_balance: account.openingBalance ?? account.balance,
            ledger_balance: account.ledgerBalance ?? account.balance,
            available_balance: account.availableBalance ?? account.balance,
            reserved_amount: account.reservedAmount ?? 0,
            frozen: Boolean(account.frozen),
          },
        },
        upsert: true,
      },
    }));
    if (operations.length === 0) return true;
    await Account.bulkWrite(operations, { ordered: false });
    return true;
  } catch (error) {
    return false;
  }
}

module.exports = {
  saveAccount,
  saveAccounts,
};
