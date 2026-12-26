/** Only the authorized Omeka edit bootstrap can enable a save in the parent. */
(function() {
    'use strict';

    const config = window.__OMEKA_EXE_CONFIG__;
    if (window.parent === window || !config?.csrfToken || !config.saveEndpoint || config.exportOnly) return;
    const origin = window.location.origin;
    window.parent.postMessage({
        type: 'omeka-save-config',
        mediaId: config.mediaId,
        saveEndpoint: config.saveEndpoint,
        csrfToken: config.csrfToken,
    }, origin);

    document.addEventListener('keydown', function(event) {
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
            event.preventDefault();
            window.parent.postMessage({ type: 'REQUEST_SAVE' }, origin);
        }
    });
})();
