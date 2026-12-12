import {
  register,
  login,
  requestPasswordReset,
  resetPassword,
  checkSession,
  logout,
} from "./modules/auth.js";

import { alarmsApi, statisticsApi, scheduleApi } from "./modules/api.js";

import {
  createDefaultAlarm,
  readAlarmForm,
  renderAlarmForm,
} from "./modules/alarm-form.js";

/* APP STATE */

const app = document.getElementById("app");

const state = {
  screen: "login",
  user: null,
  alarms: [],
  authMode: "login",
  authLoading: false,
  alarmsLoading: false,
  alarmsError: "",
  statistics: null,
  statisticsHistory: [],
  statisticsHistoryTotal: 0,
  statisticsLoading: false,
  statisticsError: "",
  statisticsLoaded: false,
  schedule: null,
  scheduleDays: 7,
  scheduleLoading: false,
  scheduleError: "",
  scheduleLoaded: false,
  authMessage: "",
  authMessageType: "error",
  authEmail: "",
  authResetToken: "",
  onboardingStep: 0,
  notificationPermission:
    "Notification" in window ? Notification.permission : "unsupported",
  profileEditing: false,
  profileError: "",
  editingId: null,
  draft: null,
  formError: "",
  fieldErrors: {},
  saving: false,
  busyId: null,
  deleteTarget: null,
  actionMessage: "",
};

const DAYS = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];

const ONBOARDING_KEY = "smart_alarm_onboarding";

/* ALARM SCHEDULER STATE */

let alarmSchedulerTimer = null;
let schedulerBusy = false;
let recoveryBusy = false;

const triggeredOccurrences = new Set();

/* HELPERS */

// Защищаем HTML от вставки пользовательских данных как разметки.
function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => {
    const entities = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;",
    };

    return entities[char];
  });
}

function getOnboardingKey() {
  return `${ONBOARDING_KEY}_${state.user?.id ?? "guest"}`;
}

function getProfileNameKey() {
  return `smart_alarm_profile_name_${state.user?.id ?? "guest"}`;
}

function getProfileName() {
  return localStorage.getItem(getProfileNameKey()) || "";
}

function isOnboardingCompleted() {
  if (!state.user) return false;

  return localStorage.getItem(getOnboardingKey()) === "true";
}

function completeOnboarding() {
  localStorage.setItem(getOnboardingKey(), "true");
}

function showMessage(message, type = "error") {
  state.authMessage = message;
  state.authMessageType = type;
}

function getAuthErrorMessage(error) {
  if (error.status === 401) {
    return "Неверный email или пароль.";
  }

  if (error.status === 409) {
    return "Пользователь с таким email уже существует.";
  }

  if (error.status === 422) {
    return "Проверьте правильность заполнения полей.";
  }

  return error.message || "Не удалось выполнить запрос.";
}

function formatDays(days) {
  if (!Array.isArray(days) || days.length === 0) {
    return "Однократно";
  }

  return days
    .filter((day) => Number.isInteger(day) && day >= 0 && day <= 6)
    .sort((a, b) => a - b)
    .map((day) => DAYS[day])
    .join(", ");
}

function getDayChips(days) {
  const activeDays = Array.isArray(days) ? days : [];

  return DAYS.map(
    (day, index) => `
        <span class="day-chip ${activeDays.includes(index) ? "active" : ""}">
            ${day}
        </span>
    `,
  ).join("");
}

/* AUTH SCREEN */

function renderAuth() {
  const mode = state.authMode;
  const isRegister = mode === "register";
  const isForgot = mode === "forgot";
  const isReset = mode === "reset";

  const header = isRegister
    ? {
        eyebrow: "Новый пользователь",
        title: "Создать аккаунт",
        description: "Зарегистрируйтесь, чтобы пользоваться Smart Alarm.",
      }
    : isForgot
      ? {
          eyebrow: "Восстановление доступа",
          title: "Забыли пароль?",
          description:
            "Укажите email — мы отправим ссылку для смены пароля.",
        }
      : isReset
        ? {
            eyebrow: "Новый пароль",
            title: "Сброс пароля",
            description:
              "Вставьте код из письма и придумайте новый пароль.",
          }
        : {
            eyebrow: "С возвращением",
            title: "Добро пожаловать",
            description:
              "Войдите в свой аккаунт, чтобы увидеть будильники.",
          };

  const submitLabel = state.authLoading
    ? "Подождите..."
    : isRegister
      ? "Зарегистрироваться"
      : isForgot
        ? "Получить код"
        : isReset
          ? "Сохранить новый пароль"
          : "Войти";

  app.innerHTML = `
        <main class="auth-layout">

            <section class="auth-visual">
                <div class="auth-visual-content">
                    <span class="eyebrow">Ваше время под контролем</span>

                    <h1>Smart<br>Alarm</h1>

                    <p>
                        Начинайте утро осознанно.
                        Создайте свой ритм и не пропускайте важное.
                    </p>
                </div>

                <img
                    src="assets/clock.png"
                    alt="Иллюстрация часов"
                    class="auth-illustration"
                >

                <div class="auth-visual-footer">
                    Умный подход к каждому новому дню
                </div>
            </section>

            <section class="auth-panel">

                <div class="auth-panel-header">
                    <span class="eyebrow">${header.eyebrow}</span>

                    <h2>${header.title}</h2>

                    <p>${header.description}</p>
                </div>

                ${
                  state.authMessage
                    ? `
                            <div class="form-message ${state.authMessageType || "error"}"
                                 role="alert">
                                ${escapeHTML(state.authMessage)}
                            </div>
                        `
                    : ""
                }

                <form class="form" id="auth-form">

                    ${
                      isReset
                        ? `
                                <div class="form-group">
                                    <label class="form-label" for="reset-token">
                                        Код восстановления
                                    </label>

                                    <input
                                        class="form-input"
                                        id="reset-token"
                                        name="token"
                                        type="text"
                                        value="${escapeHTML(state.authResetToken)}"
                                        placeholder="Вставьте код из письма"
                                        autocomplete="one-time-code"
                                        autocapitalize="none"
                                        spellcheck="false"
                                        minlength="16"
                                        maxlength="255"
                                        required
                                    >

                                    <span class="form-hint">
                                        Код из письма. Ссылка действует 30 минут.
                                    </span>
                                </div>
                            `
                        : `
                                <div class="form-group">
                                    <label class="form-label" for="email">
                                        Электронная почта
                                    </label>

                                    <input
                                        class="form-input"
                                        id="email"
                                        name="email"
                                        type="email"
                                        value="${escapeHTML(state.authEmail)}"
                                        placeholder="example@mail.com"
                                        autocomplete="email"
                                        maxlength="254"
                                        required
                                    >
                                </div>
                            `
                    }

                    ${
                      isForgot
                        ? `
                                <p class="form-hint">
                                    Если аккаунт с таким email существует,
                                    на указанную почту придёт письмо со ссылкой
                                    для установки нового пароля.
                                </p>
                            `
                        : ""
                    }

                    ${
                      isReset || !isForgot
                        ? `
                                <div class="form-group">
                                    <label class="form-label" for="password">
                                        ${isReset ? "Новый пароль" : "Пароль"}
                                    </label>

                                    <input
                                        class="form-input"
                                        id="password"
                                        name="password"
                                        type="password"
                                        placeholder="${
                                          isReset
                                            ? "Придумайте новый пароль"
                                            : "Введите пароль"
                                        }"
                                        autocomplete="${
                                          isRegister || isReset
                                            ? "new-password"
                                            : "current-password"
                                        }"
                                        minlength="${
                                          isRegister || isReset ? "8" : "1"
                                        }"
                                        maxlength="128"
                                        required
                                    >

                                    ${
                                      isRegister || isReset
                                        ? `
                                                <span class="form-hint">
                                                    Минимум 8 символов.
                                                </span>
                                            `
                                        : ""
                                    }
                                </div>
                            `
                        : ""
                    }

                    ${
                      isRegister || isReset
                        ? `
                                <div class="form-group">
                                    <label class="form-label" for="password-confirm">
                                        Повторите пароль
                                    </label>

                                    <input
                                        class="form-input"
                                        id="password-confirm"
                                        name="passwordConfirm"
                                        type="password"
                                        placeholder="Повторите пароль"
                                        autocomplete="new-password"
                                        minlength="8"
                                        maxlength="128"
                                        required
                                    >
                                </div>
                            `
                        : ""
                    }

                    <button
                        class="button button-full"
                        type="submit"
                        ${state.authLoading ? "disabled" : ""}
                    >
                        ${submitLabel}
                    </button>

                </form>

                <div class="auth-footer">
                    ${
                      isRegister
                        ? `
                                <div>
                                    Уже есть аккаунт?
                                    <button
                                        class="text-button"
                                        type="button"
                                        data-action="show-login"
                                    >
                                        Войти
                                    </button>
                                </div>
                            `
                        : isForgot
                          ? `
                                <div>
                                    Вспомнили пароль?
                                    <button
                                        class="text-button"
                                        type="button"
                                        data-action="show-login"
                                    >
                                        Войти
                                    </button>
                                </div>

                                <div class="auth-footer-secondary">
                                    <button
                                        class="text-button"
                                        type="button"
                                        data-action="show-reset"
                                    >
                                        У меня уже есть код
                                    </button>
                                </div>
                            `
                          : isReset
                            ? `
                                <div>
                                    <button
                                        class="text-button"
                                        type="button"
                                        data-action="show-login"
                                    >
                                        Вернуться ко входу
                                    </button>
                                </div>
                            `
                            : `
                                <div>
                                    Ещё нет аккаунта?
                                    <button
                                        class="text-button"
                                        type="button"
                                        data-action="show-register"
                                    >
                                        Зарегистрироваться
                                    </button>
                                </div>

                                <div class="auth-footer-secondary">
                                    <button
                                        class="text-button"
                                        type="button"
                                        data-action="show-forgot"
                                    >
                                        Забыли пароль?
                                    </button>
                                </div>
                            `
                    }
                </div>

            </section>
        </main>
    `;
}

