import assert from 'node:assert/strict';
import {
  copyFileSync,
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
import { verifyMex, verifyOpenCodeSkills, verifySkills } from './skills.mjs';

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
  }
});

function skillProject(t) {
  const temp = tempDir(t);
  const directory = join(temp, '.agents/skills');
  const owned = new Set(['project-owned']);
  for (const name of [...generatedSkillNames, ...owned, 'example']) {
    const path = join(directory, name);
    mkdirSync(path, { recursive: true });
    writeFileSync(join(path, 'SKILL.md'), `---\nname: ${name}\ndescription: Fixture\n---\n`);
  }
  writeFileSync(join(directory, '.openspec-target'), 'agents\n');
  const example = {
    source: 'owner/repo',
    sourceType: 'github',
    commit: 'a'.repeat(40),
    skillPath: 'SKILL.md',
    computedHash: '8507cabfd41a4aebd048184dd76934090de97dd11428e1bcc09f7f601a189d87'
  };
  const lock = { version: 2, skills: { example } };
  writeFileSync(join(temp, 'skills-lock.json'), JSON.stringify(lock));
  return { directory, owned, check: (beforeInstall) => verifySkills(temp, owned, beforeInstall) };
}

test('only the pre-install check allows missing and modified external skills', async (t) => {
  const { directory, check } = skillProject(t);
  const file = join(directory, 'example/SKILL.md');
  await check();
  writeFileSync(join(directory, 'example/extra'), 'Local changes');
  await assert.rejects(check(), /Missing or modified skill: example/);
  await check(true);
  rmSync(file);
  await assert.rejects(check(), /Missing or modified skill: example/);
  await check(true);
});

test('unconfigured directories, conflicting names and symlinks stop installation', async (t) => {
  const { directory, owned, check } = skillProject(t);
  mkdirSync(join(directory, 'unexpected'));
  await assert.rejects(check(true), /Unexpected skill: unexpected/);
  rmSync(join(directory, 'unexpected'), { recursive: true });
  owned.add('example');
  await assert.rejects(check(true), /both project-owned and external/);
  owned.delete('example');
  symlinkSync('SKILL.md', join(directory, 'example/alias'));
  await assert.rejects(check(true), /Unexpected skill symlink/);
});

test('a project-owned skill cannot claim the name of an external skill', async (t) => {
  const { directory, check } = skillProject(t);
  copyFileSync(join(directory, 'example/SKILL.md'), join(directory, 'project-owned/SKILL.md'));
  await assert.rejects(check(true), /Duplicate skill name: example/);
  rmSync(join(directory, 'example'), { recursive: true });
  await assert.rejects(check(true), /Duplicate skill name: example/);
});

test('duplicate OpenCode skills and commands are rejected', (t) => {
  const temp = tempDir(t);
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
  const mex = tempDir(t);
  mkdirSync(join(mex, 'dist/ui'), { recursive: true });
  assert.throws(() => verifyMex(mex), /Missing mex\/dist\/cli\.js/);
  writeFileSync(join(mex, 'dist/cli.js'), 'export {};');
  assert.throws(() => verifyMex(mex), /Missing mex\/dist\/ui\/index\.html/);
  writeFileSync(join(mex, 'dist/ui/index.html'), '<main></main>');
  verifyMex(mex);
});

test('generated skills reject an invalid target, unexpected or missing workflow', (t) => {
  const { directory } = skillProject(t);
  writeFileSync(join(directory, '.openspec-target'), 'opencode\n');
  assert.throws(() => verifyGeneratedSkills(directory), /Unexpected OpenSpec target/);
  writeFileSync(join(directory, '.openspec-target'), 'agents\n');
  mkdirSync(join(directory, 'openspec-unknown'));
  assert.throws(() => verifyGeneratedSkills(directory), /Unexpected OpenSpec skill/);
  rmSync(join(directory, 'openspec-unknown'), { recursive: true });
  rmSync(join(directory, generatedSkillNames[0], 'SKILL.md'));
  assert.throws(() => verifyGeneratedSkills(directory), /Missing generated skill/);
});
