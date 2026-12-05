import assert from 'node:assert/strict';
import {test} from 'node:test';
import {standard} from '../src/stock.mjs';
import {
  acceptance, candidateOrders, compareCandidates, lampWindow, rehearse, standardTrace, swapDistance,
} from '../src/workorder.mjs';
import {buildPackage, sealBlockers} from '../src/deliverable.mjs';
import {
  acceptWindow, calibrationFromInput, factorAt, parseRatio, readWindow, tuning, windowAnalysis,
} from '../src/bench.mjs';
import {
  aim, expose, focus, focused, lockGear, seal, sign, start, swap, takeReading, setBench,
} from '../src/rack.mjs';
import {load, save} from '../src/session.mjs';

const adopted = [...'BADCE'];
const rejected = [...'BACDE'];

// Work order numbers at the standard pure-UV input.
test('workorder | standard-window pure UV keeps exact layer quantities for both candidates', () => {
  assert.deepEqual(standardTrace(adopted).output, {u: 1440, g: 6384, r: 720});
  assert.deepEqual(standardTrace(rejected).output, {u: 1440, g: 6384, r: 1520});
});
test('workorder | hard lines: BADCE passes with equality allowed, BACDE fails the red line', () => {
  const good = acceptance(standardTrace(adopted).output);
  const bad = acceptance(standardTrace(rejected).output);
  assert.deepEqual([good.greenOk, good.redOk, good.feasible], [true, true, true]);
  assert.deepEqual([bad.greenOk, bad.redOk, bad.feasible], [true, false, false]);
  assert.ok(standardTrace(adopted).output.g >= 4900);
  assert.ok(standardTrace(adopted).output.r <= 900);
});
test('workorder | swap distance counts real adjacent exchanges from ABCDE', () => {
  assert.equal(swapDistance(adopted), 2);
  assert.equal(swapDistance(rejected), 1);
  assert.equal(swapDistance([...'ABCDE']), 0);
  assert.equal(swapDistance([...'EDCBA']), 10);
});
test('workorder | symmetric lamp drift for BADCE is the green-bound 23.2456 percent window', () => {
  const row = rehearse(adopted);
  const window = lampWindow(row.output);
  assert.ok(Math.abs(window.drift - 0.2324561403508772) < 1e-12);
  assert.deepEqual([Math.round(row.uvLow), Math.round(row.uvHigh)], [25151, 40960]);
  assert.equal(window.feasible, true);
  // At the drifted edges both hard lines still hold.
  const low = standardTrace(adopted).output;
  assert.ok(Math.abs(low.g * window.factorLow - 4900) < 1e-9);
  assert.ok(Math.abs(low.r * window.factorHigh - 900) < 1e-9);
});
test('workorder | BACDE has no positive drift window because red already exceeds the ceiling', () => {
  const row = rehearse(rejected);
  assert.equal(row.feasible, false);
  assert.ok(lampWindow(row.output).drift < 0);
});
test('workorder | recommendation prefers feasible BADCE and never an infeasible cheaper order', () => {
  const comparison = compareCandidates();
  assert.deepEqual(candidateOrders.map(order => order.join('')), ['BACDE', 'BADCE']);
  assert.equal(comparison.recommendedId, 'BADCE');
  const bad = comparison.rows.find(row => row.order.join('') === 'BACDE');
  const good = comparison.rows.find(row => row.order.join('') === 'BADCE');
  assert.ok(bad.swaps < good.swaps && !bad.feasible && good.feasible);
});
test('workorder | equal swap and drift rows are not reported as dominating each other', () => {
  const rows = [rehearse(adopted), rehearse([...'BDACE'])];
  assert.equal(rows[0].swaps, 2);
  assert.equal(rows[1].swaps, 3);
});

