import {greenFloor, redCeiling, standardBeam} from './workorder.mjs';
import {trace} from './transfer.mjs';

export const minGear = 0;
export const maxGear = 8;
export const gears = Object.freeze([0, 1, 2, 3, 4, 5, 6, 7, 8]);

// Endpoint readings are recorded as fractions of the standard UV, e.g. "1/2"
// or 0.75. Both endpoints of a window must be present before a gear is legal.
export function parseRatio(text) {
  if (typeof text === 'number') return Number.isFinite(text) && text > 0 ? text : null;
  if (typeof text !== 'string') return null;
  const value = text.trim();
  if (!value) return null;
  if (!/^\s*\d+(\.\d+)?\s*(\/\s*\d+(\.\d+)?)?\s*$/.test(value)) return null;
  const parts = value.split('/').map(part => Number(part.trim()));
  if (parts.some(part => !Number.isFinite(part) || part <= 0)) return null;
  const ratio = parts.length === 1 ? parts[0] : parts[0] / parts[1];
  return Number.isFinite(ratio) && ratio > 0 ? ratio : null;
}

// Between the measured gear-0 and gear-8 endpoints the bench marks linear.
export function factorAt(calibration, gear) {
  if (!Number.isInteger(gear) || gear < minGear || gear > maxGear) {
    throw new RangeError('Choose an integer gear from 0 through 8.');
  }
  if (calibration == null || calibration.low == null || calibration.high == null) return null;
  return calibration.low + (calibration.high - calibration.low) * gear / 8;
}

export function calibrationFromInput(left, right) {
  return {
    L: {low: parseRatio(left.low), high: parseRatio(left.high)},
    R: {low: parseRatio(right.low), high: parseRatio(right.high)},
  };
}

// UV scaling factors that keep both hard lines. Scaling input by f scales the
// green and red outputs linearly, so the legal factor window is one shared interval.
export function acceptWindow(order) {
  const {g, r} = trace(standardBeam(), order).output;
  return {factorLow: greenFloor / g, factorHigh: redCeiling / r};
}

function sideOf(gear, factors, low, high, eps = 1e-12) {
  if (factors[gear] >= low - eps && factors[gear] <= high + eps) return 'in';
  return factors[gear] < low ? 'below' : 'above';
}

// Per-window legal gears, with where the window sits when no gear is shared.
// Each window is judged on its own readings; the two windows are never averaged.
export function windowAnalysis(order, calibration, windowId) {
  const calibrationWindow = calibration[windowId];
  if (calibrationWindow.low == null || calibrationWindow.high == null) {
    return {windowId, complete: false, allowed: [], sides: null, missing: 'an endpoint relative UV reading is missing'};
  }
  const {factorLow, factorHigh} = acceptWindow(order);
  const factors = gears.map(gear => factorAt(calibrationWindow, gear));
  const sides = factors.map(value => {
    if (value >= factorLow - 1e-12 && value <= factorHigh + 1e-12) return 'in';
    return value < factorLow ? 'below' : 'above';
  });
  const allowed = gears.filter(gear => sides[gear] === 'in');
  return {windowId, complete: true, factors, sides, allowed, factorLow, factorHigh};
}

export function tuning(order, calibration) {
  const windows = ['L', 'R'].map(windowId => windowAnalysis(order, calibration, windowId));
  const complete = windows.every(window => window.complete);
  let common = [];
  let blocked = null;
  if (complete) {
    common = gears.filter(gear => windows.every(window => window.sides[gear] === 'in'));
    if (!common.length) {
      blocked = Object.fromEntries(windows.map(window => {
        const below = gears.filter(gear => window.sides[gear] === 'below');
        const above = gears.filter(gear => window.sides[gear] === 'above');
        const side = below.length && !above.length ? 'blocked below the green hard line'
          : above.length && !below.length ? 'blocked above the red hard line'
          : 'its gears straddle the legal factor window on both sides';
        return [window.windowId, side];
      }));
    }
  }
  return {order: [...order], calibration, windows, complete, common, blocked};
}

// A real reading at the locked gear: scale the standard pure-UV beam by that
// window's measured factor and run the actual mounted order through the model.
export function readWindow(order, calibration, windowId, gear) {
  const factor = factorAt(calibration[windowId], gear);
  if (factor == null) throw new RangeError('Both endpoint readings of this window are needed first.');
  const input = standardBeam();
  const scaled = {u: input.u * factor, g: 0, r: 0};
  const hit = trace(scaled, order);
  return {
    window: windowId,
    gear,
    factor,
    incidentUv: scaled.u,
    output: hit.output,
    greenOk: hit.output.g >= greenFloor,
    redOk: hit.output.r <= redCeiling,
    layers: hit.layers,
  };
}

// A signature stands only after both windows have real readings at one shared
// locked gear, and every reading actually holds both hard lines.
export function missingForSignature(state) {
  const missing = [];
  if (!state.focusId) missing.push('select the finished deliverable to tune');
  if (state.knobGear == null) missing.push('lock one common gear');
  const benchComplete = state.bench && ['L', 'R'].every(windowId =>
    state.bench[windowId]?.low != null && state.bench[windowId]?.high != null);
  if (!benchComplete) missing.push('fill all four endpoint relative UV readings');
  for (const windowId of ['L', 'R']) {
    const reading = state.readings[windowId];
    if (!reading) missing.push(`take the real ${windowId} window reading at the locked gear`);
    else if (reading.gear !== state.knobGear) missing.push(`retake the ${windowId} reading at the locked gear`);
    else if (!reading.greenOk || !reading.redOk) missing.push(`the ${windowId} reading fails a hard line`);
  }
  return missing;
}
