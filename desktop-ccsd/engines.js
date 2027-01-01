// The recognition engines run in processes of their own: the window never freezes, and a fault there cannot close the app.
const { utilityProcess } = require('electron');
const path = require('path');

const IDLE = 10 * 60000; // afterwards the memory of the models is given back
class Engine {
  constructor(file, dir, onEvent) { Object.assign(this, { file, dir, onEvent, child: null, wait: new Map(), seq: 0 }); }
  start() {
    clearTimeout(this.timer); this.timer = setTimeout(() => (this.wait.size || this.busy ? this.start() : this.stop()), IDLE);
    if (this.child) return this.child;
    const c = utilityProcess.fork(path.join(__dirname, this.file), [this.dir], { serviceName: `CocaCola SD ${this.file}`, stdio: 'ignore' });
    c.on('message', (m) => { const w = this.wait.get(m.id); if (!w) return this.onEvent?.(m); this.wait.delete(m.id); if (m.err) { console.error(`${this.file}: ${m.err}`); w.rej(new Error(m.err)); } else w.res(m.v); });
    c.on('exit', () => { if (this.child !== c) return; this.child = null; for (const w of this.wait.values()) w.rej(new Error('engine')); this.wait.clear(); if (this.busy) { this.busy = false; this.onEvent?.({ type: 'error', value: 'engine' }); } });
    return (this.child = c);
  }
  send(m) { this.start().postMessage(m); }
  ask(op, bytes) { return new Promise((res, rej) => { const id = ++this.seq; this.wait.set(id, { res, rej }); this.send({ id, op, bytes }); }); }
  stop() { clearTimeout(this.timer); const c = this.child; this.child = null; c?.kill(); }
}
module.exports = { Engine };
