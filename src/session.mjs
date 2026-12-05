import {aim, expose, start, swap} from './rack.mjs';

const schema = 'lamp-fold:1';

export function save(state) {
  return `${JSON.stringify({schema, events:state.events}, null, 2)}\n`;
}

export function load(text) {
  const doc = JSON.parse(text);
  if (doc?.schema !== schema || !Array.isArray(doc.events) || doc.events.length > 4096) throw new RangeError('Open an original Lamp Fold shift.');
  return doc.events.reduce((state, event) => {
    if (event?.type === 'swap') return swap(state, event.gap);
    if (event?.type === 'lamp') return aim(state, event.lamp);
    if (event?.type === 'expose') return expose(state);
    throw new RangeError('This shift contains an unknown physical action.');
  }, start());
}
