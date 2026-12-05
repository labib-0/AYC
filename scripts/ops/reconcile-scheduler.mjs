#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const BEGIN = '# BEGIN AYAAN MANAGED SCHEDULER';
const END = '# END AYAAN MANAGED SCHEDULER';
const PHP = '/usr/bin/php8.4';
const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const activeLines = (text) => text.split('\n').filter((line) => line.trim() && !line.trimStart().startsWith('#'));
const isScheduler = (line) => /\bschedule:(?:run|work)\b/.test(line);

function safePath(value) {
  if (!path.isAbsolute(value) || !/^\/[A-Za-z0-9_./-]+$/.test(value) || path.resolve(value) !== value) {
    throw new Error('Scheduler paths must be normalized absolute paths without shell or cron metacharacters.');
  }
  return value;
}

export function planCrontab(existing, appDir) {
  safePath(appDir);
  const command = `* * * * * cd ${appDir}/current/backend && ${PHP} artisan schedule:run >> /dev/null 2>&1`;
  const known = new RegExp(`^\\s*\\*\\s+\\*\\s+\\*\\s+\\*\\s+\\*\\s+cd\\s+${escapeRegex(appDir)}/(?:current/)?backend\\s*&&\\s+(?:/usr/bin/)?php(?:8\\.4)?\\s+artisan\\s+schedule:run(?:\\s+--no-interaction)?\\s*>>?\\s*/dev/null\\s+2>&1\\s*$`);
  const lines = existing.split('\n');
  if (lines.at(-1) === '') lines.pop();
  const kept = [];
  let managed = false;
  for (const line of lines) {
    if (line === BEGIN) {
      if (managed) throw new Error('Ambiguous nested AYAAN scheduler block.');
      managed = true;
      continue;
    }
    if (line === END) {
      if (!managed) throw new Error('Unmatched AYAAN scheduler block marker.');
      managed = false;
      continue;
    }
    if (known.test(line)) continue;
    if (managed) throw new Error('Unrecognized content inside the AYAAN scheduler block; preserve it for inspection.');
    if (isScheduler(line) && !line.trimStart().startsWith('#') && (line.includes(appDir) || !/\bcd\s+\//.test(line))) {
      throw new Error('An unrecognized or ambiguous scheduler entry exists; no crontab changes were made.');
    }
    kept.push(line);
  }
  if (managed) throw new Error('Unclosed AYAAN scheduler block.');
  return [...kept, BEGIN, command, END, ''].join('\n');
}

export function verifySchedules(text) {
  let schedules;
  try { schedules = JSON.parse(text); } catch { throw new Error('Candidate schedule:list did not return valid JSON.'); }
  if (!Array.isArray(schedules)) throw new Error('Candidate schedule:list must return an array.');
  for (const [name, expression] of [['products:expire', '* * * * *'], ['products:purge-trash', '10 2 * * *']]) {
    const matches = schedules.filter((entry) => typeof entry.command === 'string' && new RegExp(`(?:^|\\s)${name}(?:\\s|$)`).test(entry.command));
    if (matches.length !== 1 || matches[0].expression?.trim().replace(/\s+/g, ' ') !== expression || (name === 'products:purge-trash' && matches[0].timezone !== 'Asia/Dhaka') || matches[0].on_one_server !== true) {
      throw new Error(`Candidate scheduler does not contain exactly the expected ${name} schedule and single-server lock.`);
    }
  }
}

function execute(command, args, options = {}) {
  return spawnSync(command, args, { encoding: 'utf8', timeout: 30000, maxBuffer: 4 * 1024 * 1024, ...options });
}

function requireSuccess(result, message) {
  if (result.status !== 0 || result.error) throw new Error(message);
  return result.stdout ?? '';
}

function readCrontab(run) {
  const result = run('crontab', ['-l'], { env: { ...process.env, LC_ALL: 'C' } });
  if (result.status === 0 && !result.error) return result.stdout ?? '';
  if (result.status === 1 && !result.error && (result.stderr ?? '').trim() === 'no crontab for ayaan') return '';
  throw new Error('Cannot read the ayaan crontab; refusing to replace an unknown existing configuration.');
}

function inspectOtherSchedulers(appDir, run, systemCrontab, systemCronDir) {
  const files = [];
  if (fs.existsSync(systemCrontab)) files.push(systemCrontab);
  if (fs.existsSync(systemCronDir)) {
    for (const entry of fs.readdirSync(systemCronDir, { withFileTypes: true })) {
      if (entry.isFile() || entry.isSymbolicLink()) files.push(path.join(systemCronDir, entry.name));
    }
  }
  for (const file of files) {
    const content = fs.readFileSync(file, 'utf8');
    if (activeLines(content).some((line) => isScheduler(line) && (line.includes(appDir) || /\bayaan\b/.test(line)))) {
      throw new Error('A system crontab also configures an AYAAN scheduler; resolve the duplicate before deployment.');
    }
  }
  const processes = requireSuccess(run('ps', ['-u', 'ayaan', '-o', 'args=']), 'Cannot inspect the application scheduler processes.');
  if (/\bartisan\s+schedule:work\b/.test(processes)) {
    throw new Error('An ayaan schedule:work process is active; do not install a duplicate cron scheduler.');
  }
  const timers = requireSuccess(run('systemctl', ['list-units', '--type=timer', '--state=active', '--plain', '--no-legend', '--no-pager']), 'Cannot inspect active systemd timers.');
  for (const line of timers.trim().split('\n').filter(Boolean)) {
    const timer = line.trim().split(/\s+/)[0];
    if (!/^[A-Za-z0-9@_.:-]+\.timer$/.test(timer)) throw new Error('Cannot safely identify an active systemd timer.');
    const unit = requireSuccess(run('systemctl', ['show', timer, '--property=Unit', '--value']), 'Cannot inspect a systemd timer target.').trim();
    if (!/^[A-Za-z0-9@_.:-]+\.service$/.test(unit)) throw new Error('Cannot safely identify a timer service.');
    const command = requireSuccess(run('systemctl', ['show', unit, '--property=ExecStart', '--value']), 'Cannot inspect a systemd timer command.');
    if (isScheduler(command)) {
      const workingDirectory = requireSuccess(run('systemctl', ['show', unit, '--property=WorkingDirectory', '--value']), 'Cannot inspect the scheduler service working directory.').trim();
      const user = requireSuccess(run('systemctl', ['show', unit, '--property=User', '--value']), 'Cannot inspect the scheduler service account.').trim();
      if (command.includes(appDir) || /\bayaan\b/.test(command) || workingDirectory === appDir || workingDirectory.startsWith(`${appDir}/`) || user === 'ayaan') {
        throw new Error('An active systemd timer also runs the AYAAN scheduler; resolve the duplicate before deployment.');
      }
    }
  }
}

export function reconcileScheduler({ appDir, candidateDir, apply = false, run = execute, username = os.userInfo().username, systemCrontab = '/etc/crontab', systemCronDir = '/etc/cron.d' }) {
  if (username !== 'ayaan') throw new Error('Scheduler reconciliation must run as the ayaan application user.');
  safePath(appDir);
  safePath(candidateDir);
  const releaseRoot = `${fs.realpathSync(path.join(appDir, 'releases'))}${path.sep}`;
  if (!fs.lstatSync(path.join(appDir, 'current')).isSymbolicLink() || !fs.realpathSync(path.join(appDir, 'current')).startsWith(releaseRoot) || !fs.realpathSync(candidateDir).startsWith(releaseRoot)) {
    throw new Error('Scheduler reconciliation requires the shared-release layout and a candidate inside releases/.');
  }
  if (!fs.statSync(path.join(candidateDir, 'backend', 'artisan')).isFile() || !fs.statSync(path.join(appDir, 'shared')).isDirectory()) {
    throw new Error('Candidate Artisan or shared storage is missing.');
  }
  const version = requireSuccess(run(PHP, ['--version']), 'PHP 8.4 is unavailable for the scheduler.');
  if (!/^PHP 8\.4\./m.test(version)) throw new Error('Scheduler requires the PHP 8.4 executable.');
  requireSuccess(run('systemctl', ['is-active', '--quiet', 'cron']), 'The cron daemon is not active; deployment cannot enable scheduled product lifecycle actions.');
  // Omit --timezone so JSON reports each event's actual execution timezone.
  const schedules = requireSuccess(run(PHP, ['artisan', 'schedule:list', '--json', '--no-ansi'], { cwd: path.join(candidateDir, 'backend') }), 'Cannot inspect candidate schedules; no scheduler changes were made.');
  verifySchedules(schedules);
  inspectOtherSchedulers(appDir, run, systemCrontab, systemCronDir);
  const before = readCrontab(run);
  const planned = planCrontab(before, appDir);
  if (before === planned) return { changed: false, applied: false };
  if (!apply) return { changed: true, applied: false };

  const backupDir = fs.mkdtempSync(path.join(appDir, 'shared', 'scheduler-crontab-'));
  fs.chmodSync(backupDir, 0o700);
  const backupPath = path.join(backupDir, 'before.crontab');
  const candidatePath = path.join(backupDir, 'after.crontab');
  fs.writeFileSync(backupPath, before, { mode: 0o600, flag: 'wx' });
  fs.writeFileSync(candidatePath, planned, { mode: 0o600, flag: 'wx' });
  if (readCrontab(run) !== before) throw new Error('Crontab changed during reconciliation; preserving concurrent edits and aborting.');
  requireSuccess(run('crontab', [candidatePath]), 'Could not install the scoped scheduler update; the prior crontab backup is preserved.');
  if (readCrontab(run) !== planned) throw new Error('Installed crontab differs from the reviewed update; inspect it before retrying.');
  return { changed: true, applied: true, backupPath };
}

function main() {
  let appDir = '/var/www/ayaan';
  let candidateDir;
  let apply = false;
  const args = process.argv.slice(2);
  while (args.length) {
    const arg = args.shift();
    if (arg === '--execute') apply = true;
    else if (arg === '--check') apply = false;
    else if (arg === '--app-dir' && args[0]) appDir = args.shift();
    else if (arg === '--candidate-dir' && args[0]) candidateDir = args.shift();
    else throw new Error('Usage: reconcile-scheduler.mjs --candidate-dir PATH [--app-dir PATH] [--check|--execute]');
  }
  if (!candidateDir) throw new Error('The candidate release directory is required.');
  const result = reconcileScheduler({ appDir, candidateDir, apply });
  if (result.changed && !apply) throw new Error('AYAAN scheduler requires scoped reconciliation; rerun with --execute after reviewing the configuration.');
  console.log(result.applied ? 'AYAAN scheduler reconciled and verified; prior crontab backed up privately.' : 'AYAAN scheduler already matches the verified release configuration.');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main(); } catch (error) {
    console.error(`Scheduler reconciliation failed: ${error.message}`);
    process.exitCode = 1;
  }
}
