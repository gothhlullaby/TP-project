import { alarmsApi } from "./api.js";

export function createAlarmController({
    api = alarmsApi,
    onChange = () => {},
    onError = console.error
} = {}) {
    let alarms = [];

    // Уведомление интерфейса об изменении списка
    function notify() {
        onChange([...alarms]);
    }

    // Загрузка будильников с сервера
    async function load() {
        try {
            alarms = await api.getAll();
            notify();

            return alarms;
        } catch (error) {
            onError(error);
            throw error;
        }
    }

    // Создание или редактирование будильника
    async function save(alarm, id = null) {
        try {
            const data = {
                time: alarm.time,
                days: alarm.days,
                task: alarm.task,
                level: alarm.level,
                melody: alarm.melody,
                volume: Number(alarm.volume),
                enabled: alarm.enabled ?? true
            };

            if (id !== null) {
                await api.update(id, data);
            } else {
                await api.create(data);
            }

            await load();
        } catch (error) {
            onError(error);
            throw error;
        }
    }

    // Включение или выключение будильника
    async function toggle(id) {
        try {
            await api.toggle(id);
            await load();
        } catch (error) {
            onError(error);
            throw error;
        }
    }

    // Удаление будильника
    async function remove(id) {
        try {
            await api.remove(id);
            await load();
        } catch (error) {
            onError(error);
            throw error;
        }
    }

    // Получение будильника по ID
    function getById(id) {
        return alarms.find(alarm => alarm.id === Number(id)) || null;
    }

    return {
        load,
        save,
        toggle,
        remove,
        getById,
        getAll: () => [...alarms]
    };
}
