import {original, standard} from './stock.mjs';
import {orderOf, trace} from './transfer.mjs';

export const greenFloor = 4900;
export const redCeiling = 900;
export const candidateOrders = Object.freeze([Object.freeze([...'BACDE']), Object.freeze([...'BADCE'])]);

// Minimum number of adjacent swaps that walks the starting order into `order`.
// Adjacent swaps are exactly inversions of the starting positions.
export function swapDistance(order) {
  orderOf(order);
  const position = new Map(original.map((id, i) => [id, i]));
  const ranks = order.map(id => position.get(id));
  let inversions = 0;
  for (let i = 0; i < ranks.length; i++) {
    for (let j = i + 1; j < ranks.length; j++) {
      if (ranks[i] > ranks[j]) inversions++;
    }
  }
  return inversions;
}

// Pure UV reference beam at the standard original window.
export function standardBeam() {
  return {u: standard, g: 0, r: 0};
}

// Full ordered three-band trace at the standard pure-UV input. Uses the exact
// numeric quantities from the transfer model, never the 8-bit display PNG.
export function standardTrace(order) {
  return trace(standardBeam(), orderOf(order));
}

// A row is only acceptable when both hard lines hold at nominal input.
export function acceptance(output) {
  const greenOk = output.g >= greenFloor;
  const redOk = output.r <= redCeiling;
  return {greenOk, redOk, feasible: greenOk && redOk};
}

// Symmetric lamp drift the order tolerates while both hard lines keep holding.
// Scaling the UV input by f scales both outputs linearly, so the legal factor
// window is [greenFloor/g, redCeiling/r]; the symmetric half-width is its headroom.
export function lampWindow(row) {
  const factorLow = greenFloor / row.g;
  const factorHigh = redCeiling / row.r;
  const drift = Math.min(1 - factorLow, factorHigh - 1);
  return {
    factorLow,
    factorHigh,
    drift,
    feasible: drift >= 0,
    uvLow: standard * factorLow,
    uvHigh: standard * factorHigh,
  };
}

export function rehearse(order) {
  orderOf(order);
  const traced = standardTrace(order);
  const verdict = acceptance(traced.output);
  const swaps = swapDistance(order);
  const window = lampWindow(traced.output);
  return {
    order: [...order],
    swaps,
    output: traced.output,
    layers: traced.layers,
    ...verdict,
    ...window,
  };
}

// Choose among rows without a fixed priority: a feasible row dominates another
// when it needs no more swaps and gives no less drift and is better on at least
// one. An infeasible row can never be the recommendation.
export function choose(rows) {
  const feasible = rows.filter(row => row.feasible);
  if (!feasible.length) return null;
  const dominated = row => feasible.some(other =>
    other !== row &&
    other.swaps <= row.swaps &&
    other.drift >= row.drift &&
    (other.swaps < row.swaps || other.drift > row.drift));
  const front = feasible.filter(row => !dominated(row));
  // With no priority declared, the least-swap member of the Pareto front is the
  // working recommendation; every other front member asks for more handling.
  return front.reduce((best, row) => row.swaps < best.swaps ? row : best, front[0]);
}

export function compareCandidates() {
  const rows = candidateOrders.map(order => rehearse(order));
  const recommended = choose(rows);
  return {rows, recommendedId: recommended ? recommended.order.join('') : null};
}
