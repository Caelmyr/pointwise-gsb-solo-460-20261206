import {lamps, original} from './stock.mjs';
import {orderOf} from './transfer.mjs';
import {buildPackage} from './deliverable.mjs';
import {calibrationFromInput, maxGear, minGear, missingForSignature, parseRatio, readWindow, tuning} from './bench.mjs';
import {greenFloor, redCeiling} from './workorder.mjs';

export function start() {
  return {
    order: [...original],
    version: 0,
    lamp: 'visible',
    events: [],
    shots: [],
    deliverables: [],
    focusId: null,
    bench: null,
    knobGear: null,
    readings: {L: null, R: null},
    signature: null,
  };
}

function withoutSignature(state) {
  return state.signature ? {...state, signature: null} : state;
}

export function swap(state, gap) {
  orderOf(state.order);
  if (!Number.isInteger(gap) || gap < 0 || gap >= state.order.length - 1) throw new RangeError('Choose a real adjacent gap.');
  const order = [...state.order];
  [order[gap], order[gap + 1]] = [order[gap + 1], order[gap]];
  // A new physical mount is another mounting session: successor bench work never
  // carries an old gear, reading or signature across it.
  return {
    ...withoutSignature(state),
    order,
    version: state.version + 1,
    bench: null,
    knobGear: null,
    readings: {L: null, R: null},
    events: [...state.events, {type: 'swap', gap}],
  };
}

export function aim(state, lamp) {
  if (!Object.hasOwn(lamps, lamp)) throw new RangeError('Unknown lamp.');
  return {...state, lamp, events: [...state.events, {type: 'lamp', lamp}]};
}

export function expose(state) {
  const shot = {id: state.shots.length + 1, version: state.version, lamp: state.lamp, order: [...state.order]};
  return {...state, shots: [...state.shots, shot], events: [...state.events, {type: 'expose'}]};
}

// Finish a deliverable out of the current real mounting session. Rehearsal is not
// involved here: both exposures must already exist on this exact mount.
export function seal(state) {
  const pkg = buildPackage(state);
  const deliverable = {id: state.deliverables.length + 1, ...pkg};
  return {
    ...state,
    deliverables: [...state.deliverables, deliverable],
    focusId: deliverable.id,
    bench: null,
    knobGear: null,
    readings: {L: null, R: null},
    signature: null,
    events: [...state.events, {type: 'seal', deliverable: deliverable.id}],
  };
}

export function focus(state, deliverableId) {
  const id = Number(deliverableId);
  if (!state.deliverables.some(item => item.id === id)) throw new RangeError('Choose a finished deliverable.');
  return {
    ...withoutSignature(state),
    focusId: id,
    bench: null,
    knobGear: null,
    readings: {L: null, R: null},
    events: [...state.events, {type: 'focus', deliverable: id}],
  };
}

export function focused(state) {
  return state.deliverables.find(item => item.id === state.focusId) ?? null;
}

// Record this bench's measured gear-0 and gear-8 UV as fractions of standard.
export function setBench(state, left, right) {
  const calibration = calibrationFromInput(left, right);
  for (const windowId of ['L', 'R']) {
    for (const end of ['low', 'high']) {
      if (parseRatio(windowId === 'L' ? left[end] : right[end]) == null) {
        throw new RangeError(`Window ${windowId} needs a positive relative UV reading at gear ${end === 'low' ? 0 : 8}.`);
      }
    }
  }
  return {
    ...withoutSignature(state),
    bench: calibration,
    knobGear: null,
    readings: {L: null, R: null},
    events: [...state.events, {
      type: 'bench',
      deliverable: state.focusId,
      L: {low: calibration.L.low, high: calibration.L.high},
      R: {low: calibration.R.low, high: calibration.R.high},
    }],
  };
}

// Only one shared knob exists, and it can only lock onto a gear legal for both windows.
export function lockGear(state, gear) {
  const deliverable = focused(state);
  if (!deliverable) throw new RangeError('Select a finished deliverable before locking a gear.');
  if (!Number.isInteger(gear) || gear < minGear || gear > maxGear) throw new RangeError('Choose an integer gear from 0 through 8.');
  if (!state.bench) throw new RangeError('Record both windows’ endpoint readings first.');
  const analysis = tuning(deliverable.order, state.bench);
  if (!analysis.complete) throw new RangeError('Both windows need complete endpoint readings.');
  if (!analysis.common.includes(gear)) throw new RangeError('That gear is not legal for both windows at once.');
  return {
    ...withoutSignature(state),
    knobGear: gear,
    readings: {L: null, R: null},
    events: [...state.events, {type: 'knob', deliverable: deliverable.id, gear}],
  };
}

// Take the real exposure of one window at the locked gear on this bench.
export function takeReading(state, windowId) {
  const deliverable = focused(state);
  if (!deliverable) throw new RangeError('Select a finished deliverable first.');
  if (!['L', 'R'].includes(windowId)) throw new RangeError('Choose the L or R window.');
  if (state.knobGear == null) throw new RangeError('Lock one common gear before reading.');
  if (!state.bench) throw new RangeError('Record the endpoint readings first.');
  const reading = readWindow(deliverable.order, state.bench, windowId, state.knobGear);
  return {
    ...withoutSignature(state),
    readings: {...state.readings, [windowId]: reading},
    events: [...state.events, {type: 'read', deliverable: deliverable.id, window: windowId, gear: state.knobGear}],
  };
}

// Sign only after both real window readings stand at one locked gear and pass.
export function sign(state) {
  const deliverable = focused(state);
  if (!deliverable) throw new RangeError('Select a finished deliverable first.');
  const missing = missingForSignature(state);
  if (missing.length) throw new RangeError(`Signature pending: ${missing.join('; ')}.`);
  const signature = {
    deliverable: deliverable.id,
    gear: state.knobGear,
    L: {...state.readings.L},
    R: {...state.readings.R},
  };
  return {...state, signature, events: [...state.events, {type: 'sign', deliverable: deliverable.id, gear: state.knobGear}]};
}

export function hardLines() {
  return {greenFloor, redCeiling};
}
