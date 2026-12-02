import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { describe, it } from 'node:test';

describe('ticket photo presentation', () => {
  it('renders only loaded ticket photo URLs in list and edit views', async () => {
    const source = await readFile(new URL('./pages/Tickets.tsx', import.meta.url), 'utf8');

    assert.match(source, /if \(t\.id && !photoUrls\[t\.id\] && t\.photo\)/);
    assert.doesNotMatch(source, /photoUrls\[t\.id\] \|\| t\.photo/);
    assert.doesNotMatch(source, /photo:\s*t\.photo \|\| ''/);
    assert.match(source, /<img src=\{photoUrls\[t\.id\]\}/);
    assert.match(source, /editPhotoMode === 'keep' && editingId \? photoUrls\[editingId\] : ''/);
  });

  it('keeps the existing photo reference and browser URL when an edit keeps the photo', async () => {
    const source = await readFile(new URL('./pages/Tickets.tsx', import.meta.url), 'utf8');

    assert.match(source, /photo = editPhotoMode === 'delete' \? null : editPhotoMode === 'replace' \? \(\(editForm as any\)\.photo \|\| ''\) : ticketsData\[idx\]\.photo/);
    assert.match(source, /if \(editPhotoMode !== 'keep' && photoUrls\[ticketsData\[idx\]\.id!\]\)/);
    assert.match(source, /if \(editPhotoMode !== 'keep'\) invalidateTicketPhotoCache\(ticketsData\[idx\]\.id\);/);
  });
});
