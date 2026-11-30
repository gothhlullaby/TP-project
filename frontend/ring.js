import { createTaskController } from "./modules/task-controller.js";
import { createAlarmSound } from "./modules/alarm-sound.js";
import { renderRingScreen } from "./modules/ring-screen.js";

const params = new URLSearchParams(window.location.search);
const root = document.querySelector("#ring-root");

function readStoredToken() {
    const keys = [
        "smart_alarm_access_token",
        "smart_alarm_token",
        "access_token",
        "token"
    ];

    const storages = [window.sessionStorage, window.localStorage];

    for (const storage of storages) {
        try {
            for (const key of keys) {
                const value = storage.getItem(key);

                if (value) {
                    return value;
                }
            }
        } catch (error) {
            console.warn("Не удалось прочитать токен из хранилища", error);
        }
    }

    return "";
}

const alarmIdParam = params.get("alarm_id");
const alarmId = alarmIdParam ? Number(alarmIdParam) : null;
const validAlarmId = Number.isInteger(alarmId) && alarmId > 0 ? alarmId : null;

const requestedLevel = params.get("level");
const level = ["лёгкая", "средняя", "сложная"].includes(requestedLevel)
    ? requestedLevel
    : "средняя";

const token = params.get("token") || readStoredToken();
const alarmTime = params.get("time") || "";
const volume = Number(params.get("volume"));
const returnUrl = params.get("return") === "stats"
    ? "index.html?screen=statistics"
    : "index.html";

const sound = createAlarmSound({
    volume: Number.isFinite(volume) ? volume : 70
});

let started = false;
let ringing = false;
let solved = false;

const gateState = {
    phase: "gate",
    type: params.get("type") === "phrase" ? "phrase" : "math",
    level,
    alarmTime,
    starting: false
};

function showUnavailable(title, message) {
    root.innerHTML = renderRingScreen({
        phase: "error",
        type: "math",
        level,
        alarmTime,
        allowExit: true,
        silent: true,
        fatalError: {
            title,
            message,
            canRetry: false
        }
    });
}

if (!root) {
    throw new Error("Не найден корневой элемент экрана будильника");
}

if (!validAlarmId) {
    showUnavailable(
        "Будильник не указан",
        "Откройте экран срабатывания из списка будильников."
    );
} else if (!token) {
    showUnavailable(
        "Нужна авторизация",
        "Войдите в приложение и откройте экран будильника снова."
    );
} else {
    root.innerHTML = renderRingScreen(gateState);
}

const controller = validAlarmId && token
    ? createTaskController({
        root,
        config: {
            alarmId: validAlarmId,
            type: gateState.type,
            token,
            level,
            alarmTime,
            returnUrl,
            closeOnComplete: false
        },
        renderScreen: renderRingScreen,
        onChallenge() {
            ringing = true;
            solved = false;

            // После первого жеста звук уже разрешён. Повторный вызов
            // безопасен и помогает, если вкладка была приостановлена.
            sound.start().catch(() => {});
        },
        onSolved() {
            solved = true;
            ringing = false;
            sound.stop();
        },
        onIncorrect() {
            ringing = true;
            solved = false;
        },
        onCompleted() {
            solved = true;
            ringing = false;
            sound.stop();
        },
        onFatal() {
            // Ошибка не должна становиться способом «тихо» отключить сигнал:
            // аудио продолжает звучать, пока задание не решено.
            ringing = true;
        }
    })
    : null;

async function startExperience() {
    if (!controller || started) {
        return;
    }

    started = true;
    gateState.starting = true;
    root.innerHTML = renderRingScreen(gateState);

    let soundStarted = false;

    try {
        soundStarted = await sound.start();
    } catch (error) {
        console.warn("Не удалось запустить сигнал будильника", error);
    }

    if (!soundStarted) {
        console.warn("Браузер не разрешил автоматический звук. Визуальный сигнал остаётся активным.");
    }

    ringing = true;
    controller.init();
}

root?.addEventListener("click", event => {
    const target = event.target instanceof Element
        ? event.target.closest("[data-action='start-ring']")
        : null;

    if (!target) {
        return;
    }

    event.preventDefault();
    startExperience();
});

window.addEventListener("beforeunload", event => {
    if (!ringing || solved) {
        return;
    }

    event.preventDefault();
    event.returnValue = "";
});

window.addEventListener("pagehide", () => {
    sound.stop();
});

// Удобно для отладки и интеграции из десктопной оболочки.
if (controller) {
    window.smartAlarmRing = controller;
}
