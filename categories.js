// What was bought (category and subcategory) and where (way of buying and app). Shared by the app and the server.
export const MAP = {
  'Eating out': ['Restaurant and cafe meals', 'Ordered-in meals', 'Chai and snacks', 'Sweets and desserts'],
  Kitchen: ['Groceries and ration', 'Vegetables and fruit', 'Milk and dairy', 'Meat and eggs', 'Packaged food and drinks'],
  Household: ['New purchases', 'Makeover and décor', 'Repairs and upkeep', 'Cleaning supplies', 'House help'],
  Travel: ['Auto and cab', 'Metro, bus and train', 'Fuel', 'Vehicle service', 'Parking and tolls', 'Trips and stays'],
  Lifestyle: ['Clothes and footwear', 'Salon and grooming', 'Personal care', 'Gym and fitness', 'Gadgets and accessories'],
  Leisure: ['Movies and events', 'Parties and drinks', 'Subscriptions', 'Hobbies and games', 'Outings'],
  'Health and learning': ['Medicines', 'Doctor and tests', 'Courses', 'Books and stationery'],
  'Family and giving': ['Money to family', 'Gifts', 'Festivals and functions', 'Donations'],
  'Bills and EMIs': ['Rent', 'Electricity, water and gas', 'Phone and internet', 'Loan EMI', 'Insurance'],
  Transfer: ['Own account', 'Savings and investments', 'Credit card bill'],
  Other: []
};
export const CATS = Object.keys(MAP);
export const EXEMPT = ['Bills and EMIs', 'Transfer'];   // listed, but not counted against limits

// Greys are for the ones that aren't everyday spending. A name always sits beside the colour.
export const COLOURS = {
  'Eating out': '#DB6189', Kitchen: '#6F9F42', Household: '#4FA3D1', Travel: '#BF8400', Lifestyle: '#6A84E6', Leisure: '#C96A4A',
  'Health and learning': '#159E98', 'Family and giving': '#A276DA', 'Bills and EMIs': '#A9AEC2', Transfer: '#A9AEC2', Other: '#A9AEC2'
};

const WAYS = {
  'Quick commerce': ['Blinkit', 'Zepto', 'Swiggy Instamart', 'BigBasket'],
  'Food delivery': ['Swiggy', 'Zomato'],
  'Online stores': ['Amazon', 'Flipkart', 'Meesho'],
  'Fashion and beauty': ['Myntra', 'Ajio', 'Nykaa']
};
export const ELSEWHERE = 'In person or other';
export const APPS = Object.values(WAYS).flat();
export const wayOf = app => Object.keys(WAYS).find(w => WAYS[w].includes(app)) || ELSEWHERE;

const squash = s => String(s).toLowerCase().replace(/[^a-z]/g, '');
export const appNamed = name => (squash(name || '') === 'instamart' ? 'Swiggy Instamart' : APPS.find(a => squash(a) === squash(name || '')) || null);

// "milk from blinkit" gives Blinkit and "milk"
const IN_TEXT = [['Swiggy Instamart', 'swiggy instamart|instamart'], ['BigBasket', 'big ?basket'], ...APPS.filter(a => !/Instamart|BigBasket/.test(a)).map(a => [a, a])]
  .map(([app, words]) => [app, new RegExp(`(?:\\b(?:from|on|via)\\s+)?\\b(?:${words})\\b(?:\\s+(?:se|pe|par)\\b)?`, 'i')]);
export function findApp(text) {
  for (const [app, re] of IN_TEXT) if (re.test(text)) return { app, rest: text.replace(re, ' ').replace(/\s+/g, ' ').trim() };
  return { app: null, rest: text };
}
const onlyApp = app => ({ 'Quick commerce': 'Groceries and ration', 'Food delivery': 'Ordered-in meals' })[wayOf(app)];

