const NOTE_NAMES = ["DO", "REb", "RE", "MIb", "MI", "FA", "FA#", "SOL", "LAb", "LA", "SIb", "SI"];
const TEMPERAMENT_NAMES = ["Pitagorico", "Equabile", "V. Galilei", "Mesotonico"];
const WAVE_NAMES = ["Sinusoide", "Triangolare", "Onda Quadra", "Dente di Sega"];

const PITAGORICO = [
    1.0, 256/243, 9/8, 32/27, 81/64, 4/3,
    729/512, 3/2, 128/81, 27/16, 16/9, 243/128
];

const MESOTONICO = [
    1.0,
    8.0 * Math.pow(5.0, -1.25),
    Math.sqrt(5.0) / 2.0,
    4.0 * Math.pow(5.0, -0.75),
    1.25,
    2.0 * Math.pow(5.0, -0.25),
    Math.pow(5.0, 1.5) / 8.0,
    Math.pow(5.0, 0.25),
    1.6,
    Math.pow(5.0, 0.75) / 2.0,
    4.0 / Math.sqrt(5.0),
    Math.pow(5.0, 1.25) / 4.0
];

export const getNomeNota = (idx) => NOTE_NAMES[((idx % 12) + 12) % 12];
export const getNomeTemperamento = (idx) => TEMPERAMENT_NAMES[idx] || "Pitagorico";
export const getNomeOnda = (idx) => WAVE_NAMES[idx] || "Sinusoide";
export const getNomeRif = (idx) => (idx === 1 ? "LA3" : "DO3");

export function getRapportoTemperamento(tempIdx, semitono) {
    if (tempIdx === 1) return Math.pow(2.0, semitono / 12.0);
    if (tempIdx === 2) return Math.pow(18.0 / 17.0, semitono);
    if (tempIdx === 3) return MESOTONICO[semitono];
    return PITAGORICO[semitono];
}

export function getFreqDo3(tempIdx, notaRifIdx, freqRifHz) {
    if (notaRifIdx === 0) return freqRifHz;
    return freqRifHz / getRapportoTemperamento(tempIdx, 9);
}

export function calcolaNotaTemperata(freq, tempIdx, notaRifIdx, freqRifHz) {
    if (!freq || freq <= 0.0) return "--";
    const refDo2 = getFreqDo3(tempIdx, notaRifIdx, freqRifHz) / 2.0;
    if (refDo2 <= 0.0) return "--";

    let ottava = 2;
    let freqNorm = freq;
    while (freqNorm < refDo2) { freqNorm *= 2.0; ottava--; }
    while (freqNorm >= refDo2 * 2.0) { freqNorm /= 2.0; ottava++; }

    const rapportoCorrente = freqNorm / refDo2;
    let indiceMigliore = 0;
    let minDiffCents = 1e9;
    let freqNotaEsatta = refDo2;

    for (let i = 0; i < 12; i++) {
        const r = getRapportoTemperamento(tempIdx, i);
        const diffCents = 1200.0 * Math.abs(Math.log(rapportoCorrente / r) / Math.LN2);
        if (diffCents < minDiffCents) {
            minDiffCents = diffCents;
            indiceMigliore = i;
            freqNotaEsatta = r * refDo2 * Math.pow(2.0, ottava - 2);
        }
    }

    const diffDoSup = 1200.0 * Math.abs(Math.log(rapportoCorrente / 2.0) / Math.LN2);
    if (diffDoSup < minDiffCents) {
        minDiffCents = diffDoSup;
        indiceMigliore = 0;
        ottava++;
        freqNotaEsatta = refDo2 * Math.pow(2.0, ottava - 2);
    }

    const prefix = minDiffCents < 1.5 ? "" : "~";
    return `${prefix}${getNomeNota(indiceMigliore)}${ottava} (${freqNotaEsatta.toFixed(1)} Hz)`;
}

function hsvToRgb(h, s, v) {
    const c = v * s;
    const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
    const m = v - c;
    let r = 0, g = 0, b = 0;

    if (h < 60) { r = c; g = x; }
    else if (h < 120) { r = x; g = c; }
    else if (h < 180) { g = c; b = x; }
    else if (h < 240) { g = x; b = c; }
    else if (h < 300) { r = x; b = c; }
    else { r = c; b = x; }

    return {
        r: Math.round((r + m) * 255),
        g: Math.round((g + m) * 255),
        b: Math.round((b + m) * 255)
    };
}

export function calcolaColoreDaFrequenza(freq, alpha = 1.0) {
    if (freq <= 0.0) return { r: 130, g: 130, b: 130, a: alpha, css: `rgba(130,130,130,${alpha})` };
    const semitoniDaDo1 = 12.0 * (Math.log(freq / 64.0) / Math.LN2);
    const posOttava = (((semitoniDaDo1 % 12.0) + 12.0) % 12.0) / 12.0;

    const hue = ((0.36 + posOttava * 1.12) % 1.0) * 360.0;
    const ottava = semitoniDaDo1 / 12.0;
    const brightness = Math.max(0.35, Math.min(1.0, 0.45 + ottava * 0.16));
    const saturation = Math.max(0.45, Math.min(0.95, 0.95 - Math.max(0.0, ottava - 2.5) * 0.18));

    const { r, g, b } = hsvToRgb(hue, saturation, brightness);
    return { r, g, b, a: alpha, css: `rgba(${r}, ${g}, ${b}, ${alpha})` };
}
