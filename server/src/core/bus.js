// In-process event bus: how the backend services talk to each other in real time.
// Every published event is also forwarded by the realtime hub to the right Socket.IO rooms,
// and the last 300 events are kept for the admin "live service map".
import { EventEmitter } from 'node:events';
import { randomUUID } from 'node:crypto';

class Bus extends EventEmitter {
  constructor() {
    super();
    this.setMaxListeners(100);
    this.recent = [];
    this.counts = {};
    this.startedAt = Date.now();
  }

  publish(type, payload = {}, source = 'system') {
    const evt = { id: randomUUID().slice(0, 8), type, at: new Date().toISOString(), source, payload };
    this.recent.unshift(evt);
    if (this.recent.length > 300) this.recent.pop();
    this.counts[type] = (this.counts[type] || 0) + 1;
    // Listeners run synchronously; one failing service must not break the others.
    for (const name of [type, '*']) {
      for (const fn of this.listeners(name)) {
        try { fn(evt); } catch (e) { console.error(`[bus] listener for ${name} failed:`, e); }
      }
    }
    return evt;
  }

  // Subscribe with a service name so the admin map can show who listens to what.
  subscribe(type, service, fn) {
    this.on(type, fn);
    (this.subscribers ||= {})[type] = [...new Set([...(this.subscribers[type] || []), service])];
  }
}

export const bus = new Bus();
export const newId = (prefix) => `${prefix}_${randomUUID().replace(/-/g, '').slice(0, 10)}`;
export const nowIso = () => new Date().toISOString();
