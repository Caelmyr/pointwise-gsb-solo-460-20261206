import assert from 'node:assert/strict';
import {test} from 'node:test';
import {height, original, sheets, sourcePixel, standard, width} from '../src/stock.mjs';
import {orderOf, through, trace} from '../src/transfer.mjs';
import {aim, expose, start, swap} from '../src/rack.mjs';
import {imageBytes, ledger, readAt} from '../src/readings.mjs';
import {load, save} from '../src/session.mjs';
import {atPoint, statusFor, viewOf} from '../src/panel.mjs';

const abc = [...original];
const uv = {u:32768,g:0,r:0};
const base = (lamp, order = abc) => ({id:1,version:0,lamp,order});

// Material and original plate.
test('stock | UV light and visible light enter the original witness as different bands', () => {
  assert.deepEqual(sourcePixel('visible',0,0),{window:'L',u:0,g:24576,r:16384});
  assert.deepEqual(sourcePixel('green',0,0),{window:'L',...uv});
});
test('stock | both original windows start with the standard UV reference', () => {
  assert.equal(sourcePixel('red',5,0).window,'L');
  assert.deepEqual(sourcePixel('red',6,0),{window:'R',u:standard,g:0,r:0});
});
test('stock | unsupported physical corners stay absent and outside addresses are errors', () => {
  assert.equal(sourcePixel('green',0,height - 1),null);
  assert.equal(sourcePixel('green',width - 1,height - 1),null);
  assert.throws(() => sourcePixel('green',width,0),/outside|support/);
});
test('stock | the source sheet has true spatial variation away from the standard row', () => {
  assert.equal(sourcePixel('red',1,1).u,20480);
  assert.equal(sourcePixel('red',2,1).u,16384);
});
test('stock | one sheet may emit two bands and passive sheets have no conversion', () => {
  assert.deepEqual([sheets.E.green,sheets.E.red],[1,1]);
  assert.deepEqual([sheets.D.green,sheets.D.red],[0,0]);
});

// Ordered optical transfer.
test('transfer | the donor converts incoming UV before attenuating the beam', () => {
  assert.deepEqual(through(uv,sheets.B).after,{u:16384,g:12288,r:0});
});
test('transfer | two donors change different resulting bands when their order is reversed', () => {
  const bc = through(through(uv,sheets.B).after,sheets.C).after;
  const cb = through(through(uv,sheets.C).after,sheets.B).after;
  assert.deepEqual(bc,{u:10240,g:12288,r:4096});
  assert.deepEqual(cb,{u:10240,g:7680,r:8192});
});
test('transfer | visible contributions preserve the exact full-chain result for two true orders', () => {
  const beam = {u:0,g:24576,r:16384};
  for (const order of ['BADCE','BACDE']) assert.deepEqual(trace(beam,[...order]).output,{u:0,g:10752,r:3360});
});
test('transfer | old green agreement can conceal real red leakage', () => {
  const pass = trace(uv,[...'BADCE']).output;
  const fail = trace(uv,[...'BACDE']).output;
  assert.deepEqual([pass.g,fail.g,pass.r,fail.r],[6384,6384,720,1520]);
});
test('transfer | spare or duplicate sheets are never accepted as the fixed cassette', () => {
  assert.throws(() => orderOf([...'ABBDE']),/exactly once/);
  assert.throws(() => orderOf([...'ABCDEX']),/exactly once/);
  assert.throws(() => orderOf([...'ABCDX']),/exactly once/);
});

// Live rack and observations.
test('rack | adjacent two-exchange work attains BADCE and pays both actions', () => {
  const state = swap(swap(start(),0),2);
  assert.equal(state.order.join(''),'BADCE');
  assert.equal(state.version,2);
  assert.deepEqual(state.events,[{type:'swap',gap:0},{type:'swap',gap:2}]);
});
test('rack | illuminating a selection alone does not produce an original', () => {
  const state = aim(start(),'green');
  assert.equal(state.shots.length,0);
  assert.equal(state.version,0);
});
test('rack | a later exchange and repickup preserve the earlier actual exposure', () => {
  const first = expose(aim(swap(start(),0),'green'));
  const newState = expose(aim(swap(first,2),'red'));
  assert.deepEqual(newState.shots.map(s=>[s.version,s.lamp,s.order.join('')]),[[1,'green','BACDE'],[2,'red','BADCE']]);
});
test('rack | a net-zero sequence still has two real reversals', () => {
  const state = swap(swap(start(),3),3);
  assert.deepEqual(state.order,abc);
  assert.equal(state.version,2);
});
test('rack | invalid slots and lamps cannot create physical actions', () => {
  const root = start();
  assert.throws(() => swap(root,4),/real adjacent/);
  assert.throws(() => aim(root,'xray'),/Unknown lamp/);
  assert.equal(root.events.length,0);
});

