import { execFileSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  globSync,
  lstatSync,
  mkdtempDisposableSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { listSkills } from 'skills';
import { z } from 'zod';

import { generatedSkillNames, verifyGeneratedSkills } from './openspec.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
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

function verifySkillDirectories(cwd, names, allowed) {
  const directory = join(cwd, '.agents/skills');
  if (lstatSync(join(cwd, '.agents')).isSymbolicLink() || lstatSync(directory).isSymbolicLink()) {
    throw new Error(`Unexpected skill symlink in path: ${directory}`);
  }
  const conflict = names.find((name) => allowed.has(name));
  if (conflict) {
    throw new Error(`Skill is both project-owned and external: ${conflict}`);
  }
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (allowed.has(entry.name)) {
      continue;
    }
    if (!names.includes(entry.name)) {
      throw new Error(`Unexpected skill: ${entry.name}`);
    }
    const path = join(directory, entry.name);
    if (!entry.isDirectory()) {
      throw new Error(`Expected a skill directory: ${path}`);
    }
    // The CLI follows some symlinks when hashing; project copies must be self-contained.
    const link = readdirSync(path, { recursive: true, withFileTypes: true }).find((file) =>
      file.isSymbolicLink()
    );
    if (link) {
      throw new Error(`Unexpected skill symlink: ${join(link.parentPath, link.name)}`);
    }
  }
}

async function skillsToRestore(cwd, names, allowed = new Set()) {
  verifySkillDirectories(cwd, names, allowed);
  const directory = join(cwd, '.agents/skills');
  const { skills } = await listSkills({ cwd, scope: 'project', agents: ['opencode'] });
  const pending = new Set(names);
  for (const { name, targets, status, path } of skills) {
    // listSkills merges directories with the same frontmatter name into one result.
    if (targets.length > 1 || (names.includes(name) && allowed.has(basename(path)))) {
      throw new Error(`Duplicate skill name: ${name}`);
    }
    if (status === 'tracked' && path === join(directory, name)) {
      if (name === 'mex') {
        verifyMex(path);
      }
      pending.delete(name);
    }
  }
  return [...pending];
}

function requireComplete(pending) {
  if (pending.length) {
    throw new Error(`Missing or modified skills: ${pending.join(', ')}`);
  }
}

async function restoreSkills(cwd, lock, pending) {
  // A failed source does not stop the CLI from installing the others.
  using temp = mkdtempDisposableSync(join(tmpdir(), 'shelkovo-skills-'));
  const skills = Object.fromEntries(pending.map((name) => [name, lock.skills[name]]));
  writeFileSync(
    join(temp.path, 'skills-lock.json'),
    JSON.stringify({ version: lock.version, skills })
  );
  const cli = fileURLToPath(import.meta.resolve('skills/bin/cli.mjs'));
  execFileSync(
    process.execPath,
    [cli, 'install', '--agent', 'opencode', '--frozen-lockfile', '--no-config'],
    {
      cwd: temp.path,
      env: {
        ...process.env,
        HOME: temp.path,
        XDG_CONFIG_HOME: join(temp.path, 'config'),
        XDG_CACHE_HOME: join(temp.path, 'cache'),
        DISABLE_TELEMETRY: '1',
        CI: 'true'
      },
      stdio: 'inherit'
    }
  );
  requireComplete(await skillsToRestore(temp.path, pending));
  for (const name of pending) {
    const destination = join(cwd, '.agents/skills', name);
    rmSync(destination, { recursive: true, force: true });
    cpSync(join(temp.path, '.agents/skills', name), destination, { recursive: true });
  }
}

export async function syncExternalSkills(cwd, lock, mode, allowed) {
  const names = Object.keys(lock.skills);
  let pending = await skillsToRestore(cwd, names, allowed);
  if (mode === 'install' && pending.length) {
    await restoreSkills(cwd, lock, pending);
    pending = await skillsToRestore(cwd, names, allowed);
  }
  requireComplete(pending);
}

export function verifyOpenCodeSkills(directory) {
  for (const path of globSync(['.opencode/skills/*/SKILL.md', '.opencode/commands/opsx-*.md'], {
    cwd: directory
  })) {
    throw new Error(`Unexpected or duplicate OpenCode workflow: ${path}`);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const mode = process.argv[2];
  if (!['install', 'check'].includes(mode)) {
    throw new Error('Use: node scripts/skills.mjs install|check');
  }
  const lock = lockSchema.parse(JSON.parse(readFileSync(join(root, 'skills-lock.json'), 'utf8')));
  const names = Object.keys(lock.skills);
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
  const local = join(root, '.agents/skills');
  for (const name of owned) {
    if (!existsSync(join(local, name, 'SKILL.md'))) {
      throw new Error(`Missing project-owned skill: ${name}`);
    }
  }
  verifyGeneratedSkills(local);
  const allowed = new Set([...owned, ...generatedSkillNames, '.openspec-target']);
  verifyOpenCodeSkills(root);
  await syncExternalSkills(root, lock, mode, allowed);
  console.log(
    `Skills ${mode}: ${names.length} pinned external skills and ${owned.size} project-owned skills verified.`
  );
}
