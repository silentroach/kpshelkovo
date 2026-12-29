/* global layers */
const find = (selector) => document.querySelector(selector);
const canvas = find('canvas');
const ctx = canvas.getContext('2d');
const zone = find('#zone');
const feature = find('#feature');
for (const name of [...new Set(layers.parcels.flatMap((item) => item.features))].sort()) {
  feature.add(new Option(name, name));
}
const output = find('output');
const photo = new Image();
let selected;
let scale;
let center;

// Keep coordinates in the catalog's local metres; canvas Y increases southwards.
function path(lines, closed = true) {
  const shape = new Path2D();
  for (const line of lines) {
    shape.moveTo(...line[0]);
    for (const point of line.slice(1)) {
      shape.lineTo(...point);
    }
    if (closed) {
      shape.closePath();
    }
  }
  return shape;
}

const roads = path(layers.roads, false);
const water = path(layers.water);
const border = path(layers.boundary);
const objects = [...layers.zones, ...layers.parcels];
for (const item of objects) {
  item.path = path(item.rings);
}
const visible = ({ properties }) =>
  (properties.status !== 'review' || find('#review').checked) &&
  (properties.location !== 'outside' || find('#outside').checked);

function paint(shape, stroke, width, fill) {
  ctx.strokeStyle = stroke;
  ctx.lineWidth = width / scale;
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill(shape, 'evenodd');
  }
  ctx.stroke(shape);
}

function draw() {
  const { clientWidth: w, clientHeight: h } = canvas;
  const ratio = devicePixelRatio;
  canvas.width = w * ratio;
  canvas.height = h * ratio;
  ctx.scale(ratio, ratio);
  ctx.translate(w / 2, h / 2);
  ctx.save();
  ctx.scale(scale, -scale);
  ctx.translate(-center[0], -center[1]);
  if (photo.naturalWidth && find('#show').checked) {
    const [[x, y], [right, bottom]] = layers.image;
    ctx.save();
    ctx.scale(1, -1);
    ctx.globalAlpha = 0.65;
    ctx.drawImage(photo, x, -y, right - x, y - bottom);
    ctx.restore();
  }
  const zones = layers.zones.filter(visible);
  const parcels = find('#plots').checked ? layers.parcels : [];
  for (const item of zones) {
    const color = item.properties.status === 'review' ? '#b65d00' : '#177446';
    paint(item.path, color, 2, color + '52');
  }
  if (find('#water').checked) {
    paint(water, '#357dad', 1, '#79c8f5aa');
  }
  if (find('#roads').checked) {
    paint(roads, '#a58356', 2);
  }
  for (const item of parcels) {
    if (item.features.includes(feature.value)) {
      paint(item.path, '#9a5400', 1.5, '#ffcc39aa');
    } else {
      paint(item.path, '#465854aa', 0.8);
    }
  }
  if (find('#border').checked) {
    ctx.setLineDash([7 / scale, 4 / scale]);
    paint(border, '#923787', 2);
    ctx.setLineDash([]);
  }
  if (selected) {
    paint(selected.path, '#113db0', 3, '#2157cc26');
  }
  ctx.restore();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.strokeStyle = 'white';
  ctx.lineWidth = 3;
  for (const item of [...parcels, ...zones]) {
    if (item.code && scale < 1.8 && item !== selected) {
      continue;
    }
    const x = (item.label[0] - center[0]) * scale;
    const y = (center[1] - item.label[1]) * scale;
    const text = item.id ?? item.code.slice(4);
    ctx.font = item.id ? 'bold 16px system-ui' : '12px system-ui';
    ctx.fillStyle = item === selected ? '#113db0' : '#183b2c';
    ctx.strokeText(text, x, y);
    ctx.fillText(text, x, y);
  }
}

function fit(rings) {
  const points = rings.flat();
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  const left = Math.min(...xs);
  const bottom = Math.min(...ys);
  const width = Math.max(...xs) - left;
  const height = Math.max(...ys) - bottom;
  center = [left + width / 2, bottom + height / 2];
  scale =
    0.9 *
    Math.min(
      canvas.clientWidth / Math.max(width, 125),
      canvas.clientHeight / Math.max(height, 125)
    );
  draw();
}

