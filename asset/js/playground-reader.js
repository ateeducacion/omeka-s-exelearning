// Omeka S Playground serves PHP through a Service Worker. Only the trusted page
// can fetch its files. The sandbox receives local documents just as it does in Drive.
import { readPackage, renderPackage } from './package-reader.js';

const root = new URL('../../dist/static/', import.meta.url).href;
const child = new URL('./exe_external_media/exe-external-media-child.min.js', import.meta.url);

async function get(url) {
    const response = await fetch(url, { mode: 'same-origin' });
    if (!response.ok) throw new Error('HTTP ' + response.status);
    return response;
}

for (const frame of document.querySelectorAll('iframe[data-exe-playground]')) {
    const id = frame.dataset.exePlayground || new URL(location.href).searchParams.get('media_id');
    const base = window.exelearningContentBase || location.href.split('/exelearning/viewer/')[0];
    let dispose;
    async function load() {
        dispose?.();
        const path = frame.dataset.exeContentPath;
        try {
            if (!/^\d+$/.test(id)) throw new Error('Missing media ID');
            const info = await (await get(base + '/api/exelearning/elp-data/' + id)).json();
            const url = new URL(path, location.href);
            if (!info.contentPath || !url.pathname.endsWith(info.contentPath)) throw new Error('Unknown project');
            const [bytes, script] = await Promise.all([
                get(info.url).then(response => response.arrayBuffer()),
                get(child).then(response => response.text()),
            ]);
            const { entries } = await readPackage(bytes);
            if (!frame.isConnected || path !== frame.dataset.exeContentPath) return;
            if (!entries.has('index.html')) throw new Error('Missing index.html');
            dispose = renderPackage(frame, { entries, bytes, filename: info.filename, indexEntry: 'index.html' },
                { child: script, root, teacher: url.searchParams.get('exe-teacher') === '1' });
        } catch (error) {
            if (path === frame.dataset.exeContentPath) {
                console.error('Unable to load eXeLearning in Playground', error);
                frame.src = 'data:text/plain;charset=utf-8,' + encodeURIComponent(frame.dataset.exeError);
            }
        }
    }
    frame.addEventListener('exelearning-reload', load);
    load();
}
