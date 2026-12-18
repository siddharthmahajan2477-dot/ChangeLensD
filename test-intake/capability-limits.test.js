import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { capabilityLimits } from '../src/navigation/capability-limits.js';

test('capability limits are centralized, read-only, and reachable from Home', () => {
  assert.equal(capabilityLimits.length, 7);
  assert.ok(Object.isFrozen(capabilityLimits));
  assert.ok(capabilityLimits.some(line => /does not deploy\.$/.test(line)));
  assert.ok(capabilityLimits.some(line => /explicitly post a draft in Jira\.$/.test(line)));
  assert.ok(capabilityLimits.some(line => /at the time of the check\.$/.test(line)));
  const source = readFileSync(new URL('../src/navigation/work-home.js', import.meta.url), 'utf8');
  assert.match(source, /button\('What ChangeLens can and cannot do', \(\) => chooseArea\('limits'\)\)/);
  const view = source.slice(source.indexOf("if (area === 'limits')"), source.indexOf("if (area === 'workspace')"));
  assert.match(view, /capabilityLimits\.map/);
  assert.doesNotMatch(view, /invoke\(/);
});