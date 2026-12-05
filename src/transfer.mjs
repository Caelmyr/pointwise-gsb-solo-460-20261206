import {original, sheets} from './stock.mjs';

export function orderOf(order) {
  if (!Array.isArray(order) || order.length !== original.length || new Set(order).size !== original.length || order.some(id => !Object.hasOwn(sheets, id))) {
    throw new RangeError('Use each physical sheet exactly once.');
  }
  return order;
}

export function through(input, sheet) {
  const added = {g:input.u * sheet.green / 8,r:input.u * sheet.red / 8};
  return {
    id:sheet.id,
    before:{u:input.u,g:input.g,r:input.r},
    added,
    after:{u:input.u * sheet.u / 8,g:input.g * sheet.g / 8 + added.g,r:input.r * sheet.r / 8 + added.r},
  };
}

export function trace(input, order) {
  orderOf(order);
  let output = {u:input.u,g:input.g,r:input.r};
  const layers = order.map(id => {
    const layer = through(output, sheets[id]);
    output = layer.after;
    return layer;
  });
  return {layers, output};
}
