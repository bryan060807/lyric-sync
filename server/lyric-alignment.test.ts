import assert from 'node:assert/strict';
import test from 'node:test';
import { alignLyricBlocks, collectTimedWords, parseSrtCues } from './lyric-alignment';
import type { Lyric } from '../src/types';

const lyric = (text: string): Lyric => ({
  id: text, text, startTime: 40, endTime: 41, animation: 'fade',
  appearance: { x: 75, orientation: 'vertical-down' },
});
const word = (text: string, startTime: number) => ({
  type: 'word', text, startTime, endTime: startTime + 0.25,
});

test('uses nested word timestamps to split one subtitle into separate editor blocks', () => {
  const entries = [word('I', 2), word('won’t', 2.25), word('stay', 6), word('quiet', 6.3)];
  const words = collectTimedWords([{ type: 'sentence', text: 'I won’t stay quiet', timeline: entries }]);
  const lyrics = [lyric("I won't"), lyric('stay quiet')];
  const result = alignLyricBlocks(lyrics, words, 10);
  assert.equal(result.confidence, 1);
  assert.deepEqual(result.lyrics.map(({ startTime, endTime }) => [startTime, endTime]), [[2, 2.5], [6, 6.55]]);
  assert.deepEqual(result.lyrics[0].appearance, lyrics[0].appearance);
});

test('keeps a missing repeated block and recovers at the following line', () => {
  const lyrics = [lyric('Stay quiet'), lyric('Go now'), lyric('Stay quiet')];
  const result = alignLyricBlocks(lyrics, [word('go', 3), word('now', 3.5), word('stay', 7), word('quiet', 7.5)], 50);
  assert.deepEqual(result.matched, [false, true, true]);
  assert.equal(result.lyrics[0], lyrics[0]);
  assert.deepEqual(result.lyrics.map(({ startTime }) => startTime), [40, 3, 7]);
});

test('does not assign merged subtitle timestamps by row position', () => {
  const srt = '1\n00:00:01,000 --> 00:00:03,000\nOne two\n\n2\n00:00:05,000 --> 00:00:06,000\nThree\n';
  const result = alignLyricBlocks([lyric('One'), lyric('Two'), lyric('Three')], parseSrtCues(srt), 10);
  assert.deepEqual(result.matched, [false, false, true]);
  assert.equal(result.lyrics[2].startTime, 5);
});
