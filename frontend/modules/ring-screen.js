import { escapeHtml, formatClock } from "./task-screen.js";

const TYPE_LABELS = {
    math: "Математика",
    phrase: "Ввод фразы"
};

const numberFormat = new Intl.NumberFormat("ru-RU", {
    maximumFractionDigits: 1
});

const calculatorIcon = `
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"
        stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <rect x="4" y="3" width="16" height="18" rx="3"></rect>
        <path d="M8 7.5h8"></path>
        <path d="M8 12h2"></path>
        <path d="M14 12h2"></path>
        <path d="M8 16h2"></path>
        <path d="M14 16h2"></path>
    </svg>
`;

const phraseIcon = `
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"
        stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M4 7h16"></path>
        <path d="M4 12h16"></path>
        <path d="M4 17h10"></path>
    </svg>
`;

const bellIcon = `
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"
        stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M18 15.5V11a6 6 0 0 0-12 0v4.5L4 18h16l-2-2.5Z"></path>
        <path d="M9.5 20.5a2.5 2.5 0 0 0 5 0"></path>
        <path d="M2.5 6.5a7 7 0 0 1 2.3-3.3"></path>
        <path d="M21.5 6.5a7 7 0 0 0-2.3-3.3"></path>
    </svg>
`;

function formatDuration(seconds) {
    if (seconds === null || seconds === undefined || Number.isNaN(Number(seconds))) {
        return "—";
    }

    const value = Math.max(0, Number(seconds));

    if (value < 60) {
        return `${numberFormat.format(value)} с`;
    }

    const minutes = Math.floor(value / 60);
    const rest = Math.round(value % 60);

    if (rest === 60) {
        return `${minutes + 1} мин 0 с`;
    }

    return `${minutes} мин ${rest} с`;
}

