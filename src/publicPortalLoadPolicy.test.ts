import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

const readSource = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

describe('public portal load policy', () => {
  it('reuses bootstrapped public data and defers spreadsheet parsing until an XLSX file is selected', () => {
    const exhibitorPortal = readSource('./pages/ExhibitorPortal.tsx');
    const guestPortal = readSource('./pages/GuestPortal.tsx');
    const app = readSource('./App.tsx');
    const layout = readSource('./components/Layout.tsx');

    for (const page of [exhibitorPortal, guestPortal]) {
      assert.doesNotMatch(page, /loadPublicState\(\)\.then\(\(\) => \{\s*return loadPublicEvents/);
      assert.match(page, /eventsData\.filter\(.*eventId/);
    }
    assert.doesNotMatch(exhibitorPortal, /import readXlsxFile from 'read-excel-file';/);
    assert.match(exhibitorPortal, /await import\('read-excel-file'\)/);
    assert.match(app, /const Layout = lazy\(\(\) => import\('\.\/components\/Layout'\)\);/);
    assert.doesNotMatch(app, /import Layout from '\.\/components\/Layout';/);
    assert.doesNotMatch(app, /<GlobalConfirm \/>/);
    assert.match(layout, /import \{ GlobalConfirm \} from '\.\/GlobalConfirm';/);
    assert.match(layout, /<GlobalConfirm \/>/);
    assert.doesNotMatch(exhibitorPortal, /from '\.\.\/utils\/cn';/);
  });

  it('does not infer that the system has no activities from an event-specific lookup miss', () => {
    const exhibitorPortal = readSource('./pages/ExhibitorPortal.tsx');
    const guestPortal = readSource('./pages/GuestPortal.tsx');

    for (const page of [exhibitorPortal, guestPortal]) {
      assert.doesNotMatch(page, /events\.length === 0 \? ['， ]*当前系统暂无活动/);
      assert.match(page, /请检查访问链接/);
    }
  });
});
