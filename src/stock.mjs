export const original = Object.freeze(['A','B','C','D','E']);
export const standard = 32768;
export const width = 12;
export const height = 4;

const materials = {
  A: ['Amber gate', 4, 8, 3, 0, 0],
  B: ['Green donor', 4, 7, 8, 3, 0],
  C: ['Red donor', 5, 8, 7, 0, 2],
  D: ['Green gate', 3, 4, 8, 0, 0],
  E: ['Mixed donor', 6, 8, 5, 1, 1],
};

export const sheets = Object.freeze(Object.fromEntries(Object.entries(materials).map(([id, spec]) => {
  const [name, u, g, r, green, red] = spec;
  return [id, Object.freeze({id,name,u,g,r,green,red})];
})));

export const lamps = Object.freeze({visible:'Visible lamp', green:'UV · green pickup', red:'UV · red pickup'});

export function sourcePixel(lamp, x, y) {
  if (!Object.hasOwn(lamps, lamp)) throw new RangeError('Unknown lamp.');
  if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || x >= width || y < 0 || y >= height) {
    throw new RangeError('The original plate does not support this point.');
  }
  const window = x < width / 2 ? 'L' : 'R';
  if (y === 0) return {window, u:lamp === 'visible' ? 0 : standard, g:lamp === 'visible' ? 24576 : 0, r:lamp === 'visible' ? 16384 : 0};
  if (y === height - 1 && (x === 0 || x === width - 1)) return null;
  const mark = (x + 2 * y) % 5;
  return lamp === 'visible' ? {window,u:0,g:8192 + 4096 * mark,r:24576 - 4096 * mark} : {window,u:standard - 4096 * mark,g:0,r:0};
}
