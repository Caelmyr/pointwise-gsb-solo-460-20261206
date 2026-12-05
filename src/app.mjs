import {lamps, sheets} from './stock.mjs';
import {aim, expose, focused, focus, lockGear, seal, sign, start, swap, takeReading, setBench} from './rack.mjs';
import {imageBytes, ledger, readAt} from './readings.mjs';
import {load, save} from './session.mjs';
import {atPoint, statusFor, viewOf} from './panel.mjs';
import {compareCandidates} from './workorder.mjs';
import {deliverableText} from './deliverable.mjs';
import {parseRatio, tuning} from './bench.mjs';

const $ = id => document.getElementById(id);
const canvas = $('image');
const ctx = canvas.getContext('2d');
let state = start();
let selected = null;
let rehearsal = compareCandidates();
const element = (tag, text) => Object.assign(document.createElement(tag), {textContent: text});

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
    const bands = shot.lamp === 'visible' ? ['g', 'r'] : [shot.lamp === 'green' ? 'g' : 'r'];
    $('pixel-status').textContent = `${hit.incident.window} · (${x}, ${y}) · ${bands.map(b => `${b.toUpperCase()} ${hit.output[b]}`).join(' · ')}`;
    $('pixel').replaceChildren(...hit.layers.map(layer => {
      const row = element('tr', '');
      row.append(element('th', layer.id), element('td', `${layer.before.u} → ${layer.after.u}`),
        element('td', bands.map(b => `${b.toUpperCase()} ${layer.before[b]} → ${layer.after[b]} (+${layer.added[b]})`).join(' · ')));
      return row;
    }));
  } catch (error) {$('pixel-status').textContent = error.message;}
}

const percent = value => `${(value * 100).toFixed(3)}%`;
const fixed = value => Math.round(value * 1000) / 1000;

function renderPlan() {
  $('plan-status').textContent = 'no physical action';
  $('plan-rows').replaceChildren(...rehearsal.rows.map(row => {
    const tr = element('tr', '');
    const verdict = row.feasible ? 'both hold' : `${row.greenOk ? '' : 'green short '}${row.redOk ? '' : 'red over'}`.trim();
    tr.append(
      element('th', row.order.join('')),
      element('td', String(row.swaps)),
      element('td', String(row.output.g)),
      element('td', String(row.output.r)),
      element('td', verdict),
      element('td', row.feasible ? `±${percent(row.drift)} (UV ${Math.round(row.uvLow)}–${Math.round(row.uvHigh)})` : 'not feasible at any level'),
      element('td', row.order.join('') === rehearsal.recommendedId ? 'recommended' : ''));
    tr.classList.toggle('bad', !row.feasible);
    tr.classList.toggle('good', row.order.join('') === rehearsal.recommendedId);
    return tr;
  }));
  const recommended = rehearsal.rows.find(row => row.order.join('') === rehearsal.recommendedId);
  const rejected = rehearsal.rows.find(row => row.order.join('') === 'BACDE');
  $('plan-advice').textContent = recommended
    ? `Mount ${recommended.order.join('')}: ${recommended.swaps} adjacent swaps from ABCDE and the standard lamp may drift ±${percent(recommended.drift)} while green ≥ 4900 and red ≤ 900 both keep holding. BACDE needs only 1 swap but its red output is ${rejected.output.r} at nominal input and never holds the red hard line, so BACDE is given up even though it costs one fewer swap. Rehearsal only — nothing on the bench has moved.`
    : 'No candidate holds both hard lines.';
}

function renderMount() {
  $('mount-status').textContent = `${state.version} physical exchanges`;
  $('lamp').value = state.lamp;
  [...$('order').children].forEach((cell, i) => cell.replaceChildren(element('strong', state.order[i]), element('span', sheets[state.order[i]].name)));
  $('shots').replaceChildren(new Option('Choose an exposure', ''), ...state.shots.map(item => new Option(`${item.id} · ${lamps[item.lamp]} · mount ${item.version}`, String(item.id))));
  const shot = viewOf(state, selected);
  $('shots').value = shot ? String(shot.id) : '';
  $('shot-status').textContent = statusFor(state, shot);
  $('png').disabled = $('csv').disabled = !shot;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (shot) ctx.putImageData(new ImageData(imageBytes(shot), canvas.width, canvas.height), 0, 0);
  detail(shot);
}

