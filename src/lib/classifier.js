export const CATEGORIES = {
  food:      { label: 'Food & Dining',  emoji: '🍜', color: '#a86650' },
  drinks:    { label: 'Drinks & Party', emoji: '🍻', color: '#98763a' },
  stay:      { label: 'Stay',           emoji: '🏨', color: '#7066a8' },
  transport: { label: 'Transport',      emoji: '🚕', color: '#367f7b' },
  flights:   { label: 'Flights & Trains', emoji: '✈️', color: '#5679a2' },
  fuel:      { label: 'Fuel',           emoji: '⛽', color: '#9b5e6d' },
  activity:  { label: 'Activities',     emoji: '🎢', color: '#3f876a' },
  groceries: { label: 'Groceries',      emoji: '🛒', color: '#688448' },
  shopping:  { label: 'Shopping',       emoji: '🛍️', color: '#875f8e' },
  fees:      { label: 'Fees & Tickets', emoji: '🎟️', color: '#8e7238' },
  cash:      { label: 'Cash',           emoji: '💵', color: '#3e7b63' },
  other:     { label: 'Other',          emoji: '✨', color: '#778392' }
};

const RULES = [
  ['flights', /indigo|air ?india|vistara|spicejet|akasa|goair|emirates|qatar|etihad|airasia|ryanair|easyjet|lufthansa|airline|airways|irctc|railway|redbus|abhibus|makemytrip|mmt|goibibo|cleartrip|yatra|ixigo|skyscanner|flight/i],
  ['stay', /oyo|airbnb|hotel|resort|hostel|zostel|booking\.com|agoda|treebo|fabhotel|\binn\b|homestay|villa|lodge|stay|marriott|hyatt|taj\b|ibis|radisson/i],
  ['transport', /uber|ola\b|olacabs|rapido|lyft|grab|bolt|taxi|cab\b|metro|toll|fastag|parking|auto ?rick|bus\b|ferry|car ?rental|zoomcar|revv|bike ?rent|royal brothers|namma yatri|blusmart/i],
  ['fuel', /petrol|diesel|fuel|hpcl|bpcl|iocl|indian ?oil|bharat ?petro|hindustan ?petro|shell|nayara|reliance ?bp|filling ?station|cng/i],
  ['drinks', /bar\b|pub\b|brew|beer|wine|liquor|tavern|lounge|club\b|taproom|cocktail|daru|alcohol|spirits/i],
  ['food', /swiggy|zomato|restaurant|dinner|lunch|breakfast|brunch|snack|thali|shack|cafe|café|coffee|starbucks|ccd|dhaba|kitchen|food|pizza|domino|mcdonald|kfc|burger|subway|biryani|bakery|eat|dine|diner|bistro|chai|tea\b|haldiram|barbeque|bbq|canteen|juice|ice ?cream|eatsure|dunzo daily/i],
  ['groceries', /blinkit|zepto|bigbasket|instamart|grofers|dmart|d-mart|reliance ?fresh|more ?retail|supermarket|grocery|kirana|7-eleven|7 eleven|spar\b|nature.?s basket|jiomart|mart\b/i],
  ['activity', /adventure|paraglid|rafting|scuba|diving|trek|safari|museum|zoo|park ticket|theme ?park|wonderla|imagica|water ?park|bookmyshow|district|insider|tour\b|tours|excursion|cruise|spa\b|massage|snorkel|bungee|camp/i],
  ['fees', /entry|ticket|permit|visa|forex|fee\b|fees|monument|asi\b|temple|darshan/i],
  ['shopping', /souvenir|handicraft|market|bazaar|emporium|decathlon|duty ?free|mall\b/i],
  ['cash', /atm|cash ?wd|cash withdrawal|nfs\/|awl\//i]
];

// Things that almost never belong on a group trip bill.
const PERSONAL_RULES = [
  [/netflix|spotify|prime ?video|hotstar|disney|youtube ?prem|apple\.com|icloud|google ?(one|storage|play)|jiocinema|sonyliv|zee5|audible|chatgpt|openai/i, 'Subscription'],
  [/emi\b|loan|nach|ecs\b|bajaj ?fin|home ?credit|repayment/i, 'Loan / EMI'],
  [/insurance|lic\b|policy ?bazaar|premium/i, 'Insurance'],
  [/zerodha|groww|upstox|mutual ?fund|\bsip\b|kuvera|coin\b|smallcase|demat|nps\b|ppf|fixed ?deposit|\bfd\b|indmoney/i, 'Investment'],
  [/rent\b|maintenance|society|electricity|bescom|tata ?power|adani ?elec|bses|msedcl|water ?bill|gas ?bill|broadband|airtel ?xstream|jiofiber|act ?fibernet|dth\b|tata ?play/i, 'Home bills'],
  [/recharge|postpaid|prepaid|vodafone|\bvi\b|jio ?prepaid|airtel ?prepaid/i, 'Mobile bill'],
  [/credit ?card ?(payment|bill)|cc ?payment|cred\b|card ?bill|autopay/i, 'Card bill payment'],
  [/salary|payroll|refund|cashback|reversal|interest ?(paid|credit)/i, 'Not a spend'],
  [/myntra|ajio|nykaa|flipkart|amazon(?! ?prime)|meesho|tatacliq|lenskart|croma|reliance ?digital|apple ?store|purplle|h&m|zara|uniqlo/i, 'Online shopping'],
  [/pharma|pharmacy|apollo|medplus|1mg|netmeds|pharmeasy|hospital|clinic|diagnostic|lab\b|dental/i, 'Health'],
  [/gym|cult\.?fit|cultfit|salon|parlour|barber|urban ?company/i, 'Personal care'],
  [/self ?transfer|own ?account|to self|neft.*self|imps.*self/i, 'Self transfer'],
  [/school|college|tuition|udemy|coursera|byju/i, 'Education']
];

/** Clean up noisy bank narrations like "UPI/123456/ZOMATO LTD/zomato@hdfc/Pay..." into "Zomato Ltd". */
export function cleanMerchant(raw = '') {
  let s = raw.replace(/\s+/g, ' ').trim();
  const upi = s.match(/UPI[-/ ](?:[A-Z]{2,4}[-/ ])?\d{6,}[-/ ]([^/@\-]+)/i) || s.match(/UPI[-/ ]([^/@\-\d][^/@\-]+)/i);
  // SMS style: "...debited ... to VPA blinkit@icici" / "spent ... at STARBUCKS on ..."
  const sms = /debited|spent|paid|sent|\btxn of\b/i.test(s) && s.match(/\b(?:to|at|towards)\s+(?:vpa\s+)?([a-z][\w.&' -]{1,40}?)(?:@|\s+on\b|\s+ref|\.\s|\.$|$)/i);
  if (upi) s = upi[1];
  else if (sms) s = sms[1];
  else {
    s = s
      .replace(/^(POS|ECOM|IMPS|NEFT|RTGS|ACH|MMT|VPS|IPS|PCD|BIL|ONL|INB)[\s/:-]*/i, '')
      .replace(/\b\d{6,}\b/g, '')
      .replace(/[*#]+/g, ' ')
      .replace(/\b(XX+\d+|\d{4}XX+\d*)\b/gi, '');
  }
  s = s.replace(/\s+/g, ' ').replace(/[/\-:]+$/, '').trim();
  if (!s) s = raw.slice(0, 40);
  return s.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()).slice(0, 48);
}

export function categorize(text = '') {
  for (const [cat, re] of RULES) if (re.test(text)) return cat;
  return 'other';
}

/**
 * Returns reasons a transaction looks personal / not trip-related.
 * ctx: { startDate, endDate, median }
 */
export function personalFlags(txn, ctx = {}) {
  const reasons = [];
  const text = `${txn.description} ${txn.title || ''}`;
  for (const [re, why] of PERSONAL_RULES) if (re.test(text)) { reasons.push(why); break; }
  if (ctx.startDate && txn.date < ctx.startDate) reasons.push('Before trip');
  if (ctx.endDate && txn.date > ctx.endDate) reasons.push('After trip');
  if (ctx.median && txn.amount > ctx.median * 6 && txn.amount > 5000 && !['stay', 'flights', 'activity', 'transport'].includes(txn.category))
    reasons.push('Unusually large');
  if (/^\s*(upi|imps|neft)/i.test(txn.description) && !RULES.some(([, re]) => re.test(text)) && /@ok|@ybl|@paytm|@ibl|@axl|@upi/i.test(txn.description) && txn.amount % 100 === 0 && txn.amount >= 500)
    reasons.push('Round transfer to a person');
  return reasons;
}

export function classifyAll(txns, ctx) {
  const amounts = txns.map((t) => t.amount).sort((a, b) => a - b);
  const median = amounts.length ? amounts[Math.floor(amounts.length / 2)] : 0;
  return txns.map((t) => {
    const title = cleanMerchant(t.description);
    const category = categorize(`${t.description} ${title}`);
    const flagReasons = personalFlags({ ...t, title, category }, { ...ctx, median });
    return { ...t, title, category, flagReasons, flagged: flagReasons.length > 0 };
  });
}
