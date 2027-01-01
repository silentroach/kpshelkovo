import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { test } from 'node:test';

import lock from '../skills-lock.json' with { type: 'json' };
import { generatedSkillNames, generateOpenSpec, verifyGeneratedSkills } from './openspec.mjs';

const tree = (directory) =>
  readdirSync(directory, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => {
      const path = relative(directory, join(entry.parentPath, entry.name));
      return [path, readFileSync(join(directory, path))];
    })
    .sort(([a], [b]) => a.localeCompare(b));

function tempDir(t) {
  const temp = mkdtempSync(join(tmpdir(), 'agent-tooling-'));
  t.after(() => rmSync(temp, { recursive: true, force: true }));
  return temp;
}

test('project setup restores a missing workflow independently of the caller profile', (t) => {
  const temp = tempDir(t);
  const previous = process.env.XDG_CONFIG_HOME;
  try {
    const expected = join(temp, 'expected');
    const actual = join(temp, 'actual');
    mkdirSync(join(temp, 'profile/openspec'), { recursive: true });
    const profile = '{"profile":"custom","workflows":["onboard"],"delivery":"commands"}';
    writeFileSync(join(temp, 'profile/openspec/config.json'), profile);
    generateOpenSpec(expected);
    process.env.XDG_CONFIG_HOME = join(temp, 'profile');
    generateOpenSpec(actual);
    assert.deepEqual(tree(actual), tree(expected));
    rmSync(join(actual, '.agents/skills/openspec-propose'), { recursive: true });
    generateOpenSpec(actual);
    assert.deepEqual(tree(actual), tree(expected));
    assert.equal(readFileSync(join(temp, 'profile/openspec/config.json'), 'utf8'), profile);
  } finally {
    if (previous === undefined) {
      delete process.env.XDG_CONFIG_HOME;
    } else {
      process.env.XDG_CONFIG_HOME = previous;
    }
  }
});

test('external skills do not overwrite Git or OpenSpec skills', () => {
  const tracked = execFileSync('git', ['ls-files', '-z'], {
    cwd: '.agents/skills',
    encoding: 'utf8'
  });
  const reserved = new Set(generatedSkillNames);
  for (const path of tracked.split('\0')) {
    reserved.add(path.split('/')[0].toLowerCase());
  }
  for (const name of Object.keys(lock.skills)) {
    // Keep lock keys identical to the directory names normalized by skills.
    assert.match(name, /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
    assert(!reserved.has(name), `Skill directory conflict: ${name}`);
  }
});

test('generated skills reject an invalid target, unexpected or missing workflow', (t) => {
  const directory = tempDir(t);
  for (const name of generatedSkillNames) {
    mkdirSync(join(directory, name));
    writeFileSync(join(directory, name, 'SKILL.md'), 'Generated\n');
  }
  writeFileSync(join(directory, '.openspec-target'), 'opencode\n');
  assert.throws(() => verifyGeneratedSkills(directory), /Unexpected OpenSpec target/);
  writeFileSync(join(directory, '.openspec-target'), 'agents\n');
  mkdirSync(join(directory, 'openspec-unknown'));
  assert.throws(() => verifyGeneratedSkills(directory), /Unexpected OpenSpec skill/);
  rmSync(join(directory, 'openspec-unknown'), { recursive: true });
  rmSync(join(directory, generatedSkillNames[0], 'SKILL.md'));
  assert.throws(() => verifyGeneratedSkills(directory), /Missing generated skill/);
});