function renderDeliverables() {
  const current = focused(state);
  $('deliverable-status').textContent = current ? `Tuning deliverable ${current.id} · mount ${current.sealedAtVersion} · ${current.order.join(' → ')}` : 'no deliverable selected';
  $('deliverables').replaceChildren(new Option('Choose a deliverable', ''), ...state.deliverables.map(item => new Option(`${item.id} · mount ${item.sealedAtVersion} · ${item.order.join('')}`, String(item.id))));
  $('deliverables').value = current ? String(current.id) : '';
  $('export-deliverable').disabled = !current;
  $('deliverable-rows').replaceChildren(...state.deliverables.map(item => {
    const tr = element('tr', '');
    const walk = item.swapWalk.map(event => `gap ${event.gap + 1}`).join(', ');
    const shots = item.shots.map(shot => `${shot.lampName} (shot ${shot.id}, g ${shot.output.g} / r ${shot.output.r})`).join(' + ');
    tr.append(element('th', String(item.id)), element('td', String(item.sealedAtVersion)), element('td', item.order.join(' → ')), element('td', walk || 'none'), element('td', shots));
    return tr;
  }));
}

function renderBench() {
  const current = focused(state);
  if (!current) {
    $('bench-status').textContent = 'seal and select a deliverable first';
    $('bench-rows').replaceChildren();
    $('reading-rows').replaceChildren();
    $('common-status').textContent = '';
    $('signature-status').textContent = '';
    $('gear').replaceChildren(new Option('no common gear', ''));
    return;
  }
  $('bench-status').textContent = `deliverable ${current.id} · ${current.order.join(' → ')}`;
  if (!state.bench) {
    $('bench-rows').replaceChildren();
    $('common-status').textContent = 'Waiting for the four endpoint relative UV readings.';
  } else {
    const analysis = tuning(current.order, state.bench);
    $('bench-rows').replaceChildren(...analysis.windows.map(window => {
      const tr = element('tr', '');
      if (!window.complete) {
        tr.append(element('th', window.windowId), element('td', 'pending'), element('td', '—'), element('td', window.missing));
        return tr;
      }
      tr.append(
        element('th', window.windowId),
        element('td', window.factors.map((factor, gear) => `${gear}:${fixed(factor)}`).join('  ')),
        element('td', window.allowed.length ? window.allowed.join(', ') : 'none'),
        element('td', analysis.blocked ? analysis.blocked[window.windowId] : '—'));
      tr.classList.toggle('bad', !window.allowed.length);
      return tr;
    }));
    if (analysis.common.length) {
      $('common-status').textContent = `Common gears legal for both windows at once: ${analysis.common.join(', ')}. Only one shared gear may be locked.`;
    } else {
      const sides = Object.entries(analysis.blocked ?? {}).map(([id, side]) => `${id} ${side}`).join('; ');
      $('common-status').textContent = `No common gear — ${sides}. No averaging and no separate tuning; change the bench readings or deliverable.`;
    }
    $('gear').replaceChildren(new Option('Choose a common gear', ''), ...analysis.common.map(gear => new Option(String(gear), String(gear))));
  }
  $('gear').value = state.knobGear == null ? '' : String(state.knobGear);
  $('read-l').disabled = $('read-r').disabled = state.knobGear == null;
  $('reading-rows').replaceChildren(...['L', 'R'].map(windowId => {
    const reading = state.readings[windowId];
    const tr = element('tr', '');
    if (!reading) {
      tr.append(element('th', windowId), ...Array(5).fill(0).map(() => element('td', '—')), element('td', 'not read'));
      return tr;
    }
    const ok = reading.greenOk && reading.redOk;
    tr.append(element('th', windowId), element('td', String(reading.gear)), element('td', fixed(reading.factor)),
      element('td', Math.round(reading.incidentUv)), element('td', String(reading.output.g)), element('td', String(reading.output.r)),
      element('td', ok ? 'both hard lines hold' : 'hard line failed'));
    tr.classList.toggle('bad', !ok);
    tr.classList.toggle('good', ok);
    return tr;
  }));
  if (state.signature) {
    $('signature-status').textContent = `Signed at gear ${state.signature.gear} with real L and R readings on deliverable ${state.signature.deliverable}. Any exchange, bench change, gear change or deliverable switch voids this signature.`;
  } else {
    $('signature-status').textContent = 'Unsigned. Lock one common gear, take both real window readings at that gear, then sign.';
  }
}

function render() {
  renderPlan();
  renderMount();
  renderDeliverables();
  renderBench();
}

function deliver(name, blob) {
  const anchor = element('a', '');
  const href = URL.createObjectURL(blob);
  anchor.href = href;
  anchor.download = name;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}

