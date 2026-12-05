import {aim, expose, focus, lockGear, seal, sign, start, swap, takeReading, setBench} from './rack.mjs';

const schema = 'lamp-fold:1';
const eventLimit = 8192;

export function save(state) {
  return `${JSON.stringify({schema, events: state.events}, null, 2)}\n`;
}

export function load(text) {
  const doc = JSON.parse(text);
  if (doc?.schema !== schema || !Array.isArray(doc.events) || doc.events.length > eventLimit) throw new RangeError('Open an original Lamp Fold shift.');
  return doc.events.reduce((state, event) => {
    if (event?.type === 'swap') return swap(state, event.gap);
    if (event?.type === 'lamp') return aim(state, event.lamp);
    if (event?.type === 'expose') return expose(state);
    if (event?.type === 'seal') return seal(state);
    if (event?.type === 'focus') return focus(state, event.deliverable);
    if (event?.type === 'bench') {
      return setBench(state, {low: event.L.low, high: event.L.high}, {low: event.R.low, high: event.R.high});
    }
    if (event?.type === 'knob') return lockGear(state, event.gear);
    if (event?.type === 'read') return takeReading(state, event.window);
    if (event?.type === 'sign') return sign(state);
    throw new RangeError('This shift contains an unknown physical action.');
  }, start());
}
