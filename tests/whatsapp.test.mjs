// Run with: npm test
import assert from 'node:assert/strict';
import test from 'node:test';
import { parseInstantCommand } from '../src/lib/jarvis/commands.ts';
import { matchContact } from '../src/lib/jarvis/contacts.ts';

test('the chat the user means, or none', () => {
  const names = ['Mummy ❤️', 'Rahul Sharma', 'Rahul Office', 'Papa', 'Papa Office', 'Priya Verma', 'राहुल भाई'];
  assert.deepEqual(matchContact('mummy', names), { name: 'Mummy ❤️', exact: true });
  assert.deepEqual(matchContact('papa', names), { name: 'Papa', exact: true });
  assert.deepEqual(matchContact('priya', names), { name: 'Priya Verma', exact: false });
  assert.deepEqual(matchContact('rahul', names), { candidates: ['Rahul Sharma', 'Rahul Office'] });
  assert.deepEqual(matchContact('sharma rahul', names), { name: 'Rahul Sharma', exact: false });
  assert.deepEqual(matchContact('राहुल', names), { name: 'राहुल भाई', exact: false });
  assert.deepEqual(matchContact('ram', names), { candidates: [] });
  assert.deepEqual(matchContact('❤️', names), { candidates: [] });
  assert.deepEqual(matchContact('Amit', ['Amit', 'Amit', 'AMIT']), { name: 'Amit', exact: true });
});

test('a message request goes to the AI model, not only opens the site', () => {
  for (const text of ['whatsapp open karke mummy ko msg bhejo ki main aa raha hoon', 'jarvis whatsapp kholo rahul ko hi likh ke send kar do', 'papa ko whatsapp karo ki late ho jaunga']) {
    assert.ok(['open_app', undefined].includes(parseInstantCommand(text)?.type), text);
  }
  assert.equal(parseInstantCommand('whatsapp kholo')?.type, 'open_site');
});
