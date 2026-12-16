import test from 'node:test';
import assert from 'node:assert/strict';
import { mutateContribution } from '../src/infrastructure/public-exhibition.ts';

function fixture() {
  let state = { placements: [], removals: [], events: [] };
  const members = new Set();
  const exhibition = { title: 'Shared', exhibition_type: 'public', creator_type: 'admin', creator_id: 'admin', room_template_id: 'the-picture-gallery', theme_style: 'Oil Painting', status: 'artists', total_slots: 2 };
  const artworks = { a: { title: 'A', artistId: 'artist', verificationStatus: 'verified', style: [' oil   painting '] }, b: { title: 'B', artistId: 'other', verificationStatus: 'verified', style: ['Oil Painting'] } };
  let next = 0;
  let failEvent = false;
  const dependencies = {
    transaction: async work => { const snapshot = structuredClone(state); try { return await work({}); } catch (error) { state = snapshot; throw error; } },
    requestInternalService: async (_, path) => path.includes('/artists/') ? { verificationStatus: 'verified' } : artworks[path.split('/').at(-1)],
    query: async (sql, p) => {
      if (sql.includes('room_preview.exhibition_members')) return members.has(p[1]) ? [{ one: 1 }] : [];
      if (sql.includes('from room_preview.exhibitions')) { assert.match(sql, /for update/); return [exhibition]; }
      if (sql.includes('insert into room_preview.event_outbox')) { if (failEvent) throw Error('Outbox unavailable'); state.events.push({ type: p[0], data: JSON.parse(p[3]) }); return []; }
      if (sql.includes('insert into room_preview.exhibition_removals')) { state.removals.push({ exhibition: p[0], slot: p[1], artwork: p[2], reason: p[5] }); return []; }
      if (sql.includes('from room_preview.exhibition_removals')) return state.removals.filter(r => r.exhibition === p[0] && r.artwork === p[1] && (r.reason === 'UNSUITABLE_ARTWORK' || r.slot === p[2]));
      if (sql.includes('count(*)')) return [{ count: state.placements.length }];
      if (sql.includes('select * from room_preview.exhibition_placements')) return p.length === 1 ? state.placements : state.placements.filter(r => r.id === p[1]);
      if (sql.includes('select id from room_preview.exhibition_placements')) return state.placements.filter(r => (r.wall_id === p[1] || r.artwork_id === p[2]) && r.id !== p[3]);
      if (sql.includes('delete from room_preview.exhibition_placements')) { state.placements = state.placements.filter(r => r.id !== p[0]); return []; }
      if (sql.includes('insert into room_preview.exhibition_placements')) { const row = { id: String(++next), artwork_id: p[1], contributor_id: p[2], wall_id: p[3], position_x: p[4], position_y: p[5], position_z: p[6], rotation_y: p[8], scale: p[10] }; state.placements.push(row); return [row]; }
      throw Error(sql);
    },
  };
  const actor = { id: 'artist', role: 'artist' };
  const mutate = (input, who = actor, exhibitionId = 'exhibition') => mutateContribution(exhibitionId, who, input, 'correlation', dependencies);
  const place = (slot = 0, artworkId = 'a', placementId) => ({ action: 'place', slotId: `premade-the-picture-gallery-${slot}`, artworkId, placementId });
  return { mutate, place, members, state: () => state, exhibition, artworks, failEvent: () => { failEvent = true; } };
}

test('free custom placement rejects overlaps and protects contributions owned by other artists', async () => {
  const f = fixture();
  f.exhibition.room_template_id = 'white-cube';
  f.exhibition.scene_document = { version: 1, activeLevelId: 'ground', levels: [{ id: 'ground', name: 'Ground', elevation: 0, floor: { width: 10, depth: 10 } }], walls: [{ id: 'wall', levelId: 'ground', start: [0, 0], end: [6, 0], height: 3, thickness: .2 }] };
  Object.assign(f.artworks.a, { widthCm: 100, heightCm: 100 });
  Object.assign(f.artworks.b, { widthCm: 100, heightCm: 100 });
  const input = { action: 'place', slotId: 'custom', artworkId: 'a', wallPlacement: { wallId: 'wall', along: 2, height: 1.5, side: 'front' } };
  const row = await f.mutate(input);
  await assert.rejects(f.mutate({ ...input, artworkId: 'b', wallPlacement: { ...input.wallPlacement, along: 2.2 } }, { id: 'other', role: 'artist' }), { status: 409 });
  await assert.rejects(f.mutate({ ...input, artworkId: 'b', placementId: row.id }, { id: 'other', role: 'artist' }), { status: 403 });
  await f.mutate({ ...input, artworkId: 'b', wallPlacement: { ...input.wallPlacement, along: 4 } }, { id: 'other', role: 'artist' });
  assert.equal(f.state().placements.length, 2);
});

