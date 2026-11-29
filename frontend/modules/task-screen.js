const TYPE_LABELS = {
    math: "Математика",
    phrase: "Ввод фразы"
};

const numberFormat = new Intl.NumberFormat("ru-RU", {
    maximumFractionDigits: 1
});

const calculatorIcon = `
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"
        stroke-linecap="round" stroke-linejoin="round">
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
        stroke-linecap="round" stroke-linejoin="round">
        <path d="M4 7h16"></path>
        <path d="M4 12h16"></path>
        <path d="M4 17h10"></path>
    </svg>
`;

// Защита текста от некорректной вставки в HTML
export function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[char]);
}

export function formatClock(seconds) {
    const total = Math.max(0, Math.floor(Number(seconds) || 0));
    const minutes = String(Math.floor(total / 60)).padStart(2, "0");
    const rest = String(total % 60).padStart(2, "0");

    return `${minutes}:${rest}`;
}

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

    // Округление секунд до 60 переносим в минуты (например, 59.5 с -> 1 мин 0 с).
    if (rest === 60) {
        return `${minutes + 1} мин 0 с`;
    }

    return `${minutes} мин ${rest} с`;
}

// Бэкенд отдаёт предложение с ошибкой, которое нужно исправить.
function parsePhraseQuestion(question) {
    const text = String(question ?? "").trim();

    return {
        instruction: "Исправьте ошибку",
        phrase: text
    };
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
    const status = state.phase === "correct" ? "выключен" : "звонит";

    return `
        <header class="alarm-topbar">
            <span class="brand-name">Smart Alarm</span>

            ${time ? `
                <div class="alarm-clock">
                    <span class="alarm-clock__time">${escapeHtml(time)}</span>
                    <span class="alarm-clock__label">${status}</span>
                </div>
            ` : ""}
        </header>
    `;
}

function renderLoading() {
    return `
        <div class="alarm-window__body">
            <div class="challenge-layout challenge-layout--loading" aria-busy="true">
                <section class="intro">
                    <div class="skeleton skeleton--tag"></div>
                    <div class="skeleton skeleton--title"></div>
                    <div class="skeleton skeleton--subtitle"></div>
                    <div class="skeleton skeleton--timer"></div>
                </section>

                <section class="challenge-card">
                    <div class="skeleton skeleton--question"></div>
                    <div class="skeleton skeleton--label"></div>
                    <div class="skeleton skeleton--field"></div>
                    <div class="skeleton skeleton--button"></div>
                </section>
            </div>

            <p class="loading-caption" role="status">
                <span class="spinner" aria-hidden="true"></span>
                Готовим задание…
            </p>
        </div>
    `;
}

function renderTask(state) {
    const isMath = state.type === "math";
    const level = state.challenge.level || state.level;
    const checking = state.phase === "checking";

    const phrase = isMath ? null : parsePhraseQuestion(state.challenge.question);
    const question = isMath ? formatMathQuestion(state.challenge.question) : "";

    const questionHtml = isMath
        ? `
            <div class="math-question" aria-label="Пример: ${escapeHtml(question)}">
                <span>${escapeHtml(question)}</span>
                <span class="math-question__sign">=</span>
                <span class="math-question__unknown">?</span>
            </div>
        `
        : `
            <blockquote class="phrase-quote">
                «${escapeHtml(phrase.phrase)}»
            </blockquote>
        `;

    return `
        <div class="alarm-window__body">
            <div class="challenge-layout">
                <section class="intro">
                    <div class="tag-row">
                        <span class="tag">${TYPE_LABELS[state.type]}</span>
                        <span class="meta-caption">сложность: ${escapeHtml(level)}</span>
                    </div>

                    <h1 class="screen-title">Пора вставать</h1>

                    <p class="screen-subtitle">
                        ${isMath
                            ? "Решите пример, чтобы выключить будильник."
                            : "Исправьте ошибку в предложении, чтобы выключить будильник."}
                    </p>

                    <div class="timer-card">
                        <span class="timer-card__label">Время ответа</span>
                        <strong class="timer-card__value" data-timer>
                            ${formatClock(state.elapsedSeconds)}
                        </strong>
                    </div>
                </section>

                <section class="challenge-card">
                    <div class="question-block">
                        <span class="question-label">
                            ${isMath ? "Пример" : phrase.instruction}
                        </span>

                        ${questionHtml}
                    </div>

                    <form class="answer-form" id="answer-form" novalidate>
                        <label class="field-label" for="answer-input">
                            ${isMath ? "Ваш ответ" : "Исправленное предложение"}
                        </label>

                        <div class="field ${state.fieldError ? "field--error" : ""}">
                            <span class="field__icon" aria-hidden="true">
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
                                : "<span>Проверить</span>"}
                        </button>
                    </form>
                </section>
            </div>
        </div>
    `;
}

