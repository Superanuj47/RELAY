import { getCache } from '@vercel/functions';

const statuses = new Set(['alert_received','acknowledged','unit_assigned','crew_accepted','on_scene','hospital_notified','handoff_complete','closed']);
const id = /^[a-f0-9]{32}$/;

// Two single-writer mailboxes per temporary demo. Never accept a case snapshot or coordinates.
export default async function pair(req, res) {
  res.setHeader('Cache-Control','private, no-store');
  if (req.method !== 'POST' || !req.headers['content-type']?.startsWith('application/json')) return res.status(400).end();
  const {room, role, event, status, number, publish} = req.body ?? {};
  if (typeof room !== 'string' || !id.test(room) || !['desk','phone'].includes(role)) return res.status(400).end();
  const cache = getCache({namespace:'relay-pair-v1'});
  const phone = role === 'phone';
  if (publish) {
    if (event !== null && (typeof event !== 'string' || !id.test(event))) return res.status(400).end();
    if (!phone && event && (!statuses.has(status) || typeof number !== 'string' || !/^RLY-\d{1,12}$/.test(number))) return res.status(400).end();
    const message = {event, at:Date.now()};
    if (!phone && event) Object.assign(message,{status,number});
    await cache.set(room + role, message, {ttl:120});
  }
  const peer = await cache.get(room + (phone ? 'desk':'phone'));
  return res.json({peer:peer && Date.now()-peer.at < 20000 ? peer : null});
}
