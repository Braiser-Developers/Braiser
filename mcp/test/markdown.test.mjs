import test from 'node:test';
import assert from 'node:assert/strict';
import { canvasNote } from '../dist/markdown.js';

test('canvas note reports visible canvas count, largest canvas and DOM text length', () => {
  assert.equal(canvasNote(undefined), undefined);
  assert.equal(canvasNote({ count: 0, domTextLength: 0 }), undefined);
  const note = canvasNote({
    count: 2,
    largest: {
      width: 300,
      height: 150,
      viewportWidth: 1200,
      viewportHeight: 800,
      label: 'Document body',
      labelSource: 'aria-label'
    },
    domTextLength: 39
  });
  assert.ok(note);
  assert.match(note, /2 visible canvases; largest 300×150 \(about 5% of the viewport; aria-label "Document body"\)/);
  assert.match(note, /Text drawn on a canvas is not included in this result\./);
  assert.match(note, /Visible DOM text: about 39 characters\./);
});
