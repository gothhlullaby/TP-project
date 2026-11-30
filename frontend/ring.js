import { createTaskController } from "./modules/task-controller.js";
import { createAlarmSound } from "./modules/alarm-sound.js";
import { renderRingScreen } from "./modules/ring-screen.js";
import { alarmsApi } from "./modules/api.js";

const params = new URLSearchParams(window.location.search);
const root = document.querySelector("#ring-root");

function readStoredToken() {
  const keys = [
    "smart_alarm_access_token",
    "smart_alarm_token",
    "access_token",
    "token",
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

const volume = params.has("volume") ? Number(params.get("volume")) : 70;

const returnUrl =
  params.get("return") === "stats"
    ? "index.html?screen=statistics"
    : "index.html";

const scheduledFor = params.get("scheduled_for");

const sound = createAlarmSound({
  volume: Number.isFinite(volume) ? Math.min(100, Math.max(0, volume)) : 70,
});

let started = false;
let ringing = false;
let solved = false;

const gateState = {
  phase: "gate",
  type: params.get("type") === "phrase" ? "phrase" : "math",
  level,
  alarmTime,
  starting: false,
};

function showUnavailable(title, message) {
  if (!root) return;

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
      canRetry: false,
    },
  });
}

if (!root) {
  throw new Error("Не найден корневой элемент экрана будильника");
}

if (!validAlarmId) {
  showUnavailable(
    "Будильник не указан",
    "Откройте экран срабатывания из списка будильников.",
  );
} else if (!token) {
  showUnavailable(
    "Нужна авторизация",
    "Войдите в приложение и откройте экран будильника снова.",
  );
} else {
  root.innerHTML = renderRingScreen(gateState);
}

const controller =
  validAlarmId && token
    ? createTaskController({
        root,
        config: {
          alarmId: validAlarmId,
          type: gateState.type,
          token,
          level,
          alarmTime,
          returnUrl,
          closeOnComplete: false,
        },
        renderScreen: renderRingScreen,

        onChallenge() {
          ringing = true;
          solved = false;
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
          ringing = true;
        },
      })
    : null;

async function startExperience() {
  if (!controller || started) {
    return;
  }

  started = true;
  gateState.starting = true;
  root.innerHTML = renderRingScreen(gateState);

  // Запускаем звук непосредственно после клика пользователя.
  try {
    const soundStarted = await sound.start();

    if (!soundStarted) {
      console.warn(
        "Браузер не разрешил звук. Визуальный сигнал остаётся активным.",
      );
    }
  } catch (error) {
    console.warn("Не удалось запустить сигнал будильника", error);
  }

  ringing = true;

  try {
    // Если событие уже зарегистрировано планировщиком,
    // повторный запрос с тем же временем должен вернуть его.
    const occurrenceTime = scheduledFor || new Date().toISOString();

    await alarmsApi.trigger(validAlarmId, occurrenceTime);

    await controller.init();
  } catch (error) {
    console.error("Ошибка запуска будильника:", error);

    root.innerHTML = renderRingScreen({
      phase: "error",
      type: gateState.type,
      level,
      alarmTime,
      allowExit: false,
      silent: false,
      fatalError: {
        title: "Не удалось запустить будильник",
        message: error.message || "Проверьте соединение с сервером.",
        canRetry: true,
      },
    });

    // При ошибке сервера не выключаем уже запущенный сигнал.
    ringing = true;
  }
}

root?.addEventListener("click", (event) => {
  const target =
    event.target instanceof Element
      ? event.target.closest("[data-action='start-ring']")
      : null;

  if (!target) {
    return;
  }

  event.preventDefault();
  startExperience();
});

window.addEventListener("beforeunload", (event) => {
  if (!ringing || solved) {
    return;
  }

  event.preventDefault();
  event.returnValue = "";
});

window.addEventListener("pagehide", () => {
  sound.stop();
});

if (controller) {
  window.smartAlarmRing = controller;
}