test('artists can contribute to saved custom walls but cannot invent slots', async () => {
  const f = fixture();
  f.exhibition.room_template_id = 'white-cube';
  f.exhibition.scene_document = { version: 1, activeLevelId: 'ground', levels: [{ id: 'ground', name: 'Ground', elevation: 0, floor: { width: 10, depth: 10 } }], walls: [{ id: 'wall', levelId: 'ground', start: [0, 0], end: [6, 0], height: 3, thickness: 0.2 }] };
  f.artworks.a.widthCm = 200; f.artworks.a.heightCm = 100;
  const row = await f.mutate({ action: 'place', slotId: 'custom-wall-front-0', artworkId: 'a' });
  assert.equal(row.wall_id, 'custom-wall-front-0');
  await assert.rejects(f.mutate({ action: 'place', slotId: 'custom-wall-front-99', artworkId: 'b' }), { status: 400 });
  await assert.rejects(f.mutate({ action: 'place', slotId: 'premade-the-picture-gallery-0', artworkId: 'b' }), { status: 400 });
});

for (const reason of ['UNSUITABLE_POSITION', 'UNSUITABLE_ARTWORK']) test(`removal applies durable ${reason} block and releases slot`, async () => {
  const f = fixture();
  const row = await f.mutate(f.place());
  await f.mutate({ action: 'remove', placementId: row.id, reasonCode: reason, note: 'Review' }, { id: 'admin', role: 'admin' });
  assert.equal(f.state().placements.length, 0);
  assert.equal(f.state().events[0].data.reasonCode, reason);
  assert.ok(f.state().events[0].data.guidance);
  await assert.rejects(f.mutate(f.place()), { status: 403 });
  // Metadata edits and reapproval never modify stored removals.
  f.artworks.a.title = 'Edited'; f.artworks.a.verificationStatus = 'verified';
  if (reason === 'UNSUITABLE_POSITION') await f.mutate(f.place(1));
  else await assert.rejects(f.mutate(f.place(1)), { status: 403 });
  await f.mutate(f.place(0, 'b'), { id: 'other', role: 'artist' });
});

test('outbox failure rolls back removal and block together', async () => {
  const f = fixture(); const row = await f.mutate(f.place()); f.failEvent();
  await assert.rejects(f.mutate({ action: 'remove', placementId: row.id, reasonCode: 'UNSUITABLE_ARTWORK' }, { id: 'admin', role: 'admin' }), /Outbox unavailable/);
  assert.equal(f.state().placements[0].id, row.id);
  assert.equal(f.state().removals.length, 0);
});

test('exhibition-wide block does not apply to another exhibition', async () => {
  const f = fixture(); const row = await f.mutate(f.place());
  await f.mutate({ action: 'remove', placementId: row.id, reasonCode: 'UNSUITABLE_ARTWORK' }, { id: 'admin', role: 'admin' });
  await f.mutate(f.place(), undefined, 'another-exhibition');
  assert.equal(f.state().placements.length, 1);
});

test('failed replacement preserves original contribution; other artists cannot withdraw it', async () => {
  const f = fixture(); const row = await f.mutate(f.place());
  f.artworks.a.style = ['Different'];
  await assert.rejects(f.mutate(f.place(1, 'a', row.id)), { status: 400 });
  assert.equal(f.state().placements[0].id, row.id);
  await assert.rejects(f.mutate({ action: 'withdraw', placementId: row.id }, { id: 'other', role: 'artist' }), { status: 403 });
});

