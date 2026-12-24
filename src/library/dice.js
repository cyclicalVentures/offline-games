// Project a rotating cube onto each canvas. Keeping the six faces together
// avoids relying on nested 3D CSS layers in mobile WebKit.
const pips = ['4', '08', '048', '0268', '02468', '023568'];

function renderDie(canvas, value, red, time) {
  const ctx = canvas.getContext('2d');
  const scale = canvas.width / 4;
  if (!ctx) return;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const turn = (1 - time) ** 1.55;
  const x = 10.6 * turn,
    y = (red ? 8 : -9) * turn,
    z = (red ? -1.7 : 2.1) * turn;
  const sx = Math.sin(x),
    sy = Math.sin(y),
    sz = Math.sin(z);
  const cx = Math.cos(x),
    cy = Math.cos(y),
    cz = Math.cos(z);
  const axes = [
    [cz * cy, sz * cy, -sy],
    [cz * sy * sx - sz * cx, sz * sy * sx + cz * cx, cy * sx],
    [cz * sy * cx + sz * sx, sz * sy * cx - cz * sx, cy * cx],
  ];
  // A rotation of the same die for each possible top face. Opposites sum to seven.
  const low = Math.min(value, 7 - value);
  const sides = [(low % 3) + 1, ((low + 1) % 3) + 1];
  if (value > 3) sides.reverse();
  sides.push(value);
  ctx.save();
  ctx.translate(scale * 2, scale * 2);
  ctx.scale(scale, scale);
  for (let i = 0; i < 3; i++) {
    const normal = axes[i],
      u = axes[(i + 1) % 3],
      v = axes[(i + 2) % 3];
    if (Math.abs(normal[2]) < 0.001) continue;
    const facing = Math.sign(normal[2]);
    const face = facing > 0 ? sides[i] : 7 - sides[i];
    ctx.save();
    ctx.transform(u[0], u[1], v[0], v[1], normal[0] * facing, normal[1] * facing);
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(-1, -1, 2, 2, 0.32);
    else ctx.rect(-1, -1, 2, 2);
    const edge = ctx.createLinearGradient(-0.6, -1, 0.65, 1);
    edge.addColorStop(0, red ? '#ff6a51' : '#fffef0');
    edge.addColorStop(0.68, red ? '#dc2d30' : '#ffe7ad');
    edge.addColorStop(1, red ? '#be191b' : '#e6b86c');
    ctx.fillStyle = edge;
    ctx.fill();
    ctx.lineWidth = 0.035;
    ctx.strokeStyle = red ? '#ff907375' : '#f6c67b9c';
    ctx.stroke();
    ctx.fillStyle = 'rgba(5,16,36,' + 0.23 * (1 - Math.abs(normal[2])) + ')';
    ctx.fill();
    for (const pip of pips[face - 1]) {
      const col = ((Number(pip) % 3) - 1) * 0.566;
      const row = (Math.floor(Number(pip) / 3) - 1) * 0.566;
      const radius = face === 1 ? 0.266 : 0.192;
      ctx.beginPath();
      ctx.arc(col, row - 0.026, radius + 0.014, 0, Math.PI * 2);
      ctx.fillStyle = red ? '#921821' : '#c89459';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(col, row, radius, 0, Math.PI * 2);
      ctx.fillStyle = red ? '#fff9de' : '#17253a';
      ctx.fill();
    }
    ctx.restore();
  }
  ctx.restore();
}

export function throwDice(pair, dice, reduced) {
  const canvases = dice.map(() => {
    const holder = document.createElement('div');
    holder.className = 'og-die';
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 320;
    holder.appendChild(canvas);
    pair.appendChild(holder);
    return canvas;
  });
  let frame;
  function draw(t) {
    for (let i = 0; i < 2; i++)
      renderDie(canvases[i], dice[i], i === 0, Math.max(0, (t - i * 0.04) / (1 - i * 0.04)));
  }
  const start = performance.now();
  const spin = () => {
    const t = Math.min(1, (performance.now() - start) / 1000);
    draw(t);
    if (t < 1) frame = requestAnimationFrame(spin);
  };
  if (reduced) draw(1);
  else spin();
  return () => {
    cancelAnimationFrame(frame);
    draw(1);
  };
}
