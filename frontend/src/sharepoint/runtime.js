// Connects the ERP frontend to SharePoint: picks the store, finds out who
// the user is, and points the shared axios instance at the in-browser API.
import api from '../api/axios';
import { createSpClient } from './store/spClient';
import { createSpStore } from './store/spStore';
import { createMemoryStore } from './store/memoryStore';
import { makeDb } from './core';
import { createSharePointAdapter } from './adapter';
import { loadSharePointUser, rememberUser, buildUser } from './session';
import { checkSetup } from './provision';

let current = null;

export function getRuntime() {
  if (!current) throw new Error('The SharePoint ERP runtime has not started');
  return current;
}

function useAdapter() {
  api.defaults.adapter = createSharePointAdapter(async () => {
    const rt = getRuntime();
    return { db: rt.db, user: rt.user };
  });
  // The Node API's 401 → /login redirect never applies here
  api.defaults.baseURL = '/api';
}

// options.siteUrl: absolute URL of the SharePoint site (from the web part)
// options.preview: true → in-memory data, used for local testing and demos
export async function startRuntime({ siteUrl, preview = false, previewUser, seedDemo } = {}) {
  if (preview) {
    const store = createMemoryStore();
    const db = makeDb(store);
    if (seedDemo) await seedDemo(db);
    const user = buildUser(previewUser || { id: 1, name: 'Preview Owner', email: 'owner@example.com', isOwner: true, groups: [] });
    current = { preview: true, store, db, user, sp: null, setup: { ready: true, missing: [] } };
    await rememberUser(db, user);
  } else {
    const sp = createSpClient({ siteUrl });
    const store = createSpStore({ siteUrl });
    const db = makeDb(store);
    const [user, setup] = await Promise.all([loadSharePointUser(sp), checkSetup(sp)]);
    current = { preview: false, siteUrl, sp, store, db, user, setup };
    if (setup.ready) await rememberUser(db, user);
  }
  useAdapter();
  return current;
}

export async function refreshSetup() {
  const rt = getRuntime();
  if (rt.sp) {
    rt.setup = await checkSetup(rt.sp);
    if (rt.setup.ready) await rememberUser(rt.db, rt.user);
  }
  return rt.setup;
}
