// Uniform spatial grid for broad-phase queries. Each entity is filed under the cell holding its centre; a
// query visits every cell overlapping its box and returns candidates for the caller's exact test. Positions
// outside the covered square are clamped to the border cells, so queries stay correct anywhere.
export class Grid {
  constructor(cell, half) {
    this.cell = cell;
    this.half = half;
    this.n = Math.ceil((half * 2) / cell);
    this.cells = [];
    for (let i = 0; i < this.n * this.n; i++) this.cells.push([]);
    this.used = [];   // indices of non-empty cells, so clearing is proportional to the population
    this.maxR = 0;    // largest radius filed since the last clear: queries pad by it
  }
  ci(v) {
    const c = Math.floor((v + this.half) / this.cell);
    return c < 0 ? 0 : (c >= this.n ? this.n - 1 : c);
  }
  clear() {
    for (let i = 0; i < this.used.length; i++) this.cells[this.used[i]].length = 0;
    this.used.length = 0;
    this.maxR = 0;
  }
  insert(o) {
    const k = this.ci(o.x) + this.ci(o.y) * this.n, c = this.cells[k];
    if (!c.length) this.used.push(k);
    c.push(o);
    if (o.r > this.maxR) this.maxR = o.r;
  }
  // Fill `out` with every entity whose cell overlaps the box [x0,x1]x[y0,y1]. Returns `out`.
  queryBox(x0, y0, x1, y1, out) {
    out.length = 0;
    const cx0 = this.ci(x0), cx1 = this.ci(x1), cy0 = this.ci(y0), cy1 = this.ci(y1);
    for (let cy = cy0; cy <= cy1; cy++) {
      const row = cy * this.n;
      for (let cx = cx0; cx <= cx1; cx++) {
        const c = this.cells[row + cx];
        for (let i = 0; i < c.length; i++) out.push(c[i]);
      }
    }
    return out;
  }
  // Candidates whose centre may lie within `r` of (x,y), padded by the largest radius and `pad`.
  query(x, y, r, out, pad) {
    const m = r + this.maxR + (pad || 0);
    return this.queryBox(x - m, y - m, x + m, y + m, out);
  }
}
