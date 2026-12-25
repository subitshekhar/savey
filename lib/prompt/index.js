// One system prompt in a fixed order, so repeats are billed at the cached-token price.
// The calendar changes daily, so the caller adds it last.
import { CORE, END } from './core.js';
import { ADD } from './add.js';
import { EDIT, DELETE } from './change.js';

export const RULES = [CORE, ADD, EDIT, DELETE, END].join('\n\n');
