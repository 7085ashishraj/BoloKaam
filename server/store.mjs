import { readFile, mkdir, writeFile, rename } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { emptyWorkshop } from '../shared/workshop.mjs';

export class ConflictError extends Error {
  constructor(state) { super('The workshop changed. Review the latest card and try again.'); this.state = state; this.status = 409; }
}
export class FileStore {
  constructor(file) { this.file = resolve(file); this.data = {}; this.queue = Promise.resolve(); this.ready = false; this.kind = 'file'; }
  async connect() {
    try { this.data = JSON.parse(await readFile(this.file, 'utf8')); }
    catch (error) { if (error.code !== 'ENOENT') throw new Error('Could not read the workshop data file.'); }
    this.ready = true;
  }
  async read(key) { if(!this.ready)throw new Error('Workshop storage is not ready.');await this.queue; return structuredClone(this.data[key] ?? emptyWorkshop()); }
  transaction(key, update) {
    const operation = this.queue.then(async () => {
      if(!this.ready)throw new Error('Workshop storage is not ready.');
      const previous = this.data[key] ?? emptyWorkshop();
      const outcome = update(structuredClone(previous));
      if (outcome.state.revision !== previous.revision) {
        const next = { ...this.data, [key]: outcome.state };
        await mkdir(dirname(this.file), { recursive: true });
        const temporary = `${this.file}.${randomUUID()}.tmp`;
        await writeFile(temporary, JSON.stringify(next), { mode: 0o600 });
        await rename(temporary, this.file);
        this.data = next;
      }
      return outcome;
    });
    this.queue = operation.catch(() => {});
    return operation;
  }
  async close() { await this.queue; }
}
export class MemoryStore {
  constructor() { this.data = new Map(); this.ready = true; this.kind = 'memory'; this.queue = Promise.resolve(); }
  async read(key) { await this.queue; return structuredClone(this.data.get(key) ?? emptyWorkshop()); }
  transaction(key, update) {
    const operation = this.queue.then(() => {
      const outcome = update(structuredClone(this.data.get(key) ?? emptyWorkshop()));
      this.data.set(key, structuredClone(outcome.state));
      return outcome;
    });
    this.queue = operation.catch(() => {});
    return operation;
  }
  async close() {}
}
export class MongoStore {
  constructor(uri) { this.uri = uri; this.ready = false; this.kind = 'mongodb'; }
  async connect() {
    const { MongoClient } = await import('mongodb');
    this.client = new MongoClient(this.uri, { serverSelectionTimeoutMS: 5000 });
    await this.client.connect();
    this.collection = this.client.db().collection('workshops');
    this.ready = true;
  }
  async read(key) {
    if (!this.ready) throw new Error('Workshop storage is not ready. Please retry shortly.');
    const document = await this.collection.findOne({ _id: key });
    if (!document) return emptyWorkshop();
    const { _id, ...state } = document;
    return state;
  }
  async transaction(key, update) {
    const previous = await this.read(key);
    const outcome = update(structuredClone(previous));
    if (outcome.state.revision === previous.revision) return outcome;
    if (previous.revision === 0) {
      try { await this.collection.insertOne({ _id: key, ...outcome.state }); return outcome; }
      catch (error) { if (error.code === 11000) throw new ConflictError(await this.read(key)); throw error; }
    }
    const result = await this.collection.replaceOne({ _id: key, revision: previous.revision }, { _id: key, ...outcome.state });
    if (!result.matchedCount) throw new ConflictError(await this.read(key));
    return outcome;
  }
  async close() { await this.client?.close(); }
}
