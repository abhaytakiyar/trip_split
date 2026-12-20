import { useEffect, useState } from 'react';
import { Sheet, useToast } from './ui';
import CurrencyInput from './CurrencyInput';
import { amountInCents } from '../lib/payments';
import { money } from '../lib/format';

export default function ExpenseSettlementSheet({ settlement, trip, byId, onClose, onSubmit }) {
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const debt = settlement?.debt;
  const maximumCents = amountInCents(debt?.amount) || 0;
  const close = busy ? () => {} : onClose;

  useEffect(() => {
    setAmount(debt ? debt.amount.toFixed(2) : '');
  }, [debt]);

  const submit = async (event) => {
    event.preventDefault();
    const cents = amountInCents(amount);
    if (cents === null || cents <= 0 || cents > maximumCents) {
      toast(`Enter an amount up to ${money(maximumCents / 100, trip.currency)}.`, 'err');
      return;
    }
    setBusy(true);
    try {
      await onSubmit(settlement, amount);
    } catch (error) {
      toast(error.message, 'err');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet open={Boolean(settlement)} onClose={close} title="Settle this expense" closeDisabled={busy}>
      {settlement && <form className="stack" onSubmit={submit}>
        <div className="card glass stack">
          <b className="ellipsis">{settlement.expense.title}</b>
          <span>{byId[debt.from]?.name || 'You'} → {byId[debt.to]?.name || 'Trip member'}</span>
          <small className="muted">Outstanding for this expense: {money(maximumCents / 100, trip.currency)}</small>
        </div>
        <label className="field">
          <span>Amount paid</span>
          <CurrencyInput className="input" aria-label="Settlement amount" currency={trip.currency} value={amount} onChange={setAmount} required />
        </label>
        <p className="muted small">The other member must confirm receiving the payment before balances update.</p>
        <button className="btn primary block" disabled={busy}>{busy ? 'Sending…' : 'Request confirmation'}</button>
      </form>}
    </Sheet>
  );
}
