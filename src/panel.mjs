import {height, width} from './stock.mjs';

export function viewOf(state, shotId) {
  return state.shots.find(shot => shot.id === Number(shotId)) ?? null;
}

export function atPoint(x, y, rect) {
  if (!(rect.width > 0) || !(rect.height > 0)) return null;
  const ix = Math.floor((x - rect.left) * width / rect.width);
  const iy = Math.floor((y - rect.top) * height / rect.height);
  return ix >= 0 && ix < width && iy >= 0 && iy < height ? {x:ix,y:iy} : null;
}

export function statusFor(state, shot) {
  return shot ? `Exposure ${shot.id} · mount ${shot.version} · ${shot.order.join(' → ')}${shot.version !== state.version ? ' · earlier mount' : ''}` : 'Expose the actual card to make an original.';
}
