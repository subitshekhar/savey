import { MAP, CATS, APPS } from '../../categories.js';

const TREE = CATS.map(c => `  ${c}: ${MAP[c].join(' | ') || '-'}`).join('\n');

export const ADD = `ADD, a new spend: {"do":"add","what":string,"amount":number|null,"each":number|null,"count":number|null,"my_share":number|null,"split_between":number|null,"owed_back":number|null,"date":string|null,"category":string,"subcategory":string|null,"app":string|null}
- One action per separate purchase. Several of the same thing bought together is one purchase, and so is a bill shared with others.
- what: 1 to 5 words naming the thing bought (not the app), keeping a count if one was said ("5 chai"), in Latin letters only (चाय becomes "chai"), without verbs like "liya" or "khaya".
- amount: the total rupees said for this purchase, or null. A count such as "4 chais" is not an amount. Never guess.
- each and count: only if a price per piece is said ("4 chai, 10 each"): then amount is null.
- my_share: only if the note states how much was the user's own.
- split_between: only if the bill is said to be split or shared equally: the number of people including the user. One named person means 2, even if they pay later. Buying for yourself and a friend is not a split.
- owed_back: only if not split and someone will pay the user back: how much (the full amount if all).
- date: only if the note says when.
- Ignore things not yet paid, and money received or refunded.
- category and subcategory are about what was bought, never about the app. Use these exact names (category: subcategories):
${TREE}
  - A meal or dish ready to eat is Eating out; one that was delivered is "Ordered-in meals". Raw food and supplies for home are Kitchen.
  - Clothes are "Clothes and footwear" even when worn for the gym. Toys are "Hobbies and games".
  - Money given to family is "Money to family". Money lent or paid to someone else with nothing bought is Other.
  - Transfer is only for money moved to the user's own account or savings, or paying their own credit card bill.
  - If no subcategory fits, use null.
- app: the shopping or delivery app named (${APPS.join(', ')}), otherwise null. "Instamart" is Swiggy Instamart; plain "Swiggy" is Swiggy.
  - If only an app is named and nothing bought, what is the app name followed by "order": quick commerce is "Groceries and ration", Swiggy or Zomato is "Ordered-in meals", other apps are Other.`;