// Deliverable sealing rules.
test('deliverable | sealing needs both green and red exposures taken on one mount', () => {
  assert.deepEqual(sealBlockers(start()), ['mount the adopted order with real exchanges first', 'expose the green pickup on the adopted mount', 'expose the red pickup on the adopted mount']);
  let state = swap(swap(start(), 0), 2);
  assert.deepEqual(state.order, adopted);
  state = expose(aim(state, 'green'));
  assert.match(sealBlockers(state).join('; '), /red pickup/);
  assert.throws(() => seal(state), /not ready/);
  state = expose(aim(state, 'red'));
  assert.deepEqual(sealBlockers(state), []);
  const sealed = seal(state);
  assert.equal(sealed.deliverables.length, 1);
  assert.equal(sealed.focusId, 1);
});
test('deliverable | exposures from two different mounts can never be paired', () => {
  let state = expose(aim(swap(swap(start(), 0), 2), 'green'));
  state = swap(state, 2); // leave the adopted mount: another mounting session begins
  state = expose(aim(state, 'red'));
  assert.match(sealBlockers(state).join('; '), /green pickup/);
});
test('deliverable | swap-away-and-back is another session and cannot reuse old exposures', () => {
  let state = expose(aim(swap(swap(start(), 0), 2), 'green'));
  state = expose(aim(state, 'red'));
  state = swap(state, 3);
  state = swap(state, 3);
  assert.deepEqual(state.order, adopted);
  assert.equal(state.version, 4);
  assert.match(sealBlockers(state).join('; '), /green pickup/);
});
test('deliverable | package keeps the real swap walk, original order and two exact traces', () => {
  let state = expose(aim(swap(swap(start(), 0), 2), 'green'));
  state = expose(aim(state, 'red'));
  const sealed = seal(state);
  const pkg = buildPackage(sealed);
  assert.equal(pkg.schema, 'lamp-fold-deliverable:1');
  assert.deepEqual(pkg.order, adopted);
  assert.deepEqual(pkg.swapWalk, [{type: 'swap', gap: 0}, {type: 'swap', gap: 2}]);
  assert.deepEqual(pkg.shots.map(shot => shot.lamp), ['green', 'red']);
  const greenShot = pkg.shots.find(shot => shot.lamp === 'green');
  assert.deepEqual(greenShot.output, {u: 1440, g: 6384, r: 720});
  assert.equal(greenShot.layers.length, 5);
  assert.equal(greenShot.layers[0].sheet, 'B');
  // Exact raw quantities, not 8-bit display values.
  assert.equal(greenShot.layers[0].added.g, 12288);
});

// Successor bench calibration and the one shared knob.
test('bench | ratio inputs accept fractions and decimals but reject bad entries', () => {
  assert.equal(parseRatio('1/2'), 0.5);
  assert.equal(parseRatio(' 0.75 '), 0.75);
  assert.equal(parseRatio('3/2'), 1.5);
  assert.equal(parseRatio('0'), null);
  assert.equal(parseRatio('1/0'), null);
  assert.equal(parseRatio('nope'), null);
});
test('bench | gear factors are linear between the two measured endpoints', () => {
  const calibration = {low: 0.5, high: 1.5};
  assert.equal(factorAt(calibration, 0), 0.5);
  assert.equal(factorAt(calibration, 8), 1.5);
  assert.equal(factorAt(calibration, 4), 1);
  assert.equal(factorAt(calibration, 3), 0.875);
});
test('bench | accepted factor window matches the two hard lines', () => {
  const window = acceptWindow(adopted);
  assert.ok(Math.abs(window.factorLow - 4900 / 6384) < 1e-12);
  assert.equal(window.factorHigh, 1.25);
});
test('bench | preset 1 gives each window gears 3-6 and the same common gears', () => {
  const calibration = calibrationFromInput({low: '1/2', high: '3/2'}, {low: '1/2', high: '3/2'});
  const analysis = tuning(adopted, calibration);
  assert.equal(analysis.complete, true);
  assert.deepEqual(analysis.windows[0].allowed, [3, 4, 5, 6]);
  assert.deepEqual(analysis.windows[1].allowed, [3, 4, 5, 6]);
  assert.deepEqual(analysis.common, [3, 4, 5, 6]);
  assert.equal(analysis.blocked, null);
});
test('bench | preset 2 leaves no common gear and reports which side blocks each window', () => {
  const calibration = calibrationFromInput({low: '1/4', high: '5/4'}, {low: '3/4', high: '7/4'});
  const analysis = tuning(adopted, calibration);
  assert.deepEqual(analysis.common, []);
  assert.deepEqual(analysis.windows.find(w => w.windowId === 'L').allowed, [5, 6, 7, 8]);
  assert.deepEqual(analysis.windows.find(w => w.windowId === 'R').allowed, [1, 2, 3, 4]);
  assert.match(analysis.blocked.L, /green hard line/);
  assert.match(analysis.blocked.R, /both sides/);
  // The raw sides show the right window loses low gears to green and high gears to red.
  const right = analysis.windows.find(w => w.windowId === 'R');
  assert.equal(right.sides[0], 'below');
  assert.equal(right.sides[8], 'above');
});
test('bench | a window missing an endpoint stays pending instead of inventing gears', () => {
  const calibration = calibrationFromInput({low: '', high: '3/2'}, {low: '1/2', high: '3/2'});
  const analysis = tuning(adopted, calibration);
  assert.equal(analysis.complete, false);
  assert.deepEqual(analysis.common, []);
  const left = windowAnalysis(adopted, calibration, 'L');
  assert.equal(left.complete, false);
  assert.match(left.missing, /missing/);
});
test('bench | real readings scale the pure UV beam and still trace every mounted layer', () => {
  const calibration = calibrationFromInput({low: '1/2', high: '3/2'}, {low: '1/2', high: '3/2'});
  const reading = readWindow(adopted, calibration, 'L', 4);
  assert.equal(reading.gear, 4);
  assert.equal(reading.factor, 1);
  assert.equal(reading.incidentUv, standard);
  assert.deepEqual(reading.output, {u: 1440, g: 6384, r: 720});
  assert.equal(reading.greenOk && reading.redOk, true);
  assert.equal(reading.layers.length, 5);
  const edge = readWindow(adopted, calibration, 'L', 3);
  assert.equal(edge.factor, 0.875);
  assert.equal(edge.output.g, 5586);
  assert.equal(edge.output.r, 630);
});

