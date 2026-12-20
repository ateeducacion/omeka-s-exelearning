/** Omeka controls the fullscreen wrapper. The shared host owns media playback. */
(function() {
    'use strict';

    function playerOf(button) {
        return button.closest('.exelearning-viewer')?.querySelector('.exelearning-player');
    }

    function fullscreenPlayer() {
        var active = document.fullscreenElement || document.webkitFullscreenElement ||
            document.mozFullScreenElement || document.msFullscreenElement;
        return active?.closest('.exelearning-player');
    }

    function toggleFullscreen(event) {
        var button = event.target.closest?.('.exelearning-fullscreen-btn');
        var player = button && playerOf(button);
        if (!player) return;
        event.preventDefault();

        if (fullscreenPlayer() === player) {
            var exit = document.exitFullscreen || document.webkitExitFullscreen ||
                document.mozCancelFullScreen || document.msExitFullscreen;
            exit?.call(document);
        } else {
            var enter = player.requestFullscreen || player.webkitRequestFullscreen ||
                player.mozRequestFullScreen || player.msRequestFullscreen;
            enter?.call(player);
        }
    }

    function updateFullscreenButtons() {
        var active = fullscreenPlayer();
        document.querySelectorAll('.exelearning-fullscreen-btn').forEach(function(button) {
            button.classList.toggle('is-fullscreen', !!active && playerOf(button) === active);
        });
    }

    function init() {
        if (window.exelearningViewerReady) return;
        window.exelearningViewerReady = true;
        window.exeExternalMediaHost?.observe('.exelearning-player iframe.exelearning-iframe[sandbox]');

        if (document.querySelector('iframe[data-exe-playground]')) {
            import('./playground-reader.js');
        }

        document.addEventListener('click', toggleFullscreen);
        ['fullscreenchange', 'webkitfullscreenchange', 'mozfullscreenchange', 'MSFullscreenChange']
            .forEach(function(name) {
                document.addEventListener(name, updateFullscreenButtons);
            });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init, { once: true });
    } else {
        init();
    }
})();
