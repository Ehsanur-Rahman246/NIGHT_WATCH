# Night Watch Rule Language — Keyword Reference (§2)

## Event Types (`event.type`)
- `LOGIN`, `DEVICE_CHANGE`, `SIM_SWAP`, `PASSWORD_RESET`, `BENEFICIARY_ADD`
- `TRANSFER`, `MFS_CASHOUT`, `CARD_TXN`, `BILL_PAY`, `SALARY_CREDIT`, `REMITTANCE_IN`, `ANALYST_VERDICT`

## Event Fields (`event.<path>`, 36)
- Common / Envelope: `event.type`, `event.amount`, `event.account_id`
- Customer: `event.customer.id`, `event.customer.segment`, `event.customer.age_band`, `event.customer.account_age_days`, `event.customer.last_active_days`, `event.customer.avg_monthly_out`, `event.customer.home_geo`
- Channel / Context: `event.geo`, `event.device_id`, `event.rail`, `event.memo`
- Counterparty: `event.counterparty.account_id`, `event.counterparty.bank`, `event.counterparty.name`, `event.counterparty.first_seen`
- Cashout / Card / Bill / Income: `event.agent_id`, `event.card_id`, `event.merchant.id`, `event.merchant.category`, `event.merchant.country`, `event.entry_mode`, `event.biller_category`, `event.source`, `event.source_country`
- Auth / Account / Verdict: `event.success`, `event.old_device_id`, `event.new_device_id`, `event.method`, `event.beneficiary.account_id`, `event.beneficiary.bank`, `event.beneficiary.name`, `event.ref_seq`, `event.verdict`

## Built-in Facts (8)
- `account.balance`, `txn.hour`, `txn.geo_is_home`, `txn.amount_pct_of_monthly_avg`
- `counterparty.is_new`, `counterparty.first_seen_days`, `counterparty.confirmed_fraud`, `counterparty.mins_since_beneficiary_add`

## Features (`f.*`, 49)
- Cards: `f.card_cnt_5m`, `f.card_count_10m`, `f.card_txn_15m`, `f.card_30m`, `f.small_card_10m`, `f.card_max_30m`, `f.card_max_120m` *(inc)*
- Cashouts & Bills: `f.cashouts_10m`, `f.cash_count_60m`, `f.cash_max_45m`, `f.agents_90m` *(inc)*, `f.bills_20m`
- Payees (Mule): `f.senders_15m` *(inc)*, `f.cp_senders_30m` *(inc)*, `f.senders_to_cp_60m` *(inc)*, `f.payers_60m`
- Devices & Logins: `f.dev_big_60m`, `f.dev_fail_30m`, `f.dev_people_60m`, `f.devices_60m`, `f.failed_25m`, `f.failed_logins_{20,30,45,60}m`
- Latest Values: `f.last_memo`, `f.last_out_memo`, `f.last_reset_method`, `f.new_device`
- Minutes Since: `f.mins_since_device_change`, `f.mins_since_fail`, `f.mins_since_login`, `f.mins_since_out`, `f.mins_since_reset`, `f.mins_since_sim_swap`
- Outgoing Money: `f.out_cnt_60m`, `f.out_count_{10,15,20,25,30}m`, `f.out_sum_{15,30,60,90}m`, `f.out_sum_30m_inc` *(inc)*, `f.out_new_sum_90m`, `f.tr_max_60m`, `f.cust_amt_60m`
