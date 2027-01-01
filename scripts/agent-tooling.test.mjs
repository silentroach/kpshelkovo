import assert from 'node:assert/strict';
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { test } from 'node:test';

import { generatedSkillNames, generateOpenSpec, verifyGeneratedSkills } from './openspec.mjs';
import { syncExternalSkills, verifyMex, verifyOpenCodeSkills } from './skills.mjs';

const tree = (directory) =>
  readdirSync(directory, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => {
      const path = relative(directory, join(entry.parentPath, entry.name));
      return [path, readFileSync(join(directory, path))];
    })
    .sort(([a], [b]) => a.localeCompare(b));

test('project setup restores a missing workflow independently of the caller profile', () => {
  const temp = mkdtempSync(join(tmpdir(), 'openspec-test-'));
  const previous = process.env.XDG_CONFIG_HOME;
  try {
    const expected = join(temp, 'expected');
    const actual = join(temp, 'actual');
    mkdirSync(join(temp, 'profile/openspec'), { recursive: true });
    const profile = '{"profile":"custom","workflows":["onboard"],"delivery":"commands"}';
    writeFileSync(join(temp, 'profile/openspec/config.json'), profile);
    generateOpenSpec(expected);
    verifyOpenCodeSkills(expected);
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
    rmSync(temp, { recursive: true, force: true });
  }
});

// Local sources let the real CLI restore the fixtures without contacting GitHub.
function skillProject(t) {
  const temp = mkdtempSync(join(tmpdir(), 'skills-test-'));
  t.after(() => rmSync(temp, { recursive: true, force: true }));
  const directory = join(temp, '.agents/skills');
  const source = (name, computedHash) => {
    const path = join(temp, 'upstream', name);
    mkdirSync(path, { recursive: true });
    writeFileSync(
      join(path, 'SKILL.md'),
      `---\r\nname: ${name}\r\ndescription: Fixture\r\n---\r\n`
    );
    return { source: path, sourceType: 'local', computedHash };
  };
  const skills = {
    example: source('example', '8aeaf66e9261e261a4f2cca58fb08ea8e045550a4db23542bcd4d10c3ff9e0dc'),
    other: source('other', '99eb98c30fa68f2fe9c2e492d284de266326cb63a7ac8b3f2e259bf292681b72')
  };
  writeFileSync(join(skills.example.source, 'Binary'), Buffer.from([0, 13, 10]));
  const lock = { version: 2, skills };
  writeFileSync(join(temp, 'skills-lock.json'), JSON.stringify(lock));
  for (const [name, entry] of Object.entries(skills)) {
    cpSync(entry.source, join(directory, name), { recursive: true });
  }
  const allowed = new Set(['project-owned']);
  mkdirSync(join(directory, 'project-owned'));
  writeFileSync(join(directory, 'project-owned/SKILL.md'), 'Project-owned\n');
  const run = (mode) => syncExternalSkills(temp, lock, mode, allowed);
  return { temp, directory, skills, allowed, run };
}

test('only missing and changed skills require a source; check leaves them untouched', async (t) => {
  const { directory, skills, run } = skillProject(t);
  rmSync(skills.other.source, { recursive: true });
  writeFileSync(join(directory, 'other/metadata.json'), '{}\n');
  const binary = join(directory, 'example/Binary');
  await run('install');
  writeFileSync(binary, 'Altered\n');
  await assert.rejects(run('check'), /Missing or modified skills: example/);
  assert.equal(readFileSync(binary, 'utf8'), 'Altered\n');
  await run('install');
  assert.deepEqual(readFileSync(binary), Buffer.from([0, 13, 10]));
  rmSync(join(directory, 'example/SKILL.md'));
  await assert.rejects(run('check'), /Missing or modified skills: example/);
  await run('install');
  await run('check');
});

test('a source hash mismatch leaves the other working copy and lock untouched', async (t) => {
  const { temp, directory, skills, run } = skillProject(t);
  writeFileSync(join(directory, 'example/SKILL.md'), 'Local changes\n');
  rmSync(join(directory, 'other'), { recursive: true });
  writeFileSync(join(skills.other.source, 'extra'), 'Unpinned content\n');
  const before = tree(temp);
  await assert.rejects(run('install'), /Command failed/);
  assert.deepEqual(tree(temp), before);
});

