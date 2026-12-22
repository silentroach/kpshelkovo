import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  cpSync,
  existsSync,
  globSync,
  lstatSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, posix, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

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

// Match the skills lock v2 hash for installed regular files.
export function hashSkill(directory) {
  const files = [];
  const collect = (path) => {
    for (const entry of readdirSync(path, { withFileTypes: true })) {
      const file = join(path, entry.name);
      if (entry.isSymbolicLink()) {
        throw new Error(`Unexpected skill symlink: ${file}`);
      }
      if (entry.name === 'metadata.json') {
        continue;
      }
      if (entry.isDirectory() && ['.git', '__pycache__', '__pypackages__'].includes(entry.name)) {
        continue;
      }
      if (entry.isDirectory()) {
        collect(file);
      } else if (entry.isFile()) {
        files.push({
          path: Buffer.from(relative(directory, file).replaceAll('\\', '/')),
          content: readFileSync(file)
        });
      }
    }
  };
  collect(directory);
  const hash = createHash('sha256');
  for (const file of files.sort((a, b) => Buffer.compare(a.path, b.path))) {
    let content = file.content;
    if (!content.includes(0) && content.includes('\r\n')) {
      content = Buffer.from(content.toString('latin1').replaceAll('\r\n', '\n'), 'latin1');
    }
    hash.update(file.path).update('\0').update(String(content.length)).update('\0').update(content);
  }
  return hash.digest('hex');
}

export function verifySkillHashes(directory, skills, owned = new Set()) {
  for (const [name, entry] of Object.entries(skills)) {
    const installed = join(directory, name);
    if (!existsSync(join(installed, 'SKILL.md'))) {
      throw new Error(`Missing skill: ${name}`);
    }
    if (lstatSync(installed).isSymbolicLink() || hashSkill(installed) !== entry.computedHash) {
      throw new Error(`Skill content differs from skills-lock.json: ${name}`);
    }
    if (name === 'mex') {
      for (const file of ['dist/cli.js', 'dist/ui/index.html']) {
        if (!lstatSync(join(installed, file), { throwIfNoEntry: false })?.isFile()) {
          throw new Error(`Missing mex/${file}: pin standalone/mex from the plugin branch`);
        }
      }
    }
  }
  const extras = readdirSync(directory).filter(
    (name) => !owned.has(name) && !Object.keys(skills).includes(name)
  );
  if (extras.length) {
    throw new Error(`Unexpected skills: ${extras.join(', ')}`);
  }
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
  for (const name of names) {
    if (owned.has(name)) {
      throw new Error(`Skill is both project-owned and external: ${name}`);
    }
  }
  const local = join(root, '.agents/skills');
  for (const name of owned) {
    if (!existsSync(join(local, name, 'SKILL.md'))) {
      throw new Error(`Missing project-owned skill: ${name}`);
    }
  }
  verifyGeneratedSkills(local);
  const allowed = new Set([...owned, ...generatedSkillNames, '.openspec-target']);
  const extras = readdirSync(local).filter((name) => !allowed.has(name) && !names.includes(name));
  if (extras.length) {
    throw new Error(`Remove unconfigured project skills first: ${extras.join(', ')}`);
  }
  verifyOpenCodeSkills(root);
  if (mode === 'install') {
    const temp = mkdtempSync(join(tmpdir(), 'shelkovo-skills-'));
    try {
      const staged = join(temp, '.agents/skills');
      const groups = Map.groupBy(Object.entries(lock.skills), ([, entry]) => {
        // Standalone skills can share a name with a plugin in the same repository.
        if (entry.skillPath.startsWith('standalone/')) {
          return `https://github.com/${entry.source}/tree/${entry.commit}/${posix.dirname(entry.skillPath)}`;
        }
        return `${entry.source}#${entry.commit}`;
      });
      const cli = join(root, 'node_modules/skills/bin/cli.mjs');
      for (const [source, entries] of groups) {
        console.log(`Installing ${entries.length} skills from ${source}`);
        execFileSync(
          process.execPath,
          [
            cli,
            'add',
            source,
            '--skill',
            ...entries.map(([name]) => name),
            '--agent',
            'opencode',
            '--yes',
            '--full-depth'
          ],
          {
            cwd: temp,
            env: {
              ...process.env,
              HOME: temp,
              XDG_CONFIG_HOME: join(temp, 'config'),
              XDG_CACHE_HOME: join(temp, 'cache'),
              DISABLE_TELEMETRY: '1',
              CI: '1'
            },
            stdio: 'pipe',
            timeout: 180_000
          }
        );
      }
      verifySkillHashes(staged, lock.skills);
      for (const name of names) {
        const destination = join(local, name);
        if (existsSync(destination) && lstatSync(destination).isSymbolicLink()) {
          throw new Error(`Unexpected skill symlink: ${destination}`);
        }
        rmSync(destination, { recursive: true, force: true });
        cpSync(join(staged, name), destination, { recursive: true });
      }
    } finally {
      rmSync(temp, { recursive: true, force: true });
    }
  }
  verifySkillHashes(local, lock.skills, allowed);
  console.log(
    `Skills ${mode}: ${names.length} pinned external skills and ${owned.size} project-owned skills verified.`
  );
}