/* AUTH FORM SUBMISSION */

async function handleAuthSubmit(form) {
  if (state.authLoading) return;

  const mode = state.authMode;
  const formData = new FormData(form);

  const email = String(formData.get("email") || "").trim();
  const password = String(formData.get("password") || "");

  if (email) {
    state.authEmail = email;
  }

  state.authMessage = "";

  if (mode === "forgot") {
    if (!email) {
      showMessage("Укажите email, указанный при регистрации.");
      renderAuth();
      return;
    }

    state.authLoading = true;
    renderAuth();

    try {
      const data = await requestPasswordReset(email);

      state.authLoading = false;

      showMessage(
        data?.message ||
          "Если аккаунт существует, письмо со ссылкой для восстановления отправлено.",
        "success",
      );
    } catch (error) {
      state.authLoading = false;
      showMessage(getAuthErrorMessage(error));
    }

    renderAuth();
    return;
  }

  if (mode === "reset") {
    const token = String(formData.get("token") || "").trim();
    const passwordConfirm = String(formData.get("passwordConfirm") || "");

    state.authResetToken = token;

    if (!token) {
      showMessage("Введите код восстановления.");
      renderAuth();
      return;
    }

    if (password.length < 8) {
      showMessage("Пароль должен содержать минимум 8 символов.");
      renderAuth();
      return;
    }

    if (password !== passwordConfirm) {
      showMessage("Пароли не совпадают.");
      renderAuth();
      return;
    }

    state.authLoading = true;
    renderAuth();

    try {
      await resetPassword(token, password);

      state.authLoading = false;
      state.authMode = "login";
      state.authResetToken = "";
      state.authMessageType = "success";
      state.authMessage =
        "Пароль изменён. Войдите в аккаунт с новым паролем.";
    } catch (error) {
      state.authLoading = false;
      showMessage(getAuthErrorMessage(error));
    }

    renderAuth();
    return;
  }

  if (!email || !password) {
    showMessage("Заполните все обязательные поля.");
    renderAuth();
    return;
  }

  if (mode === "register") {
    const passwordConfirm = String(formData.get("passwordConfirm") || "");

    if (password.length < 8) {
      showMessage("Пароль должен содержать минимум 8 символов.");
      renderAuth();
      return;
    }

    if (password !== passwordConfirm) {
      showMessage("Пароли не совпадают.");
      renderAuth();
      return;
    }
  }

  state.authLoading = true;
  renderAuth();

  try {
    if (mode === "register") {
      await register(email, password);

      // Backend после регистрации не выдаёт JWT,
      // поэтому выполняем отдельный вход.
      state.user = await login(email, password);
    } else {
      state.user = await login(email, password);
    }

    state.authLoading = false;
    state.authMessage = "";

    await enterApplication();
  } catch (error) {
    console.log("Ошибка авторизации:", {
      status: error.status,
      message: error.message,
      detail: error.detail,
    });

    state.authLoading = false;

    showMessage(getAuthErrorMessage(error));
    renderAuth();
  }
}

/* ONBOARDING */

const onboardingSlides = [
  {
    eyebrow: "Шаг 1",
    title: "Просыпайтесь вовремя",
    description:
      "Smart Alarm помогает организовать утро и управлять своими будильниками в одном месте.",
    image: "assets/clock.png",
  },
  {
    eyebrow: "Шаг 2",
    title: "Настраивайте свой ритм",
    description:
      "Выбирайте время, дни повторения и параметры будильника под свой распорядок.",
    image: "assets/clock.png",
  },
  {
    eyebrow: "Шаг 3",
    title: "Начинайте день осознанно",
    description:
      "Следите за своими будильниками и постепенно формируйте удобный режим.",
    image: null,
  },
];

function renderOnboarding() {
  const slide = onboardingSlides[state.onboardingStep];

  app.innerHTML = `
        <main class="onboarding-layout">
            <section class="onboarding-card">

                <span class="eyebrow">
                    ${slide.eyebrow}
                </span>

                ${
                  slide.image
                    ? `
                            <img
                                src="${slide.image}"
                                alt=""
                                class="onboarding-illustration"
                            >
                        `
                    : ""
                }

                <h1>${slide.title}</h1>

                <p>${slide.description}</p>

                <div class="onboarding-progress">
                    ${onboardingSlides
                      .map(
                        (_, index) => `
                        <span class="progress-dot ${
                          index === state.onboardingStep ? "active" : ""
                        }"></span>
                    `,
                      )
                      .join("")}
                </div>

                <div class="onboarding-actions">

                    ${
                      state.onboardingStep > 0
                        ? `
                                <button
                                    class="button button-secondary"
                                    type="button"
                                    data-action="onboarding-back"
                                >
                                    Назад
                                </button>
                            `
                        : ""
                    }

                    <button
                        class="button"
                        type="button"
                        data-action="onboarding-next"
                    >
                        ${
                          state.onboardingStep === onboardingSlides.length - 1
                            ? "Продолжить"
                            : "Далее"
                        }
                    </button>

                    <button
                        class="text-button"
                        type="button"
                        data-action="onboarding-skip"
                    >
                        Пропустить
                    </button>

                </div>
            </section>
        </main>
    `;
}

/* PERMISSIONS */

function getNotificationDescription() {
  switch (state.notificationPermission) {
    case "granted":
      return "Уведомления разрешены.";

    case "denied":
      return "Вы запретили уведомления. Изменить разрешение можно в настройках браузера.";

    case "unsupported":
      return "Ваш браузер не поддерживает уведомления.";

    default:
      return "Вы ещё не дали разрешение на уведомления. Это можно сделать сейчас или позже.";
  }
}

function renderPermissions() {
  const permissionGranted = state.notificationPermission === "granted";

  app.innerHTML = `
        <main class="onboarding-layout">
            <section class="onboarding-card">

                <span class="eyebrow">Последний шаг</span>

                <img
                    src="assets/clock.png"
                    alt=""
                    class="onboarding-illustration"
                >

                <h1>Разрешите уведомления</h1>

                <p>
                    Браузерные уведомления помогут показывать сообщения
                    от приложения, если вы разрешите их получение.
                </p>

                <div class="form-message ${permissionGranted ? "success" : ""}">
                    ${escapeHTML(getNotificationDescription())}
                </div>

                <p class="form-hint">
                    Важно: разрешение на уведомления не гарантирует
                    срабатывание будильника при закрытом браузере.
                </p>

                <div class="onboarding-actions">

                    ${
                      !permissionGranted &&
                      state.notificationPermission !== "unsupported" &&
                      state.notificationPermission !== "denied"
                        ? `
                                <button
                                    class="button"
                                    type="button"
                                    data-action="request-notifications"
                                >
                                    Разрешить уведомления
                                </button>
                            `
                        : ""
                    }

                    <button
                        class="button ${
                          permissionGranted ? "" : "button-secondary"
                        }"
                        type="button"
                        data-action="finish-onboarding"
                    >
                        Перейти к будильникам
                    </button>

                </div>
            </section>
        </main>
    `;
}

async function requestNotifications() {
  if (!("Notification" in window)) {
    state.notificationPermission = "unsupported";
    renderPermissions();
    return;
  }

  try {
    state.notificationPermission = await Notification.requestPermission();
  } catch {
    state.notificationPermission = "denied";
  }

  renderPermissions();
}

/* MAIN APP NAVIGATION */

