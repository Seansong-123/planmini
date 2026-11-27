import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';

describe('Blob part 行为', () => {
  it('ArrayBuffer vs Uint8Array vs Buffer', async () => {
    const bytes = new Uint8Array(300);
    for (let i = 0; i < 300; i++) bytes[i] = i % 256;
    const ab = bytes.buffer;
    console.log('Blob [Uint8Array]:', new Blob([bytes]).size);
    console.log('Blob [ArrayBuffer]:', new Blob([ab]).size);
    const { Buffer: NodeBuffer } = await import('node:buffer');
    const nodeBuf = NodeBuffer.from(bytes);
    console.log(
      'Blob [nodeBuffer]:',
      new Blob([nodeBuf]).size,
      '| realm instanceof Uint8Array:',
      nodeBuf instanceof Uint8Array,
    );
    console.log('File [Uint8Array]:', new File([bytes], 'a').size);
    console.log('File [ArrayBuffer]:', new File([ab], 'a').size);
    const inner = new Blob([bytes]);
    console.log('File [Blob]:', new File([inner], 'a').size);
    expect(true).toBe(true);
  });
});
