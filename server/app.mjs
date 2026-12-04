import express from 'express';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { existsSync } from 'node:fs';
import { applyTurn } from '../shared/workshop.mjs';
import { ConflictError } from './store.mjs';
import { restoreBackup, BackupError } from '../shared/backup.mjs';
import { applyProfile } from '../shared/profile.mjs';

export function createApp(store, { now = () => new Date().toISOString(), rateLimit = true } = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    res.set('X-Content-Type-Options', 'nosniff');
    res.set('X-Frame-Options', 'DENY');
    res.set('Referrer-Policy', 'same-origin');
    if (req.path.startsWith('/api/')) res.set('Cache-Control', 'no-store');
    next();
  });
  const commandJSON=express.json({limit:'16kb'}),backupJSON=express.json({limit:'2mb'});
  app.use((req,res,next)=>(req.path==='/api/restore'?backupJSON:commandJSON)(req,res,next));
  app.get('/api/health', (_req, res) => res.status(store.ready ? 200 : 503).json({ app: 'BoloKaam',version:'2.0.0',ready: store.ready, storage: store.kind, apiKeysRequired: false }));
  const limits = new Map();
  app.use('/api', (req, res, next) => {
    const raw = req.headers.cookie?.split(';').map(s => s.trim()).find(s => s.startsWith('bk_workshop='))?.split('=')[1];
    req.workshopId = /^[a-f\d-]{36}$/i.test(raw ?? '') ? raw : randomUUID();
    if (raw !== req.workshopId) res.cookie('bk_workshop', req.workshopId, { httpOnly: true, sameSite: 'lax', secure: req.secure, maxAge: 1000 * 60 * 60 * 24 * 30, path: '/' });
    if (req.method !== 'GET' && req.headers.origin) {
      try { if (new URL(req.headers.origin).host !== req.headers.host) return res.status(403).json({ error: 'Cross-origin changes are not allowed.' }); }
      catch { return res.status(403).json({ error: 'Invalid request origin.' }); }
    }
    if (rateLimit && req.method === 'POST') {
      const stamp = Date.now();
      const previous = limits.get(req.workshopId);
      const entry = previous && stamp - previous.at < 60000 ? previous : { at: stamp, count: 0 };
      entry.count++; limits.set(req.workshopId, entry);
      if (limits.size > 2000) { for (const [key, value] of limits) if (stamp - value.at > 60000) limits.delete(key); }
      if (entry.count > 90) return res.status(429).json({ error: 'Too many requests. Wait a moment and try again.' });
    }
    next();
  });
  app.get('/api/state', async (req, res, next) => {
    try { res.json({ state: await store.read(req.workshopId) }); } catch (error) { next(error); }
  });
  app.post('/api/turn', async (req, res, next) => {
    const body = req.body ?? {};
    if (typeof body.text !== 'string' || !body.text.trim() || body.text.length > 1800 ||
        typeof body.requestId !== 'string' || !/^[a-zA-Z\d_-]{8,90}$/.test(body.requestId) ||
        !Number.isInteger(body.expectedRevision) || body.expectedRevision < 0) {
      return res.status(400).json({ error: 'A short transcript, request ID and current revision are required.' });
    }
    const request = { text: body.text, requestId: body.requestId, source: ['microphone','flow','typed','example','button'].includes(body.source) ? body.source : 'typed',
      draftId: typeof body.draftId === 'string' ? body.draftId : undefined,
      draftVersion: Number.isInteger(body.draftVersion) ? body.draftVersion : undefined };
    try {
      const outcome = await store.transaction(req.workshopId, state => {
        if (state.requests.some(r => r.id === request.requestId)) return applyTurn(state, request, now());
        if (state.revision !== body.expectedRevision) throw new ConflictError(state);
        return applyTurn(state, request, now());
      });
      res.json(outcome);
    } catch (error) { next(error); }
  });
  app.post('/api/restore',async(req,res,next)=>{
    const body=req.body??{};
    if(typeof body.requestId!=='string'||!/^[a-zA-Z\d_-]{8,90}$/u.test(body.requestId)
      || !Number.isInteger(body.expectedRevision)||body.expectedRevision<0)
      return res.status(400).json({error:'A request ID and current workshop revision are required.'});
    try {
      const outcome=await store.transaction(req.workshopId,state=>{
        if(!state.requests.some(r=>r.id===body.requestId) && state.revision!==body.expectedRevision) throw new ConflictError(state);
        return restoreBackup(state,body.backup,{requestId:body.requestId,confirmation:body.confirmation},now());
      });
      res.json(outcome);
    } catch(error){next(error);}
  });
  app.post('/api/profile',async(req,res,next)=>{
    const body=req.body??{};
    if(typeof body.requestId!=='string'||!/^[a-zA-Z\d_-]{8,90}$/u.test(body.requestId)
      ||!Number.isInteger(body.expectedRevision)||body.expectedRevision<0)
      return res.status(400).json({error:'A request ID and current workshop revision are required.'});
    try{
      const outcome=await store.transaction(req.workshopId,state=>{
        if(!state.requests.some(r=>r.id===body.requestId)&&state.revision!==body.expectedRevision)throw new ConflictError(state);
        return applyProfile(state,body.profile,{requestId:body.requestId},now());
      });res.json(outcome);
    }catch(error){next(error);}
  });
  app.use('/api', (_req, res) => res.status(404).json({ error: 'Unknown API endpoint.' }));
  const dist = resolve('dist');
  if (existsSync(resolve(dist, 'index.html'))) {
    app.use(express.static(dist));
    app.use((req, res, next) => req.method === 'GET' ? res.sendFile(resolve(dist, 'index.html')) : next());
  } else {
    app.get('/', (_req, res) => res.status(503).type('text').send('BoloKaam: run npm run build, then npm start.'));
  }
  app.use((error, _req, res, _next) => {
    if (error instanceof ConflictError || error.status===409 && error.state) return res.status(409).json({ error: error.message, state: error.state });
    if(error instanceof BackupError) return res.status(400).json({error:error.message});
    if(error.status===400) return res.status(400).json({error:error.message});
    if (error.type === 'entity.too.large' || error instanceof SyntaxError) return res.status(400).json({ error: 'The request could not be read.' });
    res.status(503).json({ error: 'The job could not be saved or loaded. Your input is kept. Retry when storage is available.' });
  });
  return app;
}
