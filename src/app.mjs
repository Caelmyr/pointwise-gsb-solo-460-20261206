import {lamps, sheets} from './stock.mjs';
import {aim, expose, start, swap} from './rack.mjs';
import {imageBytes, ledger, readAt} from './readings.mjs';
import {load, save} from './session.mjs';
import {atPoint, statusFor, viewOf} from './panel.mjs';

const $ = id => document.getElementById(id);
const canvas = $('image');
const ctx = canvas.getContext('2d');
let state = start();
let selected = null;
const element = (tag, text) => Object.assign(document.createElement(tag), {textContent:text});

function report(message, failed = false) {
  $('messages').textContent = message;
  $('messages').classList.toggle('error', failed);
}

function act(action, message) {
  try {action();render();report(message);} catch (error) {report(error.message, true);}
}

function detail(shot) {
  $('pixel').replaceChildren();
  if (!shot) {$('pixel-status').textContent = 'No original exposure yet.';return;}
  try {
    const x = $('x').valueAsNumber;
    const y = $('y').valueAsNumber;
    const hit = readAt(shot, x, y);
    if (!hit) {$('pixel-status').textContent = `(${x}, ${y}) has no plate support.`;return;}
    const bands = shot.lamp === 'visible' ? ['g','r'] : [shot.lamp === 'green' ? 'g' : 'r'];
    $('pixel-status').textContent = `${hit.incident.window} · (${x}, ${y}) · ${bands.map(b => `${b.toUpperCase()} ${hit.output[b]}`).join(' · ')}`;
    $('pixel').replaceChildren(...hit.layers.map(layer => {
      const row = element('tr', '');
      row.append(element('th', layer.id),element('td', `${layer.before.u} → ${layer.after.u}`),
        element('td', bands.map(b => `${b.toUpperCase()} ${layer.before[b]} → ${layer.after[b]} (+${layer.added[b]})`).join(' · ')));
      return row;
    }));
  } catch (error) {$('pixel-status').textContent = error.message;}
}

function render() {
  const shot = viewOf(state, selected);
  $('mount-status').textContent = `${state.version} physical exchanges`;
  $('lamp').value = state.lamp;
  [...$('order').children].forEach((cell, i) => cell.replaceChildren(element('strong',state.order[i]),element('span',sheets[state.order[i]].name)));
  $('shots').replaceChildren(new Option('Choose an exposure',''), ...state.shots.map(item => new Option(`${item.id} · ${lamps[item.lamp]} · mount ${item.version}`,String(item.id))));
  $('shots').value = shot ? String(shot.id) : '';
  $('shot-status').textContent = statusFor(state, shot);
  $('png').disabled = $('csv').disabled = !shot;
  ctx.clearRect(0,0,canvas.width,canvas.height);
  if (shot) ctx.putImageData(new ImageData(imageBytes(shot),canvas.width,canvas.height),0,0);
  detail(shot);
}

function deliver(name, blob) {
  const anchor = element('a','');
  const href = URL.createObjectURL(blob);
  anchor.href = href;
  anchor.download = name;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}

for (const [i, material] of Object.values(sheets).entries()) {
  $('order').append(element('li',''));
  if (i < 4) {
    const button = element('button',`Swap ${i + 1}–${i + 2}`);
    button.dataset.gap = i;
    button.onclick = () => act(() => {state = swap(state, i);},`Exchanged slots ${i + 1} and ${i + 2}.`);
    $('latches').append(button);
  }
  const row = element('tr','');
  row.append(element('th',`${material.id} · ${material.name}`), ...['u','g','r','green','red'].map(key => element('td',`${material[key]}/8`)));
  $('materials').append(row);
}
$('lamp').onchange = event => act(() => {state = aim(state, event.target.value);}, 'Lamp selected.');
$('expose').onclick = () => act(() => {state = expose(state);selected = state.shots.at(-1).id;}, 'Original exposure captured.');
$('shots').onchange = event => {selected = event.target.value;render();};
$('inspect').onclick = () => detail(viewOf(state, selected));
canvas.onclick = event => {
  const point = atPoint(event.clientX,event.clientY,canvas.getBoundingClientRect());
  if (point) {$('x').value = point.x;$('y').value = point.y;detail(viewOf(state,selected));}
};
$('png').onclick = () => {
  const shot = viewOf(state,selected);
  if (shot) canvas.toBlob(blob => {if (blob) deliver(`lamp-${shot.id}-${shot.lamp}.png`,blob);}, 'image/png');
};
$('csv').onclick = () => {
  const shot = viewOf(state,selected);
  if (shot) deliver(`lamp-${shot.id}-${shot.lamp}.csv`,new Blob([ledger(shot)],{type:'text/csv'}));
};
$('save').onclick = () => deliver('lamp-fold-shift.json',new Blob([save(state)],{type:'application/json'}));
$('open').onchange = async event => {
  const file = event.target.files[0];
  if (!file) return;
  event.target.value = '';
  try {
    state = load(await file.text());
    selected = state.shots.at(-1)?.id ?? null;
    render();
    report('Shift reopened from the original actions.');
  } catch (error) {report(error.message, true);}
};
render();
