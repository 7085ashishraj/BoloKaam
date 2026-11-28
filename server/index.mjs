import { createApp } from './app.mjs';
import { FileStore, MongoStore } from './store.mjs';
const store = process.env.MONGODB_URI
  ? new MongoStore(process.env.MONGODB_URI)
  : new FileStore(process.env.DATA_FILE || '.data/workshops.json');
const port = Number(process.env.PORT || 3000);
const app = createApp(store);
const server = app.listen(port, '0.0.0.0', () => console.log(`BoloKaam: http://localhost:${port}`));
store.connect().catch(() => {
  console.error('Workshop storage is unavailable. The main screen remains accessible; restart after storage is available.');
});
async function stop() { server.close(); await store.close(); }
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
