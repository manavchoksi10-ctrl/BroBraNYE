import { getStore } from '@netlify/blobs';

const initial = {
  people: [], next: 9,
  preds: ['Who is most likely to puke first?', 'Who will fall asleep first?', 'Who will give an unexpectedly emo speech?', 'Who will encourage the most shots?', 'Who will be first on the dance floor?', 'Who is most likely to lose their phone?', 'Who will still be partying at sunrise?', 'Who will text their ex after midnight?'].map((text, i) => ({ id: i + 1, text, votes: {} }))
};
const reply = (data, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
export default async (req) => {
  // Resolve Netlify Blobs credentials for each invocation. Keeping this store
  // at module scope can retain an expired token across warm function instances.
  const store = getStore('midnight-predictions');
  if (req.method === 'GET') return reply(await store.get('game', { type: 'json' }) ?? initial);
  if (req.method !== 'POST') return reply({ error: 'Method not allowed' }, 405);
  let body;
  try { body = await req.json(); } catch { return reply({ error: 'Invalid request' }, 400); }
  if (body.action === 'vote') {
    const { predictionId, person, voterName } = body;
    if (typeof predictionId !== 'number' || typeof person !== 'string' || !person.trim() || typeof voterName !== 'string' || !voterName.trim()) return reply({ error: 'Invalid vote' }, 400);
    const data = await store.get('game', { type: 'json' }) ?? initial;
    const p = data.preds.find(x => x.id === predictionId);
    if (!p || !data.people.some(n => n.toLowerCase() === person.toLowerCase())) return reply({ error: 'Pick someone on the crew list' }, 400);
    const voter = data.people.find(n => n.toLowerCase() === voterName.trim().toLowerCase());
    if (!voter) return reply({ error: 'Choose a name from the crew list' }, 400);
    p.votes[voter] = person;
    await store.setJSON('game', data);
    return reply({ ok: true });
  }
  if (body.action === 'deletePerson') {
    const data = await store.get('game', { type: 'json' }) ?? initial;
    const person = data.people.find(n => n.toLowerCase() === String(body.value).trim().toLowerCase());
    if (person) { data.people = data.people.filter(n => n !== person); for (const p of data.preds) delete p.votes[person]; }
    await store.setJSON('game', data); return reply({ ok: true });
  }
  if (body.action === 'addPerson' || body.action === 'addPrediction') {
    const data = await store.get('game', { type: 'json' }) ?? initial;
    const value = typeof body.value === 'string' ? body.value.trim().slice(0, body.action === 'addPerson' ? 24 : 100) : '';
    if (!value) return reply({ error: 'Please enter a value' }, 400);
    if (body.action === 'addPerson') { if (!data.people.some(n => n.toLowerCase() === value.toLowerCase())) data.people.push(value); }
    else data.preds.push({ id: data.next++, text: value, votes: {} });
    await store.setJSON('game', data);
    return reply({ ok: true });
  }
  if (body.action === 'deletePrediction') {
    const data = await store.get('game', { type: 'json' }) ?? initial;
    data.preds = data.preds.filter(p => p.id !== body.predictionId);
    await store.setJSON('game', data);
    return reply({ ok: true });
  }
  if (body.action === 'move') {
    const data = await store.get('game', { type: 'json' }) ?? initial;
    const list = body.kind === 'person' ? data.people : data.preds;
    const from = list.findIndex(x => (body.kind === 'person' ? x : x.id) === body.id);
    const to = from + Number(body.direction);
    if (from >= 0 && to >= 0 && to < list.length) [list[from], list[to]] = [list[to], list[from]];
    await store.setJSON('game', data); return reply({ ok: true });
  }
  if (body.action === 'start') {
    const secret = Netlify.env.get('HOST_PASSCODE');
    if (!secret || body.passcode !== secret) return reply({ error: 'Enter the host passcode to start predictions' }, 401);
    const data = await store.get('game', { type: 'json' }) ?? initial;
    data.startedAt = Date.now(); await store.setJSON('game', data); return reply({ ok: true, startedAt: data.startedAt });
  }
  if (body.action === 'results') {
    const secret = Netlify.env.get('HOST_PASSCODE');
    if (!secret || body.passcode !== secret) return reply({ error: 'Wrong host passcode' }, 401);
    const data = await store.get('game', { type: 'json' }) ?? initial;
    return reply({ preds: data.preds.map(p => ({ ...p, votes: Object.entries(p.votes).map(([voter, person]) => ({ voter, person })) })) });
  }
  return reply({ error: 'Unknown action' }, 400);
};
