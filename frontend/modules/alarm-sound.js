const DEFAULT_VOLUME = 70;
const MAX_GAIN = 0.22;
const LOOP_DELAY_MS = 1800;

function clampVolume(value) {
    const number = Number(value);

    if (!Number.isFinite(number)) {
        return DEFAULT_VOLUME;
    }

    return Math.min(100, Math.max(0, number));
}

// Синтезирует сигнал будильника через Web Audio API.
// Внешние аудиофайлы не нужны, поэтому сигнал работает и без сети.
export function createAlarmSound({ volume = DEFAULT_VOLUME } = {}) {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;

    let context = null;
    let master = null;
    let loopTimer = null;
    let playing = false;
    let gainValue = (clampVolume(volume) / 100) * MAX_GAIN;

    function isSupported() {
        return Boolean(AudioContextClass);
    }

    function ensureContext() {
        if (!isSupported()) {
            return null;
        }

        if (!context) {
            context = new AudioContextClass();
            master = context.createGain();
            master.gain.value = gainValue;
            master.connect(context.destination);
        }

        return context;
    }

    function scheduleTone(startTime, frequency, duration, peak) {
        const oscillator = context.createOscillator();
        const envelope = context.createGain();

        oscillator.type = "sine";
        oscillator.frequency.setValueAtTime(frequency, startTime);

        envelope.gain.setValueAtTime(0, startTime);
        envelope.gain.linearRampToValueAtTime(peak, startTime + 0.025);
        envelope.gain.setValueAtTime(peak, startTime + duration - 0.05);
        envelope.gain.linearRampToValueAtTime(0, startTime + duration);

        oscillator.connect(envelope);
        envelope.connect(master);

        oscillator.start(startTime);
        oscillator.stop(startTime + duration + 0.03);
    }

    function scheduleCycle() {
        if (!context || !playing) {
            return;
        }

        const start = context.currentTime + 0.05;

        // Мягкий двухтональный сигнал, повторяющийся с короткой паузой.
        scheduleTone(start, 784, 0.18, 0.9);
        scheduleTone(start + 0.22, 988, 0.18, 0.9);
        scheduleTone(start + 0.44, 784, 0.18, 0.75);
        scheduleTone(start + 0.84, 988, 0.26, 0.75);

        loopTimer = window.setTimeout(scheduleCycle, LOOP_DELAY_MS);
    }

    async function start() {
        if (!isSupported()) {
            return false;
        }

        const audioContext = ensureContext();

        if (!audioContext) {
            return false;
        }

        try {
            if (audioContext.state === "suspended") {
                await audioContext.resume();
            }
        } catch (error) {
            console.warn("Не удалось включить сигнал будильника", error);
            return false;
        }

        if (audioContext.state !== "running") {
            return false;
        }

        if (playing) {
            return true;
        }

        playing = true;

        master.gain.cancelScheduledValues(audioContext.currentTime);
        master.gain.setValueAtTime(gainValue, audioContext.currentTime);

        scheduleCycle();

        return true;
    }

    function stop() {
        playing = false;

        if (loopTimer !== null) {
            window.clearTimeout(loopTimer);
            loopTimer = null;
        }

        if (context && master) {
            const now = context.currentTime;

            master.gain.cancelScheduledValues(now);
            master.gain.setValueAtTime(master.gain.value, now);
            master.gain.linearRampToValueAtTime(0, now + 0.2);
        }
    }

    function setVolume(value) {
        gainValue = (clampVolume(value) / 100) * MAX_GAIN;

        if (context && master && playing) {
            master.gain.setTargetAtTime(gainValue, context.currentTime, 0.05);
        }
    }

    return {
        start,
        stop,
        setVolume,
        isPlaying: () => playing,
        isSupported
    };
}
