
const activeCameraTracks = new Set();

if (typeof window !== 'undefined' && typeof navigator !== 'undefined' && navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
    if (!window.__has_camera_stream_interceptor__) {
        window.__has_camera_stream_interceptor__ = true;
        const originalGetUserMedia = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
        navigator.mediaDevices.getUserMedia = async function(...args) {
            const stream = await originalGetUserMedia(...args);
            if (stream && typeof stream.getVideoTracks === 'function') {
                stream.getVideoTracks().forEach(track => {
                    activeCameraTracks.add(track);
                    track.addEventListener('ended', () => {
                        activeCameraTracks.delete(track);
                    });
                });
            }
            return stream;
        };
    }
}

export function killAllCameraStreams() {
    activeCameraTracks.forEach(track => {
        try {
            if (track.readyState === 'live') {
                track.enabled = false;
                track.stop();
            }
        } catch (_) {}
    });
    activeCameraTracks.clear();

    try {
        const videos = document.querySelectorAll('video');
        videos.forEach(v => {
            if (v.srcObject && typeof v.srcObject.getTracks === 'function') {
                v.srcObject.getTracks().forEach(track => {
                    try {
                        track.enabled = false;
                        track.stop();
                    } catch (_) {}
                });
                v.srcObject = null;
            }
            try {
                v.pause();
                v.src = "";
            } catch (_) {}
        });
    } catch (e) {
        console.warn("killAllCameraStreams error:", e);
    }
}
