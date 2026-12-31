// app engine
// The sentence a workspace's first page opens with: how the site is going, then the most urgent thing by name (UI-02 screen 2).
// It says all is well only when everything has been read and nothing is missing.
const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const word = n => WORDS[n] || String(n), up = s => s[0].toUpperCase() + s.slice(1);

// out: output as a share of target, or of a normal week without one (target false); null when not known. late: orders that will be
// late. top: the inbox's first item. quiet: names of robots that send nothing while others do. last: when the last reading came, if
// that is long ago. whole: the whole inbox has been read. missed: areas that could not be. Gives [{ t, href? }].
export function siteLead({ out = null, target = false, late = 0, top = null, quiet = [], last = '', learning = false, whole = false, missed = [] }) {
  const parts = [], good = out >= 0.95, others = top?.source === 'order' && late === 1 ? 0 : late, orders = `${word(others)} order${others === 1 ? '' : 's'} will be late`;
  const pace = learning ? 'Halberd is still learning what is normal here' : out == null ? '' : `Output over the last 7 days is ${good ? target ? 'on target' : 'at its normal' : `${Math.round(out * 100)}% of ${target ? 'target' : 'a normal week'}`}`;
  if (pace) parts.push(`${pace}${others ? `, ${good && !learning ? 'but' : 'and'} ${orders}` : ''}.`); else if (others) parts.push(`${up(orders)}.`);
  if (last) parts.push(`No reading has come since ${last}.`);
  if (quiet.length) parts.push(quiet.length === 1 ? `${quiet[0]} is not sending data.` : `${up(word(quiet.length))} robots are not sending data.`);
  if (!top && whole && !missed.length && !last && !quiet.length && !learning) parts.push(late ? 'Nothing else needs anyone.' : 'Nothing needs anyone.');
  const said = parts.join(' '), before = said && top ? `${said} ` : said;
  if (!top) return said ? [{ t: said }] : [];
  const item = { t: top.name || top.title, href: top.href };
  return top.name ? [{ t: `${before}Start with ` }, item, { t: `. ${top.title.replace(/\.$/, '')}.` }] : [{ t: `${before}Start with this: ` }, item, { t: '.' }];
}

// Command's: whether the orders will be on time, with the first late one named, then what waits for a yes. late: [{ name, href }], the
// one due first first. yes: how many wait, null when not known yet. missed: lists that could not be read, so there may be more.
export function moneyLead({ open = 0, late = [], yes = null, missed = [] }) {
  const n = late.length, more = missed.length ? 'at least ' : '', waits = yes == null || (!yes && missed.length) ? '' : `, and ${yes ? `${more}${word(yes)} thing${yes === 1 ? ' waits' : 's wait'}` : 'nothing waits'} for your yes`;
  if (!n) return [{ t: `${!open ? 'No order is open' : open === 1 ? 'The open order is on time' : `All ${word(open)} open orders are on time`}${waits}.` }];
  const first = { t: late[0].name, href: late[0].href };
  return [first, { t: `${n > 1 ? ` and ${word(n - 1)} more of ${word(open)} open orders will be late` : open === 1 ? ', the only open order, will be late' : ` will be late, one of ${word(open)} open orders`}${waits}.` }];
}

// Lists that could not be read, by the name of their page.
export const missedText = list => list.length ? `${list.join(', ').replace(/, ([^,]*)$/, ' and $1')} could not be checked. Reload the page to try again.` : '';