test('occupied slot is 409 and each empty-to-full transition emits one event', async () => {
  const f = fixture(); await f.mutate(f.place());
  await assert.rejects(f.mutate(f.place(0, 'b'), { id: 'other', role: 'artist' }), { status: 409 });
  const row = await f.mutate(f.place(1, 'b'), { id: 'other', role: 'artist' });
  assert.equal(f.state().events.length, 1);
  await f.mutate({ action: 'withdraw', placementId: row.id }, { id: 'other', role: 'artist' });
  await f.mutate(f.place(1, 'b'), { id: 'other', role: 'artist' });
  assert.equal(f.state().events.length, 2);
});

test('draft, public and archived stages close all artist mutations', async () => {
  const f = fixture(); const row = await f.mutate(f.place());
  for (const status of ['draft', 'published', 'archived']) {
    f.exhibition.status = status;
    await assert.rejects(f.mutate(f.place(1)), { status: 409 });
    await assert.rejects(f.mutate({ action: 'withdraw', placementId: row.id }), { status: 409 });
    await assert.rejects(f.mutate(f.place(1, 'a', row.id)), { status: 409 });
  }
  f.exhibition.status = 'artists';
  await f.mutate({ action: 'withdraw', placementId: row.id });
  assert.equal(f.state().placements.length, 0);
});

test('replacement cannot bypass an artwork block and preserves its current artwork', async () => {
  const f = fixture();
  const removed = await f.mutate(f.place());
  await f.mutate({ action: 'remove', placementId: removed.id, reasonCode: 'UNSUITABLE_ARTWORK' }, { id: 'admin', role: 'admin' });
  f.artworks.c = { ...f.artworks.a, title: 'C' };
  const current = await f.mutate(f.place(0, 'c'));
  await assert.rejects(f.mutate(f.place(1, 'a', current.id)), { status: 403 });
  assert.equal(f.state().placements[0].artwork_id, 'c');
});

test('ownership, verification and canonical slot membership apply to direct calls', async () => {
  const f = fixture();
  await assert.rejects(f.mutate(f.place(0, 'b')), { status: 403 });
  f.artworks.a.verificationStatus = 'pending';
  await assert.rejects(f.mutate(f.place()), { status: 403 });
  f.artworks.a.verificationStatus = 'verified';
  await assert.rejects(f.mutate({ ...f.place(), slotId: 'premade-sbhs-art-gallery-0' }), { status: 400 });
  await assert.rejects(f.mutate(f.place(), { id: 'admin', role: 'admin' }), { status: 403 });
});

function privateRoom() {
  const f = fixture();
  Object.assign(f.exhibition, { exhibition_type: 'private', creator_type: 'artist', creator_id: 'host', theme_style: null });
  f.members.add('artist'); f.members.add('other');
  return f;
}

test('the artist hosting a themed group can moderate its open call, but a contributor cannot', async () => {
  const f = fixture();
  Object.assign(f.exhibition, { creator_type: 'artist', creator_id: 'host', total_slots: 1 });
  const placed = await f.mutate(f.place());
  assert.equal(f.state().events.at(-1).data.hostId, 'host');
  const removal = { action: 'remove', placementId: placed.id, reasonCode: 'UNSUITABLE_ARTWORK' };
  await assert.rejects(f.mutate(removal), { status: 403 });
  await f.mutate(removal, { role: 'artist', id: 'host' });
  assert.equal(f.state().placements.length, 0);
});

test('private room: an accepted member places and withdraws their own artwork', async () => {
  const f = privateRoom();
  const placed = await f.mutate(f.place(0, 'a'));
  assert.equal(f.state().placements.length, 1);
  await f.mutate({ action: 'withdraw', placementId: placed.id });
  assert.equal(f.state().placements.length, 0);
});

test('private room: an artist who has not accepted, or is not in the group, cannot place', async () => {
  const f = privateRoom();
  f.members.delete('artist');
  await assert.rejects(f.mutate(f.place(0, 'a')), { status: 403, message: /members of this group/ });
});

test('invite-only AI room accepts verified AI artwork only from its members', async () => {
  const f = privateRoom();
  f.exhibition.content_kind = 'ai';
  f.exhibition.theme_style = 'AI-generated';
  await assert.rejects(f.mutate(f.place(0, 'a')), { status: 400, message: /Only AI-generated artworks/ });
  f.artworks.a.creationMethod = 'ai_generated';
  assert.equal((await f.mutate(f.place(0, 'a'))).artwork_id, 'a');
  f.members.delete('artist');
  await assert.rejects(f.mutate(f.place(1, 'a')), { status: 403, message: /members of this group/ });
});

