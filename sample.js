// Made-up data for the demo. No real person, bank or shop.
// The sample pretends today is Saturday 23 January 2027, after the SMS rule has changed.
import { place } from './categories.js';
export const SAMPLE_NOW = new Date(2027, 0, 23, 20, 12);

const PLACES = {
  stall:  { lat: 12.9352, lng: 77.6245 },
  office: { lat: 12.9719, lng: 77.6412 },
  metro:  { lat: 12.9784, lng: 77.6386 }
};
export const SCENES = [
  { label: '9:10 am at the tea stall', hour: 9, minute: 10, place: 'stall' },
  { label: '1:20 pm near the office', hour: 13, minute: 20, place: 'office' },
  { label: '6:40 pm at the metro', hour: 18, minute: 40, place: 'metro' },
  { label: '11 pm somewhere new', hour: 23, minute: 0, place: null }
];

const at = (day, hour, minute) => new Date(2027, 0, day, hour, minute).toISOString();

// What the person logged themselves. Everything else on the statement is a gap.
const LOGGED = [
  [2, 13, 25, 'lunch', 150, 'Restaurant and cafe meals'], [3, 11, 10, 'groceries', 1240, 'Groceries and ration', 'Blinkit'],
  [5, 9, 9, 'chai', 20, 'Chai and snacks'], [6, 13, 20, 'lunch', 150, 'Restaurant and cafe meals'],
  [8, 20, 50, 'biryani with friends', 640, 'Restaurant and cafe meals'], [9, 18, 16, 'movie tickets', 560, 'Movies and events'],
  [10, 11, 25, 'groceries', 980, 'Groceries and ration', 'Zepto'], [12, 13, 30, 'lunch', 150, 'Restaurant and cafe meals'],
  [12, 16, 0, 'coconut water, cash', 50, 'Chai and snacks'], [15, 19, 15, 'running shoes', 1899, 'Clothes and footwear'],
  [16, 21, 5, 'biryani', 720, 'Restaurant and cafe meals', 'Swiggy'], [17, 11, 45, 'groceries', 1110, 'Groceries and ration', 'Blinkit'],
  [18, 13, 22, 'lunch', 180, 'Restaurant and cafe meals', 'Zomato'], [21, 18, 10, 'medicines', 320, 'Medicines'],
  [22, 22, 15, 'cab home', 265, 'Auto and cab'], [23, 9, 10, 'chai', 20, 'Chai and snacks'], [23, 13, 20, 'lunch', 150, 'Restaurant and cafe meals']
];
export const sampleLog = () => LOGGED.map(([d, h, m, item, amount, sub, app], i) =>
  ({ id: `s${i}`, ts: at(d, h, m), item, amount, ...place(null, sub), source: 'voice', ...(app ? { app } : {}) }));

// Two weeks of repeat payments with places, used only by the "pretend you just paid" guesser
export function samplePlaces() {
  const rows = [];
  for (let day = 9; day <= 22; day++) {
    const jitter = day % 3 * 4;
    rows.push({ item: 'chai', amount: 20, ts: at(day, 9, 5 + jitter), ...PLACES.stall, source: day === 20 ? 'typed' : 'yes' });
    rows.push({ item: 'lunch', amount: day % 5 === 0 ? 180 : 150, ts: at(day, 13, 15 + jitter), ...PLACES.office, source: 'yes' });
    if (day % 2) rows.push({ item: 'auto', amount: 40, ts: at(day, 18, 35 + jitter), ...PLACES.metro, source: 'yes' });
  }
  return rows;
}
export const sceneMoment = s => ({
  ts: at(23, s.hour, s.minute), ...(s.place ? PLACES[s.place] : { lat: 12.90, lng: 77.70 })
});
export const sampleMonthly = 18600;   // 600 a day in January

// A month of made-up spends for trying the limit: each day adds up to somewhere between 500 and 1,500
const THINGS = [
  ['lunch', 'Restaurant and cafe meals'], ['dinner', 'Restaurant and cafe meals', 'Swiggy'], ['dinner', 'Restaurant and cafe meals', 'Zomato'],
  ['groceries', 'Groceries and ration', 'Blinkit'], ['groceries', 'Groceries and ration', 'Zepto'], ['chai and snacks', 'Chai and snacks'],
  ['cab', 'Auto and cab'], ['medicines', 'Medicines'], ['movie tickets', 'Movies and events'], ['t-shirt', 'Clothes and footwear']
];
export function monthSpends(now, random = Math.random) {
  const rows = [], pick = n => Math.floor(random() * n), tens = n => Math.round(n / 10) * 10;
  for (let day = 1; day <= now.getDate(); day++) {
    // Today is still going on, so it stays under the 1,000 limit
    let left = day === now.getDate() ? 500 + pick(31) * 10 : 500 + pick(101) * 10;
    const count = 2 + pick(2), first = pick(THINGS.length);
    for (let i = 0; i < count; i++) {
      const amount = i === count - 1 ? left : tens(left * (.3 + random() * .3));
      left -= amount;
      const [item, sub, app] = THINGS[(first + i * 3) % THINGS.length];
      rows.push({ id: `demo-${day}-${i}`, ts: new Date(now.getFullYear(), now.getMonth(), day, 9 + i * 5, 10).toISOString(), item, amount, ...place(null, sub), source: 'demo', ...(app ? { app } : {}) });
    }
  }
  return rows;
}
export const sampleGoal = { name: 'Goa trip', amount: 12000, by: '2027-06-30', saved: 4000 };
