import type { Lyric } from '../src/types';

interface AlignmentWord {
  text: string;
  startTime: number;
  endTime: number;
}

function normalizeAlignmentToken(value: string) {
  return String(value || '')
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/[^\p{L}\p{N}']/gu, '')
    .replace(/^'+|'+$/g, '');
}

export function lyricTokens(text: string) {
  return String(text || '')
    .split(/\s+/)
    .map(normalizeAlignmentToken)
    .filter(Boolean);
}

function timedValue(node: Record<string, unknown>, names: string[]) {
  for (const name of names) {
    const value = node[name];
    if ((typeof value === 'number' || (typeof value === 'string' && value.trim())) && Number.isFinite(Number(value))) {
      return Number(value);
    }
  }
  return null;
}

function textValue(node: Record<string, unknown>) {
  for (const name of ['text', 'word', 'value', 'content', 'label']) {
    const value = node[name];
    if (typeof value === 'string' && value.trim()) {
      return value.trim();
    }
  }
  return null;
}

export function collectTimedWords(value: unknown, words: AlignmentWord[] = [], seen = new Set<string>()) {
  if (!value || typeof value !== 'object') return words;
  if (Array.isArray(value)) {
    for (const item of value) collectTimedWords(item, words, seen);
    return words;
  }

  const node = value as Record<string, unknown>;
  const text = textValue(node);
  const startTime = timedValue(node, ['startTime', 'start', 'begin', 'startSeconds', 'start_time']);
  const endTime = timedValue(node, ['endTime', 'end', 'stop', 'endSeconds', 'end_time']);
  if (text && startTime !== null && endTime !== null && endTime > startTime) {
    const normalized = normalizeAlignmentToken(text);
    const looksLikeWord = normalized && !String(text).trim().includes('\n') && String(text).trim().split(/\s+/).length === 1;
    const key = `${normalized}:${startTime.toFixed(3)}:${endTime.toFixed(3)}`;
    if ((node.type === 'word' || node.type === undefined) && looksLikeWord && !seen.has(key)) {
      seen.add(key);
      words.push({ text, startTime, endTime });
    }
  }

  for (const child of Object.values(node)) collectTimedWords(child, words, seen);
  return words;
}

interface AlignmentResult {
  lyrics: Lyric[];
  confidence: number;
  matchedTokens: number;
  totalTokens: number;
  matched: boolean[];
}

function srtTimeToSeconds(value: string) {
  const match = value.trim().match(/^(\d+):(\d{2}):(\d{2})[,.](\d{3})$/);
  if (!match) return null;
  const [, hours, minutes, seconds, millis] = match;
  return Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds) + Number(millis) / 1000;
}

export function parseSrtCues(content: string) {
  return String(content || '')
    .replace(/\r/g, '')
    .split(/\n\s*\n/)
    .map((block): AlignmentWord | null => {
      const lines = block.split('\n').map((line) => line.trim()).filter(Boolean);
      const timingLineIndex = lines.findIndex((line) => line.includes('-->'));
      if (timingLineIndex < 0) return null;
      const [rawStart, rawEnd] = lines[timingLineIndex].split('-->').map((part) => part.trim());
      const startTime = srtTimeToSeconds(rawStart || '');
      const endTime = srtTimeToSeconds((rawEnd || '').split(/\s+/)[0] || '');
      if (startTime === null || endTime === null || endTime <= startTime) return null;
      return {
        startTime,
        endTime,
        text: lines.slice(timingLineIndex + 1).join(' ').trim(),
      };
    })
    .filter((cue): cue is AlignmentWord => Boolean(cue));
}

// Echogarden subtitle cues can merge or split lines. Word boundaries let us
// reconstruct the editor's blocks without treating each cue as one lyric.
export function alignLyricBlocks(
  lyrics: Lyric[],
  entries: AlignmentWord[],
  duration: number,
): AlignmentResult {
  const timed = entries
    .filter(({ startTime, endTime }) => startTime >= 0 && endTime > startTime
      && (!duration || startTime < duration))
    .map((entry) => ({ ...entry, tokens: lyricTokens(entry.text) }))
    .filter((entry) => entry.tokens.length > 0)
    .sort((a, b) => a.startTime - b.startTime);
  const tokens = timed.flatMap((entry) => entry.tokens.map((token, index) => ({
    token, entry, first: index === 0, last: index === entry.tokens.length - 1,
  })));
  const matched: boolean[] = [];
  let cursor = 0;
  let matchedTokens = 0;
  let totalTokens = 0;
  const blockTokens = lyrics.map((lyric) => lyricTokens(lyric.text));
  const matchesAt = (expected: string[], index: number) =>
    expected.length > 0 && tokens[index]?.first && tokens[index + expected.length - 1]?.last
      && expected.every((token, offset) => tokens[index + offset]?.token === token);
  const aligned = lyrics.map((lyric, blockIndex) => {
    const expected = blockTokens[blockIndex];
    const following = blockTokens[blockIndex + 1] ?? [];
    totalTokens += expected.length;
    const candidates: number[] = [];
    if (expected.length) {
      for (let i = cursor; i < Math.min(tokens.length, cursor + 32); i++) {
        // Stop before a later block's anchor instead of borrowing its repeated lyrics.
        if (matchesAt(following, i) && !matchesAt(expected, i)) break;
        if (!matchesAt(expected, i)) continue;
        candidates.push(i);
        if (i === cursor || candidates.length === 2) break;
      }
    }

    const index = candidates.length === 1 ? candidates[0] : undefined;
    matched.push(index !== undefined);
    if (index === undefined) return lyric;
    cursor = index + expected.length;
    matchedTokens += expected.length;
    const startTime = tokens[index].entry.startTime;
    const naturalEnd = Math.max(startTime + 0.1, tokens[cursor - 1].entry.endTime);
    return { ...lyric, startTime, endTime: duration ? Math.min(duration, naturalEnd) : naturalEnd };
  });
  return {
    lyrics: aligned,
    matched,
    matchedTokens,
    totalTokens,
    confidence: totalTokens ? matchedTokens / totalTokens : 0,
  };
}
