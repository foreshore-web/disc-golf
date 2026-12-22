import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';

// Vercel Blob (private store) when deployed, a local folder otherwise.
const onVercel = !!process.env.VERCEL;
const dir = process.env.DATA_DIR || path.resolve('data');

export async function read(name) {
  if (onVercel) {
    const { get } = await import('@vercel/blob');
    const r = await get(name, { access: 'private', useCache: !name.endsWith('.json') });
    return r?.stream ? Buffer.from(await new Response(r.stream).arrayBuffer()) : null;
  }
  try { return await readFile(path.join(dir, name)); } catch (e) { if (e.code === 'ENOENT') return null; throw e; }
}

export async function write(name, data, type) {
  if (onVercel) {
    const { put } = await import('@vercel/blob');
    return void await put(name, data, { access: 'private', allowOverwrite: true, addRandomSuffix: false, contentType: type });
  }
  const file = path.join(dir, name);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file + '.tmp', data);
  await rename(file + '.tmp', file);
}
