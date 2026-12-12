"""Расчёт графика пробуждений по будильникам пользователя."""

from datetime import date, datetime, time, timedelta

from .models import Alarm


def _parse_alarm_time(value: str) -> time | None:
    try:
        hours, minutes = (int(part) for part in value.split(":"))
    except (AttributeError, TypeError, ValueError):
        return None

    if not 0 <= hours <= 23 or not 0 <= minutes <= 59:
        return None

    return time(hours, minutes)


def _format_minutes(minutes: int) -> str:
    return f"{minutes // 60:02d}:{minutes % 60:02d}"


def _average_time(times: list[str]) -> str | None:
    if not times:
        return None

    minutes = []

    for value in times:
        hours, mins = (int(part) for part in value.split(":"))
        minutes.append(hours * 60 + mins)

    average = round(sum(minutes) / len(minutes))

    return _format_minutes(average)


def build_wakeup_schedule(
    alarms: list[Alarm],
    now_utc: datetime,
    days: int = 7,
    utc_offset_minutes: int = 0
) -> dict:
    """Строит расписание на `days` локальных дней.

    Время будильников хранится как локальное ЧЧ:ММ, а `now_utc`
    и `scheduled_for` — как naive UTC. `utc_offset_minutes` задаёт
    смещение локального времени пользователя от UTC.
    """
    offset = timedelta(minutes=utc_offset_minutes)
    local_now = now_utc + offset
    window_start = local_now.date()
    window_end = window_start + timedelta(days=days - 1)

    items: list[dict] = []
    day_counts: dict[date, int] = {
        window_start + timedelta(days=index): 0
        for index in range(days)
    }

    enabled_alarms = [alarm for alarm in alarms if alarm.enabled]

    for day_index in range(days):
        local_date = window_start + timedelta(days=day_index)
        weekday = local_date.weekday()

        for alarm in enabled_alarms:
            alarm_days = list(alarm.days or [])
            alarm_time = _parse_alarm_time(alarm.time)

            if alarm_time is None:
                continue

            if alarm_days:
                if weekday not in alarm_days:
                    continue
            elif day_index > 1:
                # Однократный будильник показываем только один раз.
                continue

            local_datetime = datetime.combine(local_date, alarm_time)

            if local_datetime <= local_now:
                continue

            if not alarm_days and any(
                item["alarm_id"] == alarm.id for item in items
            ):
                continue

            scheduled_for = local_datetime - offset

            items.append(
                {
                    "alarm_id": alarm.id,
                    "time": alarm.time,
                    "date": local_date,
                    "weekday": weekday,
                    "scheduled_for": scheduled_for,
                    "task": alarm.task,
                    "level": alarm.level,
                    "melody": alarm.melody,
                    "volume": alarm.volume,
                    "days": alarm_days,
                }
            )

            day_counts[local_date] += 1

    items.sort(key=lambda item: (item["scheduled_for"], item["alarm_id"]))

    times = [item["time"] for item in items]

    by_day = [
        {
            "date": day,
            "weekday": day.weekday(),
            "count": count,
        }
        for day, count in sorted(day_counts.items())
    ]

    summary = {
        "total": len(items),
        "active_alarms": len(enabled_alarms),
        "days_with_wakeups": sum(
            1 for count in day_counts.values() if count > 0
        ),
        "earliest_time": min(times) if times else None,
        "latest_time": max(times) if times else None,
        "average_time": _average_time(times),
        "next_wakeup": items[0] if items else None,
        "by_day": by_day,
    }

    return {
        "generated_at": now_utc,
        "window_start": window_start,
        "window_end": window_end,
        "days": days,
        "utc_offset_minutes": utc_offset_minutes,
        "items": items,
        "summary": summary,
    }
