/**
 * 1-Click Shareable Song Links: compress song code + metadata into a `#song=...` URL hash.
 * Format: 'z' + base64url(deflate-raw(JSON))  — or 'u' + base64url(JSON) when CompressionStream is unavailable.
 */

const HASH_KEY = 'song=';

function bytesToBase64Url(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(str) {
  const b64 = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function pipeThrough(bytes, stream) {
  const piped = new Blob([bytes]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(piped).arrayBuffer());
}

/**
 * Encode a song ({ code, bpm, title, composer, description, link }) into a compact hash payload.
 */
export async function encodeSongPayload(song) {
  const compact = { c: song.code || '', b: song.bpm || 120 };
  if (song.title) compact.t = song.title;
  if (song.composer) compact.a = song.composer;
  if (song.description) compact.d = song.description;
  if (song.link) compact.l = song.link;
  const json = new TextEncoder().encode(JSON.stringify(compact));
  if (typeof CompressionStream === 'function') {
    try {
      return 'z' + bytesToBase64Url(await pipeThrough(json, new CompressionStream('deflate-raw')));
    } catch {
      // fall through to uncompressed
    }
  }
  return 'u' + bytesToBase64Url(json);
}

/**
 * Decode a hash payload back into a song object. Throws on malformed input.
 */
export async function decodeSongPayload(payload) {
  const kind = payload[0];
  let bytes = base64UrlToBytes(payload.slice(1));
  if (kind === 'z') {
    if (typeof DecompressionStream !== 'function') throw new Error('This browser cannot open compressed song links');
    bytes = await pipeThrough(bytes, new DecompressionStream('deflate-raw'));
  } else if (kind !== 'u') {
    throw new Error('Unknown song link format');
  }
  const obj = JSON.parse(new TextDecoder().decode(bytes));
  if (typeof obj.c !== 'string') throw new Error('Song link has no code');
  return {
    code: obj.c,
    bpm: Number(obj.b) || 120,
    title: obj.t || 'Shared Song',
    composer: obj.a || '',
    description: obj.d || '',
    link: obj.l || '',
  };
}

export async function buildShareUrl(song, baseHref = window.location.href) {
  const url = new URL(baseHref);
  url.hash = HASH_KEY + (await encodeSongPayload(song));
  return url.toString();
}

/**
 * Read a song from the current location hash, or null if none present.
 */
export async function readSongFromHash(hash = window.location.hash) {
  const h = String(hash || '').replace(/^#/, '');
  if (!h.startsWith(HASH_KEY)) return null;
  return decodeSongPayload(h.slice(HASH_KEY.length));
}
