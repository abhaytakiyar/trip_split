export function formatCurrencyInput(value, currency) {
  const [whole, fraction] = String(value ?? '').split('.');
  const grouped = currency === 'INR' || currency === 'NPR'
    ? whole.replace(/\B(?=(\d{2})*\d{3}(?!\d))/g, ',')
    : whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return fraction === undefined ? grouped : `${grouped}.${fraction}`;
}

export function parseCurrencyInput(value) {
  const raw = value.replace(/,/g, '');
  if (!/^\d*(?:\.\d{0,2})?$/.test(raw)) return null;
  return raw.startsWith('.') ? `0${raw}` : raw;
}
