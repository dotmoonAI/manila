// The other one of a throw, for the tests: a computer that calls a phone, or a phone that answers a computer. It speaks what src/throw.rs and Throw.kt speak.
import { createCipheriv, createDecipheriv, createECDH, createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { connect, createServer } from 'node:net';
const HELLO = Buffer.from('MNLT1'), sum = (...all) => all.reduce((h, b) => h.update(b), createHash('sha256')).digest(), mac = (key, ...all) => all.reduce((h, b) => h.update(b), createHmac('sha256', key)).digest();

/** `friends` maps who it knows to their key. `yes(see)` says whether the three folders are the same. Gives back what you can do with the line. */
class Line {
  constructor(socket, computer, { me = randomBytes(16).toString('base64'), friends = new Map(), meet = true, yes = () => true } = {}) {
    Object.assign(this, { socket, computer, me, friends, meet, yes, sure: false, said: [], caught: [], n: 0, m: 0, buffer: Buffer.alloc(0), wants: null });
    socket.on('data', b => { this.buffer = Buffer.concat([this.buffer, b]); this.feed(); }); socket.on('error', () => {}); socket.on('close', () => { this.closed = true; this.fail?.(new Error('the line is gone')); });
    this.ready = this.start(); this.ready.catch(() => {});
  }
  feed() { if (this.wants && this.buffer.length >= this.wants.n) { const { n, done } = this.wants; this.wants = null; const out = this.buffer.subarray(0, n); this.buffer = this.buffer.subarray(n); done(out); } }
  read(n) { return new Promise((done, fail) => { this.fail = fail; if (this.closed && this.buffer.length < n) return fail(new Error('the line is gone')); this.wants = { n, done }; this.feed(); }); }
  nonce(k) { const b = Buffer.alloc(12); b.writeBigUInt64BE(BigInt(k), 4); return b; }
  send(kind, bytes) { const c = createCipheriv('aes-256-gcm', this.out, this.nonce(this.n++)), shut = Buffer.concat([c.update(Buffer.of(kind)), c.update(bytes), c.final(), c.getAuthTag()]), long = Buffer.alloc(4); long.writeUInt32BE(shut.length); this.socket.write(Buffer.concat([long, shut])); }
  say(what) { this.send(0, Buffer.from(JSON.stringify(what))); }
  async hear() { const shut = await this.read((await this.read(4)).readUInt32BE()), d = createDecipheriv('aes-256-gcm', this.in, this.nonce(this.m++)); d.setAuthTag(shut.subarray(-16)); const plain = Buffer.concat([d.update(shut.subarray(0, -16)), d.final()]); return [plain[0], plain.subarray(1)]; }
  async words() { return JSON.parse((await this.hear())[1]); }
  async start() {
    const own = createECDH('prime256v1'), shown = own.generateKeys(); let promise, theirs;
    if (this.computer) { promise = sum(shown); this.socket.write(Buffer.concat([HELLO, promise])); theirs = Buffer.from(await this.read(65)); this.socket.write(shown); }
    else { const first = Buffer.from(await this.read(37)); if (!first.subarray(0, 5).equals(HELLO)) throw new Error('no hello'); promise = first.subarray(5); this.socket.write(shown); theirs = Buffer.from(await this.read(65)); if (!sum(theirs).equals(promise)) throw new Error('a broken promise'); }
    const all = sum(HELLO, promise, ...(this.computer ? [theirs, shown] : [shown, theirs])), root = mac(all, own.computeSecret(theirs)), key = what => mac(root, what, Buffer.of(1)), [mine, other] = this.computer ? ['computer', 'phone'] : ['phone', 'computer'];
    this.out = key(mine); this.in = key(other); this.see = [...key('see').subarray(0, 3)];
    this.say({ id: this.me, meet: this.meet }); const hello = await this.words(), friend = this.friends.get(hello.id);
    this.say({ proof: friend ? mac(friend, mine, all).toString('base64') : null }); const { proof } = await this.words();
    this.sure = !!friend && !!proof && timingSafeEqual(mac(friend, other, all), Buffer.from(proof, 'base64'));
    if (!this.sure) {
      if (!this.meet || !hello.meet) { this.socket.destroy(); throw new Error('strangers'); }
      if (!await this.yes(this.see)) { this.say({ do: 'no' }); this.socket.end(); throw new Error('not the same'); }
      this.say({ do: 'yes' }); for (;;) { const said = await this.words(); if (said.do === 'yes') break; if (said.do === 'no') throw new Error('they said no'); }
      this.friends.set(hello.id, key('keep')); this.sure = true;
    }
    this.pulse = setInterval(() => this.closed ? clearInterval(this.pulse) : this.say({ do: 'here' }), 4000); this.pulse.unref();
    this.loop().catch(() => {}); return this;
  }
  /** Catches everything into memory. */
  async loop() {
    let now = null; const next = () => { while (now && now.at < now.list.length && (now.list[now.at].dir || now.have === now.list[now.at].size)) { now.at++; now.have = 0; } if (now?.at === now?.list.length) { this.caught.push(now); this.say({ do: 'caught', id: now.id }); now = null; } };
    for (;;) {
      const [kind, bytes] = await this.hear();
      if (kind === 1) { now.files[now.at] = Buffer.concat([now.files[now.at] ?? Buffer.alloc(0), bytes]); now.have += bytes.length; next(); continue; }
      const said = JSON.parse(bytes); if (said.do !== 'here') this.said.push(said.do === 'throw' ? { do: 'throw', id: said.id } : said);
      if (said.do === 'throw') { now = { ...said, files: [], at: 0, have: 0 }; next(); } if (said.do === 'stop') now = null; if (said.do === 'back') this.say({ do: 'returned', id: said.id, ok: true });
    }
  }
  /** `things` is a list of { path, dir, size, look, bytes }. */
  throw(id, things, spot = null, whole = true) { this.say({ do: 'throw', id, spot, list: things.map(({ bytes, ...one }) => ({ size: bytes?.length ?? 0, dir: false, time: 1700000000, ...one })) }); for (const { bytes } of things) for (let i = 0; bytes && i < bytes.length && (whole || !i); i += 1 << 18) this.send(1, bytes.subarray(i, i + (1 << 18))); }
  end() { clearInterval(this.pulse); this.socket.destroy(); }
}
export const computer = (port, how) => new Line(connect(port, '127.0.0.1'), true, how);
/** `on(line)` gets every line that comes in. */
export const phone = (how, on) => new Promise(done => { const door = createServer(socket => on(new Line(socket, false, how))); door.listen(0, '127.0.0.1', () => done({ port: door.address().port, close: () => door.close() })); });
