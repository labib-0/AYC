import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { planCrontab, verifySchedules, reconcileScheduler } from '../scripts/ops/reconcile-scheduler.mjs';

const ROOT = process.cwd();
const SCRIPT = path.join(ROOT, 'scripts/deploy-production.sh');
const schedules = () => [
  { command: 'php artisan products:expire', expression: '* * * * *', timezone: 'UTC', on_one_server: true },
  { command: 'php artisan products:purge-trash', expression: '10 2 * * *', timezone: 'Asia/Dhaka', on_one_server: true },
];

function fixture(t) {
  const appDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ayc-scheduler-'));
  t.after(() => fs.rmSync(appDir, { recursive: true, force: true }));
  const candidateDir = path.join(appDir, 'releases/candidate');
  const previousDir = path.join(appDir, 'releases/previous');
  for (const dir of [candidateDir, previousDir]) fs.mkdirSync(path.join(dir, 'backend'), { recursive: true });
  fs.writeFileSync(path.join(candidateDir, 'backend/artisan'), '<?php');
  fs.mkdirSync(path.join(appDir, 'shared'));
  fs.symlinkSync(previousDir, path.join(appDir, 'current'));
  fs.writeFileSync(path.join(appDir, 'releases/CURRENT_RELEASE'), 'previous\n');
  const systemCrontab = path.join(appDir, 'system.crontab');
  const systemCronDir = path.join(appDir, 'cron.d');
  fs.writeFileSync(systemCrontab, '');
  fs.mkdirSync(systemCronDir);
  const state = {
    table: `MAILTO=ops@example.invalid\n0 3 * * * /usr/local/bin/unrelated-backup\n* * * * * cd ${appDir}/backend && php artisan schedule:run >> /dev/null 2>&1\n`,
    calls: [], reads: 0, installs: 0, schedule: schedules(),
  };
  const run = (command, args, options = {}) => {
    state.calls.push({ command, args, options });
    if (state.override) {
      const result = state.override(command, args, options);
      if (result) return result;
    }
    if (command === '/usr/bin/php8.4') return { status: 0, stdout: args[0] === '--version' ? 'PHP 8.4.15 (cli)\n' : JSON.stringify(state.schedule), stderr: '' };
    if (command === 'systemctl' || command === 'ps') return { status: 0, stdout: '', stderr: '' };
    if (command === 'crontab' && args[0] === '-l') {
      state.reads++;
      return { status: 0, stdout: state.table, stderr: '' };
    }
    if (command === 'crontab') {
      state.installs++;
      state.table = fs.readFileSync(args[0], 'utf8');
      return { status: 0, stdout: '', stderr: '' };
    }
    throw new Error(`Unexpected fixture command ${command}`);
  };
  return { appDir, candidateDir, previousDir, state, options: { appDir, candidateDir, username: 'ayaan', run, systemCrontab, systemCronDir } };
}

