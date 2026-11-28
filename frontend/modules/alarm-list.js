const WEEK_DAYS = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];

const LEVEL_LABELS = {
    "лёгкая": "лёгкая",
    "средняя": "средняя",
    "сложная": "сложная"
};

function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[char]);
}

function taskLabel(task) {
    return task === "Ввод фразы" ? "Грамматика" : (task || "Математика");
}

function renderDays(days) {
    const selected = Array.isArray(days) ? days : [];

    return WEEK_DAYS.map((day, index) => `
        <span class="day-pill ${selected.includes(index) ? "is-active" : ""}">
            ${day}
        </span>
    `).join("");
}

function demoTasksHref(alarm) {
    const type = alarm.task === "Ввод фразы" ? "phrase" : "math";
    const level = encodeURIComponent(alarm.level || "средняя");
    const time = alarm.time ? `&time=${encodeURIComponent(alarm.time)}` : "";

    return `task.html?demo=${type}&level=${level}${time}`;
}

function renderAlarmCard(alarm, busyId, demo) {
    const enabled = Boolean(alarm.enabled);
    const busy = busyId === alarm.id;
    const taskHref = demo
        ? demoTasksHref(alarm)
        : `task.html?alarm_id=${alarm.id}`;

    return `
        <article class="alarm-card ${enabled ? "" : "is-disabled"}" data-id="${alarm.id}">
            <div class="alarm-card__main">
                <div class="alarm-card__time-block">
                    <span class="alarm-card__time">${escapeHtml(alarm.time)}</span>
                    <span class="alarm-card__status">
                        ${enabled ? "включён" : "выключен"}
                    </span>
                </div>

                <div class="alarm-card__info">
                    <div class="alarm-card__days">
                        ${renderDays(alarm.days)}
                    </div>

                    <div class="alarm-card__details">
                        <span class="alarm-chip">${escapeHtml(taskLabel(alarm.task))}</span>
                        <span class="alarm-chip alarm-chip--soft">
                            ${escapeHtml(LEVEL_LABELS[alarm.level] || alarm.level || "средняя")}
                        </span>
                        <span class="alarm-card__melody">
                            ${escapeHtml(alarm.melody || "Утренний свет")}
                        </span>
                    </div>
                </div>
            </div>

            <div class="alarm-card__actions">
                <button
                    class="switch ${enabled ? "is-on" : ""}"
                    type="button"
                    data-action="toggle"
                    data-id="${alarm.id}"
                    aria-label="${enabled ? "Выключить" : "Включить"} будильник"
                    aria-pressed="${enabled}"
                    ${busy ? "disabled" : ""}
                >
                    <span></span>
                </button>

                <a
                    class="card-link"
                    href="${taskHref}"
                    title="Открыть задание этого будильника"
                >
                    Задание
                </a>

                <button
                    class="card-button"
                    type="button"
                    data-action="edit"
                    data-id="${alarm.id}"
                    ${busy ? "disabled" : ""}
                >
                    Изменить
                </button>

                <button
                    class="card-button card-button--danger"
                    type="button"
                    data-action="delete"
                    data-id="${alarm.id}"
                    ${busy ? "disabled" : ""}
                >
                    Удалить
                </button>
            </div>
        </article>
    `;
}

function renderEmpty() {
    return `
        <div class="empty-state">
            <div class="empty-state__icon" aria-hidden="true">◷</div>
            <h2>Пока нет будильников</h2>
            <p>Создайте первый будильник — задание поможет проснуться.</p>
            <button class="button button--primary" type="button" data-action="new">
                Создать будильник
            </button>
        </div>
    `;
}

export function renderAlarmList(state = {}) {
    const {
        alarms = [],
        loading = false,
        error = "",
        busyId = null,
        email = "",
        demo = false
    } = state;

    let content;

    if (loading && alarms.length === 0) {
        content = `
            <div class="alarm-skeleton-list" aria-busy="true">
                ${[1, 2, 3].map(() => `
                    <div class="alarm-skeleton">
                        <div class="skeleton skeleton--time"></div>
                        <div class="skeleton skeleton--lines"></div>
                    </div>
                `).join("")}
            </div>
        `;
    } else if (error && alarms.length === 0) {
        content = `
            <div class="empty-state empty-state--error">
                <div class="empty-state__icon" aria-hidden="true">!</div>
                <h2>Не удалось загрузить будильники</h2>
                <p>${escapeHtml(error)}</p>
                <button class="button button--secondary" type="button" data-action="retry">
                    Повторить
                </button>
            </div>
        `;
    } else if (alarms.length === 0) {
        content = renderEmpty();
    } else {
        content = `
            <section class="alarms-list">
                ${alarms.map(alarm => renderAlarmCard(alarm, busyId, demo)).join("")}
            </section>
        `;
    }

    return `
        <header class="app-header">
            <div class="app-header__brand">
                <span class="brand-mark">[ умный будильник ]</span>
                <h1>Будильники</h1>
                <p>
                    ${demo
                        ? "Демо-режим без авторизации"
                        : (email ? `Вы вошли как ${escapeHtml(email)}` : "Управляйте своим утром")}
                </p>
            </div>

            <div class="app-header__actions">
                ${demo ? `<span class="demo-mode-pill">Демо</span>` : ""}

                <button class="button button--primary" type="button" data-action="new">
                    + Создать
                </button>
                <button class="button button--ghost" type="button" data-action="logout">
                    ${demo ? "Выйти из демо" : "Выйти"}
                </button>
            </div>
        </header>

        ${demo ? `
            <div class="app-alert app-alert--demo">
                Демо-режим: можно создавать, редактировать и удалять будильники
                без входа. Изменения сохраняются только в этом браузере.
            </div>
        ` : ""}

        ${error && alarms.length > 0 ? `
            <div class="app-alert" role="alert">
                <span>${escapeHtml(error)}</span>
                <button type="button" data-action="retry">Повторить</button>
            </div>
        ` : ""}

        ${content}

        <footer class="app-footer">
            <a href="task.html?demo=math">Демо-задание</a>
            ${demo
                ? `<a href="index.html">Обычный вход</a>`
                : `<a href="index.html?demo=1">Демо-режим без входа</a>`}
            <span>Smart Alarm</span>
        </footer>
    `;
}