function renderNavigation() {
  const links = [
    {
      page: "alarms",
      icon: "◷",
      label: "Будильники",
    },
    {
      page: "schedule",
      icon: `
            <svg
                width="22"
                height="22"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="1.7"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
            >
                <rect x="3" y="5" width="18" height="16" rx="2"></rect>
                <path d="M16 3v4"></path>
                <path d="M8 3v4"></path>
                <path d="M3 11h18"></path>
                <path d="M8 15h2"></path>
                <path d="M14 15h2"></path>
                <path d="M8 18h2"></path>
            </svg>
            `,
      label: "График",
    },
    {
      page: "statistics",
      icon: `
            <svg
                width="22"
                height="22"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="1.7"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
            >
                <path d="M4 20V10"></path>
                <path d="M10 20V4"></path>
                <path d="M16 20v-7"></path>
                <path d="M22 20H2"></path>
            </svg>
            `,
      label: "Статистика",
    },
    {
      page: "profile",
      icon: `
            <svg
                width="22"
                height="22"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="1.7"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
            >
                <circle cx="12" cy="8" r="4"></circle>
                <path d="M5 21v-2a7 7 0 0 1 14 0v2"></path>
        </svg>
        `,
      label: "Профиль",
    },
  ];

  return `
        <nav class="sidebar-nav">
            <span class="nav-label">Меню</span>

            ${links
              .map(
                (link) => `
                <button
                    class="nav-link ${
                      state.screen === link.page ||
                      (link.page === "alarms" && state.screen === "editor")
                        ? "active"
                        : ""
                    }"
                    type="button"
                    data-page="${link.page}"
                >
                    <span class="nav-icon">${link.icon}</span>
                    <span>${link.label}</span>
                </button>
            `,
              )
              .join("")}
        </nav>
    `;
}

function renderMobileNavigation() {
  return `
        <nav class="mobile-nav">
            <button
                class="nav-link ${
                  state.screen === "alarms" || state.screen === "editor"
                    ? "active"
                    : ""
                }"
                type="button"
                data-page="alarms"
            >
                <span class="nav-icon">◷</span>
                <span>Будильники</span>
            </button>

            <button
                class="nav-link ${
                  state.screen === "schedule" ? "active" : ""
                }"
                type="button"
                data-page="schedule"
            >
                <span class="nav-icon">
                    <svg
                        width="22"
                        height="22"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        stroke-width="1.7"
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        aria-hidden="true"
                    >
                        <rect x="3" y="5" width="18" height="16" rx="2"></rect>
                        <path d="M16 3v4"></path>
                        <path d="M8 3v4"></path>
                        <path d="M3 11h18"></path>
                        <path d="M8 15h2"></path>
                        <path d="M14 15h2"></path>
                    </svg>
                </span>
                <span>График</span>
            </button>

            <button
                class="nav-link ${
                  state.screen === "statistics" ? "active" : ""
                }"
                type="button"
                data-page="statistics"
            >
                <span class="nav-icon">▥</span>
                <span>Статистика</span>
            </button>

            <button
                class="nav-link ${state.screen === "profile" ? "active" : ""}"
                type="button"
                data-page="profile"
            >
                <span class="nav-icon">
                    <svg
                        width="22"
                        height="22"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        stroke-width="1.7"
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        aria-hidden="true"
                    >
                        <circle cx="12" cy="8" r="4"></circle>
                        <path d="M5 21v-2a7 7 0 0 1 14 0v2"></path>
                    </svg>
                </span>
                <span>Профиль</span>
            </button>
        </nav>
    `;
}

function renderAppShell(content) {
  app.innerHTML = `
        <div class="app-shell">

            <aside class="sidebar">

                <div class="brand">
                    <img src="assets/clock.png" alt="Smart Alarm">

                    <div>
                        <div class="brand-name">Smart Alarm</div>
                        <div class="brand-caption">Ваше время</div>
                    </div>
                </div>

                ${renderNavigation()}

                <div class="sidebar-bottom">
                    <div class="sidebar-user">
                        <div class="sidebar-user-email">
                            ${escapeHTML(state.user?.email)}
                        </div>

                        <button
                            class="text-button sidebar-user-action"
                            type="button"
                            data-action="logout"
                        >
                            Выйти из аккаунта
                        </button>
                    </div>
                </div>

            </aside>

            <div class="mobile-header">
                <div class="brand">
                    <img src="assets/clock.png" alt="">

                    <div>
                        <div class="brand-name">Smart Alarm</div>
                    </div>
                </div>

                <button
                    class="text-button"
                    type="button"
                    data-action="logout"
                >
                    Выйти
                </button>
            </div>

            <main class="main-area">
                <div class="page-content">
                    ${content}
                </div>
            </main>

            ${renderMobileNavigation()}

        </div>
    `;
}

/* ALARM CARDS */

function renderAlarmCard(alarm) {
  const enabled = Boolean(alarm.enabled);
  const busy = state.busyId === alarm.id;

  return `
        <article class="alarm-card ${enabled ? "" : "is-disabled"}">

            <div class="alarm-card-top">
                <div class="alarm-time">
                    ${escapeHTML(alarm.time)}
                </div>

                <span class="alarm-status ${enabled ? "" : "disabled"}">
                    ${enabled ? "Включён" : "Выключен"}
                </span>
            </div>

            <div class="alarm-days">
                ${getDayChips(alarm.days)}
            </div>

            <div class="alarm-details">

                <div class="alarm-detail">
                    <span class="alarm-detail-label">Задание</span>
                    <span class="alarm-detail-value">
                        ${escapeHTML(alarm.task)}
                    </span>
                </div>

                <div class="alarm-detail">
                    <span class="alarm-detail-label">Сложность</span>
                    <span class="alarm-detail-value">
                        ${escapeHTML(alarm.level)}
                    </span>
                </div>

                <div class="alarm-detail">
                    <span class="alarm-detail-label">Мелодия</span>
                    <span class="alarm-detail-value">
                        ${escapeHTML(alarm.melody)}
                    </span>
                </div>

                <div class="alarm-detail">
                    <span class="alarm-detail-label">Громкость</span>
                    <span class="alarm-detail-value">
                        ${escapeHTML(alarm.volume)}%
                    </span>
                </div>

            </div>

            <div class="alarm-card-actions">
                <button
                    class="switch ${enabled ? "is-on" : ""}"
                    type="button"
                    data-action="toggle-alarm"
                    data-id="${alarm.id}"
                    aria-label="${enabled ? "Выключить" : "Включить"} будильник"
                    aria-pressed="${enabled}"
                    ${busy ? "disabled" : ""}
                >
                    <span class="switch-track" aria-hidden="true">
                        <span class="switch-thumb"></span>
                    </span>
                    <span class="switch-label">
                        ${
                          busy
                            ? "Сохраняем…"
                            : enabled
                              ? "Выключить"
                              : "Включить"
                        }
                    </span>
                </button>

                <div class="alarm-card-buttons">
                    ${
                      enabled
                        ? `
                            <a
                                class="button button-accent button-small"
                                href="ring.html?alarm_id=${alarm.id}&time=${encodeURIComponent(alarm.time)}&level=${encodeURIComponent(alarm.level)}&volume=${encodeURIComponent(alarm.volume)}&return=alarms"
                                aria-label="Открыть экран звона будильника на ${escapeHTML(alarm.time)}"
                            >
                                Разбудить
                            </a>
                        `
                        : ""
                    }

                    <a
                        class="button button-secondary button-small"
                        href="task.html?alarm_id=${alarm.id}"
                        aria-label="Открыть задания будильника на ${escapeHTML(alarm.time)}"
                    >
                        Задания
                    </a>

                    <button
                        class="button button-secondary button-small"
                        type="button"
                        data-action="edit-alarm"
                        data-id="${alarm.id}"
                        ${busy ? "disabled" : ""}
                    >
                        Изменить
                    </button>

                    <button
                        class="button button-danger button-small"
                        type="button"
                        data-action="delete-alarm"
                        data-id="${alarm.id}"
                        ${busy ? "disabled" : ""}
                    >
                        Удалить
                    </button>
                </div>
            </div>
        </article>
    `;
}

/* ALARMS PAGE */

function renderAlarmsPage() {
  let alarmContent = "";

  if (state.alarmsLoading) {
    alarmContent = `
            <section class="state-panel">
                <div class="loader"></div>
                <p>Загружаем ваши будильники...</p>
            </section>
        `;
  } else if (state.alarmsError) {
    alarmContent = `
            <section class="state-panel state-error">
                <h2>Не удалось загрузить будильники</h2>
                <p>${escapeHTML(state.alarmsError)}</p>

                <button
                    class="button button-primary"
                    type="button"
                    data-action="reload-alarms"
                >
                    Повторить
                </button>
            </section>
        `;
  } else if (state.alarms.length === 0) {
    alarmContent = `
            <section class="state-panel">
                <img
                    src="assets/clock.png"
                    alt=""
                    class="state-illustration"
                >

                <h2>Пока нет будильников</h2>

                <p>
                    Создайте первый будильник — задание поможет проснуться.
                </p>

                <button
                    class="button button-primary"
                    type="button"
                    data-action="create-alarm"
                >
                    Создать будильник
                </button>
            </section>
        `;
  } else {
    alarmContent = `
            <div class="alarm-grid">
                ${state.alarms.map(renderAlarmCard).join("")}
            </div>
        `;
  }

  return `
        <section>

            <div class="welcome-panel">
                <div class="welcome-content">
                    <span class="eyebrow">Ваш личный ритм</span>

                    <h1>
                        Добро пожаловать!
                    </h1>

                    <p>
                        Все ваши будильники собраны в одном месте.
                    </p>
                </div>

                <img
                    src="assets/clock.png"
                    alt=""
                    class="welcome-decoration"
                >
            </div>

            <div class="alarm-section">

                <div class="alarm-section-header">
                    <div>
                        <h2 class="section-title">
                            Мои будильники
                        </h2>

                        <p class="alarm-count">
                            ${
                              state.alarmsLoading
                                ? "Получаем данные..."
                                : `Всего: ${state.alarms.length}`
                            }
                        </p>
                    </div>

                    <button
                        class="button button-primary"
                        type="button"
                        data-action="create-alarm"
                        ${state.alarmsLoading ? "disabled" : ""}
                    >
                        + Создать
                    </button>
                </div>

                ${
                  state.actionMessage
                    ? `
                        <div class="form-message error list-message" role="alert">
                            ${escapeHTML(state.actionMessage)}
                        </div>
                    `
                    : ""
                }

                ${alarmContent}

            </div>

        </section>
    `;
}

