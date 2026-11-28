const DEMO_STORAGE_KEY = "smart_alarm_demo_alarms_v1";

const SEED_ALARMS = [
    {
        id: 1,
        time: "07:00",
        days: [0, 1, 2, 3, 4],
        task: "Математика",
        level: "средняя",
        melody: "Утренний свет",
        volume: 70,
        enabled: true
    },
    {
        id: 2,
        time: "08:30",
        days: [5, 6],
        task: "Ввод фразы",
        level: "лёгкая",
        melody: "Птицы",
        volume: 60,
        enabled: false
    },
    {
        id: 3,
        time: "09:15",
        days: [0, 2, 4],
        task: "Ввод фразы",
        level: "сложная",
        melody: "Рассвет",
        volume: 80,
        enabled: true
    }
];

function clone(value) {
    return JSON.parse(JSON.stringify(value));
}

function read() {
    try {
        const raw = window.localStorage.getItem(DEMO_STORAGE_KEY);

        if (!raw) {
            write(SEED_ALARMS);
            return clone(SEED_ALARMS);
        }

        const parsed = JSON.parse(raw);

        if (Array.isArray(parsed)) {
            return parsed;
        }
    } catch {
        // Если localStorage недоступен, демо работает в памяти.
    }

    return clone(SEED_ALARMS);
}

function write(alarms) {
    try {
        window.localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(alarms));
    } catch {
        // Демо-данные могут жить только до перезагрузки страницы.
    }
}

function nextId(alarms) {
    return alarms.reduce(
        (max, alarm) => Math.max(max, Number(alarm.id) || 0),
        0
    ) + 1;
}

function findIndex(alarms, id) {
    const numericId = Number(id);

    return alarms.findIndex(alarm => Number(alarm.id) === numericId);
}

export const demoAlarmsApi = {
    async getAll() {
        return read();
    },

    async create(alarm) {
        const alarms = read();
        const created = {
            ...alarm,
            id: nextId(alarms)
        };

        alarms.push(created);
        write(alarms);

        return created;
    },

    async update(id, alarm) {
        const alarms = read();
        const index = findIndex(alarms, id);

        if (index === -1) {
            throw new Error("Будильник не найден");
        }

        alarms[index] = {
            ...alarms[index],
            ...alarm,
            id: Number(id)
        };

        write(alarms);

        return alarms[index];
    },

    async toggle(id) {
        const alarms = read();
        const index = findIndex(alarms, id);

        if (index === -1) {
            throw new Error("Будильник не найден");
        }

        alarms[index] = {
            ...alarms[index],
            enabled: !alarms[index].enabled
        };

        write(alarms);

        return alarms[index];
    },

    async remove(id) {
        const alarms = read();
        const index = findIndex(alarms, id);

        if (index === -1) {
            throw new Error("Будильник не найден");
        }

        alarms.splice(index, 1);
        write(alarms);

        return null;
    }
};

export function resetDemoAlarms() {
    write(SEED_ALARMS);

    return clone(SEED_ALARMS);
}
