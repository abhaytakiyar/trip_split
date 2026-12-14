const MONTHS = {
  jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06',
  jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12'
};

function normalized(value) {
  return value.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/([a-z])(\d)/g, '$1 $2').replace(/(\d)([a-z])/g, '$1 $2')
    .replace(/[^a-z0-9]+/g, ' ').trim().replace(/\s+/g, ' ');
}

function titleMatches(line, title) {
  const expected = normalized(title);
  if (!expected) return false;
  if (` ${normalized(line)} `.includes(` ${expected} `)) return true;
  const ellipsis = line.search(/\.{3}|…/);
  if (ellipsis < 0) return false;
  const visible = normalized(line.slice(0, ellipsis));
  const words = visible.split(' ');
  return words.some((_, index) => {
    const prefix = words.slice(index).join(' ');
    return prefix.length >= 12 && prefix.includes(' ') && expected.startsWith(prefix);
  });
}

function completeTitleMatches(line, title) {
  const expected = normalized(title);
  return Boolean(expected) && !/\.{3}|…/.test(line)
    && ` ${normalized(line)} `.includes(` ${expected} `);
}

function paidAmountMatches(token, cents) {
  const digits = token.replace(/[^0-9.,]/g, '').replace(/,/g, '');
  const expected = (cents / 100).toFixed(2);
  return digits === expected || (digits.length === expected.length + 1 && digits.slice(1) === expected);
}

function payerIndex(line, members, youIndex) {
  const before = normalized(line.split(/\bpaid\b/i)[0]);
  if (/\byou$/.test(before)) return youIndex;
  const matches = members.flatMap((name, index) => {
    const parts = normalized(name).split(' ').filter(Boolean);
    if (!parts.length) return [];
    const full = parts.join(' ');
    const abbreviated = parts.length > 1 ? `${parts[0]} ${parts[parts.length - 1][0]}` : parts[0];
    return before.endsWith(` ${full}`) || before === full
      || before.endsWith(` ${abbreviated}`) || before === abbreviated ? [index] : [];
  });
  if (matches.length === 1) return matches[0];
  if (matches.length > 1) return -1;
  if (/\bvou$/.test(before) && !members.some((name) => normalized(name).split(' ').includes('vou'))) return youIndex;
  return -1;
}

export function screenshotSuggestions(texts, data, youIndex) {
  if (!Number.isInteger(youIndex) || youIndex < 0 || youIndex >= data.members.length) {
    throw new Error('Choose who “you” refers to in the screenshots.');
  }
  const candidates = new Map();
  for (const text of texts) {
    const lines = text.split(/\r?\n/);
    let year = '';
    for (let i = 0; i < lines.length - 1; i++) {
      const section = lines[i].match(/\b(?:january|february|march|april|may|june|july|august|september|october|november|december)\s+(\d{4})\b/i);
      if (section) year = section[1];
      const month = lines[i].match(/\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b/i);
      if (!month) continue;
      const paidLine = lines[i + 1];
      const day = paidLine.match(/^\s*(\d{1,2})\s+/);
      const paid = paidLine.match(/\bpaid\s+(\S+)/i);
      const payer = payerIndex(paidLine, data.members, youIndex);
      if (!day || !paid || payer < 0) continue;
      const monthNumber = MONTHS[month[1].slice(0, 3).toLowerCase()];
      const dayNumber = day[1].padStart(2, '0');
      let rows = data.expenses.filter((row) => !row.error
        && row.date.slice(5) === `${monthNumber}-${dayNumber}`
        && (!year || row.date.slice(0, 4) === year)
        && titleMatches(lines[i], row.title)
        && paidAmountMatches(paid[1], row.amount));
      let fallbackMatch = false;
      if (!rows.length) {
        const sameDateAndAmount = data.expenses.filter((row) => !row.error
          && row.date.slice(5) === `${monthNumber}-${dayNumber}`
          && (!year || row.date.slice(0, 4) === year)
          && paidAmountMatches(paid[1], row.amount));
        if (sameDateAndAmount.length === 1) {
          rows = sameDateAndAmount;
          fallbackMatch = true;
        }
      }
      if (rows.length !== 1) continue;
      const row = rows[0];
      const existing = candidates.get(row.key);
      if (existing?.conflict) continue;
      if (existing && existing.payer !== payer) {
        candidates.set(row.key, { conflict: true });
        continue;
      }
      const values = data.members.map((_, index) => {
        const contribution = index === payer ? row.amount : 0;
        const share = contribution - row.net[index];
        return { contribution, share };
      });
      if (values.some(({ share }) => share < 0 || share > row.amount)
        || values.reduce((sum, value) => sum + value.share, 0) !== row.amount) {
        candidates.set(row.key, { conflict: true });
      } else {
        const direction = lines[i].match(/\byou\s+(lent|borrowed)\b/i)?.[1]?.toLowerCase();
        const net = row.net[youIndex];
        const balanceToken = paidLine.slice(paid.index + paid[0].length).trim().split(/\s+/)[0] || '';
        const directionMatches = (net > 0 && direction === 'lent') || (net < 0 && direction === 'borrowed');
        if (direction && balanceToken && (!directionMatches || !paidAmountMatches(balanceToken, Math.abs(net)))) {
          candidates.set(row.key, { conflict: true });
          continue;
        }
        const uncertainPayer = /\bvou$/.test(normalized(paidLine.split(/\bpaid\b/i)[0]));
        const clear = !fallbackMatch && Boolean(year) && !uncertainPayer && completeTitleMatches(lines[i], row.title)
          && directionMatches
          && paidAmountMatches(balanceToken, Math.abs(net));
        candidates.set(row.key, {
          payer,
          clear: clear || Boolean(existing?.clear),
          entries: Object.fromEntries(values.map(({ contribution, share }, index) => [
            index, { paid: (contribution / 100).toFixed(2), owed: (share / 100).toFixed(2) }
          ]))
        });
      }
    }
  }
  return {
    matches: Object.fromEntries([...candidates].filter(([, value]) => !value.conflict)
      .map(([key, value]) => [key, { entries: value.entries, clear: value.clear }])),
    conflicts: [...candidates].filter(([, value]) => value.conflict).map(([key]) => key)
  };
}
