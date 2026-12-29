import { readFileSync, readdirSync } from 'node:fs';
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
// The published entrypoint, versioned app modules and their offline shell must agree.
const tag = version.split('.').join('');
const sw = read('dist/sw.js');
if (!sw.includes("const CACHE='karamel-v" + tag + "'")) fail('service worker cache must match VERSION');
const html = read('dist/index.html');
for (const asset of ['style.css', 'gameplay.css', 'game.js', 'manifest.json']) {
  const url = `${asset}?v=${tag}`;
  if (!html.includes(url) || !sw.includes(`'${url}'`)) fail('missing versioned entrypoint or shell resource: ' + url);
}
const files=readdirSync('dist').filter(f=>/^[a-z][a-z-]*\.js$/.test(f)&&f!=='sw.js');
const modules=new Set(files);
for(const file of files){
  const url=file+'?v='+tag;
  if(!sw.includes("'"+url+"'"))fail('application module missing in shell: '+url);
  const source=read('dist/'+file);
  // Match all literal local module URLs: static imports, dynamic import(), re-exports
  // and service worker registration. Vendor and pinned assets are not release modules.
  for(const match of source.matchAll(/(['"])\.\/([a-z][a-z-]*\.js)(?:\?v=(\d+))?\1/g)){
    const [, , module, revision]=match;
    if(module==='sw.js'){
      if(revision!==tag)fail('service worker URL must match VERSION');
    }else{
      if(!modules.has(module))fail('local application module missing: '+module+' from '+file);
      if(revision!==tag||!sw.includes("'"+module+'?v='+tag+"'"))fail('mismatched module or missing shell cache: '+module+' from '+file);
    }
  }
}
if(!sw.includes("const REVISION='"+tag+"'"))fail('service worker revision must match VERSION');
if(!read('dist/game.js').includes('./sw.js?v='+tag))fail('service worker URL must match VERSION');
if(!read('dist/game.js').includes('Версия '+version))fail('in-game version must match VERSION');
const before = process.env.PREVIOUS_SHA;
if (before && !/^0+$/.test(before)) {
  const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
  const changed = git('diff', '--name-only', before, 'HEAD').split('\n');
  if (changed.some(p => p.startsWith('dist/') || p === 'assets-convert.py')) {
    for (const p of ['VERSION', 'CHANGELOG.md', 'docs/PROJECT_STATUS.md']) {
      if (!changed.includes(p)) fail('game changes require an update to ' + p);
    }
    const previous = git('show', before + ':VERSION');
    const previousTag=previous.trim().replaceAll('.','');
    if(!sw.includes("const PREVIOUS='karamel-v"+previousTag+"'"))fail('previous shell cache must match published base VERSION');
    const a = version.split('.').map(Number), b = previous.split('.').map(Number);
    const first = a.findIndex((v, i) => v !== b[i]);
    if (first < 0 || a[first] < b[first]) fail('new release must increment VERSION');
    if (!section.includes('Провер') && !section.includes('провер')) fail('release notes must describe verification');
    if (!section.includes('огранич') && !section.includes('Огранич')) fail('release notes must describe known limitations or explicitly state none');
  }
}
console.log('Release documentation OK: ' + version);
