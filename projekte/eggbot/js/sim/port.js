// Simulierter Port mit derselben Schnittstelle wie ein Web-Serial-SerialPort.
// Er ist ausschliesslich mit einem SimulatedEggBot verbunden.

export class SimulatedSerialPort extends EventTarget {
  /** @param {import('./device.js').SimulatedEggBot} device */
  constructor(device) {
    super();
    this.device = device;
    this.readable = null;
    this.writable = null;
    this.isSimulated = true;
    this._rc = null;
  }

  getInfo() { return { ...this.device.usbInfo }; }

  async open({ baudRate }) {
    if (!this.device.plugged) throw new DOMException('Das Gerät ist nicht verbunden.', 'NetworkError');
    if (this.readable) throw new DOMException('Der Port ist bereits geöffnet.', 'InvalidStateError');
    this.readable = new ReadableStream({ start: (c) => { this._rc = c; } });
    this.writable = new WritableStream({
      write: (chunk) => {
        if (!this.device.plugged) throw new DOMException('Das Gerät wurde getrennt.', 'NetworkError');
        this.device.receive(Uint8Array.from(chunk));
      },
    });
    this.device.attach(this, baudRate);
    // Chrome setzt beim Öffnen DTR/RTS aktiv → Auto-Reset des Uno.
    this.device.dtr = false;
    this.device.setDtr(true);
  }

  async setSignals({ dataTerminalReady }) {
    if (!this.readable) throw new DOMException('Der Port ist geschlossen.', 'InvalidStateError');
    if (dataTerminalReady !== undefined) this.device.setDtr(!!dataTerminalReady);
  }

  _deliver(bytes) {
    if (!this._rc) return;
    try { this._rc.enqueue(Uint8Array.from(bytes)); } catch { /* Stream geschlossen */ }
  }

  _lost() {
    if (this._rc) { try { this._rc.error(new DOMException('The device has been lost.', 'NetworkError')); } catch { /* ignorieren */ } }
    this._rc = null;
    this.readable = null;
    this.writable = null;
    this.dispatchEvent(new Event('disconnect'));
  }

  async close() {
    if (this._rc) { try { this._rc.close(); } catch { /* ignorieren */ } }
    this._rc = null;
    this.readable = null;
    this.writable = null;
    this.device.detach();
  }

  async forget() { await this.close(); }
}
