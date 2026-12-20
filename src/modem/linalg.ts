/** Solve complex linear system A w = b (A is n x n, row-major) by Gaussian elimination with partial pivoting. */
export function solveComplex(
  Are: Float64Array,
  Aim: Float64Array,
  bre: Float64Array,
  bim: Float64Array,
  n: number,
): { re: Float64Array; im: Float64Array } | null {
  const ar = Float64Array.from(Are);
  const ai = Float64Array.from(Aim);
  const xr = Float64Array.from(bre);
  const xi = Float64Array.from(bim);
  for (let c = 0; c < n; c++) {
    let piv = c;
    let best = ar[c * n + c] ** 2 + ai[c * n + c] ** 2;
    for (let r = c + 1; r < n; r++) {
      const m = ar[r * n + c] ** 2 + ai[r * n + c] ** 2;
      if (m > best) {
        best = m;
        piv = r;
      }
    }
    if (best < 1e-300) return null;
    if (piv !== c) {
      for (let j = 0; j < n; j++) {
        let t = ar[c * n + j];
        ar[c * n + j] = ar[piv * n + j];
        ar[piv * n + j] = t;
        t = ai[c * n + j];
        ai[c * n + j] = ai[piv * n + j];
        ai[piv * n + j] = t;
      }
      let t = xr[c];
      xr[c] = xr[piv];
      xr[piv] = t;
      t = xi[c];
      xi[c] = xi[piv];
      xi[piv] = t;
    }
    // inverse of pivot
    const pr = ar[c * n + c];
    const pi = ai[c * n + c];
    const den = pr * pr + pi * pi;
    const ir = pr / den;
    const ii = -pi / den;
    for (let r = c + 1; r < n; r++) {
      const er = ar[r * n + c];
      const ei = ai[r * n + c];
      if (er === 0 && ei === 0) continue;
      // f = e / pivot
      const fr = er * ir - ei * ii;
      const fi = er * ii + ei * ir;
      for (let j = c; j < n; j++) {
        const cr = ar[c * n + j];
        const ci = ai[c * n + j];
        ar[r * n + j] -= fr * cr - fi * ci;
        ai[r * n + j] -= fr * ci + fi * cr;
      }
      const br = xr[c];
      const bi = xi[c];
      xr[r] -= fr * br - fi * bi;
      xi[r] -= fr * bi + fi * br;
    }
  }
  // back substitution
  for (let r = n - 1; r >= 0; r--) {
    let sr = xr[r];
    let si = xi[r];
    for (let j = r + 1; j < n; j++) {
      const cr = ar[r * n + j];
      const ci = ai[r * n + j];
      sr -= cr * xr[j] - ci * xi[j];
      si -= cr * xi[j] + ci * xr[j];
    }
    const pr = ar[r * n + r];
    const pi = ai[r * n + r];
    const den = pr * pr + pi * pi;
    xr[r] = (sr * pr + si * pi) / den;
    xi[r] = (si * pr - sr * pi) / den;
  }
  return { re: xr, im: xi };
}