test('scheduler update preserves unrelated jobs and variables while replacing legacy and duplicate AYAAN entries', () => {
  const untouched = 'MAILTO=secret@example.invalid\n# retain this comment\n0 3 * * * /usr/local/bin/backup\n* * * * * cd /srv/other/backend && php artisan schedule:run >> /dev/null 2>&1\n';
  const original = `${untouched}* * * * * cd /var/www/ayaan/backend && php artisan schedule:run >> /dev/null 2>&1\n* * * * * cd /var/www/ayaan/current/backend && /usr/bin/php8.4 artisan schedule:run >> /dev/null 2>&1\n`;
  const planned = planCrontab(original, '/var/www/ayaan');
  assert.ok(planned.startsWith(untouched));
  assert.equal(planned.match(/cd \/var\/www\/ayaan\//g).length, 1);
  assert.match(planned, /current\/backend && \/usr\/bin\/php8\.4 artisan schedule:run/);
  assert.equal(planCrontab(planned, '/var/www/ayaan'), planned, 'Second application is idempotent');
});

test('ambiguous scheduler commands and malformed managed blocks fail without producing replacement content', () => {
  for (const table of [
    '* * * * * cd /var/www/ayaan/backend; php artisan schedule:run\n',
    '* * * * * php artisan schedule:run\n',
    '# BEGIN AYAAN MANAGED SCHEDULER\n0 1 * * * preserve-me\n# END AYAAN MANAGED SCHEDULER\n',
    '# BEGIN AYAAN MANAGED SCHEDULER\n',
  ]) assert.throws(() => planCrontab(table, '/var/www/ayaan'));
  assert.throws(() => planCrontab('', '/var/www/ayaan%bad'));
});

test('candidate schedule inspection requires both correct Dhaka schedules and single-server locks', () => {
  verifySchedules(JSON.stringify(schedules()));
  for (const mutation of [
    (entries) => entries.pop(),
    (entries) => entries.push(entries[0]),
    (entries) => { entries[1].expression = '10 8 * * *'; },
    (entries) => { entries[1].timezone = 'UTC'; },
    (entries) => { entries[0].on_one_server = false; },
  ]) {
    const entries = schedules();
    mutation(entries);
    assert.throws(() => verifySchedules(JSON.stringify(entries)));
  }
});

test('reconciliation writes a private backup, installs a scoped update, and reads it back', (t) => {
  const f = fixture(t);
  const before = f.state.table;
  const result = reconcileScheduler({ ...f.options, apply: true });
  assert.equal(result.applied, true);
  assert.equal(f.state.installs, 1);
  assert.equal(fs.readFileSync(result.backupPath, 'utf8'), before);
  assert.equal(fs.statSync(result.backupPath).mode & 0o777, 0o600);
  assert.equal(fs.statSync(path.dirname(result.backupPath)).mode & 0o777, 0o700);
  assert.ok(f.state.table.startsWith('MAILTO=ops@example.invalid\n0 3 * * * /usr/local/bin/unrelated-backup\n'));
  assert.equal(reconcileScheduler({ ...f.options, apply: true }).changed, false);
  assert.equal(f.state.installs, 1);
  const inspection = f.state.calls.find(({ args }) => args.includes('schedule:list'));
  assert.equal(inspection.options.cwd, path.join(f.candidateDir, 'backend'));
  assert.ok(inspection.args.includes('--json'));
  assert.ok(!inspection.args.some((arg) => arg.startsWith('--timezone')), 'Inspect the native event timezone, not a display conversion');
  assert.ok(!f.state.calls.some(({ args }) => args.includes('products:expire') || args.includes('products:purge-trash') || args.includes('schedule:run')));
});

test('check mode does not alter crontab or create backup files', (t) => {
  const f = fixture(t);
  assert.equal(reconcileScheduler(f.options).changed, true);
  assert.equal(f.state.installs, 0);
  assert.deepEqual(fs.readdirSync(path.join(f.appDir, 'shared')), []);
});

test('wrong account and inactive cron stop before any scheduler installation', (t) => {
  const f = fixture(t);
  assert.throws(() => reconcileScheduler({ ...f.options, username: 'root', apply: true }), /ayaan application user/);
  assert.equal(f.state.calls.length, 0);
  f.state.override = (command, args) => command === 'systemctl' && args[0] === 'is-active' ? { status: 3 } : null;
  assert.throws(() => reconcileScheduler({ ...f.options, apply: true }), /cron daemon is not active/);
  assert.equal(f.state.installs, 0);
});

test('a crontab permission failure is never treated as an empty table', (t) => {
  const f = fixture(t);
  f.state.override = (command, args) => command === 'crontab' && args[0] === '-l' ? { status: 1, stderr: 'You are not allowed to use this program' } : null;
  assert.throws(() => reconcileScheduler({ ...f.options, apply: true }), /Cannot read the ayaan crontab/);
  assert.equal(f.state.installs, 0);
});

test('an explicitly absent ayaan crontab can be created', (t) => {
  const f = fixture(t);
  f.state.override = (command, args) => command === 'crontab' && args[0] === '-l' && !f.state.installs ? { status: 1, stderr: 'no crontab for ayaan\n' } : null;
  const result = reconcileScheduler({ ...f.options, apply: true });
  assert.equal(fs.readFileSync(result.backupPath, 'utf8'), '');
  assert.equal(f.state.installs, 1);
});

test('a concurrent crontab edit is preserved instead of overwritten', (t) => {
  const f = fixture(t);
  f.state.override = (command, args) => command === 'crontab' && args[0] === '-l' && f.state.reads === 1 ? { status: 0, stdout: `${f.state.table}0 4 * * * new-human-job\n` } : null;
  assert.throws(() => reconcileScheduler({ ...f.options, apply: true }), /Crontab changed/);
  assert.equal(f.state.installs, 0);
});

test('failed installation and unexpected readback cannot report success', (t) => {
  const f = fixture(t);
  f.state.override = (command, args) => command === 'crontab' && args[0] !== '-l' ? { status: 1 } : null;
  assert.throws(() => reconcileScheduler({ ...f.options, apply: true }), /Could not install/);
  f.state.override = (command, args) => command === 'crontab' && args[0] === '-l' && f.state.installs ? { status: 0, stdout: '0 0 * * * unexpected\n' } : null;
  assert.throws(() => reconcileScheduler({ ...f.options, apply: true }), /Installed crontab differs/);
});

test('system cron and active systemd scheduler duplicates block reconciliation', (t) => {
  const f = fixture(t);
  fs.writeFileSync(f.options.systemCrontab, `* * * * * ayaan cd ${f.appDir}/backend && php artisan schedule:run\n`);
  assert.throws(() => reconcileScheduler({ ...f.options, apply: true }), /system crontab also/);
  fs.writeFileSync(f.options.systemCrontab, '');
  f.state.override = (command, args) => {
    if (command !== 'systemctl') return null;
    if (args[0] === 'list-units') return { status: 0, stdout: 'ayaan.timer loaded active waiting Scheduler\n' };
    if (args.includes('--property=Unit')) return { status: 0, stdout: 'ayaan.service\n' };
    if (args.includes('--property=ExecStart')) return { status: 0, stdout: `/usr/bin/php8.4 ${f.appDir}/current/backend/artisan schedule:run` };
    return null;
  };
  assert.throws(() => reconcileScheduler({ ...f.options, apply: true }), /systemd timer also/);
  assert.equal(f.state.installs, 0);
});

test('a persistent schedule:work process blocks duplicate cron installation', (t) => {
  const f = fixture(t);
  f.state.override = (command) => command === 'ps' ? { status: 0, stdout: 'php artisan schedule:work\n' } : null;
  assert.throws(() => reconcileScheduler({ ...f.options, apply: true }), /schedule:work process/);
  assert.equal(f.state.installs, 0);
});

test('generic systemd units with relative artisan commands are identified by their working directory', (t) => {
  const f = fixture(t);
  f.state.override = (command, args) => {
    if (command !== 'systemctl') return null;
    if (args[0] === 'list-units') return { status: 0, stdout: 'scheduler.timer loaded active waiting Scheduler\n' };
    if (args.includes('--property=Unit')) return { status: 0, stdout: 'scheduler.service\n' };
    if (args.includes('--property=ExecStart')) return { status: 0, stdout: '/usr/bin/php8.4 artisan schedule:run' };
    if (args.includes('--property=WorkingDirectory')) return { status: 0, stdout: `${f.appDir}/current/backend\n` };
    if (args.includes('--property=User')) return { status: 0, stdout: 'www-data\n' };
    return null;
  };
  assert.throws(() => reconcileScheduler({ ...f.options, apply: true }), /systemd timer also/);
  assert.equal(f.state.installs, 0);
});

for (const mode of ['success', 'failure', 'missing', 'dry-run']) {
  test(`deployment scheduler integration: ${mode} preserves the activation boundary`, (t) => {
    const f = fixture(t);
    fs.rmSync(path.join(f.candidateDir, 'backend/artisan'));
    fs.mkdirSync(path.join(f.candidateDir, 'backend/app/Console/Commands'), { recursive: true });
    fs.writeFileSync(path.join(f.candidateDir, 'backend/app/Console/Commands/ExpireProductsCommand.php'), '<?php');
    fs.mkdirSync(path.join(f.candidateDir, 'scripts/ops'), { recursive: true });
    if (mode !== 'missing') {
      fs.writeFileSync(path.join(f.candidateDir, 'scripts/ops/reconcile-scheduler.mjs'), `import fs from 'node:fs'; import path from 'node:path'; const app = process.argv[process.argv.indexOf('--app-dir') + 1]; fs.writeFileSync(path.join(app, 'shared/helper-pointer'), fs.readlinkSync(path.join(app, 'current'))); process.exit(${mode === 'failure' ? 19 : 0});`);
    }
    const result = spawnSync('bash', ['-c', `
      source "$1"
      parse_arguments "$3" --repo-dir "$2" --skip-git
      NEW_REL_ID=candidate
      NEW_REL_DIR="$2/releases/candidate"
      run_as_app_user() { if [[ "$1" == node* ]]; then eval "$1"; else return 0; fi; }
      handover_queue_workers() { return 0; }
      systemctl() { return 1; }
      sleep() { return 0; }
      activate_single_pointer_release
    `, 'scheduler-integration', SCRIPT, f.appDir, mode === 'dry-run' ? '--dry-run' : '--execute'], { encoding: 'utf8' });
    if (mode === 'success') {
      assert.equal(result.status, 0, result.stdout + result.stderr);
      assert.equal(fs.readFileSync(path.join(f.appDir, 'shared/helper-pointer'), 'utf8'), f.previousDir, 'Scheduler is reconciled before the pointer changes');
      assert.equal(fs.readlinkSync(path.join(f.appDir, 'current')), f.candidateDir);
    } else {
      assert.equal(result.status, mode === 'dry-run' ? 0 : mode === 'failure' ? 19 : 1);
      assert.equal(fs.readlinkSync(path.join(f.appDir, 'current')), f.previousDir);
      if (mode === 'dry-run') assert.equal(fs.existsSync(path.join(f.appDir, 'shared/helper-pointer')), false);
    }
  });
}
