const WEEK_DAYS = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];

const TASKS = [
    { value: "Математика", label: "Математика" },
    { value: "Ввод фразы", label: "Грамматика" }
];

const LEVELS = [
    { value: "лёгкая", label: "Лёгкий" },
    { value: "средняя", label: "Средний" },
    { value: "сложная", label: "Сложный" }
];

const MELODIES = [
    "Утренний свет",
    "Птицы",
    "Рассвет",
    "Спокойное утро"
];

function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[char]);
}

function renderOptions(values, selected) {
    return values.map(item => {
        const value = typeof item === "string" ? item : item.value;
        const label = typeof item === "string" ? item : item.label;

        return `
            <option value="${escapeHtml(value)}"
                ${value === selected ? "selected" : ""}>
                ${escapeHtml(label)}
            </option>
        `;
    }).join("");
}

function defaultDraft() {
    return {
        time: "07:00",
        days: [0, 1, 2, 3, 4],
        task: "Математика",
        level: "средняя",
        melody: "Утренний свет",
        volume: 70,
        enabled: true
    };
}

export function renderAlarmEditor({
    alarm = null,
    draft = null,
    error = "",
    saving = false
} = {}) {
    const data = draft || alarm || defaultDraft();
    const selectedDays = Array.isArray(data.days) ? data.days : [];
    const melodies = MELODIES.includes(data.melody)
        ? MELODIES
        : [data.melody, ...MELODIES];

    const daysHtml = WEEK_DAYS.map((day, index) => `
        <button
            type="button"
            class="day-button ${selectedDays.includes(index) ? "is-selected" : ""}"
            data-action="day"
            data-day="${index}"
            aria-pressed="${selectedDays.includes(index)}"
            ${saving ? "disabled" : ""}
        >
            ${day}
        </button>
    `).join("");

    return `
        <header class="app-header app-header--editor">
            <div class="app-header__brand">
                <span class="brand-mark">[ умный будильник ]</span>
                <h1>${alarm ? "Редактирование" : "Новый будильник"}</h1>
                <p>Настройте время, задание и сложность</p>
            </div>

            <div class="app-header__actions">
                <button class="button button--ghost" type="button" data-action="back">
                    Назад
                </button>
            </div>
        </header>

        <form class="alarm-form" id="alarm-form" novalidate>
            ${error ? `
                <div class="app-alert app-alert--form" role="alert">
                    ${escapeHtml(error)}
                </div>
            ` : ""}

            <div class="form-row form-row--time">
                <div class="form-group">
                    <label class="form-label" for="alarm-time">Время</label>
                    <input
                        class="form-input form-input--time"
                        id="alarm-time"
                        name="time"
                        type="time"
                        value="${escapeHtml(data.time)}"
                        required
                        ${saving ? "disabled" : ""}
                    >
                </div>

                <div class="form-group">
                    <label class="form-label" for="alarm-enabled">
                        <input
                            id="alarm-enabled"
                            name="enabled"
                            type="checkbox"
                            ${data.enabled ? "checked" : ""}
                            ${saving ? "disabled" : ""}
                        >
                        Будильник включён
                    </label>

                    <p class="form-hint">
                        Выключенный будильник не сработает, но останется в списке.
                    </p>
                </div>
            </div>

            <div class="form-group">
                <span class="form-label">Дни недели</span>

                <div class="days-picker">
                    ${daysHtml}
                </div>

                <p class="form-hint">
                    Выберите дни, когда будильник должен срабатывать.
                </p>
            </div>

            <div class="form-row">
                <div class="form-group">
                    <label class="form-label" for="alarm-task">Задание</label>
                    <select
                        class="form-input"
                        id="alarm-task"
                        name="task"
                        ${saving ? "disabled" : ""}
                    >
                        ${renderOptions(TASKS, data.task)}
                    </select>
                </div>

                <div class="form-group">
                    <label class="form-label" for="alarm-level">Сложность</label>
                    <select
                        class="form-input"
                        id="alarm-level"
                        name="level"
                        ${saving ? "disabled" : ""}
                    >
                        ${renderOptions(LEVELS, data.level)}
                    </select>
                </div>
            </div>

            <p class="form-hint form-hint--block">
                «Грамматика» — короткое предложение с ошибкой, которое нужно исправить.
            </p>

            <div class="form-group">
                <label class="form-label" for="alarm-melody">Мелодия</label>
                <select
                    class="form-input"
                    id="alarm-melody"
                    name="melody"
                    ${saving ? "disabled" : ""}
                >
                    ${renderOptions(melodies, data.melody)}
                </select>
            </div>

            <div class="form-group">
                <label class="form-label" for="alarm-volume">
                    Громкость: <span data-volume-value>${Number(data.volume)}</span>%
                </label>

                <input
                    class="range-input"
                    id="alarm-volume"
                    name="volume"
                    type="range"
                    min="0"
                    max="100"
                    value="${Number(data.volume)}"
                    ${saving ? "disabled" : ""}
                >
            </div>

            <div class="form-buttons">
                <button
                    class="button button--primary"
                    type="submit"
                    ${saving ? "disabled" : ""}
                >
                    ${saving
                        ? "Сохраняем…"
                        : (alarm ? "Сохранить изменения" : "Создать будильник")}
                </button>

                ${alarm ? `
                    <button
                        class="button button--danger"
                        type="button"
                        data-action="delete"
                        data-id="${alarm.id}"
                        ${saving ? "disabled" : ""}
                    >
                        Удалить
                    </button>
                ` : ""}
            </div>
        </form>
    `;
}
