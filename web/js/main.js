import { getNomeTemperamento, getNomeRif, getNomeOnda, calcolaNotaTemperata } from './theory.js';
import { initMidi } from './midi.js';
import { VisualizerRenderer } from './renderer.js';

const state = {
    cifre: [],
    baseFreq: 64.0,
    temperamento: 0,
    notaRif: 0,
    freqRifHz: 256.0,
    hold1: false,
    hold2: false,
    mostraOndeSingole: true,
    triggerAttivo: true,
    formaOnda: 0,
    sfasamentoNorm: 0.0,
    isPlaying: false,
    sampleRate: 44100,
    snapshot: new Float32Array(16384),
    voices: [
        { baseFreq: 64.0, envelope: 0.0, used: true },
        { baseFreq: 64.0, envelope: 0.0, used: false }
    ]
};

let audioCtx = null;
let workletNode = null;
let errorTimeout = null;

// Elementi DOM
const elSeq = document.getElementById('input-seq');
const elBase = document.getElementById('input-base');
const elNoteV1 = document.getElementById('note-v1');
const elNoteV2 = document.getElementById('note-v2');
const btnTemp = document.getElementById('btn-temp');
const btnRefNote = document.getElementById('btn-ref-note');
const elRefHz = document.getElementById('input-ref-hz');
const btnHold1 = document.getElementById('btn-hold1');
const btnHold2 = document.getElementById('btn-hold2');
const sldAtt = document.getElementById('sld-att');
const elAtt = document.getElementById('input-att');
const sldRel = document.getElementById('sld-rel');
const elRel = document.getElementById('input-rel');
const btnSingles = document.getElementById('btn-singles');
const btnTrigger = document.getElementById('btn-trigger');
const btnWave = document.getElementById('btn-wave');
const lblPhase = document.getElementById('lbl-phase');
const sldPhase = document.getElementById('sld-phase');
const btnSync = document.getElementById('btn-sync');
const lblLp = document.getElementById('lbl-lp');
const sldLp = document.getElementById('sld-lp');
const toast = document.getElementById('error-toast');

function showError(msg) {
    toast.textContent = msg;
    toast.classList.remove('hidden');
    clearTimeout(errorTimeout);
    errorTimeout = setTimeout(() => toast.classList.add('hidden'), 3000);
}

async function ensureAudioStarted() {
    if (!audioCtx) {
        audioCtx = new AudioContext({ latencyHint: 'interactive' });
        await audioCtx.audioWorklet.addModule('./js/audio-worklet.js');
        workletNode = new AudioWorkletNode(audioCtx, 'numsound-processor', {
            numberOfInputs: 0,
            numberOfOutputs: 1,
            outputChannelCount: [2]
        });
        workletNode.connect(audioCtx.destination);
        workletNode.port.onmessage = (e) => {
            if (e.data.type === 'TELEMETRY') {
                state.isPlaying = e.data.isPlaying;
                state.sampleRate = e.data.sampleRate;
                state.snapshot = e.data.snapshot;
                state.voices = e.data.voices;
                updateNoteLabels();
            }
        };
        syncLiveSequence();
    }
    if (audioCtx.state === 'suspended') {
        await audioCtx.resume();
    }
}

function postToWorklet(msg) {
    if (workletNode) workletNode.port.postMessage(msg);
}

function parseCifre(str) {
    return str.split('').filter(c => c >= '1' && c <= '9').map(Number);
}

function updateNoteLabels() {
    const f1 = state.voices[0].baseFreq || state.baseFreq;
    elNoteV1.textContent = `V1: ${calcolaNotaTemperata(f1, state.temperamento, state.notaRif, state.freqRifHz)}`;
    elNoteV2.textContent = state.voices[1].used
        ? `V2: ${calcolaNotaTemperata(state.voices[1].baseFreq, state.temperamento, state.notaRif, state.freqRifHz)}`
        : 'V2: --';
}

function syncLiveSequence() {
    const pulita = parseCifre(elSeq.value);
    const base = parseFloat(elBase.value.replace(',', '.'));
    state.cifre = pulita;
    if (!isNaN(base) && base >= 1.0 && base <= 4096.0) {
        state.baseFreq = base;
        state.voices[0].baseFreq = base;
        postToWorklet({ type: 'UPDATE_SEQ', cifre: pulita, baseFreq: base });
        updateNoteLabels();
    }
}

function avviaOAggiorna(attivaHold = true) {
    const base = parseFloat(elBase.value.replace(',', '.'));
    if (isNaN(base) || base < 1.0 || base > 4096.0) {
        showError("Inserisci una frequenza fondamentale valida (tra 1 e 4096 Hz).");
        return false;
    }
    const pulita = parseCifre(elSeq.value);
    if (pulita.length === 0) {
        showError("Inserisci almeno una cifra valida compresa tra 1 e 9.");
        return false;
    }
    syncLiveSequence();
    if (attivaHold) {
        state.hold1 = true;
        btnHold1.textContent = "H1:ON";
        btnHold1.classList.add('active-h1');
        postToWorklet({ type: 'SET_PARAM', key: 'hold1', value: true });
    }
    return true;
}
// --- EVENTI UI ---
elSeq.addEventListener('input', () => {
    elSeq.value = elSeq.value.replace(/[^1-9]/g, '');
    syncLiveSequence();
});

elSeq.addEventListener('keydown', async (e) => {
    if (e.key === 'Enter') {
        await ensureAudioStarted();
        avviaOAggiorna(true);
    }
});

elBase.addEventListener('input', () => {
    const val = parseFloat(elBase.value.replace(',', '.'));
    if (!isNaN(val) && val >= 1.0 && val <= 4096.0) {
        state.baseFreq = val;
        state.voices[0].baseFreq = val;
        postToWorklet({ type: 'SET_BASE_MANUAL', baseFreq: val });
        updateNoteLabels();
    }
});

