import '../../setup.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fail, listNote } from '../../../web/js/frontend/shell/messages.js';
import { UnknownUser } from '../../../web/js/backend/account/index.js';

test('a page error from an unknown username points to My pass; other errors stay plain and escaped', () => {
  const el = {};
  fail(el, new UnknownUser('ghost<b>'));
  assert.match(el.innerHTML, /No AniList user called &quot;ghost&lt;b&gt;&quot;\./);
  assert.match(el.innerHTML, /<a href="pass\.html">Change it on My pass<\/a>/);
  fail(el, new Error("Couldn't reach AniList."));
  assert.doesNotMatch(el.innerHTML, /pass\.html/);
});

test("the note for a list that couldn't be read says why, escaped, with one full stop", () => {
  assert.match(listNote(new Error("AniList didn't answer <b>.")), /Couldn't load your list \(AniList didn&#39;t answer &lt;b&gt;\)\. <a href="pass\.html">/);
});
