// Encrypts bank/questions.json into data/bank.enc.json.
// Usage: SQ_PASS="YOUR-PASSPHRASE" node tools/encrypt-bank.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { encryptJSON, decryptJSON } from '../js/engine/crypto.js';

const pass = process.env.SQ_PASS;
if (!pass) { console.error('Set SQ_PASS to the teacher passphrase.'); process.exit(1); }
const bank = JSON.parse(readFileSync(new URL('../bank/questions.json', import.meta.url), 'utf8'));
const payload = await encryptJSON(bank, pass);
const back = await decryptJSON(payload, pass);
if (back.questions.length !== bank.questions.length) throw new Error('round-trip failed');
writeFileSync(new URL('../data/bank.enc.json', import.meta.url), JSON.stringify(payload));
console.log('Encrypted', bank.questions.length, 'questions → data/bank.enc.json');