/* STATISTICS PAGE */

const TASK_TYPE_LABELS = {
  math: "Математика",
  phrase: "Ввод фразы",
};

const statisticsNumberFormat = new Intl.NumberFormat("ru-RU", {
  maximumFractionDigits: 1,
});

function formatStatisticsPercent(value) {
  const number = Number(value);

  if (!Number.isFinite(number)) {
    return "0%";
  }

  return `${statisticsNumberFormat.format(number)}%`;
}

function formatStatisticsTime(value) {
  if (value === null || value === undefined) {
    return "—";
  }

  const number = Number(value);

  if (!Number.isFinite(number)) {
    return "—";
  }

  return `${statisticsNumberFormat.format(number)} с`;
}

function formatStatisticsDate(value) {
  if (!value) {
    return "—";
  }

  // Backend хранит время в UTC и отдаёт его без суффикса Z.
  const normalized = /(?:z|[+-]\d{2}:?\d{2})$/i.test(value)
    ? value
    : `${value}Z`;

  const date = new Date(normalized);

  if (Number.isNaN(date.getTime())) {
    return "—";
  }

  return date.toLocaleString("ru-RU", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function renderHistoryRow(result) {
  const isCorrect = Boolean(result.is_correct);
  const task = TASK_TYPE_LABELS[result.task_type] || "Задание";
  const level = result.level ? `сложность: ${result.level}` : "";

  return `
        <article class="history-row">
            <span
                class="history-status ${isCorrect ? "is-correct" : "is-incorrect"}"
                aria-label="${isCorrect ? "Верный ответ" : "Ошибочный ответ"}"
            >
                ${isCorrect ? "✓" : "!"}
            </span>

            <div class="history-main">
                <strong>${escapeHTML(task)}</strong>
                <span>
                    ${escapeHTML(level)}
                    ${level ? " · " : ""}
                    ${escapeHTML(formatStatisticsDate(result.created_at))}
                </span>
            </div>

            <span class="history-time">
                ${escapeHTML(formatStatisticsTime(result.response_time_seconds))}
            </span>
        </article>
    `;
}

function renderStatisticsPage() {
  const summary = state.statistics || {};
  const total = Number(summary.total_tasks) || 0;
  const correct = Number(summary.correct_tasks) || 0;
  const incorrect = Number(summary.incorrect_tasks) || 0;
  const accuracy = Math.min(
    100,
    Math.max(0, Number(summary.accuracy_percent) || 0),
  );
  const averageTime = summary.average_response_time_seconds;

  let content;

  if (state.statisticsLoading && !state.statisticsLoaded) {
    content = `
            <section class="state-panel">
                <div class="loader"></div>
                <p>Загружаем статистику...</p>
            </section>
        `;
  } else if (state.statisticsError && !state.statisticsLoaded) {
    content = `
            <section class="state-panel state-error">
                <h2>Не удалось загрузить статистику</h2>
                <p>${escapeHTML(state.statisticsError)}</p>

                <button
                    class="button button-primary"
                    type="button"
                    data-action="reload-statistics"
                >
                    Повторить
                </button>
            </section>
        `;
  } else if (state.statisticsLoaded && total === 0) {
    content = `
            <section class="state-panel">
                <div class="stats-empty-icon" aria-hidden="true">▥</div>
                <h2>Статистика пока пуста</h2>
                <p>
                    Выполните задание из будильника — результаты
                    появятся здесь автоматически.
                </p>

                <button
                    class="button button-primary"
                    type="button"
                    data-page="alarms"
                >
                    К будильникам
                </button>
            </section>
        `;
  } else {
    const history = state.statisticsHistory;

    content = `
            <div class="stats-grid">
                <article class="stat-card">
                    <span class="stat-card__label">Всего заданий</span>
                    <strong class="stat-card__value">${total}</strong>
                    <span class="stat-card__hint">за всё время</span>
                </article>

                <article class="stat-card stat-card--success">
                    <span class="stat-card__label">Выполнено</span>
                    <strong class="stat-card__value">${correct}</strong>
                    <span class="stat-card__hint">правильных ответов</span>
                </article>

                <article class="stat-card stat-card--error">
                    <span class="stat-card__label">Не выполнено</span>
                    <strong class="stat-card__value">${incorrect}</strong>
                    <span class="stat-card__hint">ошибочных ответов</span>
                </article>

                <article class="stat-card">
                    <span class="stat-card__label">Точность</span>
                    <strong class="stat-card__value">
                        ${formatStatisticsPercent(accuracy)}
                    </strong>
                    <span class="stat-card__hint">
                        среднее время: ${escapeHTML(formatStatisticsTime(averageTime))}
                    </span>
                </article>
            </div>

            <section class="stats-progress-card">
                <div class="stats-progress-head">
                    <div>
                        <span class="eyebrow">Прогресс</span>
                        <h2>Правильные ответы</h2>
                    </div>

                    <strong>${formatStatisticsPercent(accuracy)}</strong>
                </div>

                <div
                    class="stats-progress-track"
                    role="progressbar"
                    aria-valuemin="0"
                    aria-valuemax="100"
                    aria-valuenow="${accuracy}"
                    aria-label="Доля правильных ответов"
                >
                    <span style="width: ${accuracy}%"></span>
                </div>

                <p>
                    ${correct} из ${total} заданий решено верно.
                </p>
            </section>

            <section class="history-card">
                <div class="history-card__head">
                    <h2>Последние задания</h2>
                    <span>
                        ${history.length} из ${state.statisticsHistoryTotal}
                    </span>
                </div>

                ${
                  history.length > 0
                    ? `
                        <div class="history-list">
                            ${history.map(renderHistoryRow).join("")}
                        </div>
                    `
                    : `<p class="history-empty">История пока пуста.</p>`
                }
            </section>
        `;
  }

  return `
        <section>
            <div class="page-header">
                <div class="page-header-text">
                    <span class="eyebrow">Ваш прогресс</span>
                    <h1 class="page-title">Статистика</h1>

                    <p class="page-description">
                        Результаты выполнения заданий и прогресс
                        отключения будильников.
                    </p>
                </div>

                <button
                    class="button button-secondary"
                    type="button"
                    data-action="reload-statistics"
                    ${state.statisticsLoading ? "disabled" : ""}
                >
                    ${state.statisticsLoading ? "Обновляем…" : "Обновить"}
                </button>
            </div>

            ${
              state.statisticsError && state.statisticsLoaded
                ? `
                    <div class="form-message error list-message" role="alert">
                        ${escapeHTML(state.statisticsError)}
                    </div>
                `
                : ""
            }

            ${content}
        </section>
    `;
}

/* WAKE-UP SCHEDULE PAGE */

const scheduleDateFormatter = new Intl.DateTimeFormat("ru-RU", {
  day: "2-digit",
  month: "short",
});

function parseScheduleDate(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ""));

  if (!match) {
    return null;
  }

  return new Date(
    Number(match[1]),
    Number(match[2]) - 1,
    Number(match[3]),
  );
}

function formatScheduleDayLabel(value) {
  const date = parseScheduleDate(value);

  if (!date) {
    return "—";
  }

  const weekday = DAYS[(date.getDay() + 6) % 7];

  return `${weekday}, ${scheduleDateFormatter.format(date)}`;
}

function formatScheduleRelative(value) {
  const date = parseScheduleDate(value);

  if (!date) {
    return "—";
  }

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const target = new Date(date);
  target.setHours(0, 0, 0, 0);

  // Сравниваем календарные даты через UTC, чтобы переход на летнее
  // время не сдвигал разницу на день.
  const difference = Math.round(
    (Date.UTC(target.getFullYear(), target.getMonth(), target.getDate()) -
      Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())) /
      86_400_000,
  );

  if (difference === 0) {
    return "Сегодня";
  }

  if (difference === 1) {
    return "Завтра";
  }

  return formatScheduleDayLabel(value);
}

function formatWakeupCount(count) {
  const number = Number(count) || 0;
  const lastDigit = number % 10;
  const lastTwoDigits = number % 100;

  if (lastDigit === 1 && lastTwoDigits !== 11) {
    return `${number} пробуждение`;
  }

  if (
    [2, 3, 4].includes(lastDigit) &&
    ![12, 13, 14].includes(lastTwoDigits)
  ) {
    return `${number} пробуждения`;
  }

  return `${number} пробуждений`;
}

