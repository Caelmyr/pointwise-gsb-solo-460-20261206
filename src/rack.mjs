import {lamps, original} from './stock.mjs';
import {orderOf} from './transfer.mjs';

export function start() {
  return {order:[...original],version:0,lamp:'visible',events:[],shots:[]};
}

export function swap(state, gap) {
  orderOf(state.order);
  if (!Number.isInteger(gap) || gap < 0 || gap >= state.order.length - 1) throw new RangeError('Choose a real adjacent gap.');
  const order = [...state.order];
  [order[gap],order[gap + 1]] = [order[gap + 1],order[gap]];
  return {...state,order,version:state.version + 1,events:[...state.events,{type:'swap',gap}]};
}

export function aim(state, lamp) {
  if (!Object.hasOwn(lamps, lamp)) throw new RangeError('Unknown lamp.');
  return {...state,lamp,events:[...state.events,{type:'lamp',lamp}]};
}

export function expose(state) {
  const shot = {id:state.shots.length + 1,version:state.version,lamp:state.lamp,order:[...state.order]};
  return {...state,shots:[...state.shots,shot],events:[...state.events,{type:'expose'}]};
}
