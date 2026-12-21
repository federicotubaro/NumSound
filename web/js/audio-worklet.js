const BUFFER_SAMPLES = 65536;
const MAX_OSCI = 256;

class NumSoundProcessor extends AudioWorkletProcessor {
    constructor() {
        super();
        this.cifre = [];
        this.baseFreq = 64.0;
        this.hold1 = false;
        this.hold2 = false;
        this.formaOnda = 0;
        this.cutoffLP = 16000.0;
        this.sfasamentoNorm = 0.0;
        this.attackSec = 0.1;
        this.releaseSec = 0.3;

        this.lpLeft1 = 0.0; this.lpLeft2 = 0.0;
        this.lpRight1 = 0.0; this.lpRight2 = 0.0;

        this.rollingHistory = new Float32Array(BUFFER_SAMPLES);
        this.frameCounter = 0;
        this.globalNoteCounter = 0;

        this.voices = [
            { gate: false, midiNote: -1, baseFreq: 64.0, envelope: 0.0, fasi: new Float64Array(MAX_OSCI), triggerOrder: 0 },
            { gate: false, midiNote: -1, baseFreq: 64.0, envelope: 0.0, fasi: new Float64Array(MAX_OSCI), triggerOrder: 0 }
        ];

        this.port.onmessage = (e) => this.handleMessage(e.data);
    }

