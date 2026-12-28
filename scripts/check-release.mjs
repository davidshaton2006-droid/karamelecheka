import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
const read = p => readFileSync(p, 'utf8');
const fail = message => { console.error('Release documentation: ' + message); process.exit(1); };
const version = read('VERSION').trim();
if (!/^\d+\.\d+\.\d+$/.test(version)) fail('VERSION must use MAJOR.MINOR.PATCH');
const changelog = read('CHANGELOG.md');
const status = read('docs/PROJECT_STATUS.md');
const section = changelog.split(/^## /m).find(s => s.startsWith('[' + version + '] '));
if (!section || section.trim().split('\n').length < 4) fail('missing release notes for ' + version);
if (!status.split(/\r?\n/).some(line => line.trim() === 'Текущая версия: ' + version)) fail('PROJECT_STATUS current version must match VERSION');
for (const heading of ['Продуктовая цель', 'Что уже есть', 'Где остановились', 'Дорожная карта']) {
  if (!status.includes(heading)) fail('missing PROJECT_STATUS section: ' + heading);
}
const before = process.env.PREVIOUS_SHA;
if (before && !/^0+$/.test(before)) {
  const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
  const changed = git('diff', '--name-only', before, 'HEAD').split('\n');
  if (changed.some(p => p.startsWith('dist/') || p === 'assets-convert.py')) {
    for (const p of ['VERSION', 'CHANGELOG.md', 'docs/PROJECT_STATUS.md']) {
      if (!changed.includes(p)) fail('game changes require an update to ' + p);
    }
    const previous = git('show', before + ':VERSION');
    const a = version.split('.').map(Number), b = previous.split('.').map(Number);
    const first = a.findIndex((v, i) => v !== b[i]);
    if (first < 0 || a[first] < b[first]) fail('new release must increment VERSION');
    if (!section.includes('Провер') && !section.includes('провер')) fail('release notes must describe verification');
    if (!section.includes('огранич') && !section.includes('Огранич')) fail('release notes must describe known limitations or explicitly state none');
  }
}
console.log('Release documentation OK: ' + version);
