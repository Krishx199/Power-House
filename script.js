// --- DOM references ---
const video = document.getElementById('video');
const canvas = document.getElementById('canvas');
const ctx = canvas.getContext('2d');
const startBtn = document.getElementById('start');
const resetBtn = document.getElementById('reset');
const badge = document.getElementById('badge');
const perm = document.getElementById('perm');
const det = document.getElementById('det');
const gest = document.getElementById('gest');
const toggleNew = document.getElementById('toggleNew');

let camera;                // MediaPipe camera wrapper
let started = false;       // has user started session
let redirected = false;    // prevent multiple navigations
let openInNewTab = false;  // toggle state
let preOpened = null;      // handle to pre-opened tab

// Simple toggle UI
toggleNew.addEventListener('click', () => {
    openInNewTab = !openInNewTab;
    toggleNew.classList.toggle('on', openInNewTab);
});

// Start button: request camera (user gesture), warm popup if needed
startBtn.addEventListener('click', async () => {
    if (started) return;
    started = true;
    startBtn.setAttribute('disabled', 'disabled');
    resetBtn.removeAttribute('disabled');
    badge.textContent = 'Starting…';
    perm.textContent = 'Camera: requesting…';

    try {
        // If user wants new tab navigations, open a blank tab now (allowed by click)
        if (openInNewTab) {
            preOpened = window.open('about:blank', '_blank');
        }
        await initHands();
        badge.textContent = 'Live';
        perm.textContent = 'Camera: active';
        perm.className = 'pill ok';
    } catch (e) {
        console.error(e);
        badge.textContent = 'Error';
        perm.textContent = 'Camera: error';
        perm.className = 'pill warn';
        startBtn.removeAttribute('disabled');
        started = false;
    }
});

// Reset button: stop camera & allow another demo without page reload
resetBtn.addEventListener('click', () => {
    redirected = false;
    gest.textContent = 'Gesture: –';
    det.textContent = 'Hand: waiting';
    badge.textContent = 'Idle';
    if (camera && camera.video && camera.video.srcObject) {
        camera.video.srcObject.getTracks().forEach(t => t.stop());
    }
    if (preOpened && !preOpened.closed) { preOpened.close(); }
    preOpened = null;
    startBtn.removeAttribute('disabled');
    resetBtn.setAttribute('disabled', 'disabled');
    started = false;
});

// --- MediaPipe Hands setup ---
const hands = new Hands({ locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}` });
hands.setOptions({ maxNumHands: 1, modelComplexity: 1, minDetectionConfidence: 0.6, minTrackingConfidence: 0.6 });
hands.onResults(onResults);

async function initHands() {
    // Use MediaPipe Camera helper (prompts for getUserMedia)
    camera = new Camera(video, {
        onFrame: async () => { await hands.send({ image: video }); },
        width: 960, height: 600
    });
    await camera.start();
}

// --- Gesture helpers ---
function fingerUp(lm, tip, pip) { return lm[tip].y < lm[pip].y; }

// Stable gesture detection: require same label for N frames
let lastLabel = null, streak = 0;
const REQUIRED_STREAK = 8; // ~8 frames ~ 0.25s

function onResults(results) {
    // Resize canvas to video
    if (canvas.width !== video.videoWidth) canvas.width = video.videoWidth || 960;
    if (canvas.height !== video.videoHeight) canvas.height = video.videoHeight || 600;

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(results.image, 0, 0, canvas.width, canvas.height);

    const handsFound = !!(results.multiHandLandmarks && results.multiHandLandmarks.length);
    det.textContent = handsFound ? 'Hand: detected' : 'Hand: waiting';

    if (handsFound) {
        const lm = results.multiHandLandmarks[0];
        // draw
        drawConnectors(ctx, lm, HAND_CONNECTIONS, { color: '#3fb3ff', lineWidth: 2 });
        drawLandmarks(ctx, lm, { color: '#22d3ee', lineWidth: 1 });

        // Finger states (ignore thumb for robustness)
        const indexUp = fingerUp(lm, 8, 6);
        const middleUp = fingerUp(lm, 12, 10);
        const ringUp = fingerUp(lm, 16, 14);
        const pinkyUp = fingerUp(lm, 20, 18);
        const extended = [indexUp, middleUp, ringUp, pinkyUp];
        const count = extended.filter(Boolean).length;

        // Classify
        let label = 'unknown';
        if (count === 4) label = 'palm';                         // ✋
        else if (indexUp && middleUp && !ringUp && !pinkyUp) label = 'victory'; // ✌️
        else if (count === 0) label = 'fist';                    // ✊
        else if (indexUp && !middleUp && !ringUp && !pinkyUp) label = 'point';  // 👉

        // Stabilize label
        if (label === lastLabel) streak++; else { lastLabel = label; streak = 1; }

        // Update UI
        const nice = { palm: '✋ Palm → Perplexity', victory: '✌️ Victory → ChatGPT', fist: '✊ Fist → Google', point: '👉 Point → YouTube', unknown: '–' };
        gest.textContent = 'Gesture: ' + (nice[label] || '–');
        badge.textContent = 'Live';

        if (!redirected && label !== 'unknown' && streak >= REQUIRED_STREAK) {
            redirected = true;
            navigateFor(label);
        }
    } else {
        lastLabel = null; streak = 0;
    }
}

function navigateFor(label) {
    const urls = {
        palm: 'https://www.copilot.microsoft.com',
        victory: 'https://chat.openai.com',
        fist: 'https://www.google.com',
        point: 'https://www.youtube.com'
    };
    const url = urls[label];
    if (!url) return;

    // If new-tab mode was armed by user click, use the pre-opened tab
    if (openInNewTab) {
        if (preOpened && !preOpened.closed) {
            preOpened.location.href = url;
            preOpened.focus();
        } else {
            // Fallback: attempt to open fresh tab
            const w = window.open(url, '_blank');
            if (!w) {
                // Popup blocked → fallback to same tab
                window.location.href = url;
            }
        }
    } else {
        window.location.href = url; // same-tab navigation is always allowed
    }
}