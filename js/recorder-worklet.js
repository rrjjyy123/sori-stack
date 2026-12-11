// 들어오는 소리를 시각(frame)과 함께 메인 화면으로 보낸다.
class Tap extends AudioWorkletProcessor {
  constructor(o) {
    super();
    this.ch = o.processorOptions?.channels || 1;
    this.size = 1024;
    this.reset();
  }
  reset() { this.n = 0; this.buf = Array.from({ length: this.ch }, () => new Float32Array(this.size)); }
  process(inputs) {
    const inp = inputs[0];
    if (this.n === 0) this.start = currentFrame;
    for (let c = 0; c < this.ch; c++) {
      const src = inp[c] || inp[0];
      if (src) this.buf[c].set(src, this.n);
    }
    this.n += 128;
    if (this.n >= this.size) {
      this.port.postMessage({ frame: this.start, data: this.buf }, this.buf.map(b => b.buffer));
      this.reset();
    }
    return true;
  }
}
registerProcessor('tap', Tap);
