'use strict';

const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

test('release checks require the isolated editor and the same verified player on both sides', (t) => {
    const root = path.join(__dirname, '..');
    const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'exelearning-package-'));
    t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
    const check = () => execFileSync('make', ['check-editor'], { cwd, stdio: 'pipe' });
    const player = 'asset/js/exe_external_media';
    const editor = path.join(cwd, 'dist/static');
    const bundled = path.join(editor, 'app/common/exe_external_media/dist');
    fs.copyFileSync(path.join(root, 'Makefile'), path.join(cwd, 'Makefile'));
    fs.cpSync(path.join(root, player), path.join(cwd, player), { recursive: true });
    fs.cpSync(path.join(root, player), bundled, { recursive: true });
    fs.writeFileSync(path.join(editor, 'index.html'), '<!doctype html>');
    assert.throws(check, /preview\.html/);
    fs.writeFileSync(path.join(editor, 'app/preview.html'), '<!doctype html>');
    assert.throws(check, /embedding\/manifest.json/);
    const modules = path.join(editor, 'app/embedding');
    fs.mkdirSync(modules);
    fs.writeFileSync(path.join(editor, 'app/app.bundle.js'), 'fixture');
    for (const script of ['EmbeddingClient.js', 'package-reader.min.js']) fs.writeFileSync(path.join(modules, script), 'fixture');
    fs.writeFileSync(path.join(modules, 'manifest.json'), '{"version":"v4","build":"old","capabilities":["REQUEST_SAVE"]}');
    assert.throws(check, /OPAQUE_PREVIEW/);
    fs.writeFileSync(path.join(modules, 'manifest.json'), '{"version":"v4","build":"test","capabilities":["OPEN_FILE","REQUEST_SAVE","CONFIRM_SAVE","REQUEST_EXPORT","PROJECT_IMPORTED","THEME_REGISTRY_OVERRIDE","OPAQUE_PREVIEW"]}');
    check();

    const manifest = 'exe-external-media.manifest.json';
    fs.appendFileSync(path.join(bundled, manifest), '\n');
    assert.throws(check);
    fs.copyFileSync(path.join(root, player, manifest), path.join(bundled, manifest));
    fs.appendFileSync(path.join(bundled, 'exe-external-media-child.min.js'), '\n');
    assert.throws(check);
});