function renderResult(state) {
    const isCorrect = Boolean(state.result?.is_correct);
    const typeLabel = TYPE_LABELS[state.type] || "Задание";
    const message = isCorrect
        ? (state.result?.message || "Правильный ответ!")
        : "Ответ не совпал с правильным.";

    const badge = isCorrect
        ? `<div class="result-badge result-badge--success" aria-hidden="true">✓</div>`
        : `<div class="result-badge result-badge--error" aria-hidden="true">!</div>`;

    const tag = isCorrect
        ? `<span class="tag tag--mint">Задание выполнено</span>`
        : `<span class="tag tag--error">Задание не выполнено</span>`;

    const title = isCorrect ? "Будильник выключен" : "Неправильный ответ";

    const correctAnswer = !isCorrect && state.result?.correct_answer
        ? `<p class="result-hint">
                Правильный вариант:
                «${escapeHtml(state.result.correct_answer)}»
            </p>`
        : "";

    const hint = isCorrect
        ? ""
        : `<p class="result-hint">Задание закрыто. Получите новое, чтобы выключить будильник.</p>`;

    const action = isCorrect
        ? `<button type="button" class="button button--primary button--wide" data-action="finish">
                Готово
            </button>`
        : `<button type="button" class="button button--primary button--wide" data-action="new-task">
                Попробовать снова
            </button>`;

    const statisticsLink = `<a class="button button--secondary button--wide" href="index.html?screen=statistics">
            К статистике
        </a>`;

    return `
        <div class="alarm-window__body">
            <section class="result-card" aria-live="polite">
                ${badge}
                ${tag}

                <h1 class="result-title">${title}</h1>

                <p class="result-message">${escapeHtml(message)}</p>
                ${correctAnswer}
                ${hint}

                <dl class="result-meta">
                    <div>
                        <dt>Задание</dt>
                        <dd>${typeLabel}</dd>
                    </div>
                    <div>
                        <dt>Время ответа</dt>
                        <dd>${formatDuration(state.submittedSeconds)}</dd>
                    </div>
                </dl>

                ${action}
                ${statisticsLink}
            </section>
        </div>
    `;
}

// Отображение списка заданий, полученного с backend (GET /tasks).
function renderTaskList(state) {
    const retryButton = `<button type="button" class="button button--primary" data-action="retry-list">
            Повторить
        </button>`;

    if (state.listLoading) {
        return `
            <div class="alarm-window__body">
                <section class="result-card" aria-live="polite" aria-busy="true">
                    <span class="spinner" aria-hidden="true"></span>
                    <p class="result-message">Загружаем задания…</p>
                </section>
            </div>
        `;
    }

    if (state.listError) {
        return `
            <div class="alarm-window__body">
                <section class="result-card" aria-live="polite">
                    <div class="result-badge result-badge--error" aria-hidden="true">!</div>
                    <span class="tag tag--error">Ошибка</span>
                    <h1 class="result-title">Не удалось загрузить задания</h1>
                    <p class="result-message">${escapeHtml(state.listError)}</p>
                    <div class="result-actions">${retryButton}</div>
                </section>
            </div>
        `;
    }

    if (!state.tasks.length) {
        return `
            <div class="alarm-window__body">
                <section class="result-card" aria-live="polite">
                    <div class="stats-empty-icon" aria-hidden="true">▥</div>
                    <h1 class="result-title">Заданий пока нет</h1>
                    <p class="result-message">
                        Откройте задание из будильника — оно появится в списке.
                    </p>
                    <div class="result-actions">
                        <a class="button button--secondary" href="index.html">К будильникам</a>
                    </div>
                </section>
            </div>
        `;
    }

    const items = state.tasks.map(task => {
        const typeLabel = TYPE_LABELS[task.task_type] || "Задание";
        const level = task.level ? `сложность: ${escapeHtml(task.level)}` : "";
        const status = task.is_completed
            ? `<span class="tag tag--mint">Выполнено</span>`
            : `<span class="tag tag--error">Не выполнено</span>`;

        const action = task.is_completed
            ? `<span class="meta-caption">Задание закрыто</span>`
            : `<button type="button" class="button button--primary" data-action="open-challenge" data-challenge-id="${task.id}">
                    Выполнить
                </button>`;

        return `
            <article class="challenge-card task-list-item">
                <div class="tag-row">
                    <span class="tag">${escapeHtml(typeLabel)}</span>
                    ${status}
                </div>

                <p class="screen-subtitle">${level}</p>
                <p class="phrase-quote">«${escapeHtml(task.question)}»</p>

                <div class="result-actions">${action}</div>
            </article>
        `;
    }).join("");

    return `
        <div class="alarm-window__body">
            <div class="task-stack">
                <div class="tag-row">
                    <span class="tag">Список заданий</span>
                    <span class="meta-caption">${state.tasks.length} из ${state.tasksTotal}</span>
                </div>

                ${items}

                <div class="result-actions">
                    <a class="button button--secondary" href="index.html">К будильникам</a>
                </div>
            </div>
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

    const backLink = `<a class="button button--secondary" href="index.html">К будильникам</a>`;

    return `
        <div class="alarm-window__body">
            <section class="result-card" aria-live="polite">
                <div class="result-badge result-badge--error" aria-hidden="true">!</div>
                <span class="tag tag--error">Ошибка</span>

                <h1 class="result-title">
                    ${escapeHtml(error.title || "Не удалось загрузить задание")}
                </h1>

                <p class="result-message">
                    ${escapeHtml(error.message || "Попробуйте ещё раз.")}
                </p>

                <div class="result-actions">
                    ${retryButton}
                    ${backLink}
                </div>
            </section>
        </div>
    `;
}

export function renderTaskScreen(state) {
    let body;

    if (state.phase === "loading") {
        body = renderLoading();
    } else if (state.phase === "list") {
        body = renderTaskList(state);
    } else if (state.phase === "error") {
        body = renderFatal(state);
    } else if (state.phase === "correct" || state.phase === "incorrect") {
        body = renderResult(state);
    } else {
        body = renderTask(state);
    }

    return `
        <div class="task-stack">
            <section
                class="alarm-window"
                role="region"
                aria-label="Задание для отключения будильника"
            >
                ${renderTopbar(state)}
                ${body}
            </section>
        </div>
    `;
}
