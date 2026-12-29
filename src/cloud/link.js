/**
 * A recording turned into a link: sent to a SwiftSelect Cloud server, which is
 * our copy of Cap (a separate program, spoken to over HTTP only).
 *
 * Switched off (LIVE) until the web client is launched. To bring it back: LIVE
 * to true, ALWAYS_SWAPS in scripts/package-manifest.js emptied, and "identity" into optional_permissions in manifest.json.
 */
export const SERVER = "http://localhost:3000";

const LIVE = false;
export const canLink = () => LIVE;

const PART = 8 * 1024 * 1024; // storage takes no part under 5 MB but the last
const KEY = "cloudSignIn"; // { server, key }
const LINKS = "cloudLinks"; // { [record id]: address }

export const linkOf = async (id) => (await chrome.storage.local.get(LINKS))[LINKS]?.[id] || "";

export async function keepLink(id, address) {
  const { [LINKS]: all = {} } = await chrome.storage.local.get(LINKS);
  await chrome.storage.local.set({ [LINKS]: { ...all, [id]: address } });
}

async function signIn() {
  const redirect = chrome.identity.getRedirectURL();
  const state = crypto.randomUUID();
  const url = `${SERVER}/api/extension/auth/start?${new URLSearchParams({ redirectUri: redirect, state })}`;
  const back = await chrome.identity.launchWebAuthFlow({ url, interactive: true });
  const said = new URLSearchParams(new URL(back).hash.slice(1));
  if (said.get("state") !== state || !said.get("authApiKey")) throw new Error("You were not signed in");
  const key = said.get("authApiKey");
  await chrome.storage.local.set({ [KEY]: { server: SERVER, key } });
  return key;
}

async function savedKey() {
  const { [KEY]: saved } = await chrome.storage.local.get(KEY);
  return saved?.server === SERVER ? saved.key : "";
}

async function ask(key, path, body) {
  const res = await fetch(`${SERVER}${path}`, {
    method: body ? "POST" : "GET",
    headers: { Authorization: `Bearer ${key}`, ...(body && { "Content-Type": "application/json" }) },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(30000),
  }).catch(() => {
    throw new Error("The server cannot be reached");
  });
  if (res.status === 401) throw Object.assign(new Error("Please sign in again"), { signedOut: true });
  if (!res.ok) throw new Error(`The server said no (${res.status})`);
  return res.json();
}

/** Who to file it under. Signs in first where that is needed. */
async function account() {
  let key = await savedKey();
  if (key) {
    try {
      return { key, me: await ask(key, "/api/extension/bootstrap") };
    } catch (err) {
      if (!err.signedOut) throw err;
    }
  }
  key = await signIn();
  return { key, me: await ask(key, "/api/extension/bootstrap") };
}

/**
 * Sends an MP4 and gives back its address. `about` is { duration, width,
 * height }; `onStep` hears how much of it has gone, 0 to 1.
 */
export async function sendRecording(blob, { duration = 0, width = 0, height = 0 }, onStep = () => {}) {
  const { key, me } = await account();
  const seconds = Math.max(1, Math.round(duration));
  const size = { width: width || undefined, height: height || undefined };
  const made = await ask(key, "/api/extension/instant-recordings", {
    orgId: me.organization.id,
    durationSeconds: seconds,
    resolution: width && height ? `${width}x${height}` : undefined,
    ...size,
    videoCodec: "h264",
    audioCodec: "aac",
    supportsUploadProgress: true,
  });
  const at = { videoId: made.id, subpath: "raw-upload.mp4" };
  const { uploadId } = await ask(key, "/api/upload/multipart/initiate", { ...at, contentType: "video/mp4" });
  const parts = [];
  for (let from = 0; from < blob.size; from += PART) {
    const piece = blob.slice(from, from + PART);
    const partNumber = parts.length + 1;
    const { presignedUrl } = await ask(key, "/api/upload/multipart/presign-part", { ...at, uploadId, partNumber });
    const put = await fetch(presignedUrl, { method: "PUT", body: piece });
    const etag = put.headers.get("ETag");
    if (!put.ok || !etag) throw new Error("The upload was cut off");
    parts.push({ partNumber, etag, size: piece.size });
    onStep((from + piece.size) / blob.size);
  }
  await ask(key, "/api/upload/multipart/complete", { ...at, uploadId, parts, durationInSecs: seconds, ...size });
  return made.shareUrl;
}