btnTemp.addEventListener('click', () => {
    state.temperamento = (state.temperamento + 1) % 4;
    btnTemp.textContent = getNomeTemperamento(state.temperamento);
    updateNoteLabels();
});

btnRefNote.addEventListener('click', () => {
    state.notaRif = (state.notaRif + 1) % 2;
    btnRefNote.textContent = getNomeRif(state.notaRif);
    if (state.notaRif === 1 && elRefHz.value === "256") {
        elRefHz.value = "432";
        state.freqRifHz = 432.0;
    } else if (state.notaRif === 0 && (elRefHz.value === "432" || elRefHz.value === "440")) {
        elRefHz.value = "256";
        state.freqRifHz = 256.0;
    }
    updateNoteLabels();
});

elRefHz.addEventListener('input', () => {
    const val = parseFloat(elRefHz.value.replace(',', '.'));
    if (!isNaN(val) && val > 10.0 && val < 2000.0) {
        state.freqRifHz = val;
        updateNoteLabels();
    }
});

btnHold1.addEventListener('click', async () => {
    await ensureAudioStarted();
    if (!state.hold1) {
        if (avviaOAggiorna(false)) {
            state.hold1 = true;
            btnHold1.textContent = "H1:ON";
            btnHold1.classList.add('active-h1');
            postToWorklet({ type: 'SET_PARAM', key: 'hold1', value: true });
        }
    } else {
        state.hold1 = false;
        btnHold1.textContent = "H1:OFF";
        btnHold1.classList.remove('active-h1');
        postToWorklet({ type: 'SET_PARAM', key: 'hold1', value: false });
    }
});

btnHold2.addEventListener('click', async () => {
    await ensureAudioStarted();
    if (!state.hold2) {
        if (avviaOAggiorna(false)) {
            state.hold2 = true;
            btnHold2.textContent = "H2:ON";
            btnHold2.classList.add('active-h2');
            postToWorklet({ type: 'SET_PARAM', key: 'hold2', value: true });
        }
    } else {
        state.hold2 = false;
        btnHold2.textContent = "H2:OFF";
        btnHold2.classList.remove('active-h2');
        postToWorklet({ type: 'SET_PARAM', key: 'hold2', value: false });
    }
});

const bindEnvelopeControl = (slider, textInput, paramKey) => {
    slider.addEventListener('input', () => {
        const val = parseFloat(slider.value);
        textInput.value = val.toFixed(1);
        postToWorklet({ type: 'SET_PARAM', key: paramKey, value: val });
    });
    textInput.addEventListener('input', () => {
        const val = Math.max(0, Math.min(10, parseFloat(textInput.value.replace(',', '.')) || 0));
        slider.value = val;
        postToWorklet({ type: 'SET_PARAM', key: paramKey, value: val });
    });
};
bindEnvelopeControl(sldAtt, elAtt, 'attackSec');
bindEnvelopeControl(sldRel, elRel, 'releaseSec');

btnSingles.addEventListener('click', () => {
    state.mostraOndeSingole = !state.mostraOndeSingole;
    btnSingles.textContent = state.mostraOndeSingole ? "Singole: ON" : "Singole: OFF";
});

btnTrigger.addEventListener('click', () => {
    state.triggerAttivo = !state.triggerAttivo;
    btnTrigger.textContent = state.triggerAttivo ? "Trigger: ON" : "Trigger: OFF";
});

btnWave.addEventListener('click', () => {
    state.formaOnda = (state.formaOnda + 1) % 4;
    btnWave.textContent = getNomeOnda(state.formaOnda);
    postToWorklet({ type: 'SET_PARAM', key: 'formaOnda', value: state.formaOnda });
});

sldPhase.addEventListener('input', () => {
    const deg = parseInt(sldPhase.value, 10);
    lblPhase.textContent = `Fase: ${deg}°`;
    state.sfasamentoNorm = deg / 360.0;
    postToWorklet({ type: 'SET_PARAM', key: 'sfasamentoNorm', value: state.sfasamentoNorm });
});

btnSync.addEventListener('click', () => {
    sldPhase.value = 0;
    lblPhase.textContent = "Fase: 0°";
    state.sfasamentoNorm = 0.0;
    postToWorklet({ type: 'SET_PARAM', key: 'sfasamentoNorm', value: 0.0 });
    postToWorklet({ type: 'RESET_PHASES' });
});

const applyLP = (sliderVal) => {
    const cutoff = sliderVal === 0 ? 0.0 : 10.0 * Math.pow(16000.0 / 10.0, sliderVal / 1000.0);
    lblLp.textContent = `LP: ${Math.round(cutoff)} Hz`;
    postToWorklet({ type: 'SET_PARAM', key: 'cutoffLP', value: cutoff });
};
sldLp.addEventListener('input', () => applyLP(parseInt(sldLp.value, 10)));

// --- INIT MIDI ---
initMidi(
    state,
    async (midiNote, freq) => {
        await ensureAudioStarted();
        elBase.value = freq.toFixed(2);
        if (!elSeq.value) elSeq.value = "1";
        syncLiveSequence();
        postToWorklet({ type: 'NOTE_ON', midiNote, freq });
    },
    (midiNote) => {
        postToWorklet({ type: 'NOTE_OFF', midiNote });
    },
    (sliderVal) => {
        sldLp.value = sliderVal;
        applyLP(sliderVal);
    }
);

// --- RENDER LOOP (60fps) ---
const renderer = new VisualizerRenderer(document.getElementById('visualizer'));
function renderLoop() {
    renderer.draw(state);
    requestAnimationFrame(renderLoop);
}
updateNoteLabels();
requestAnimationFrame(renderLoop);