function renderScheduleChip(item) {
  return `
        <div class="schedule-chip">
            <span class="schedule-chip__time">${escapeHTML(item.time)}</span>
            <span class="schedule-chip__task">${escapeHTML(item.task)}</span>
            <span class="schedule-chip__level">${escapeHTML(item.level)}</span>
        </div>
    `;
}

function renderScheduleDay(day, items) {
  const date = parseScheduleDate(day.date);
  const weekday = date ? DAYS[(date.getDay() + 6) % 7] : "—";
  const dateLabel = date ? scheduleDateFormatter.format(date) : "—";

  return `
        <article class="schedule-day ${items.length > 0 ? "" : "is-empty"}">
            <div class="schedule-day__head">
                <strong class="schedule-day__weekday">${weekday}</strong>
                <span class="schedule-day__date">${dateLabel}</span>
            </div>

            <div class="schedule-day__items">
                ${
                  items.length > 0
                    ? items.map(renderScheduleChip).join("")
                    : `<span class="schedule-day__empty">Нет пробуждений</span>`
                }
            </div>

            <span class="schedule-day__count">
                ${formatWakeupCount(items.length)}
            </span>
        </article>
    `;
}

function renderSchedulePage() {
  const schedule = state.schedule;
  const summary = schedule?.summary || {};
  const items = Array.isArray(schedule?.items) ? schedule.items : [];
  const byDay = Array.isArray(summary.by_day) ? summary.by_day : [];
  const next = summary.next_wakeup || items[0] || null;
  const total = Number(summary.total ?? items.length) || 0;
  const activeAlarms = Number(summary.active_alarms) || 0;
  const daysWithWakeups = Number(summary.days_with_wakeups) || 0;
  const earliest = summary.earliest_time || "—";
  const latest = summary.latest_time || "—";
  const average = summary.average_time || "—";

  let content;

  if (state.scheduleLoading && !state.scheduleLoaded) {
    content = `
            <section class="state-panel">
                <div class="loader"></div>
                <p>Строим график пробуждений...</p>
            </section>
        `;
  } else if (state.scheduleError && !state.scheduleLoaded) {
    content = `
            <section class="state-panel state-error">
                <h2>Не удалось загрузить график</h2>
                <p>${escapeHTML(state.scheduleError)}</p>

                <button
                    class="button button-primary"
                    type="button"
                    data-action="reload-schedule"
                >
                    Повторить
                </button>
            </section>
        `;
  } else if (state.scheduleLoaded && items.length === 0) {
    content = `
            <section class="state-panel">
                <div class="stats-empty-icon" aria-hidden="true">◷</div>
                <h2>Пробуждений пока нет</h2>
                <p>
                    Создайте или включите будильник — он автоматически
                    появится в графике пробуждения.
                </p>

                <button
                    class="button button-primary"
                    type="button"
                    data-page="alarms"
                >
                    К будильникам
                </button>
            </section>
        `;
  } else {
    const itemsByDate = new Map();

    items.forEach((item) => {
      const list = itemsByDate.get(item.date) || [];
      list.push(item);
      itemsByDate.set(item.date, list);
    });

    const boardDays =
      byDay.length > 0
        ? byDay
        : Array.from(itemsByDate.keys()).map((dateValue) => {
            const date = parseScheduleDate(dateValue);

            return {
              date: dateValue,
              weekday: date ? (date.getDay() + 6) % 7 : 0,
              count: (itemsByDate.get(dateValue) || []).length,
            };
          });

    content = `
            <section class="schedule-hero">
                <div class="schedule-hero__main">
                    <span class="eyebrow">Ближайший подъём</span>

                    <strong class="schedule-hero__time">
                        ${next ? escapeHTML(next.time) : "—"}
                    </strong>

                    <p>
                        ${
                          next
                            ? `${formatScheduleRelative(next.date)} · ${escapeHTML(next.task)}`
                            : "Пока не запланирован"
                        }
                    </p>
                </div>

                <div class="schedule-hero__meta">
                    <div>
                        <span>Пробуждений</span>
                        <strong>${total}</strong>
                    </div>

                    <div>
                        <span>Активных будильников</span>
                        <strong>${activeAlarms}</strong>
                    </div>
                </div>
            </section>

            <div class="stats-grid schedule-summary">
                <article class="stat-card">
                    <span class="stat-card__label">Дней с пробуждениями</span>
                    <strong class="stat-card__value">${daysWithWakeups}</strong>
                    <span class="stat-card__hint">
                        из ${state.scheduleDays}
                    </span>
                </article>

                <article class="stat-card">
                    <span class="stat-card__label">Самый ранний</span>
                    <strong class="stat-card__value">${escapeHTML(earliest)}</strong>
                    <span class="stat-card__hint">подъём</span>
                </article>

                <article class="stat-card">
                    <span class="stat-card__label">Самый поздний</span>
                    <strong class="stat-card__value">${escapeHTML(latest)}</strong>
                    <span class="stat-card__hint">подъём</span>
                </article>

                <article class="stat-card">
                    <span class="stat-card__label">Среднее время</span>
                    <strong class="stat-card__value">${escapeHTML(average)}</strong>
                    <span class="stat-card__hint">по графику</span>
                </article>
            </div>

            <section class="schedule-board-card">
                <div class="schedule-board-head">
                    <div>
                        <span class="eyebrow">Расписание</span>
                        <h2>
                            ${
                              state.scheduleDays === 7
                                ? "Ближайшая неделя"
                                : "Ближайшие две недели"
                            }
                        </h2>
                    </div>

                    <span class="schedule-board-range">
                        ${escapeHTML(formatScheduleDayLabel(schedule?.window_start))}
                        —
                        ${escapeHTML(formatScheduleDayLabel(schedule?.window_end))}
                    </span>
                </div>

                <div
                    class="schedule-board ${
                      state.scheduleDays > 7 ? "schedule-board--14" : ""
                    }"
                >
                    ${boardDays
                      .map((day) =>
                        renderScheduleDay(day, itemsByDate.get(day.date) || []),
                      )
                      .join("")}
                </div>
            </section>
        `;
  }

  return `
        <section>
            <div class="page-header">
                <div class="page-header-text">
                    <span class="eyebrow">Ваш ритм</span>
                    <h1 class="page-title">График пробуждения</h1>

                    <p class="page-description">
                        Расписание ближайших подъёмов по вашим будильникам
                        и их настройкам.
                    </p>
                </div>

                <div class="schedule-controls">
                    <div
                        class="segmented-control"
                        role="group"
                        aria-label="Период графика"
                    >
                        ${[7, 14]
                          .map(
                            (days) => `
                                <button
                                    class="segmented-button ${
                                      state.scheduleDays === days ? "active" : ""
                                    }"
                                    type="button"
                                    data-action="set-schedule-days"
                                    data-days="${days}"
                                    aria-pressed="${state.scheduleDays === days}"
                                >
                                    ${days} дней
                                </button>
                            `,
                          )
                          .join("")}
                    </div>

                    <button
                        class="button button-secondary"
                        type="button"
                        data-action="reload-schedule"
                        ${state.scheduleLoading ? "disabled" : ""}
                    >
                        ${state.scheduleLoading ? "Обновляем…" : "Обновить"}
                    </button>
                </div>
            </div>

            ${
              state.scheduleError && state.scheduleLoaded
                ? `
                    <div class="form-message error list-message" role="alert">
                        ${escapeHTML(state.scheduleError)}
                    </div>
                `
                : ""
            }

            ${content}
        </section>
    `;
}

/* PROFILE PAGE */

function getNotificationStatusLabel() {
  switch (state.notificationPermission) {
    case "granted":
      return "Разрешены";

    case "denied":
      return "Запрещены";

    case "unsupported":
      return "Не поддерживаются";

    default:
      return "Не запрошены";
  }
}

