import { calcolaColoreDaFrequenza } from './theory.js';

export class VisualizerRenderer {
    constructor(canvas) {
        this.canvas = canvas;
        this.ctx = canvas.getContext('2d');
    }

    resize() {
        const dpr = window.devicePixelRatio || 1;
        const rect = this.canvas.getBoundingClientRect();
        if (this.canvas.width !== Math.round(rect.width * dpr) || this.canvas.height !== Math.round(rect.height * dpr)) {
            this.canvas.width = Math.round(rect.width * dpr);
            this.canvas.height = Math.round(rect.height * dpr);
        }
        this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        return { w: rect.width, h: rect.height };
    }

    draw(state) {
        const { w, h } = this.resize();
        const ctx = this.ctx;

        ctx.fillStyle = '#000';
        ctx.fillRect(0, 0, w, h);

        const altezzaSpettro = Math.max(215, Math.floor(h * 0.40));
        const altezzaOnda = h - altezzaSpettro;
        const midY = altezzaOnda / 2;
        const ampMaxPixel = altezzaOnda * 0.42;

        // --- 1. GRIGLIA OSCILLOSCOPIO ---
        for (let i = 1; i < 16; i++) {
            const x = Math.round((i / 16.0) * w);
            ctx.strokeStyle = (i === 8) ? 'rgb(48, 64, 82)' : 'rgb(32, 42, 54)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(x, 0);
            ctx.lineTo(x, altezzaOnda);
            ctx.stroke();
        }

        ctx.strokeStyle = 'rgb(32, 42, 54)';
        for (let i = 1; i <= 4; i++) {
            const offY = Math.round((i / 4.0) * ampMaxPixel);
            ctx.beginPath();
            ctx.moveTo(0, midY - offY); ctx.lineTo(w, midY - offY);
            ctx.moveTo(0, midY + offY); ctx.lineTo(w, midY + offY);
            ctx.stroke();
        }

        ctx.strokeStyle = 'rgb(60, 80, 100)';
        ctx.beginPath();
        ctx.moveTo(0, midY); ctx.lineTo(w, midY);
        ctx.stroke();

        const snap = state.snapshot;
        const sr = state.sampleRate || 44100;
        const v0 = state.voices[0];
        const v1 = state.voices[1];

        const triggerFreq = (v0.envelope > 0.001) ? v0.baseFreq : ((v1.envelope > 0.001) ? v1.baseFreq : state.baseFreq);
        const periodoAttuale = Math.round(sr / Math.max(1.0, triggerFreq));
        const displaySamples = Math.min(snap.length - periodoAttuale * 2 - 10, Math.max(100, periodoAttuale * 2));
        let startIdx = Math.max(0, snap.length - displaySamples);

        // Schmitt Trigger
        if (state.triggerAttivo && state.isPlaying && snap.length > displaySamples) {
            const searchEnd = snap.length - displaySamples;
            const searchStart = Math.max(1, searchEnd - periodoAttuale * 2);

            let peakLocal = 0.0;
            for (let i = searchStart; i < searchEnd; i++) {
                peakLocal = Math.max(peakLocal, Math.abs(snap[i]));
            }

            const armThreshold = -peakLocal * 0.25;
            let armed = false;
            for (let i = searchStart; i < searchEnd; i++) {
                const sPrev = snap[i - 1];
                const sCurr = snap[i];
                if (sCurr < armThreshold) armed = true;
                else if (armed && sPrev < 0.0 && sCurr >= 0.0) {
                    startIdx = i;
                    break;
                }
            }
        }

        // --- ONDE SINGOLE ---
        const cifre = state.cifre;
        if (state.mostraOndeSingole && cifre.length > 0 && displaySamples > 1) {
            const numOsci = cifre.length;
            const showV0 = state.isPlaying ? (v0.envelope > 0.001 || v1.envelope <= 0.001) : true;
            const showV1 = state.isPlaying ? (v1.envelope > 0.001) : v1.used;
            const numVociVis = (showV0 ? 1 : 0) + (showV1 ? 1 : 0);
            const scalaAmp = (0.65 / Math.sqrt(numOsci * (numVociVis > 1 ? 1.5 : 1.0))) * ampMaxPixel;

            [0, 1].forEach((v) => {
                if ((v === 0 && !showV0) || (v === 1 && !showV1)) return;
                const voice = state.voices[v];
                const spessore = state.isPlaying ? (0.7 + 0.8 * voice.envelope) : 0.7;
                const alpha = state.isPlaying ? ((45.0 + 95.0 * voice.envelope) / 255.0) : (45.0 / 255.0);

                ctx.lineWidth = spessore;
                for (let k = 0; k < numOsci; k++) {
                    const col = calcolaColoreDaFrequenza(cifre[k] * voice.baseFreq, alpha);
                    const stepFase = (cifre[k] * voice.baseFreq) / sr;
                    const distCentro = k - (numOsci - 1) / 2.0;
                    const faseOffset = -(distCentro * state.sfasamentoNorm);

                    ctx.strokeStyle = col.css;
                    ctx.beginPath();
                    for (let i = 0; i < displaySamples; i++) {
                        let f = (i * stepFase) + faseOffset;
                        f -= Math.floor(f);
                        let val;
                        if (state.formaOnda === 1) val = 1.0 - 4.0 * Math.abs(f - 0.5);
                        else if (state.formaOnda === 2) val = (f < 0.5) ? 1.0 : -1.0;
                        else if (state.formaOnda === 3) val = (2.0 * f) - 1.0;
                        else val = Math.sin(2.0 * Math.PI * f);

                        const x = (i / (displaySamples - 1)) * w;
                        const y = midY - val * scalaAmp;
                        if (i === 0) ctx.moveTo(x, y);
                        else ctx.lineTo(x, y);
                    }
                    ctx.stroke();
                }
            });
        }
        // --- ONDA SOMMA ---
        if (state.isPlaying && cifre.length > 0 && displaySamples > 1) {
            let rTot = 0, gTot = 0, bTot = 0;
            for (const c of cifre) {
                const col = calcolaColoreDaFrequenza(c * state.baseFreq);
                rTot += col.r; gTot += col.g; bTot += col.b;
            }
            const normCol = Math.sqrt(cifre.length);
            ctx.strokeStyle = `rgb(${Math.min(255, Math.round(rTot / normCol))}, ${Math.min(255, Math.round(gTot / normCol))}, ${Math.min(255, Math.round(bTot / normCol))})`;
            ctx.lineWidth = 5.5;
            ctx.lineJoin = 'round';

            ctx.beginPath();
            for (let i = 0; i < displaySamples; i++) {
                const x = (i / (displaySamples - 1)) * w;
                const y = midY - snap[startIdx + i] * ampMaxPixel;
                if (i === 0) ctx.moveTo(x, y);
                else ctx.lineTo(x, y);
            }
            ctx.stroke();
        }

        // --- 2. PANORAMA STEREO SPECULARE ---
        const topSpettro = altezzaOnda;
        ctx.fillStyle = 'rgb(20, 26, 34)';
        ctx.fillRect(0, topSpettro, w, altezzaSpettro);

        ctx.strokeStyle = 'rgb(50, 65, 82)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(0, topSpettro); ctx.lineTo(w, topSpettro);
        ctx.stroke();

        const margineX = 75;
        const areaUtileX = w - margineX * 2;
        const zeroY = topSpettro + (altezzaSpettro - 18) / 2;
        const maxBarHalfH = ((altezzaSpettro - 18) / 2) - 34;

        ctx.strokeStyle = 'rgb(85, 108, 132)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(margineX - 25, zeroY); ctx.lineTo(w - margineX + 25, zeroY);
        ctx.stroke();

        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = 'rgb(55, 72, 90)';
        ctx.beginPath();
        ctx.moveTo(w / 2, topSpettro + 22); ctx.lineTo(w / 2, topSpettro + altezzaSpettro - 18);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.font = '600 11px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = 'rgb(140, 165, 190)';
        ctx.fillText('PANORAMA STEREO & OCCORRENZE ARMONICHE (VOCE 1 / VOCE 2)', w / 2, topSpettro + 15);

        ctx.textAlign = 'left';
        ctx.fillStyle = 'rgb(100, 220, 170)';
        ctx.fillText('VOCE 1', 12, zeroY - 8);
        ctx.fillStyle = 'rgb(130, 200, 255)';
        ctx.fillText('VOCE 2', 12, zeroY + 16);

        ctx.fillStyle = 'rgb(120, 150, 180)';
        ctx.textAlign = 'center';
        ctx.fillText('L (100% Left)', margineX, topSpettro + altezzaSpettro - 6);
        ctx.fillText('C (Center)', w / 2, topSpettro + altezzaSpettro - 6);
        ctx.fillText('R (100% Right)', w - margineX, topSpettro + altezzaSpettro - 6);

        if (cifre.length > 0) {
            const occorrenze = new Array(10).fill(0);
            let maxOcc = 1;
            for (const c of cifre) maxOcc = Math.max(maxOcc, ++occorrenze[c]);

            const numOsci = cifre.length;
            const barWidth = Math.max(10, Math.min(38, Math.floor(areaUtileX / Math.max(1, numOsci)) - 10));

            for (let k = 0; k < numOsci; k++) {
                const c = cifre[k];
                const count = occorrenze[c];
                const normPan = (numOsci === 1) ? 0.5 : (k / (numOsci - 1));
                const centerX = margineX + Math.round(normPan * areaUtileX);
                const ratioOcc = count / maxOcc;

                // VOCE 1 (Su)
                const freq1 = c * v0.baseFreq;
                const fullH1 = Math.round(ratioOcc * maxBarHalfH);
                const barH1 = Math.round(fullH1 * v0.envelope);
                const col1 = calcolaColoreDaFrequenza(freq1, 0.78);
                const bord1 = calcolaColoreDaFrequenza(freq1, 1.0);

                ctx.strokeStyle = `rgba(${bord1.r}, ${bord1.g}, ${bord1.b}, 0.15)`;
                ctx.strokeRect(centerX - barWidth / 2, zeroY - fullH1, barWidth, fullH1);

                if (barH1 > 0) {
                    ctx.fillStyle = col1.css;
                    ctx.strokeStyle = bord1.css;
                    ctx.beginPath();
                    ctx.roundRect(centerX - barWidth / 2, zeroY - barH1, barWidth, barH1, 4);
                    ctx.fill();
                    ctx.stroke();
                }

                // VOCE 2 (Giù)
                if (v1.used) {
                    const freq2 = c * v1.baseFreq;
                    const fullH2 = Math.round(ratioOcc * maxBarHalfH);
                    const barH2 = Math.round(fullH2 * v1.envelope);
                    const col2 = calcolaColoreDaFrequenza(freq2, 0.78);
                    const bord2 = calcolaColoreDaFrequenza(freq2, 1.0);

                    ctx.strokeStyle = `rgba(${bord2.r}, ${bord2.g}, ${bord2.b}, 0.22)`;
                    ctx.strokeRect(centerX - barWidth / 2, zeroY + 1, barWidth, fullH2);

                    if (barH2 > 0) {
                        ctx.fillStyle = col2.css;
                        ctx.strokeStyle = bord2.css;
                        ctx.beginPath();
                        ctx.roundRect(centerX - barWidth / 2, zeroY + 1, barWidth, barH2, 4);
                        ctx.fill();
                        ctx.stroke();
                    }

                    if (numOsci <= 22 && fullH2 > 4) {
                        ctx.fillStyle = 'rgb(165, 195, 225)';
                        ctx.font = '9px sans-serif';
                        ctx.fillText(`${Math.round(freq2)}Hz`, centerX, zeroY + fullH2 + 11);
                    }
                }

                // Etichetta cifra sullo zero + frequenza sopra
                ctx.fillStyle = 'rgba(20, 26, 34, 0.88)';
                ctx.fillRect(centerX - 8, zeroY - 7, 16, 14);
                ctx.fillStyle = '#fff';
                ctx.font = 'bold 12px sans-serif';
                ctx.fillText(String(c), centerX, zeroY + 4);

                if (numOsci <= 22) {
                    ctx.fillStyle = 'rgb(195, 215, 235)';
                    ctx.font = '9px sans-serif';
                    const lblTop = count > 1 ? `${Math.round(freq1)}Hz (x${count})` : `${Math.round(freq1)}Hz`;
                    ctx.fillText(lblTop, centerX, zeroY - fullH1 - 4);
                }
            }
        }
    }
}
