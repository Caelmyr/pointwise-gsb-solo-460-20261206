import {height, sourcePixel, standard, width} from './stock.mjs';
import {trace} from './transfer.mjs';

export function readAt(shot, x, y) {
  const incident = sourcePixel(shot.lamp, x, y);
  return incident ? {...trace(incident, shot.order), incident, x, y} : null;
}

const byte = (amount, full) => Math.max(0, Math.min(255, Math.round(255 * amount / full)));

export function imageBytes(shot) {
  const rgba = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const hit = readAt(shot, x, y);
      if (!hit) {rgba.push(0,0,0,0);continue;}
      const {g,r} = hit.output;
      if (shot.lamp === 'visible') rgba.push(byte(r,standard / 2),byte(g,standard / 2),48,255);
      if (shot.lamp === 'green') rgba.push(0,byte(g,8192),0,255);
      if (shot.lamp === 'red') rgba.push(byte(r,8192),0,0,255);
    }
  }
  return new Uint8ClampedArray(rgba);
}

export function ledger(shot) {
  const rows = ['shot,version,lamp,window,x,y,layer,sheet,band,incident_uv,remaining_uv,incident,generated,transmitted'];
  const bands = shot.lamp === 'visible' ? ['g','r'] : [shot.lamp === 'green' ? 'g' : 'r'];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const hit = readAt(shot, x, y);
      if (!hit) continue;
      hit.layers.forEach(({id,before,after,added}, i) => bands.forEach(band => {
        rows.push([shot.id,shot.version,shot.lamp,hit.incident.window,x,y,i + 1,id,band,before.u,after.u,before[band],added[band],after[band]].join(','));
      }));
    }
  }
  return `${rows.join('\n')}\n`;
}