function renderProfilePage() {
  const email = state.user?.email || "";
  const name = getProfileName();
  const avatarLetter = (name || email).charAt(0).toUpperCase();

  if (state.profileEditing) {
    return `
            <section>
                <div class="page-header">
                    <div class="page-header-text">
                        <span class="eyebrow">Личный кабинет</span>
                        <h1 class="page-title">Редактирование профиля</h1>
                        <p class="page-description">
                            Измените отображаемое имя.
                        </p>
                    </div>
                </div>

                <div class="profile-card">
                    <form id="profile-form" class="form">
                        ${
                          state.profileError
                            ? `
                            <div class="form-error">${escapeHTML(state.profileError)}</div>
                        `
                            : ""
                        }

                        <div class="form-group">
                            <label class="form-label" for="profile-name">
                                Имя
                            </label>

                            <input
                                class="form-input"
                                id="profile-name"
                                name="name"
                                type="text"
                                value="${escapeHTML(name)}"
                                placeholder="Введите ваше имя"
                                maxlength="40"
                                required
                            >
                        </div>

                        <div class="form-group">
                            <label class="form-label" for="profile-email">
                                Электронная почта
                            </label>

                            <input
                                class="form-input"
                                id="profile-email"
                                type="email"
                                value="${escapeHTML(email)}"
                                readonly
                                disabled
                            >

                            <span class="form-hint">
                                Email привязан к учётной записи и не редактируется.
                            </span>
                        </div>

                        <div class="profile-actions">
                            <button
                                class="button button-primary"
                                type="submit"
                            >
                                Сохранить
                            </button>

                            <button
                                class="button button-secondary"
                                type="button"
                                data-action="cancel-profile-edit"
                            >
                                Отмена
                            </button>
                        </div>

                    </form>
                </div>
            </section>
        `;
  }

  return `
        <section>
            <div class="page-header">
                <div class="page-header-text">
                    <span class="eyebrow">Личный кабинет</span>
                    <h1 class="page-title">Профиль</h1>
                    <p class="page-description">
                        Информация о вашей учётной записи.
                    </p>
                </div>
            </div>

            <div class="profile-card">
                <div class="profile-head">
                    <div class="profile-avatar">
                        ${escapeHTML(avatarLetter)}
                    </div>

                    <div class="profile-user-info">
                        <h2>${escapeHTML(name || "Мой аккаунт")}</h2>
                        <p>${escapeHTML(email)}</p>
                    </div>
                </div>

                <div class="profile-info">
                    <div class="profile-row">
                        <span class="profile-label">
                            Имя
                        </span>
                        <strong>${escapeHTML(name || "Не указано")}</strong>
                    </div>

                    <div class="profile-row">
                        <span class="profile-label">
                            Электронная почта
                        </span>
                        <strong>${escapeHTML(email)}</strong>
                    </div>

                    <div class="profile-row">
                        <span class="profile-label">
                            Статус аккаунта
                        </span>
                        <span>
                            ${state.user?.is_active ? "Активен" : "Неактивен"}
                        </span>
                    </div>

                    <div class="profile-row">
                        <span class="profile-label">
                            Уведомления браузера
                        </span>
                        <span>
                            ${escapeHTML(getNotificationStatusLabel())}
                        </span>
                    </div>
                </div>

                <div class="profile-actions">
                    <button
                        class="button button-primary"
                        type="button"
                        data-action="edit-profile"
                    >
                        Редактировать профиль
                    </button>

                    <button
                        class="button button-secondary profile-logout"
                        type="button"
                        data-action="logout"
                    >
                        Выйти из аккаунта
                    </button>
                </div>
            </div>
        </section>
    `;
}

/* ALARM EDITOR */

function renderAlarmEditorPage() {
  const alarm =
    state.editingId === null
      ? null
      : state.alarms.find((item) => item.id === state.editingId) || null;

  return renderAlarmForm({
    alarm,
    draft: state.draft,
    error: state.formError,
    fieldErrors: state.fieldErrors,
    saving: state.saving,
  });
}

/* DELETE CONFIRMATION */

function renderDeleteDialog() {
  if (state.deleteTarget === null) {
    return "";
  }

  const alarm = state.alarms.find((item) => item.id === state.deleteTarget);

  if (!alarm) {
    return "";
  }

  return `
        <div class="modal-backdrop" data-modal-backdrop>
            <section
                class="modal-card"
                role="dialog"
                aria-modal="true"
                aria-labelledby="delete-dialog-title"
                data-dialog="delete"
            >
                <span class="eyebrow">Опасное действие</span>

                <h2 id="delete-dialog-title">Удалить будильник?</h2>

                <p>
                    Будильник на ${escapeHTML(alarm.time)} будет удалён
                    без возможности восстановления.
                </p>

                <div class="modal-actions">
                    <button
                        class="button button-danger"
                        type="button"
                        data-action="confirm-delete"
                        data-id="${alarm.id}"
                        ${state.busyId === alarm.id ? "disabled" : ""}
                    >
                        ${state.busyId === alarm.id ? "Удаляем…" : "Удалить"}
                    </button>

                    <button
                        class="button button-secondary"
                        type="button"
                        data-action="cancel-delete"
                        autofocus
                        ${state.busyId === alarm.id ? "disabled" : ""}
                    >
                        Отмена
                    </button>
                </div>
            </section>
        </div>
    `;
}

/* PAGE RENDERING */

function renderMainPage() {
  let content;

  if (state.screen === "profile") {
    content = renderProfilePage();
  } else if (state.screen === "statistics") {
    content = renderStatisticsPage();
  } else if (state.screen === "schedule") {
    content = renderSchedulePage();
  } else if (state.screen === "editor") {
    content = renderAlarmEditorPage();
  } else {
    content = renderAlarmsPage();
  }

  renderAppShell(`${content}${renderDeleteDialog()}`);
}

function render() {
  switch (state.screen) {
    case "login":
      renderAuth();
      break;

    case "onboarding":
      renderOnboarding();
      break;

    case "permissions":
      renderPermissions();
      break;

    case "alarms":
    case "profile":
    case "statistics":
    case "schedule":
    case "editor":
      renderMainPage();
      break;

    default:
      state.screen = "login";
      renderAuth();
  }
}

/* API: LOAD ALARMS */

async function loadAlarms() {
  if (!state.user) return;

  state.alarmsLoading = true;
  state.alarmsError = "";
  state.actionMessage = "";
  render();

  try {
    const data = await alarmsApi.getAll();

    if (!Array.isArray(data)) {
      throw new Error("Сервер вернул некорректный список будильников.");
    }

    state.alarms = data;
    state.alarmsError = "";
  } catch (error) {
    if (error.status === 401) {
      handleLogout();
      showMessage("Сессия завершена. Войдите в аккаунт ещё раз.");
      render();
      return;
    }

    state.alarmsError =
      error.message || "Ошибка при получении списка будильников.";
  } finally {
    state.alarmsLoading = false;
  }

  render();
}

/* API: LOAD STATISTICS */

async function loadStatistics({ silent = false } = {}) {
  if (!state.user || state.statisticsLoading) {
    return;
  }

  state.statisticsLoading = true;
  state.statisticsError = "";

  if (!silent) {
    render();
  }

  try {
    const [summary, history] = await Promise.all([
      statisticsApi.getSummary(),
      statisticsApi.getHistory(10, 0),
    ]);

    state.statistics = summary && typeof summary === "object" ? summary : null;

    state.statisticsHistory = Array.isArray(history?.results)
      ? history.results
      : [];

    state.statisticsHistoryTotal =
      Number(history?.total) || state.statisticsHistory.length;

    state.statisticsLoaded = true;
  } catch (error) {
    if (error.status === 401) {
      handleLogout();
      showMessage("Сессия завершена. Войдите в аккаунт ещё раз.");
      render();
      return;
    }

    state.statisticsError = error.message || "Не удалось загрузить статистику.";
  } finally {
    state.statisticsLoading = false;

    if (state.screen === "statistics") {
      render();
    }
  }
}

/* API: LOAD WAKE-UP SCHEDULE */

async function loadSchedule({ silent = false } = {}) {
  if (!state.user || state.scheduleLoading) {
    return;
  }

  state.scheduleLoading = true;
  state.scheduleError = "";

  if (!silent) {
    render();
  }

  try {
    // getTimezoneOffset возвращает UTC - локальное время,
    // поэтому для смещения от UTC знак меняется.
    const utcOffsetMinutes = -new Date().getTimezoneOffset();
    const data = await scheduleApi.get(
      state.scheduleDays,
      utcOffsetMinutes,
    );

    state.schedule = data && typeof data === "object" ? data : null;
    state.scheduleLoaded = true;
  } catch (error) {
    if (error.status === 401) {
      handleLogout();
      showMessage("Сессия завершена. Войдите в аккаунт ещё раз.");
      render();
      return;
    }

    state.scheduleError =
      error.message || "Не удалось загрузить график пробуждения.";
  } finally {
    state.scheduleLoading = false;

    if (state.screen === "schedule") {
      render();
    }
  }
}

/* ALARM SCHEDULER */

function getLocalDayIndex(date) {
  // В форме понедельник = 0, воскресенье = 6.
  return (date.getDay() + 6) % 7;
}

function getScheduledDate(alarm, now) {
  if (!alarm.time || !/^([01]\d|2[0-3]):[0-5]\d$/.test(alarm.time)) {
    return null;
  }

  const [hours, minutes] = alarm.time.split(":").map(Number);

  const scheduledDate = new Date(now);
  scheduledDate.setHours(hours, minutes, 0, 0);

  return scheduledDate;
}

function isAlarmScheduledForToday(alarm, date) {
  if (!alarm.enabled) {
    return false;
  }

  const days = Array.isArray(alarm.days) ? alarm.days : [];

  // Пустой список дней означает однократный будильник.
  // После правильного ответа Backend выключает его.
  if (days.length === 0) {
    return true;
  }

  return days.includes(getLocalDayIndex(date));
}

