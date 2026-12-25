// Changing what was already logged. The model only describes the entry; the app finds it and asks first.
export const EDIT = `EDIT, changing a spend logged earlier ("change", "that X was 300 not 400", "add 100 more to", "galat tha"): {"do":"edit","target":{"what":string|null,"amount":number|null,"date":string|null},"set":{}}
- target describes the existing entry by its OLD values, null for anything not said. Always put the thing named in target.what ("move the groceries to..." has what "groceries"; "delete all Blinkit orders" has what "blinkit"). For "the last one" or "that" with nothing more, all three are null. A date saying which entry goes in target, not set.
- set holds only what changes, from: "what" (a new count goes here, e.g. "5 chai"), "amount", "add_amount" (for "X more"), "date", "category", "subcategory", "app".
- A correction of something logged earlier is an edit, never an add.`;

export const DELETE = `DELETE, removing logged spends ("delete", "remove", "cancel the", "hata do", "nikal do"): {"do":"delete","target":{"what":string|null,"amount":number|null,"date":string|null,"all":boolean}}
- target as for EDIT. all is true only if the note says all, every, everything, both, sab or saare. "delete yesterday's chai" is all: false. One action per thing to remove. Removing is never an add.
UNDO, taking back the last thing Savey did ("undo", "wapas karo"): {"do":"undo"}`;