for (const [i, material] of Object.values(sheets).entries()) {
  $('order').append(element('li', ''));
  if (i < 4) {
    const button = element('button', `Swap ${i + 1}–${i + 2}`);
    button.dataset.gap = i;
    button.onclick = () => act(() => {state = swap(state, i);}, `Exchanged slots ${i + 1} and ${i + 2}.`);
    $('latches').append(button);
  }
  const row = element('tr', '');
  row.append(element('th', `${material.id} · ${material.name}`), ...['u', 'g', 'r', 'green', 'red'].map(key => element('td', `${material[key]}/8`)));
  $('materials').append(row);
}
$('lamp').onchange = event => act(() => {state = aim(state, event.target.value);}, 'Lamp selected.');
$('expose').onclick = () => act(() => {state = expose(state);selected = state.shots.at(-1).id;}, 'Original exposure captured.');
$('shots').onchange = event => {selected = event.target.value;render();};
$('inspect').onclick = () => detail(viewOf(state, selected));
canvas.onclick = event => {
  const point = atPoint(event.clientX, event.clientY, canvas.getBoundingClientRect());
  if (point) {$('x').value = point.x;$('y').value = point.y;detail(viewOf(state, selected));}
};
$('png').onclick = () => {
  const shot = viewOf(state, selected);
  if (shot) canvas.toBlob(blob => {if (blob) deliver(`lamp-${shot.id}-${shot.lamp}.png`, blob);}, 'image/png');
};
$('csv').onclick = () => {
  const shot = viewOf(state, selected);
  if (shot) deliver(`lamp-${shot.id}-${shot.lamp}.csv`, new Blob([ledger(shot)], {type: 'text/csv'}));
};
$('save').onclick = () => deliver('lamp-fold-shift.json', new Blob([save(state)], {type: 'application/json'}));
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

// Rehearsal buttons recompute the comparison only; they do not touch the rack.
for (const order of ['BACDE', 'BADCE']) {
  const button = element('button', `Rehearse ${order}`);
  button.onclick = () => {rehearsal = compareCandidates();renderPlan();report(`${order} rehearsal only: no sheet moved, no exposure taken.`);};
  $('plan-status').after(button);
}

$('seal').onclick = () => act(() => {state = seal(state);}, 'Deliverable sealed from this mounting session with both real exposures.');
$('deliverables').onchange = event => {
  if (!event.target.value) return;
  act(() => {state = focus(state, event.target.value);}, 'Deliverable selected for bench tuning.');
};
$('export-deliverable').onclick = () => {
  const current = focused(state);
  if (current) deliver(`lamp-fold-deliverable-${current.id}.json`, new Blob([deliverableText(current)], {type: 'application/json'}));
};

const endpointInputs = () => ({
  left: {low: $('l0').value, high: $('l8').value},
  right: {low: $('r0').value, high: $('r8').value},
});
$('apply-bench').onclick = () => act(() => {
  const {left, right} = endpointInputs();
  state = setBench(state, left, right);
}, 'Endpoint relative UV readings recorded for this bench.');
$('preset-1').onclick = () => {
  $('l0').value = '1/2';$('l8').value = '3/2';$('r0').value = '1/2';$('r8').value = '3/2';
  act(() => {state = setBench(state, {low: '1/2', high: '3/2'}, {low: '1/2', high: '3/2'});}, 'Preset 1 endpoint readings recorded.');
};
$('preset-2').onclick = () => {
  $('l0').value = '1/4';$('l8').value = '5/4';$('r0').value = '3/4';$('r8').value = '7/4';
  act(() => {state = setBench(state, {low: '1/4', high: '5/4'}, {low: '3/4', high: '7/4'});}, 'Preset 2 endpoint readings recorded.');
};
$('gear').onchange = event => {
  if (!event.target.value) return;
  act(() => {state = lockGear(state, Number(event.target.value));}, `Shared knob locked at gear ${event.target.value}.`);
};
$('read-l').onclick = () => act(() => {state = takeReading(state, 'L');}, 'Real left-window exposure read at the locked gear.');
$('read-r').onclick = () => act(() => {state = takeReading(state, 'R');}, 'Real right-window exposure read at the locked gear.');
$('sign').onclick = () => act(() => {state = sign(state);}, 'Signed with both real window readings at the locked gear.');

for (const input of ['l0', 'l8', 'r0', 'r8']) $(input).oninput = () => $(input).classList.toggle('invalid', $(input).value !== '' && parseRatio($(input).value) == null);
render();