function navigateToRing(alarm, scheduledFor) {
  const params = new URLSearchParams({
    alarm_id: String(alarm.id),
    scheduled_for: scheduledFor,
    time: alarm.time || "",
    level: alarm.level || "средняя",
    volume: String(alarm.volume ?? 70),
    return: "alarms",
  });

  window.location.href = `ring.html?${params.toString()}`;
}

async function recoverActiveOccurrence() {
  if (!state.user || recoveryBusy) {
    return false;
  }

  recoveryBusy = true;

  try {
    const occurrence = await alarmsApi.getActiveOccurrence();

    if (!occurrence || !occurrence.alarm_id) {
      return false;
    }

    let alarm = state.alarms.find(
      (item) => Number(item.id) === Number(occurrence.alarm_id),
    );

    if (!alarm) {
      alarm = await alarmsApi.getById(occurrence.alarm_id);
    }

    if (!alarm) {
      return false;
    }

    const scheduledFor = String(occurrence.scheduled_for || "").replace(
      " ",
      "T",
    );

    if (!scheduledFor) {
      console.error("У активного срабатывания отсутствует scheduled_for");
      return false;
    }

    navigateToRing(alarm, scheduledFor);

    return true;
  } catch (error) {
    console.error("Не удалось восстановить срабатывание:", error);

    return false;
  } finally {
    recoveryBusy = false;
  }
}

async function checkScheduledAlarms() {
  if (!state.user || schedulerBusy) {
    return;
  }

  schedulerBusy = true;

  try {
    if (!Array.isArray(state.alarms)) {
      return;
    }

    const now = new Date();

    for (const alarm of state.alarms) {
      if (!isAlarmScheduledForToday(alarm, now)) {
        continue;
      }

      const scheduledDate = getScheduledDate(alarm, now);

      if (!scheduledDate) {
        continue;
      }

      const difference = now.getTime() - scheduledDate.getTime();

      // Проверяем минуту после установленного времени.
      // Это позволяет пережить небольшую задержку браузера.
      if (difference < 0 || difference >= 60_000) {
        continue;
      }

      const scheduledFor = scheduledDate.toISOString();
      const occurrenceKey = `${alarm.id}:${scheduledFor}`;

      if (triggeredOccurrences.has(occurrenceKey)) {
        continue;
      }

      // Если уже есть активное срабатывание, восстанавливаем его,
      // а не запускаем следующий будильник.
      const active = await alarmsApi.getActiveOccurrence();

      if (active?.alarm_id) {
        await recoverActiveOccurrence();
        return;
      }

      await alarmsApi.trigger(alarm.id, scheduledFor);

      triggeredOccurrences.add(occurrenceKey);

      navigateToRing(alarm, scheduledFor);

      return;
    }
  } catch (error) {
    console.error("Ошибка планировщика будильников:", error);

    if (error.status === 401) {
      stopAlarmScheduler();
      handleLogout();
      showMessage("Сессия завершена. Войдите в аккаунт ещё раз.");
    }
  } finally {
    schedulerBusy = false;
  }
}

function startAlarmScheduler() {
  if (!state.user || alarmSchedulerTimer !== null) {
    return;
  }

  // Первая проверка выполняется сразу.
  checkScheduledAlarms();

  // Следующие проверки выполняются каждую секунду.
  alarmSchedulerTimer = window.setInterval(() => {
    checkScheduledAlarms();
  }, 1000);
}

function stopAlarmScheduler() {
  if (alarmSchedulerTimer !== null) {
    window.clearInterval(alarmSchedulerTimer);
    alarmSchedulerTimer = null;
  }

  triggeredOccurrences.clear();
}

/* ALARM FORM AND ACTIONS */

function openAlarmEditor(alarm = null) {
  state.screen = "editor";
  state.editingId = alarm ? alarm.id : null;

  state.draft = alarm
    ? {
        ...alarm,
        days: Array.isArray(alarm.days) ? [...alarm.days] : [],
      }
    : createDefaultAlarm();

  state.formError = "";
  state.fieldErrors = {};
  state.saving = false;
  state.deleteTarget = null;
  state.actionMessage = "";

  render();
}

function closeAlarmEditor() {
  state.screen = "alarms";
  state.editingId = null;
  state.draft = null;
  state.formError = "";
  state.fieldErrors = {};
  state.saving = false;
  state.actionMessage = "";

  render();
}

function openDeleteDialog(id) {
  const form = document.getElementById("alarm-form");

  // Сохраняем уже введённые значения, чтобы они не пропали
  // при перерисовке формы под модальным окном.
  if (form && state.screen === "editor") {
    state.draft = readAlarmForm(form);
  }

  state.deleteTarget = id;
  render();
}

function closeDeleteDialog() {
  state.deleteTarget = null;
  render();
}

async function saveAlarm(form) {
  if (state.saving) {
    return;
  }

  const data = readAlarmForm(form);

  state.draft = data;
  state.fieldErrors = {};

  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(data.time)) {
    state.formError = "";
    state.fieldErrors = {
      time: "Укажите время в формате ЧЧ:ММ.",
    };

    render();
    return;
  }

  if (!Number.isInteger(data.volume) || data.volume < 0 || data.volume > 100) {
    state.formError = "";
    state.fieldErrors = {
      volume: "Громкость должна быть от 0 до 100%.",
    };

    render();
    return;
  }

  state.saving = true;
  state.formError = "";
  state.fieldErrors = {};

  render();

  try {
    if (state.editingId === null) {
      await alarmsApi.create(data);
    } else {
      await alarmsApi.update(state.editingId, data);
    }

    state.saving = false;
    state.screen = "alarms";
    state.editingId = null;
    state.draft = null;
    state.formError = "";
    state.fieldErrors = {};

    await loadAlarms();
  } catch (error) {
    state.saving = false;

    if (error.status === 401) {
      handleLogout();
      showMessage("Сессия завершена. Войдите в аккаунт ещё раз.");
      render();
      return;
    }

    state.formError = error.message || "Не удалось сохранить будильник.";

    render();
  }
}

async function toggleAlarm(id) {
  if (state.busyId !== null) {
    return;
  }

  state.busyId = id;
  state.alarmsError = "";
  state.actionMessage = "";

  render();

  try {
    const updated = await alarmsApi.toggle(id);

    state.alarms = state.alarms.map((alarm) =>
      alarm.id === id ? updated : alarm,
    );

    state.actionMessage = "";
  } catch (error) {
    if (error.status === 401) {
      handleLogout();
      showMessage("Сессия завершена. Войдите в аккаунт ещё раз.");
      render();
      return;
    }

    state.actionMessage = error.message || "Не удалось переключить будильник.";
  } finally {
    state.busyId = null;
    render();
  }
}

async function deleteAlarm(id) {
  if (state.busyId !== null) {
    return;
  }

  state.busyId = id;
  state.alarmsError = "";
  state.actionMessage = "";

  render();

  try {
    await alarmsApi.remove(id);

    state.alarms = state.alarms.filter((alarm) => alarm.id !== id);

    state.deleteTarget = null;
    state.actionMessage = "";

    if (state.editingId === id) {
      state.screen = "alarms";
      state.editingId = null;
      state.draft = null;
      state.formError = "";
    }
  } catch (error) {
    if (error.status === 401) {
      handleLogout();
      showMessage("Сессия завершена. Войдите в аккаунт ещё раз.");
      render();
      return;
    }

    state.actionMessage = error.message || "Не удалось удалить будильник.";

    state.deleteTarget = null;
  } finally {
    state.busyId = null;
    render();
  }
}

/* APPLICATION FLOW */

function getRequestedScreen() {
  const screen = new URLSearchParams(window.location.search).get("screen");

  if (screen === "statistics" || screen === "schedule") {
    return screen;
  }

  return "alarms";
}

async function openRequestedScreen() {
  state.screen = getRequestedScreen();

  // Сначала проверяем, не осталось ли активного срабатывания
  // после обновления страницы или повторного входа.
  const recovered = await recoverActiveOccurrence();

  if (recovered) {
    return;
  }

  // Загружаем будильники для планировщика.
  if (state.screen === "statistics" || state.screen === "schedule") {
    try {
      const data = await alarmsApi.getAll();

      if (Array.isArray(data)) {
        state.alarms = data;
      }
    } catch (error) {
      console.error("Не удалось загрузить будильники для планировщика:", error);
    }

    startAlarmScheduler();

    if (state.screen === "statistics") {
      await loadStatistics();
    } else {
      await loadSchedule();
    }
  } else {
    await loadAlarms();

    startAlarmScheduler();
  }
}

async function enterApplication() {
  if (!state.user) {
    state.screen = "login";
    render();
    return;
  }

  if (!isOnboardingCompleted()) {
    state.onboardingStep = 0;
    state.screen = "onboarding";
    render();
    return;
  }

  await openRequestedScreen();
}

async function finishOnboarding() {
  completeOnboarding();

  await openRequestedScreen();
}

/* LOGOUT */

