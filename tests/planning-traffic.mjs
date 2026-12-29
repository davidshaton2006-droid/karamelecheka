import assert from 'node:assert/strict';
import {commute} from '../dist/planning.js?v=061';

const home={id:'resident:-2:1'};
const trip={path:[{x:0,z:0},{x:36,z:0}],length:36,destination:{name:'Мастерская',kind:'shop'}};
const duration=Math.max(6,trip.length/3.6),workDwell=18,homeDwell=12,period=duration*2+workDwell+homeDwell;
let seed=0;for(const c of home.id)seed=(seed*31+c.charCodeAt(0))%997;
const atPhase=seconds=>(seconds-seed*3.71)*1000;

const outbound=commute(home,trip,atPhase(duration/2));
assert.equal(outbound.phase,'to-work');
assert.equal(outbound.goal,'Мастерская');
assert.equal(outbound.moving,true);
assert.ok(outbound.at.x>0&&outbound.at.x<36);

const parkedAtWork=commute(home,trip,atPhase(duration+4));
assert.equal(parkedAtWork.phase,'working');
assert.equal(parkedAtWork.moving,false);
assert.equal(parkedAtWork.at.x,36,'car remains parked at destination instead of disappearing');

const returning=commute(home,trip,atPhase(duration+workDwell+duration/2));
assert.equal(returning.phase,'to-home');
assert.equal(returning.back,true);
assert.equal(returning.moving,true);
assert.ok(returning.at.x>0&&returning.at.x<36);

const parkedAtHome=commute(home,trip,atPhase(duration*2+workDwell+4));
assert.equal(parkedAtHome.phase,'home');
assert.equal(parkedAtHome.moving,false);
assert.equal(parkedAtHome.at.x,0,'car remains parked at home between trips');

const nextCycle=commute(home,trip,atPhase(period+duration/2));
assert.ok(Math.abs(nextCycle.at.x-outbound.at.x)<1e-8,'daily cycle is deterministic and continuous');
assert.equal(commute(home,null,0).at,null);
assert.equal(commute(home,{path:[{x:0,z:0}],length:0},0).at,null);
console.log('Resident traffic agents: stable goals, outbound/return journeys, parked endpoints, deterministic cycles and invalid-route safety OK.');
