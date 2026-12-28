import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
globalThis.fetch=async(path)=>new Response(await fs.readFile(new URL('../dist/'+path.split('?')[0],import.meta.url)));
const city=await import('../dist/private-city.js');
assert.equal(await city.loadBuiltInCity(),true);
const scene=city.makePrivateCity();
assert.deepEqual(scene.landmarks.map(l=>l.action).sort(),['home','home2','hotel','park','shop','vet']);
assert.equal(scene.mesh.geometry.index.count,319689);
console.log('Public city resource loads, with all six destinations.');