function handleLogout() {
  stopAlarmScheduler();

  logout();

  state.user = null;
  state.alarms = [];
  state.alarmsError = "";
  state.statistics = null;
  state.statisticsHistory = [];
  state.statisticsHistoryTotal = 0;
  state.statisticsLoading = false;
  state.statisticsError = "";
  state.statisticsLoaded = false;
  state.schedule = null;
  state.scheduleDays = 7;
  state.scheduleLoading = false;
  state.scheduleError = "";
  state.scheduleLoaded = false;
  state.authMessage = "";
  state.authMessageType = "error";
  state.authEmail = "";
  state.authResetToken = "";
  state.authMode = "login";
  state.screen = "login";
  state.editingId = null;
  state.draft = null;
  state.formError = "";
  state.fieldErrors = {};
  state.saving = false;
  state.busyId = null;
  state.deleteTarget = null;
  state.actionMessage = "";

  render();
}

/* CLICK HANDLER */

app.addEventListener("click", async (event) => {
  if (event.target.matches("[data-modal-backdrop]")) {
    closeDeleteDialog();
    return;
  }

  const actionElement = event.target.closest("[data-action]");
  const pageElement = event.target.closest("[data-page]");

  if (pageElement) {
    const page = pageElement.dataset.page;

    if (
      page === "alarms" ||
      page === "schedule" ||
      page === "statistics" ||
      page === "profile"
    ) {
      state.screen = page;
      state.editingId = null;
      state.draft = null;
      state.formError = "";
      state.saving = false;
      state.deleteTarget = null;
      state.actionMessage = "";

      if (page === "alarms") {
        await loadAlarms();
      } else if (page === "schedule") {
        await loadSchedule();
      } else if (page === "statistics") {
        await loadStatistics();
      } else {
        render();
      }
    }

    return;
  }

  if (!actionElement) return;

  const action = actionElement.dataset.action;

  switch (action) {
    case "show-login":
      state.authMode = "login";
      state.authMessage = "";
      state.authResetToken = "";
      render();
      break;

    case "show-register":
      state.authMode = "register";
      state.authMessage = "";
      state.authResetToken = "";
      render();
      break;

    case "show-forgot":
      state.authMode = "forgot";
      state.authMessage = "";
      state.authResetToken = "";
      render();
      break;

    case "show-reset":
      state.authMode = "reset";
      state.authMessage = "";
      render();
      break;

    case "set-schedule-days": {
      const days = Number(actionElement.dataset.days);

      if (days !== 7 && days !== 14) {
        break;
      }

      state.scheduleDays = days;
      state.scheduleLoaded = false;
      await loadSchedule();
      break;
    }

    case "reload-schedule":
      await loadSchedule();
      break;

    case "onboarding-next":
      if (state.onboardingStep < 2) {
        state.onboardingStep += 1;
        renderOnboarding();
      } else {
        await finishOnboarding();
      }
      break;

    case "onboarding-back":
      state.onboardingStep = Math.max(0, state.onboardingStep - 1);

      renderOnboarding();
      break;

    case "onboarding-skip":
      state.screen = "permissions";
      renderPermissions();
      break;

    case "request-notifications":
      await requestNotifications();
      break;

    case "finish-onboarding":
      await finishOnboarding();
      break;

    case "reload-alarms":
      await loadAlarms();
      break;

    case "reload-statistics":
      await loadStatistics();
      break;

    case "create-alarm":
      openAlarmEditor();
      break;

    case "close-editor":
      closeAlarmEditor();
      break;

    case "edit-alarm": {
      const alarm = state.alarms.find(
        (item) => item.id === Number(actionElement.dataset.id),
      );

      if (alarm) {
        openAlarmEditor(alarm);
      }

      break;
    }

    case "delete-alarm":
      openDeleteDialog(Number(actionElement.dataset.id));
      break;

    case "cancel-delete":
      closeDeleteDialog();
      break;

    case "confirm-delete":
      await deleteAlarm(Number(actionElement.dataset.id));
      break;

    case "toggle-alarm":
      await toggleAlarm(Number(actionElement.dataset.id));
      break;

    case "toggle-day": {
      const selected = actionElement.classList.toggle("is-selected");

      actionElement.setAttribute("aria-pressed", String(selected));

      if (state.draft) {
        const day = Number(actionElement.dataset.day);
        const days = new Set(state.draft.days || []);

        if (selected) {
          days.add(day);
        } else {
          days.delete(day);
        }

        state.draft = {
          ...state.draft,
          days: Array.from(days).sort((a, b) => a - b),
        };
      }

      break;
    }

    case "logout":
      handleLogout();
      break;

    case "edit-profile":
      state.profileEditing = true;
      state.profileError = "";
      render();
      break;

    case "cancel-profile-edit":
      state.profileEditing = false;
      state.profileError = "";
      render();
      break;
  }
});

/* FORM HANDLER */

app.addEventListener("submit", async (event) => {
  if (event.target.id === "profile-form") {
    event.preventDefault();

    const formData = new FormData(event.target);
    const name = String(formData.get("name") || "").trim();

    if (name.length < 2) {
      state.profileError = "Имя должно содержать минимум 2 символа.";

      render();
      return;
    }

    if (name.length > 40) {
      state.profileError = "Имя не должно превышать 40 символов.";

      render();
      return;
    }

    localStorage.setItem(getProfileNameKey(), name);

    state.profileEditing = false;
    state.profileError = "";

    render();
    return;
  }

  if (event.target.id === "alarm-form") {
    event.preventDefault();
    await saveAlarm(event.target);
    return;
  }

  if (event.target.id !== "auth-form") return;

  event.preventDefault();

  await handleAuthSubmit(event.target);
});

/* INPUT HANDLER */

app.addEventListener("input", (event) => {
  if (event.target.id !== "alarm-volume") return;

  const output = event.target
    .closest(".alarm-form")
    ?.querySelector("[data-volume-value]");

  if (output) {
    output.textContent = event.target.value;
  }
});

/* KEYBOARD HANDLER */

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && state.deleteTarget !== null) {
    closeDeleteDialog();
  }
});

/* REFRESH STATISTICS AND RECOVER ALARM */

function refreshStatisticsIfVisible() {
  if (state.screen === "statistics" && state.user) {
    loadStatistics({
      silent: state.statisticsLoaded,
    });
  }
}

function refreshScheduleIfVisible() {
  if (state.screen === "schedule" && state.user) {
    loadSchedule({
      silent: state.scheduleLoaded,
    });
  }
}

window.addEventListener("focus", async () => {
  refreshStatisticsIfVisible();
  refreshScheduleIfVisible();

  if (state.user) {
    const recovered = await recoverActiveOccurrence();

    if (!recovered) {
      checkScheduledAlarms();
    }
  }
});

document.addEventListener("visibilitychange", async () => {
  if (!document.hidden) {
    refreshStatisticsIfVisible();
    refreshScheduleIfVisible();

    if (state.user) {
      const recovered = await recoverActiveOccurrence();

      if (!recovered) {
        checkScheduledAlarms();
      }
    }
  }
});

/* APP INITIALIZATION */

function readPasswordResetLink() {
  const searchParams = new URLSearchParams(window.location.search);
  const hashParams = new URLSearchParams(window.location.hash.slice(1));

  return {
    token:
      searchParams.get("reset_token") ||
      searchParams.get("token") ||
      hashParams.get("reset_token") ||
      hashParams.get("token") ||
      "",
    email: searchParams.get("email") || hashParams.get("email") || "",
  };
}

function clearPasswordResetLink() {
  const url = new URL(window.location.href);
  let changed = false;

  for (const key of ["reset_token", "token"]) {
    if (url.searchParams.has(key)) {
      url.searchParams.delete(key);
      changed = true;
    }
  }

  if (url.hash) {
    const hashParams = new URLSearchParams(url.hash.slice(1));
    const initialHash = hashParams.toString();

    for (const key of ["reset_token", "token"]) {
      hashParams.delete(key);
    }

    if (hashParams.toString() !== initialHash) {
      const remainingHash = hashParams.toString();

      url.hash = remainingHash ? `#${remainingHash}` : "";
      changed = true;
    }
  }

  if (changed) {
    // Убираем одноразовый код из адресной строки и истории браузера.
    window.history.replaceState({}, document.title, url.toString());
  }
}

async function initializeApp() {
  const resetLink = readPasswordResetLink();

  if (resetLink.token) {
    // Ссылка из письма важнее текущей сессии: показываем сброс пароля.
    logout();

    state.user = null;
    state.screen = "login";
    state.authMode = "reset";
    state.authResetToken = resetLink.token;
    state.authEmail = resetLink.email;

    showMessage(
      "Введите новый пароль, чтобы завершить восстановление доступа.",
      "success",
    );

    clearPasswordResetLink();
    render();
    return;
  }

  try {
    const user = await checkSession();

    if (user) {
      state.user = user;

      await enterApplication();
    } else {
      state.screen = "login";
      render();
    }
  } catch (error) {
    console.error("Ошибка инициализации приложения:", error);

    state.screen = "login";

    showMessage("Не удалось проверить сессию. Попробуйте войти.");

    render();
  }
}

initializeApp();