function formatMathQuestion(question) {
    return String(question ?? "")
        .replace(/\*/g, "×")
        .replace(/\//g, "÷")
        .replace(/-/g, "−")
        .replace(/\s+/g, " ")
        .trim();
}

function renderTopbar(state) {
    const time = state.alarmTime || "";
    const stopped = state.phase === "correct" || state.silent;
    const status = state.silent
        ? "сигнал не запущен"
        : (stopped ? "сигнал остановлен" : "сигнал звучит");

    return `
        <header class="ring-topbar">
            <div class="ring-brand">
                <span class="ring-brand__name">Smart Alarm</span>
                <span class="ring-brand__caption">[ умный будильник ]</span>
            </div>

            <div class="ring-signal ${stopped ? "is-stopped" : "is-active"}" role="status">
                <span class="ring-signal__bars" aria-hidden="true">
                    <i></i><i></i><i></i><i></i>
                </span>

                <span class="ring-signal__text">${status}</span>

                ${time ? `<span class="ring-signal__time">${escapeHtml(time)}</span>` : ""}
            </div>
        </header>
    `;
}

function renderGate(state) {
    const time = state.alarmTime || "";
    const starting = Boolean(state.starting);

    return `
        <div class="ring-body ring-body--gate">
            <section class="ring-gate">
                <span class="eyebrow">Будильник сработал</span>

                <div class="ring-bell" aria-hidden="true">
                    ${bellIcon}
                    <span class="ring-bell__wave"></span>
                    <span class="ring-bell__wave ring-bell__wave--late"></span>
                </div>

                <h1 class="ring-title">Пора вставать</h1>

                <p class="ring-lead">
                    Чтобы остановить сигнал, решите задание.
                    Обычного отключения нет — будильник замолчит только
                    после правильного ответа.
                </p>

                <div class="ring-time">
                    <strong class="ring-time__value">${time ? escapeHtml(time) : "—:—"}</strong>
                    <span class="ring-time__label">звонит</span>
                </div>

                <button
                    class="button button--primary button--wide"
                    type="button"
                    data-action="start-ring"
                    ${starting ? "disabled" : ""}
                >
                    ${starting
                        ? `<span class="button-spinner" aria-hidden="true"></span><span>Включаем сигнал…</span>`
                        : "<span>Включить сигнал и решить задание</span>"}
                </button>

                <p class="ring-note">
                    Звук включится после нажатия — так браузер защищает
                    пользователя от автозапуска аудио.
                </p>
            </section>
        </div>
    `;
}

function renderLoading() {
    return `
        <div class="ring-body">
            <div class="ring-layout" aria-busy="true">
                <section class="ring-intro">
                    <div class="skeleton skeleton--tag"></div>
                    <div class="skeleton skeleton--title"></div>
                    <div class="skeleton skeleton--subtitle"></div>
                    <div class="skeleton skeleton--timer"></div>
                </section>

                <section class="ring-card">
                    <div class="skeleton skeleton--question"></div>
                    <div class="skeleton skeleton--label"></div>
                    <div class="skeleton skeleton--field"></div>
                    <div class="skeleton skeleton--button"></div>
                </section>
            </div>

            <p class="ring-loading" role="status">
                <span class="spinner" aria-hidden="true"></span>
                Включаем сигнал и готовим задание…
            </p>
        </div>
    `;
}

function renderQuestion(state) {
    const isMath = state.type === "math";
    const question = isMath
        ? formatMathQuestion(state.challenge.question)
        : String(state.challenge.question ?? "").trim();

    if (isMath) {
        return `
            <div class="ring-question__label">Пример</div>
            <div class="ring-math" aria-label="Пример: ${escapeHtml(question)}">
                <span>${escapeHtml(question)}</span>
                <span class="ring-math__sign">=</span>
                <span class="ring-math__unknown">?</span>
            </div>
        `;
    }

    return `
        <div class="ring-question__label">Исправьте ошибку</div>
        <blockquote class="ring-phrase">
            «${escapeHtml(question)}»
        </blockquote>
    `;
}

function renderTask(state) {
    const isMath = state.type === "math";
    const level = state.challenge.level || state.level;
    const checking = state.phase === "checking";
    const time = state.alarmTime || "";

    return `
        <div class="ring-body">
            <div class="ring-layout">
                <section class="ring-intro">
                    <div class="tag-row">
                        <span class="tag">${TYPE_LABELS[state.type]}</span>
                        <span class="meta-caption">сложность: ${escapeHtml(level)}</span>
                    </div>

                    <h1 class="ring-title">Пора вставать</h1>

                    <p class="ring-lead">
                        ${isMath
                            ? "Решите пример, чтобы остановить сигнал будильника."
                            : "Исправьте ошибку в предложении, чтобы остановить сигнал будильника."}
                    </p>

                    <div class="ring-time-card">
                        <span class="ring-time-card__label">Будильник</span>
                        <strong class="ring-time-card__value">
                            ${time ? escapeHtml(time) : "—:—"}
                        </strong>
                        <span class="ring-time-card__status">
                            <span class="ring-dot" aria-hidden="true"></span>
                            звонит
                        </span>
                    </div>

                    <div class="ring-timer">
                        <span class="ring-timer__label">Время ответа</span>
                        <strong class="ring-timer__value" data-timer>
                            ${formatClock(state.elapsedSeconds)}
                        </strong>
                    </div>

                    <p class="ring-note">
                        Сигнал остановится только после правильного ответа.
                    </p>
                </section>

                <section class="ring-card">
                    <div class="ring-question">
                        ${renderQuestion(state)}
                    </div>

                    <form class="ring-form" id="answer-form" novalidate>
                        <label class="field-label" for="answer-input">
                            ${isMath ? "Ваш ответ" : "Исправленное предложение"}
                        </label>

                        <div class="field ${state.fieldError ? "field--error" : ""}">
                            <span class="field__icon">
                                ${isMath ? calculatorIcon : phraseIcon}
                            </span>

                            <input
                                class="field__input"
                                id="answer-input"
                                name="answer"
                                type="text"
                                inputmode="${isMath ? "decimal" : "text"}"
                                autocomplete="off"
                                autocapitalize="off"
                                spellcheck="false"
                                maxlength="255"
                                placeholder="${isMath ? "Введите значение" : "Введите исправленное предложение"}"
                                value="${escapeHtml(state.answer)}"
                                aria-invalid="${state.fieldError ? "true" : "false"}"
                                aria-describedby="answer-error"
                                ${checking ? "disabled" : ""}
                            >
                        </div>

                        <p class="field-error" id="answer-error" ${state.fieldError ? "" : "hidden"}>
                            <span class="field-error__mark" aria-hidden="true">!</span>
                            <span data-error-text>${escapeHtml(state.fieldError)}</span>
                        </p>

                        <button
                            class="button button--primary button--wide"
                            type="submit"
                            ${checking ? "disabled" : ""}
                        >
                            ${checking
                                ? `<span class="button-spinner" aria-hidden="true"></span><span>Проверяем…</span>`
                                : "<span>Проверить ответ</span>"}
                        </button>
                    </form>
                </section>
            </div>
        </div>
    `;
}

function renderIncorrect(state) {
    const correctAnswer = state.result?.correct_answer
        ? `<p class="ring-answer-hint">
                Правильный вариант:
                «${escapeHtml(state.result.correct_answer)}»
            </p>`
        : "";

    return `
        <div class="ring-body">
            <section class="ring-result" aria-live="polite">
                <div class="ring-badge ring-badge--error" aria-hidden="true">!</div>
                <span class="tag tag--error">Неправильный ответ</span>

                <h1 class="ring-title">Сигнал продолжает звучать</h1>

                <p class="ring-lead">
                    Ответ не совпал. Будильник не выключится, пока вы не решите задание.
                </p>

                ${correctAnswer}

                <dl class="ring-meta">
                    <div>
                        <dt>Задание</dt>
                        <dd>${TYPE_LABELS[state.type] || "Задание"}</dd>
                    </div>
                    <div>
                        <dt>Время ответа</dt>
                        <dd>${formatDuration(state.submittedSeconds)}</dd>
                    </div>
                </dl>

                <button
                    class="button button--primary button--wide"
                    type="button"
                    data-action="new-task"
                >
                    Попробовать снова
                </button>

                <p class="ring-note">
                    Новая попытка создаст новое задание. Сигнал всё ещё звучит.
                </p>
            </section>
        </div>
    `;
}

function renderCorrect(state) {
    return `
        <div class="ring-body">
            <section class="ring-result" aria-live="polite">
                <div class="ring-badge ring-badge--success" aria-hidden="true">✓</div>
                <span class="tag tag--mint">Задание выполнено</span>

                <h1 class="ring-title">Будильник выключен</h1>

                <p class="ring-lead">
                    Сигнал остановлен. Доброе утро!
                </p>

                <dl class="ring-meta">
                    <div>
                        <dt>Задание</dt>
                        <dd>${TYPE_LABELS[state.type] || "Задание"}</dd>
                    </div>
                    <div>
                        <dt>Время ответа</dt>
                        <dd>${formatDuration(state.submittedSeconds)}</dd>
                    </div>
                </dl>

                <button
                    class="button button--primary button--wide"
                    type="button"
                    data-action="finish"
                >
                    Готово
                </button>
            </section>
        </div>
    `;
}

function renderFatal(state) {
    const error = state.fatalError || {};
    const retryLabel = error.retryLabel || "Повторить";
    const retryButton = error.canRetry === false
        ? ""
        : `<button type="button" class="button button--primary" data-action="retry-load">
                ${escapeHtml(retryLabel)}
            </button>`;

    const exitLink = state.allowExit
        ? `<a class="button button--secondary" href="index.html">Открыть приложение</a>`
        : "";

    return `
        <div class="ring-body">
            <section class="ring-result" aria-live="polite">
                <div class="ring-badge ring-badge--error" aria-hidden="true">!</div>
                <span class="tag tag--error">Ошибка</span>

                <h1 class="ring-title">
                    ${escapeHtml(error.title || "Не удалось открыть задание")}
                </h1>

                <p class="ring-lead">
                    ${escapeHtml(error.message || "Попробуйте ещё раз.")}
                </p>

                <p class="ring-note">
                    Сигнал не остановлен. Чтобы выключить будильник, нужно решить задание.
                </p>

                <div class="ring-actions">
                    ${retryButton}
                    ${exitLink}
                </div>
            </section>
        </div>
    `;
}

export function renderRingScreen(state) {
    let body;

    if (state.phase === "gate") {
        body = renderGate(state);
    } else if (state.phase === "loading") {
        body = renderLoading();
    } else if (state.phase === "correct") {
        body = renderCorrect(state);
    } else if (state.phase === "incorrect") {
        body = renderIncorrect(state);
    } else if (state.phase === "error") {
        body = renderFatal(state);
    } else {
        body = renderTask(state);
    }

    return `
        <div class="ring-stack">
            <section
                class="ring-window"
                role="region"
                aria-label="Экран срабатывающего будильника"
            >
                ${renderTopbar(state)}
                ${body}
            </section>
        </div>
    `;
}