// Full rack workflow and signature rules.
function sealedAdopted() {
  let state = swap(swap(start(), 0), 2);
  state = expose(aim(state, 'green'));
  state = expose(aim(state, 'red'));
  return seal(state);
}
test('rack | a non-common gear cannot be locked and the lock is the single shared gear', () => {
  let state = sealedAdopted();
  state = setBench(state, {low: '1/4', high: '5/4'}, {low: '3/4', high: '7/4'});
  assert.throws(() => lockGear(state, 4), /not legal for both/);
  state = setBench(state, {low: '1/2', high: '3/2'}, {low: '1/2', high: '3/2'});
  state = lockGear(state, 4);
  assert.equal(state.knobGear, 4);
  assert.throws(() => lockGear(state, 9), /integer gear/);
});
test('rack | signature needs both real window readings at the locked gear', () => {
  let state = sealedAdopted();
  state = setBench(state, {low: '1/2', high: '3/2'}, {low: '1/2', high: '3/2'});
  assert.throws(() => sign(state), /pending/);
  state = lockGear(state, 4);
  state = takeReading(state, 'L');
  assert.throws(() => sign(state), /R window/);
  state = takeReading(state, 'R');
  const signed = sign(state);
  assert.equal(signed.signature.gear, 4);
  assert.deepEqual([signed.signature.L.output.g, signed.signature.R.output.r], [6384, 720]);
});
test('rack | changing bench, gear, deliverable or mount voids the old signature', () => {
  let state = signedWorkflow();
  assert.ok(state.signature);
  state = setBench(state, {low: '1/2', high: '3/2'}, {low: '1/2', high: '3/2'});
  assert.equal(state.signature, null);
  state = signAfter(state);
  assert.ok(state.signature);
  state = lockGear(state, 3);
  assert.equal(state.signature, null);
  state = signAfter(state);
  assert.ok(state.signature);
  state = focus(state, state.deliverables[0].id);
  assert.equal(state.signature, null);
  state = signAfter(state);
  assert.ok(state.signature);
  state = swap(state, 0);
  assert.equal(state.signature, null);
  assert.equal(state.bench, null);
  assert.equal(state.knobGear, null);
});
test('rack | a retake after a gear change is required because readings belong to the old gear', () => {
  let state = signedWorkflow();
  state = lockGear(state, 3);
  assert.equal(state.readings.L, null);
  state = takeReading(state, 'L');
  state = takeReading(state, 'R');
  assert.doesNotThrow(() => sign(state));
});
test('rack | successor work always stays attached to the chosen deliverable order', () => {
  const state = signedWorkflow();
  assert.equal(focused(state).order.join(''), 'BADCE');
});

// Save and reopen keeps the whole job reproducible.
test('session | full work order, deliverable and signed bench reopen from the event log', () => {
  const state = signedWorkflow();
  const reopened = load(save(state));
  assert.deepEqual(reopened.order, state.order);
  assert.equal(reopened.deliverables.length, 1);
  assert.deepEqual(reopened.deliverables[0].order, adopted);
  assert.equal(reopened.focusId, 1);
  assert.equal(reopened.knobGear, 4);
  assert.equal(reopened.signature.gear, 4);
  assert.deepEqual(reopened.signature.L.output, state.signature.L.output);
  assert.deepEqual(reopened.events, state.events);
});
test('session | ordinary old shift files without bench events still open', () => {
  let old = expose(aim(swap(start(), 0), 'green'));
  old = expose(aim(old, 'red'));
  const reopened = load(save(old));
  assert.equal(reopened.shots.length, 2);
  assert.deepEqual(reopened.order, [...'BACDE']);
  assert.deepEqual(reopened.deliverables, []);
});
test('session | reopening replays the real swap walk rather than trusting snapshots', () => {
  const state = signedWorkflow();
  const doc = JSON.parse(save(state));
  doc.deliverables = [];
  const reopened = load(JSON.stringify(doc));
  assert.equal(reopened.deliverables.length, 1);
  assert.deepEqual(reopened.deliverables[0].swapWalk, [{type: 'swap', gap: 0}, {type: 'swap', gap: 2}]);
});

function signedWorkflow() {
  let state = sealedAdopted();
  state = setBench(state, {low: '1/2', high: '3/2'}, {low: '1/2', high: '3/2'});
  state = lockGear(state, 4);
  state = takeReading(state, 'L');
  state = takeReading(state, 'R');
  return sign(state);
}
function signAfter(state) {
  if (!state.bench) state = setBench(state, {low: '1/2', high: '3/2'}, {low: '1/2', high: '3/2'});
  state = lockGear(state, state.knobGear ?? 4);
  if (!state.readings.L) state = takeReading(state, 'L');
  if (!state.readings.R) state = takeReading(state, 'R');
  return sign(state);
}