    handleMessage(msg) {
        switch (msg.type) {
            case 'UPDATE_SEQ':
                this.cifre = msg.cifre.slice(0, MAX_OSCI);
                this.baseFreq = msg.baseFreq;
                if (this.voices[0].midiNote === -1 && this.voices[1].midiNote === -1) {
                    this.voices[0].baseFreq = msg.baseFreq;
                }
                break;
            case 'SET_BASE_MANUAL':
                this.baseFreq = msg.baseFreq;
                this.voices[0].baseFreq = msg.baseFreq;
                this.voices[0].midiNote = -1;
                this.voices[1].midiNote = -1;
                this.voices[0].gate = false;
                this.voices[1].gate = false;
                break;
            case 'SET_PARAM':
                this[msg.key] = msg.value;
                break;
            case 'RESET_PHASES':
                this.voices[0].fasi.fill(0.0);
                this.voices[1].fasi.fill(0.0);
                break;
            case 'NOTE_ON': {
                const { midiNote, freq } = msg;
                let target = -1;
                for (let v = 0; v < 2; v++) if (this.voices[v].midiNote === midiNote) { target = v; break; }
                if (target === -1) for (let v = 0; v < 2; v++) if (!this.voices[v].gate && this.voices[v].envelope < 0.01) { target = v; break; }
                if (target === -1) for (let v = 0; v < 2; v++) if (!this.voices[v].gate) { target = v; break; }
                if (target === -1) target = (this.voices[0].triggerOrder <= this.voices[1].triggerOrder) ? 0 : 1;

                const voice = this.voices[target];
                voice.midiNote = midiNote;
                voice.baseFreq = freq;
                voice.gate = true;
                voice.triggerOrder = ++this.globalNoteCounter;
                break;
            }
            case 'NOTE_OFF':
                for (let v = 0; v < 2; v++) {
                    if (this.voices[v].midiNote === msg.midiNote) this.voices[v].gate = false;
                }
                break;
        }
    }
    process(inputs, outputs) {
        const output = outputs[0];
        const outL = output[0];
        const outR = output[1];
        const frameCount = outL.length;
        const numOsci = this.cifre.length;

        if (numOsci === 0) {
            outL.fill(0);
            outR.fill(0);
            this.sendTelemetry(false);
            return true;
        }

        if (this.voices[0].midiNote === -1 && this.voices[1].midiNote === -1) {
            this.voices[0].baseFreq = this.baseFreq;
        }

        const vGate0 = this.voices[0].gate || this.hold1;
        const vGate1 = this.voices[1].gate || (this.hold2 && this.voices[1].midiNote !== -1);
        const anyActive = vGate0 || vGate1 || this.voices[0].envelope > 0.0 || this.voices[1].envelope > 0.0;

        if (!anyActive) {
            outL.fill(0);
            outR.fill(0);
            this.sendTelemetry(false);
            return true;
        }

        const attackStep = 1.0 / (sampleRate * Math.max(0.005, this.attackSec));
        const releaseStep = 1.0 / (sampleRate * Math.max(0.005, this.releaseSec));

        let alpha = 0.0;
        if (this.cutoffLP > 0.0) {
            const dt = 1.0 / sampleRate;
            const rc = 1.0 / (2.0 * Math.PI * this.cutoffLP);
            alpha = dt / (rc + dt);
        }

        this.rollingHistory.copyWithin(0, frameCount);
        const fattoreNorm = Math.sqrt(numOsci * 1.5);
        const tipoOnda = this.formaOnda;
        const sfasamento = this.sfasamentoNorm;

        for (let i = 0; i < frameCount; i++) {
            let sommaLeft = 0.0;
            let sommaRight = 0.0;

            for (let v = 0; v < 2; v++) {
                const voice = this.voices[v];
                const vGate = (v === 0) ? vGate0 : vGate1;

                if (vGate && voice.envelope < 1.0) {
                    voice.envelope = Math.min(1.0, voice.envelope + attackStep);
                } else if (!vGate && voice.envelope > 0.0) {
                    voice.envelope = Math.max(0.0, voice.envelope - releaseStep);
                }

                if (voice.envelope <= 0.0) continue;

                const vBase = voice.baseFreq;
                const vEnv = voice.envelope;
                const fasi = voice.fasi;

                for (let k = 0; k < numOsci; k++) {
                    const angolo = (numOsci === 1) ? (Math.PI / 4.0) : (k * (Math.PI / 2.0) / (numOsci - 1));
                    const gainL = Math.cos(angolo);
                    const gainR = Math.sin(angolo);

                    let fase = fasi[k];
                    const distCentro = k - (numOsci - 1) / 2.0;
                    let faseEff = fase - (distCentro * sfasamento);
                    faseEff -= Math.floor(faseEff);

                    let onda;
                    if (tipoOnda === 1) onda = 1.0 - 4.0 * Math.abs(faseEff - 0.5);
                    else if (tipoOnda === 2) onda = (faseEff < 0.5) ? 1.0 : -1.0;
                    else if (tipoOnda === 3) onda = (2.0 * faseEff) - 1.0;
                    else onda = Math.sin(2.0 * Math.PI * faseEff);

                    sommaLeft += onda * gainL * vEnv;
                    sommaRight += onda * gainR * vEnv;

                    fase += (this.cifre[k] * vBase) / sampleRate;
                    if (fase >= 1.0) fase -= Math.floor(fase);
                    fasi[k] = fase;
                }
            }

            this.lpLeft1 += alpha * (sommaLeft - this.lpLeft1);
            this.lpLeft2 += alpha * (this.lpLeft1 - this.lpLeft2);
            sommaLeft = this.lpLeft2;

            this.lpRight1 += alpha * (sommaRight - this.lpRight1);
            this.lpRight2 += alpha * (this.lpRight1 - this.lpRight2);
            sommaRight = this.lpRight2;

            const normLeft = Math.tanh((sommaLeft / fattoreNorm) * 0.65) * 0.65;
            const normRight = Math.tanh((sommaRight / fattoreNorm) * 0.65) * 0.65;

            outL[i] = normLeft;
            outR[i] = normRight;
            this.rollingHistory[(BUFFER_SAMPLES - frameCount) + i] = ((normLeft + normRight) * 0.5) * 2.0;
        }

        this.sendTelemetry(true);
        return true;
    }

    sendTelemetry(isPlaying) {
        if (++this.frameCounter % 6 !== 0) return;
        this.port.postMessage({
            type: 'TELEMETRY',
            isPlaying,
            sampleRate,
            snapshot: this.rollingHistory.slice(-16384),
            voices: [
                { baseFreq: this.voices[0].baseFreq, envelope: this.voices[0].envelope, used: true },
                { baseFreq: this.voices[1].baseFreq, envelope: this.voices[1].envelope, used: this.voices[1].midiNote !== -1 || this.voices[1].envelope > 0.001 }
            ]
        });
    }
}

registerProcessor('numsound-processor', NumSoundProcessor);
