import {lamps} from './stock.mjs';
import {trace} from './transfer.mjs';
import {standardBeam, greenFloor, redCeiling} from './workorder.mjs';

// A finished deliverable is one mount session: the adopted order reached by the
// real adjacent-swap walk, with one green and one red exposure actually taken on
// that same mount. Rehearsal never produces a deliverable, and two exposures from
// different mounts may never be paired into one.
export function sealBlockers(state) {
  const blockers = [];
  if (state.version === 0) blockers.push('mount the adopted order with real exchanges first');
  const onMount = state.shots.filter(shot => shot.version === state.version);
  const green = onMount.find(shot => shot.lamp === 'green');
  const red = onMount.find(shot => shot.lamp === 'red');
  if (!green) blockers.push('expose the green pickup on the adopted mount');
  if (!red) blockers.push('expose the red pickup on the adopted mount');
  if (green && red) {
    const out = trace(standardBeam(), state.order).output;
    if (out.g < greenFloor || out.r > redCeiling) blockers.push('this mount does not hold both hard lines');
  }
  return blockers;
}

// Exact per-layer rows at the standard original-window pure-UV input. The
// values are the raw transfer quantities, not the eight-bit PNG encoding.
function exactRows(shot) {
  const hit = trace(standardBeam(), shot.order);
  return hit.layers.map((layer, i) => ({
    layer: i + 1,
    sheet: layer.id,
    before: {...layer.before},
    added: {...layer.added},
    after: {...layer.after},
  }));
}

export function buildPackage(state) {
  const blockers = sealBlockers(state);
  if (blockers.length) throw new RangeError(`Deliverable not ready: ${blockers.join('; ')}.`);
  const order = [...state.order];
  const shots = ['green', 'red']
    .map(lamp => state.shots.find(shot => shot.version === state.version && shot.lamp === lamp))
    .map(shot => ({
      id: shot.id,
      lamp: shot.lamp,
      lampName: lamps[shot.lamp],
      version: shot.version,
      order: [...shot.order],
      output: trace(standardBeam(), shot.order).output,
      layers: exactRows(shot),
    }));
  return {
    schema: 'lamp-fold-deliverable:1',
    sealedAtVersion: state.version,
    order,
    swapWalk: state.events.filter(event => event.type === 'swap').map(event => ({...event})),
    shots,
  };
}

export function deliverableText(pkg) {
  return `${JSON.stringify(pkg, null, 2)}\n`;
}
