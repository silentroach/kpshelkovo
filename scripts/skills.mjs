import { execFileSync } from 'node:child_process';
import { existsSync, globSync, lstatSync, readFileSync, readdirSync } from 'node:fs';
import { basename, join } from 'node:path';

import { listSkills } from 'skills';
import { z } from 'zod';

import { generatedSkillNames, verifyGeneratedSkills } from './openspec.mjs';

const skillName = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const lockSchema = z.strictObject({
  version: z.literal(2),
  skills: z.record(
    skillName,
    z.strictObject({
      source: z.string().regex(/^[\w.-]+\/[\w.-]+$/),
      sourceType: z.literal('github'),
      ref: z.string().min(1).optional(),
      commit: z.string().regex(/^[a-f0-9]{40}$/),
      skillPath: z
        .string()
        .regex(/^(?:[\w.-]+\/)*SKILL\.md$/)
        .refine((path) => !path.split('/').includes('..')),
      computedHash: z.string().regex(/^[a-f0-9]{64}$/)
    })
  )
});

export function verifyMex(directory) {
  for (const file of ['dist/cli.js', 'dist/ui/index.html']) {
    if (!lstatSync(join(directory, file), { throwIfNoEntry: false })?.isFile()) {
      throw new Error(`Missing mex/${file}: pin standalone/mex from the plugin branch`);
    }
  }
}

export function verifyOpenCodeSkills(directory) {
  for (const path of globSync(['.opencode/skills/*/SKILL.md', '.opencode/commands/opsx-*.md'], {
    cwd: directory
  })) {
    throw new Error(`Unexpected or duplicate OpenCode workflow: ${path}`);
  }
}

function verifyDirectories(cwd, names, owned) {
  const directory = join(cwd, '.agents/skills');
  if (lstatSync(join(cwd, '.agents')).isSymbolicLink() || lstatSync(directory).isSymbolicLink()) {
    throw new Error(`Unexpected skill symlink in path: ${directory}`);
  }
  verifyGeneratedSkills(directory);
  verifyOpenCodeSkills(cwd);
  for (const name of owned) {
    if (!existsSync(join(directory, name, 'SKILL.md'))) {
      throw new Error(`Missing project-owned skill: ${name}`);
    }
  }
  const allowed = new Set([...owned, ...generatedSkillNames, '.openspec-target']);
  const [conflict] = names.intersection(allowed);
  if (conflict) {
    throw new Error(`Skill is both project-owned and external: ${conflict}`);
  }
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (allowed.has(entry.name)) {
      continue;
    }
    if (!names.has(entry.name)) {
      throw new Error(`Unexpected skill: ${entry.name}`);
    }
    const path = join(directory, entry.name);
    if (!entry.isDirectory()) {
      throw new Error(`Expected a skill directory: ${path}`);
    }
    // The CLI follows some symlinks when hashing; project copies must be self-contained.
    for (const file of readdirSync(path, { recursive: true, withFileTypes: true })) {
      if (file.isSymbolicLink()) {
        throw new Error(`Unexpected skill symlink: ${join(file.parentPath, file.name)}`);
      }
    }
  }
  return allowed;
}

export async function verifySkills(cwd, owned, beforeInstall = false) {
  const lock = lockSchema.parse(JSON.parse(readFileSync(join(cwd, 'skills-lock.json'), 'utf8')));
  const names = new Set(Object.keys(lock.skills));
  const allowed = verifyDirectories(cwd, names, owned);
  const { skills } = await listSkills({ cwd, scope: 'project', agents: ['opencode'] });
  // listSkills merges directories with the same frontmatter name into one result.
  for (const { name, targets, path } of skills) {
    if (targets.length > 1 || (names.has(name) && allowed.has(basename(path)))) {
      throw new Error(`Duplicate skill name: ${name}`);
    }
  }
  if (beforeInstall) {
    return;
  }
  for (const name of names) {
    const skill = skills.find((item) => item.name === name);
    if (skill?.status !== 'tracked' || skill.path !== join(cwd, '.agents/skills', name)) {
      throw new Error(`Missing or modified skill: ${name}`);
    }
  }
  if (lock.skills.mex) {
    verifyMex(join(cwd, '.agents/skills/mex'));
  }
}

if (import.meta.main) {
  const root = join(import.meta.dirname, '..');
  const tracked = execFileSync('git', ['ls-files', '-z', '--', '.agents/skills'], {
    cwd: root,
    encoding: 'utf8'
  });
  const owned = new Set(
    tracked
      .split('\0')
      .filter(Boolean)
      .map((path) => path.split('/')[2])
  );
  await verifySkills(root, owned, process.argv[2] === '--before-install');
}
