import { getFreqDo3, getRapportoTemperamento } from './theory.js';

export async function initMidi(state, onNoteOn, onNoteOff, onCC7) {
    if (!navigator.requestMIDIAccess) {
        console.warn("Web MIDI API non supportata da questo browser.");
        return;
    }

    try {
        const midiAccess = await navigator.requestMIDIAccess();

        const handleMidiMessage = (event) => {
            const [status, data1, data2] = event.data;
            const cmd = status & 0xF0;

            if (cmd === 0x90 && data2 > 0) {
                const diffDaDoCentrale = data1 - 60;
                const ottave = Math.floor(diffDaDoCentrale / 12.0);
                const indiceNota = ((diffDaDoCentrale % 12) + 12) % 12;
                const do3 = getFreqDo3(state.temperamento, state.notaRif, state.freqRifHz);
                const freq = do3 * Math.pow(2.0, ottave) * getRapportoTemperamento(state.temperamento, indiceNota);
                onNoteOn(data1, freq);
            } else if (cmd === 0x80 || (cmd === 0x90 && data2 === 0)) {
                onNoteOff(data1);
            } else if (cmd === 0xB0 && data1 === 7) {
                const sliderVal = Math.round((data2 / 127.0) * 1000.0);
                onCC7(sliderVal);
            }
        };

        const bindInputs = () => {
            for (const input of midiAccess.inputs.values()) {
                input.onmidimessage = handleMidiMessage;
            }
        };

        bindInputs();
        midiAccess.onstatechange = bindInputs;
    } catch (err) {
        console.warn("Accesso MIDI negato o non disponibile:", err);
    }
}