test('private room: the host places without a member row', async () => {
  const f = privateRoom();
  f.artworks.a.artistId = 'host';
  await f.mutate(f.place(0, 'a'), { id: 'host', role: 'artist' });
  assert.equal(f.state().placements.length, 1);
});

test('private room: members cannot remove each other, the host can and the block applies', async () => {
  const f = privateRoom();
  const other = { id: 'other', role: 'artist' };
  const theirs = await f.mutate(f.place(1, 'b'), other);
  await assert.rejects(f.mutate({ action: 'remove', placementId: theirs.id, reasonCode: 'UNSUITABLE_ARTWORK' }), { status: 403 });
  await f.mutate({ action: 'remove', placementId: theirs.id, reasonCode: 'UNSUITABLE_ARTWORK', note: 'Off topic' }, { id: 'host', role: 'artist' });
  assert.equal(f.state().placements.length, 0);
  assert.equal(f.state().events.at(-1).type, 'ExhibitionArtworkRemoved');
  await assert.rejects(f.mutate(f.place(1, 'b'), other), { status: 403, message: /blocked/ });
});

test('private room: a theme is optional, and enforced when the host sets one', async () => {
  const f = privateRoom();
  f.artworks.a.style = ['Watercolour'];
  await f.mutate(f.place(0, 'a'));
  const g = privateRoom();
  g.exhibition.theme_style = 'Oil Painting';
  g.artworks.a.style = ['Watercolour'];
  await assert.rejects(g.mutate(g.place(0, 'a')), { status: 400, message: /style/ });
});

test('private room: members cannot change anything once the host publishes it', async () => {
  const f = privateRoom();
  f.exhibition.status = 'published';
  await assert.rejects(f.mutate(f.place(0, 'a')), { status: 409 });
});

test('private room: filling the last frame tells the host', async () => {
  const f = privateRoom();
  f.exhibition.total_slots = 1;
  await f.mutate(f.place(0, 'a'));
  assert.equal(f.state().events.at(-1).type, 'ExhibitionFilled');
  assert.equal(f.state().events.at(-1).data.hostId, 'host');
});

test('an AI exhibition takes only AI-labelled works, whatever their style, and a regular one takes none', async () => {
  const f = fixture();
  Object.assign(f.artworks.a, { style: ['Photography'], creationMethod: 'ai_generated', aiDetectionStatus: 'clean' });
  // regular room (themed "Oil Painting"): the AI work is refused even though only the style would have blocked it
  await assert.rejects(f.mutate(f.place()), { status: 400, message: /only hang in AI exhibitions/ });
  f.exhibition.content_kind = 'ai';
  f.exhibition.theme_style = 'AI-generated';
  const row = await f.mutate(f.place());
  assert.equal(row.artwork_id, 'a');
  // a human work does not fit an AI room
  Object.assign(f.artworks.b, { style: ['AI-generated'], creationMethod: 'human', aiDetectionStatus: 'clean' });
  await assert.rejects(f.mutate(f.place(1, 'b'), { id: 'other', role: 'artist' }), { status: 400, message: /Only AI-generated artworks/ });
});

test('a work detected as AI leaves the regular rooms, and a cleared one returns to them', async () => {
  const f = fixture();
  f.artworks.a.aiDetectionStatus = 'detected';
  await assert.rejects(f.mutate(f.place()), { status: 400 });
  f.artworks.a.aiDetectionStatus = 'cleared';
  const row = await f.mutate(f.place());
  assert.equal(row.artwork_id, 'a');
});

test('a work held for a prompt mismatch hangs nowhere until an admin accepts it', async () => {
  const f = fixture();
  Object.assign(f.artworks.a, { creationMethod: 'ai_generated', aiDetectionStatus: 'prompt_mismatch' });
  await assert.rejects(f.mutate(f.place()), { status: 400 });
  f.exhibition.content_kind = 'ai';
  await assert.rejects(f.mutate(f.place()), { status: 400 });
  f.artworks.a.aiDetectionStatus = 'clean';
  assert.equal((await f.mutate(f.place())).artwork_id, 'a');
});