// A known subcategory decides the category. An unclear one is left empty.
export function place(cat, sub) {
  const owner = CATS.find(c => MAP[c].includes(sub));
  return owner ? { cat: owner, sub } : { cat: CATS.includes(cat) ? cat : 'Other', sub: '' };
}

// --- Keywords, for typed spends and shop names. Voice is sorted by the model. ---
const WORDS = {
  'Restaurant and cafe meals': 'lunch dinner breakfast biryani dosa idli mess food cafe restaurant pizza burger thali khana',
  'Chai and snacks': 'chai tea coffee snack snacks samosa vada pav momo maggi juice coconut',
  'Sweets and desserts': 'mithai sweets icecream dessert cake',
  'Groceries and ration': 'grocery groceries kirana store stores basket mart ration atta rice dal',
  'Vegetables and fruit': 'sabzi vegetable vegetables fruit fruits',
  'Milk and dairy': 'milk doodh curd dahi paneer butter',
  'Meat and eggs': 'egg eggs chicken mutton fish',
  'Packaged food and drinks': 'bread biscuit biscuits chips',
  'New purchases': 'furniture mixer fridge mattress utensils',
  'Repairs and upkeep': 'plumber electrician repair',
  'Cleaning supplies': 'detergent phenyl broom',
  'House help': 'maid bai cook',
  'Auto and cab': 'auto cab cabs uber ola rapido taxi',
  'Metro, bus and train': 'metro bus train',
  Fuel: 'petrol fuel diesel cng',
  'Parking and tolls': 'parking toll fastag',
  'Trips and stays': 'hotel flight',
  'Clothes and footwear': 'clothing clothes shirt tshirt jeans kurta jacket shoes footwear footwork',
  'Salon and grooming': 'haircut salon nail nails parlour barber',
  'Personal care': 'shampoo soap skincare',
  'Gym and fitness': 'gym',
  'Gadgets and accessories': 'charger earphones headphones',
  'Movies and events': 'movie movies cinema concert popcorn',
  'Parties and drinks': 'party beer',
  Subscriptions: 'netflix spotify subscription',
  'Hobbies and games': 'game games toy toys plush',
  Medicines: 'pharmacy medicine medicines chemist dawai',
  'Doctor and tests': 'doctor clinic hospital',
  'Books and stationery': 'book books notebook stationery xerox photocopies whiteboard',
  Gifts: 'gift gifts',
  Rent: 'rent', 'Electricity, water and gas': 'electricity', 'Phone and internet': 'recharge broadband wifi', 'Loan EMI': 'emi loan', Insurance: 'insurance'
};
const LOOKUP = new Map(Object.entries(WORDS).flatMap(([sub, w]) => w.split(' ').map(x => [x, sub])));
export function guessCat(text) {
  const { app, rest } = findApp(String(text));
  const words = rest.toLowerCase().split(/[^\p{L}]+/u).filter(Boolean);
  let sub = words.includes('metro') ? 'Metro, bus and train' : words.map(w => LOOKUP.get(w)).find(Boolean);
  if (sub === 'Restaurant and cafe meals' && wayOf(app) === 'Food delivery') sub = 'Ordered-in meals';
  sub ||= app && onlyApp(app);
  return { ...place(null, sub), sure: !!sub };
}

// --- Data saved under the first seven categories ---
const OLD = { Food: 'Eating out', Groceries: 'Kitchen', Shopping: 'Other', Fun: 'Leisure', Health: 'Health and learning' };
function upgrade(x) {
  if (!x.cat || x.sub !== undefined) return;
  const cat = OLD[x.cat] || x.cat, g = guessCat(x.item || '');
  // The new guess only wins where it adds detail or the old category was a catch-all
  Object.assign(x, g.sure && (g.cat === cat || cat === 'Other' || x.cat === 'Health') ? { cat: g.cat, sub: g.sub } : place(cat));
}
export function migrate(state) {
  [...state.history, ...state.gaps, ...Object.values(state.rules)].forEach(upgrade);
  return state;
}
