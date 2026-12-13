import Papa from 'papaparse';
import { canManageTrip, tripRole } from './permissions.js';
import { isoDate } from './tripDates.js';

const HEADERS = ['date', 'description', 'category', 'cost', 'currency'];
export const MAX_SPLITWISE_ROWS = 450;
export const NEW_GUEST = '__splitwise_new_guest__';

export function resolveSplitwiseMembers(names, mapping, trip, uid, makeId) {
  const active = trip.members.filter((member) => !member.uid || trip.memberUids.includes(member.uid));
  const ids = new Set(trip.members.map((member) => member.id));
  const mapped = new Set();
  const guests = [];
  const resolved = names.map((name, i) => {
    let id = mapping[i];
    if (id === NEW_GUEST) {
      if (!canManageTrip(tripRole(trip, uid))) throw new Error('Only trip owners and admins can add guests.');
      if (name.length > 40) throw new Error(`${name}: guest names must be at most 40 characters. Match an existing member instead.`);
      do { id = makeId(); } while (!id || ids.has(id));
      ids.add(id);
      guests.push({ id, name, uid: null, photo: null, upi: '' });
    } else if (!active.some((member) => member.id === id)) {
      throw new Error(`Choose an active trip member for ${name}.`);
    }
    if (mapped.has(id)) throw new Error('Map each Splitwise member to a different trip member.');
    mapped.add(id);
    return id;
  });
  return { mapping: resolved, guests };
}

function moneyCents(value, emptyIsZero = false) {
  const text = String(value ?? '').trim();
  if (!text && emptyIsZero) return 0;
  if (!/^[+-]?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(text)) return null;
  const number = Number(text.replace(/,/g, ''));
  const cents = Math.round(number * 100);
  return Number.isSafeInteger(cents) ? cents : null;
}

export function parseSplitwiseCSV(text, currency) {
  const result = Papa.parse(text, { skipEmptyLines: 'greedy' });
  if (result.errors.length) throw new Error('Could not read the CSV. Check its formatting and try again.');
  return parseSplitwiseRows(result.data, currency);
}

export function parseSplitwiseRows(rows, currency) {
  const populated = rows.filter((row) => row.some((cell) => String(cell ?? '').trim()));
  const header = populated[0]?.map((cell) => String(cell ?? '').trim());
  if (!header || !HEADERS.every((name, i) => header[i]?.toLowerCase() === name)) {
    throw new Error('Expected Splitwise columns: Date, Description, Category, Cost, Currency, followed by member names.');
  }
  while (header.length > 5 && !header[header.length - 1]) header.pop();
  const members = header.slice(5);
  if (!members.length || members.some((name) => !name) || new Set(members.map((name) => name.toLowerCase())).size !== members.length) {
    throw new Error('Each Splitwise member column must have a unique, non-empty name.');
  }
  if (members.length > 100 || members.some((name) => name.length > 80)) {
    throw new Error('Files may contain at most 100 members, with names up to 80 characters.');
  }
  let paymentsSkipped = 0;
  const transactionDates = [];
  let invalidTransactionDate = false;
  const expenses = [];
  populated.slice(1).forEach((cells, index) => {
    if ([cells[0], cells[1]].some((value) => /^total balance$/i.test(String(value ?? '').trim()))) return;
    const date = isoDate(cells[0]);
    if (date) transactionDates.push(date);
    else invalidTransactionDate = true;
    if (String(cells[2] ?? '').trim().toLowerCase() === 'payment') { paymentsSkipped++; return; }
    const title = String(cells[1] ?? '').trim();
    const sourceCategory = String(cells[2] ?? '').trim();
    const amount = moneyCents(cells[3]);
    const rowCurrency = String(cells[4] ?? '').trim().toUpperCase();
    const net = members.map((_, i) => moneyCents(cells[i + 5], true));
    let error = '';
    if (cells.slice(header.length).some((cell) => String(cell ?? '').trim())) error = 'Unexpected extra columns.';
    else if (!date) error = 'Date must be a valid YYYY-MM-DD date.';
    else if (!title || title.length > 80) error = 'Description must be 1–80 characters.';
    else if (sourceCategory.length > 80) error = 'Category must be at most 80 characters.';
    else if (amount === null || amount <= 0 || amount >= 10000000000) error = 'Cost must be positive with at most two decimals; refunds are not supported.';
    else if (rowCurrency !== currency.toUpperCase()) error = `Currency must match this trip (${currency}).`;
    else if (net.some((value) => value === null)) error = 'A member balance is invalid or has more than two decimals.';
    else if (net.reduce((sum, value) => sum + value, 0) !== 0) error = 'Member balance changes must add up to zero.';
    const sourceKey = JSON.stringify([date, title, sourceCategory, amount, rowCurrency, members.map((name, i) => [name, net[i]]).sort((a, b) => a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)]);
    expenses.push({ key: index, date, title, sourceCategory, amount, currency: rowCurrency, net, error, sourceKey });
  });
  if (expenses.length > MAX_SPLITWISE_ROWS) throw new Error(`A file may contain at most ${MAX_SPLITWISE_ROWS} expenses. Split the file before importing.`);
  if (!expenses.length && !paymentsSkipped) throw new Error('No expense rows found in this file.');
  transactionDates.sort();
  const dateRange = !invalidTransactionDate && transactionDates.length
    ? { startDate: transactionDates[0], endDate: transactionDates[transactionDates.length - 1] } : null;
  return { members, expenses, paymentsSkipped, dateRange };
}

export function buildSplitwiseExpense(row, members, mapping, entries, category, uid) {
  if (row.error) throw new Error(row.error);
  const ids = members.map((_, i) => mapping[i]);
  if (ids.some((id) => !id) || new Set(ids).size !== ids.length) {
    throw new Error('Map each Splitwise member to a different trip member.');
  }
  const paid = [];
  const owed = [];
  for (let i = 0; i < members.length; i++) {
    const contribution = moneyCents(entries[i]?.paid);
    const share = moneyCents(entries[i]?.owed);
    if (contribution === null || share === null || contribution < 0 || share < 0) {
      throw new Error(`Enter a non-negative paid amount and share for ${members[i]} (use 0 if needed).`);
    }
    if (contribution - share !== row.net[i]) {
      throw new Error(`Paid minus share for ${members[i]} must match their exported balance change.`);
    }
    paid.push(contribution);
    owed.push(share);
  }
  if (paid.reduce((a, b) => a + b, 0) !== row.amount || owed.reduce((a, b) => a + b, 0) !== row.amount) {
    throw new Error('Paid amounts and shares must each add up to the expense total.');
  }
  const payers = ids.filter((_, i) => paid[i] > 0);
  const expense = {
    type: 'expense', title: row.title, amount: row.amount / 100, paidBy: payers[0], date: row.date,
    category, note: '', splitType: 'exact',
    splits: Object.fromEntries(ids.flatMap((id, i) => owed[i] > 0 ? [[id, owed[i] / 100]] : [])),
    personal: false, flagged: false, flagReasons: [], source: 'splitwise',
    sourceSplitwiseKey: row.sourceKey, sourceCategory: row.sourceCategory, createdBy: uid
  };
  if (payers.length > 1) expense.payerAmounts = Object.fromEntries(ids.flatMap((id, i) => paid[i] > 0 ? [[id, paid[i] / 100]] : []));
  return expense;
}
