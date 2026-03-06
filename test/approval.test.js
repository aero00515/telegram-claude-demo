'use strict';

const { genAckId } = require('../src/approval');

function testGenAckIdFormat() {
  for (let i = 0; i < 20; i++) {
    const id = genAckId();
    if (id.length !== 5) throw new Error('Expected length 5, got ' + id.length + ' for ' + id);
    if (id !== id.toUpperCase()) throw new Error('Expected uppercase, got ' + id);
    if (!/^[A-Z0-9]{5}$/.test(id)) throw new Error('Expected alphanumeric, got ' + id);
  }
}

testGenAckIdFormat();
console.log('approval.test.js: all passed');