function choose(item) {
  selected = item;
  zone.value = item?.id ?? '';
  if (item?.id) {
    const { name, note, location, status } = item.properties;
    output.textContent = `${item.id} · ${name}\n${location} · ${status}\n${note}`;
  } else if (item) {
    output.textContent = `${[item.code, ...item.aliases].join(', ')}\nГенплан: ${item.features.join(', ') || 'нет отметок'}`;
  } else {
    output.textContent = 'Выберите зону или участок на карте.';
  }
  draw();
}

function update() {
  zone.replaceChildren(new Option('Выбрать зону', ''));
  for (const item of layers.zones.filter(visible)) {
    zone.add(new Option(`${item.id} · ${item.properties.name}`, item.id));
  }
  choose(
    selected && (selected.id ? visible(selected) : find('#plots').checked) ? selected : undefined
  );
}
find('section').addEventListener('change', update);
feature.addEventListener('change', () => {
  find('#plots').checked = true;
  draw();
});
zone.addEventListener('change', () => {
  choose(layers.zones.find((item) => item.id === zone.value));
  if (selected) {
    fit(selected.rings);
  }
});
find('form').addEventListener('submit', (event) => {
  event.preventDefault();
  const query = find('[type=search]').value.trim().toUpperCase();
  const matches = layers.parcels.filter((item) =>
    [item.code, ...item.aliases].some((code) => code === query || code.slice(4) === query)
  );
  if (matches.length !== 1) {
    choose();
    output.textContent = matches.length
      ? `Уточните код: ${matches.map((item) => item.code).join(', ')}`
      : 'Участок не найден';
    return;
  }
  find('#plots').checked = true;
  choose(matches[0]);
  fit(selected.rings);
});

function overview() {
  selected = undefined;
  fit([...layers.boundary, ...objects.flatMap((item) => item.rings)]);
  update();
}
find('#reset').addEventListener('click', overview);
function zoom(factor, dx = 0, dy = 0) {
  const next = Math.max(0.01, Math.min(scale * factor, 200));
  center[0] += dx * (1 / scale - 1 / next);
  center[1] -= dy * (1 / scale - 1 / next);
  scale = next;
  draw();
}
find('#plus').addEventListener('click', () => zoom(1.6));
find('#minus').addEventListener('click', () => zoom(1 / 1.6));
canvas.addEventListener('wheel', (event) => {
  event.preventDefault();
  zoom(
    event.deltaY < 0 ? 1.2 : 1 / 1.2,
    event.offsetX - canvas.clientWidth / 2,
    event.offsetY - canvas.clientHeight / 2
  );
});
let drag;
canvas.addEventListener('pointerdown', (event) => {
  canvas.setPointerCapture(event.pointerId);
  drag = { x: event.offsetX, y: event.offsetY, center };
});
canvas.addEventListener('pointermove', (event) => {
  if (!drag) {
    return;
  }
  center = [
    drag.center[0] - (event.offsetX - drag.x) / scale,
    drag.center[1] + (event.offsetY - drag.y) / scale
  ];
  draw();
});
canvas.addEventListener('pointercancel', () => {
  drag = undefined;
});
canvas.addEventListener('pointerup', (event) => {
  if (!drag) {
    return;
  }
  const distance = Math.hypot(event.offsetX - drag.x, event.offsetY - drag.y);
  drag = undefined;
  if (distance > 4) {
    return;
  }
  const hit = (item) =>
    ctx.isPointInPath(
      item.path,
      event.offsetX * devicePixelRatio,
      event.offsetY * devicePixelRatio,
      'evenodd'
    );
  ctx.save();
  ctx.scale(scale, -scale);
  ctx.translate(-center[0], -center[1]);
  const parcel = find('#plots').checked && layers.parcels.find(hit);
  const item = parcel || layers.zones.filter(visible).find(hit);
  ctx.restore();
  choose(item);
});
if (layers.image) {
  find('#photo').hidden = false;
  find('#show').addEventListener('change', draw);
  find('[type=file]').addEventListener('change', (event) => {
    const file = event.target.files[0];
    if (photo.src) {
      URL.revokeObjectURL(photo.src);
    }
    if (file) {
      photo.src = URL.createObjectURL(file);
    } else {
      photo.removeAttribute('src');
    }
    draw();
  });
  photo.addEventListener('load', draw);
}
overview();
new ResizeObserver(draw).observe(canvas);
