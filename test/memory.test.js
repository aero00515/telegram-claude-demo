'use strict';

const { parseMemories, nextMemoryId } = require('../src/memory');

function testParseMemoriesEmpty() {
  const md = 'foo\n<!-- MEMORY_START -->\n\n<!-- MEMORY_END -->\nbar';
  const entries = parseMemories(md);
  if (entries.length !== 0) throw new Error('Expected no entries');
}

function testParseMemoriesSingle() {
  const md = '<!-- MEMORY_START -->\n[1|一般|2026-03-07T00:00:00.000Z] hello\n<!-- MEMORY_END -->';
  const entries = parseMemories(md);
  if (entries.length !== 1) throw new Error('Expected 1 entry, got ' + entries.length);
  if (entries[0].id !== 1 || entries[0].category !== '一般' || entries[0].content !== 'hello') {
    throw new Error('Entry mismatch: ' + JSON.stringify(entries[0]));
  }
}

function testParseMemoriesMultiple() {
  const md = '<!-- MEMORY_START -->\n[1|一般|2026-03-07T00:00:00.000Z] first\n[2|偏好|2026-03-07T01:00:00.000Z] second\n<!-- MEMORY_END -->';
  const entries = parseMemories(md);
  if (entries.length !== 2) throw new Error('Expected 2 entries, got ' + entries.length);
  if (entries[1].content !== 'second') throw new Error('Second entry content mismatch');
}

function testNextMemoryIdEmpty() {
  const id = nextMemoryId([]);
  if (id !== 1) throw new Error('Expected 1 for empty, got ' + id);
}

function testNextMemoryIdNonEmpty() {
  const id = nextMemoryId([{ id: 1 }, { id: 3 }, { id: 2 }]);
  if (id !== 4) throw new Error('Expected 4, got ' + id);
}

testParseMemoriesEmpty();
testParseMemoriesSingle();
testParseMemoriesMultiple();
testNextMemoryIdEmpty();
testNextMemoryIdNonEmpty();
console.log('memory.test.js: all passed');
