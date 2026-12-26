// Reads a PDF or photo of a bank statement with Sarvam Document AI (Extract).
// POST the file to start a job, then GET ?job=<id> until the rows are ready. Nothing is stored here.
import { ownKey } from './savey.js';

export const MAX_FILE = 4_000_000; // Vercel refuses request bodies over 4.5 MB

const field = description => ({ type: 'string', description });
const SCHEMA = {
  type: 'object',
  properties: {
    transactions: {
      type: 'array',
      description: 'Every transaction line of the statement, on all pages, in the order printed',
      items: {
        type: 'object',
        properties: {
          date: field('Transaction date exactly as printed. If there is also a value date, use the transaction date.'),
          time: field('Time as 24-hour HH:MM if the line shows one, otherwise empty'),
          narration: field('The full narration, description, particulars or remarks text, joined into one line'),
          debit: field('Money that left the account (withdrawal, debit, Dr, paid). Digits only. Empty if this line is money in.'),
          credit: field('Money that came in (deposit, credit, Cr, received). Digits only. Empty if this line is money out.'),
          balance: field('Balance after this line, exactly as printed. Empty if there is no balance column.')
        }
      }
    }
  }
};
const RULES = 'This is an Indian bank, credit card or UPI app statement. Copy values as printed and never calculate or guess. '
  + 'Include every transaction line, even repeated ones. Leave out opening balance, closing balance, totals and summary tables. '
  + 'Narrations often wrap onto the next line in the middle of a word or number: join the pieces with no space there, and keep spaces only between separate words. '
  + 'When one amount column is marked Dr or Cr, or with a sign, use that to choose debit or credit. Dates are day first.';

const KINDS = [
  { type: 'application/pdf', ext: 'pdf', starts: '%PDF' },
  { type: 'image/png', ext: 'png', starts: '\x89PNG' },
  { type: 'image/jpeg', ext: 'jpg', starts: '\xff\xd8\xff' }
];
const DONE = ['completed', 'partially_completed', 'failed', 'rejected'];
const reply = (status, body) => Response.json(body, { status });

async function sarvam(fetchImpl, key, path, init = {}) {
  const res = await fetchImpl(`https://api.sarvam.ai/doc-ai/v1/job${path}`, {
    ...init, headers: { 'api-subscription-key': key }, redirect: 'error', signal: AbortSignal.timeout(30_000)
  });
  if (!res.ok) throw Object.assign(new Error(`Sarvam answered ${res.status}`), { status: res.status });
  return res.json();
}

export async function handleExtract(request, env = process.env, fetchImpl = fetch) {
  if (!['GET', 'POST'].includes(request.method)) return reply(405, { error: 'Use POST or GET' });
  const key = ownKey(request) || env.SARVAM_API_KEY;
  if (!key) return reply(401, { error: 'Reading PDFs needs a Sarvam API key. Add yours in Settings.' });

  try {
    if (request.method === 'GET') {
      const job = new URL(request.url).searchParams.get('job') || '';
      if (!/^[\w-]{8,80}$/.test(job)) return reply(400, { error: 'Unknown job.' });
      const { status } = await sarvam(fetchImpl, key, `/${job}/status`);
      if (!DONE.includes(status)) return reply(200, { done: false });
      if (status === 'failed' || status === 'rejected') return reply(422, { error: 'Sarvam couldn’t read that file. Try the CSV from your bank.' });
      const data = await sarvam(fetchImpl, key, `/${job}/results`);
      return reply(200, { done: true, partial: status === 'partially_completed', transactions: data.result?.transactions ?? [] });
    }

    const bytes = Buffer.from(await request.arrayBuffer());
    if (!bytes.length) return reply(400, { error: 'That file is empty.' });
    if (bytes.length > MAX_FILE) return reply(413, { error: 'That file is over 4 MB. Download a shorter period and try again.' });
    const head = bytes.subarray(0, 4).toString('latin1');
    const kind = KINDS.find(k => head.startsWith(k.starts));
    if (!kind) return reply(415, { error: 'Send a PDF, PNG or JPG statement.' });
    if (kind.ext === 'pdf' && bytes.includes('/Encrypt')) {
      return reply(422, { error: 'This PDF is password-protected. Open it with your password, print or save it as a new PDF, then add that copy.' });
    }

    const form = new FormData();
    form.append('file', new Blob([bytes], { type: kind.type }), `statement.${kind.ext}`);
    form.append('schema', JSON.stringify(SCHEMA));
    form.append('instructions', RULES);
    form.append('language', 'en-IN');
    const { job_id: job } = await sarvam(fetchImpl, key, '/extract', { method: 'POST', body: form });
    return reply(202, { job });
  } catch (error) {
    console.error(error.message); // status only
    if (error.status === 401 || error.status === 403) return reply(401, { error: 'Sarvam didn’t accept the API key. Check it in Settings.' });
    if (error.status === 402) return reply(402, { error: 'The Sarvam account is out of credits.' });
    return reply(error.status === 429 ? 429 : 502, { error: 'Couldn’t read the statement right now. Try again, or use the CSV from your bank.' });
  }
}