// Native pixel output and original diagnostic rows.
test('readings | two old visible PNG buffers agree at every original pixel', () => {
  assert.deepEqual(imageBytes(base('visible',[...'BADCE'])),imageBytes(base('visible',[...'BACDE'])));
});
test('readings | a green pickup can match while the red pickup differs at the same pixel', () => {
  const first = [...'BADCE'], second = [...'BACDE'];
  assert.deepEqual(imageBytes(base('green',first)),imageBytes(base('green',second)));
  assert.notDeepEqual(imageBytes(base('red',first)),imageBytes(base('red',second)));
});
test('readings | transparent corners remain unsupported in both PNG and CSV', () => {
  const shot = base('red');
  assert.equal(readAt(shot,11,3),null);
  assert.deepEqual([...imageBytes(shot).slice(-4)],[0,0,0,0]);
  assert.equal(ledger(shot).split('\n').filter(l=>l.includes(',R,11,3,')).length,0);
});
test('readings | exact red rows record contributions that really reach that detector', () => {
  const csv = ledger(base('red',[...'BADCE']));
  assert.equal(csv.trim().split('\n').length,231);
  assert.ok(csv.includes('1,0,red,L,0,0,5,E,r,1920,1440,768,240,720\n'));
});
test('readings | standard red and green raw outputs are uncapped numeric quantities', () => {
  const hit = readAt(base('green',[...'BDCEA']),5,0);
  assert.equal(hit.output.g,6624);
  assert.equal(hit.layers[0].after.g,12288);
});

// Replay and view selection.
test('session | reopen the real two-exchange state and both physical lamp versions', () => {
  let state = expose(aim(swap(start(),0),'green'));
  state = expose(aim(swap(state,2),'red'));
  assert.deepEqual(load(save(state)),state);
});
test('session | fake snapshots cannot replace the original action history', () => {
  const state = expose(swap(start(),0));
  const doc = JSON.parse(save(state));
  doc.order = [...'BDCEA'];doc.version = 24;doc.shots = [];
  assert.deepEqual(load(JSON.stringify(doc)),state);
});
test('session | a bad physical gap cannot silently reopen', () => {
  assert.throws(() => load('{"schema":"lamp-fold:1","events":[{"type":"swap","gap":4}]}'),/real adjacent/);
});
test('session | a half-finished physical job resumes with the next actual exchange', () => {
  const half = expose(swap(start(),0));
  assert.equal(swap(load(save(half)),2).order.join(''),'BADCE');
  assert.equal(load(save(half)).shots[0].order.join(''),'BACDE');
});
test('session | an unknown action cannot manufacture any measurements', () => {
  assert.throws(() => load('{"schema":"lamp-fold:1","events":[{"type":"scan"}]}'),/unknown physical action/);
});
test('panel | selecting a prior image never changes the actual rack or latest version', () => {
  const state = expose(swap(expose(start()),0));
  const view = viewOf(state,'1');
  assert.equal(view.version,0);
  assert.equal(state.version,1);
  assert.match(statusFor(state,view),/earlier mount/);
});
test('panel | clipped display edges map to original coordinates with no made-up pixel', () => {
  const rect = {left:6,top:12,width:600,height:200};
  assert.deepEqual(atPoint(605.5,211.5,rect),{x:11,y:3});
  assert.equal(atPoint(606,212,rect),null);
});
test('panel | a zero-size collapsed plate has no usable hit area', () => {
  assert.equal(atPoint(0,0,{left:0,top:0,width:0,height:0}),null);
});
test('panel | no selected or unknown original shows no exposure', () => {
  const state = expose(start());
  assert.equal(viewOf(state,''),null);
  assert.equal(viewOf(state,2),null);
  assert.match(statusFor(state,null),/Expose/);
});
test('panel | current exposure names the actual saved five-sheet order', () => {
  const state = expose(swap(start(),3));
  assert.match(statusFor(state,viewOf(state,1)),/mount 1 · A → B → C → E → D$/);
});