test('unconfigured directories, conflicting names and symlinks stop installation', async (t) => {
  const { directory, allowed, run } = skillProject(t);
  mkdirSync(join(directory, 'unexpected'));
  await assert.rejects(run('check'), /Unexpected skill: unexpected/);
  await assert.rejects(run('install'), /Unexpected skill: unexpected/);
  rmSync(join(directory, 'unexpected'), { recursive: true });
  allowed.add('example');
  await assert.rejects(run('install'), /both project-owned and external/);
  allowed.delete('example');
  symlinkSync('SKILL.md', join(directory, 'example/alias'));
  await assert.rejects(run('install'), /Unexpected skill symlink/);
});

test('duplicate skill names cannot trigger replacement of a matching copy', async (t) => {
  const { directory, run } = skillProject(t);
  const other = join(directory, 'other/SKILL.md');
  cpSync(other, join(directory, 'example/SKILL.md'));
  const before = tree(directory);
  await assert.rejects(run('check'), /Duplicate skill name: other/);
  await assert.rejects(run('install'), /Duplicate skill name: other/);
  assert.deepEqual(tree(directory), before);
  cpSync(other, join(directory, 'project-owned/SKILL.md'));
  rmSync(join(directory, 'other'), { recursive: true });
  rmSync(join(directory, 'example'), { recursive: true });
  await assert.rejects(run('install'), /Duplicate skill name: other/);
});

test('duplicate OpenCode skills and commands are rejected', (t) => {
  const temp = mkdtempSync(join(tmpdir(), 'opencode-test-'));
  t.after(() => rmSync(temp, { recursive: true, force: true }));
  const stale = join(temp, '.opencode/skills/ask-matt');
  mkdirSync(stale, { recursive: true });
  writeFileSync(join(stale, 'SKILL.md'), 'Old process');
  assert.throws(() => verifyOpenCodeSkills(temp), /Unexpected or duplicate/);
  rmSync(join(temp, '.opencode/skills'), { recursive: true });
  mkdirSync(join(temp, '.opencode/commands'));
  writeFileSync(join(temp, '.opencode/commands/opsx-apply.md'), 'Old command');
  assert.throws(() => verifyOpenCodeSkills(temp), /Unexpected or duplicate/);
});

test('mex needs a built CLI and UI', (t) => {
  const mex = mkdtempSync(join(tmpdir(), 'mex-test-'));
  t.after(() => rmSync(mex, { recursive: true, force: true }));
  mkdirSync(join(mex, 'dist/ui'), { recursive: true });
  assert.throws(() => verifyMex(mex), /Missing mex\/dist\/cli\.js/);
  writeFileSync(join(mex, 'dist/cli.js'), 'export {};');
  assert.throws(() => verifyMex(mex), /Missing mex\/dist\/ui\/index\.html/);
  writeFileSync(join(mex, 'dist/ui/index.html'), '<main></main>');
  verifyMex(mex);
});

test('generated skills coexist with pinned skills without accepting unknown workflows', async (t) => {
  const { directory, allowed, run } = skillProject(t);
  for (const name of generatedSkillNames) {
    allowed.add(name);
    mkdirSync(join(directory, name), { recursive: true });
    writeFileSync(join(directory, name, 'SKILL.md'), 'Generated\n');
  }
  allowed.add('.openspec-target');
  writeFileSync(join(directory, '.openspec-target'), 'agents\n');
  verifyGeneratedSkills(directory);
  writeFileSync(join(directory, '.openspec-target'), 'opencode\n');
  assert.throws(() => verifyGeneratedSkills(directory), /Unexpected OpenSpec target/);
  writeFileSync(join(directory, '.openspec-target'), 'agents\n');
  await run('check');
  mkdirSync(join(directory, 'openspec-unknown'));
  assert.throws(() => verifyGeneratedSkills(directory), /Unexpected OpenSpec skill/);
  rmSync(join(directory, 'openspec-unknown'), { recursive: true });
  rmSync(join(directory, generatedSkillNames[0], 'SKILL.md'));
  assert.throws(() => verifyGeneratedSkills(directory), /Missing generated skill/);
});
