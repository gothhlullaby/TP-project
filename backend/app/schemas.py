from typing import Literal
from datetime import date, datetime
from pydantic import (
    BaseModel,
    ConfigDict,
    EmailStr,
    Field,
    field_validator
)


class UserRegister(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)


class UserLogin(BaseModel):
    email: EmailStr
    password: str


class UserResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    email: EmailStr
    is_active: bool


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"


class PasswordResetRequest(BaseModel):
    email: EmailStr


class PasswordResetResponse(BaseModel):
    message: str
    reset_token: str | None = None
    expires_in_minutes: int | None = None


class PasswordResetConfirm(BaseModel):
    token: str = Field(min_length=16, max_length=255)
    new_password: str = Field(min_length=8, max_length=128)


class MessageResponse(BaseModel):
    message: str


class AlarmBase(BaseModel):
    time: str = Field(
        pattern=r"^([01]\d|2[0-3]):[0-5]\d$"
    )

    days: list[int] = Field(default_factory=list)

    task: Literal["Математика", "Ввод фразы"] = "Математика"

    level: Literal["лёгкая", "средняя", "сложная"] = "средняя"

    melody: str = Field(
        default="Утренний свет",
        max_length=100
    )

    volume: int = Field(
        default=70,
        ge=0,
        le=100
    )

    enabled: bool = True

    @field_validator("days")
    @classmethod
    def validate_days(cls, days):
        if any(day < 0 or day > 6 for day in days):
            raise ValueError(
                "Дни недели должны быть от 0 до 6"
            )

        if len(days) != len(set(days)):
            raise ValueError(
                "Дни недели не должны повторяться"
            )

        return days


class AlarmCreate(AlarmBase):
    pass


class AlarmUpdate(AlarmBase):
    pass


class AlarmResponse(AlarmBase):
    model_config = ConfigDict(from_attributes=True)

    id: int

# Схема выдаваемого задания
class TaskChallengeResponse(BaseModel):
    id: int
    task_type: Literal["math", "phrase"]
    level: Literal["лёгкая", "средняя", "сложная"]
    question: str
    created_at: datetime


# Для Насти: схема задания в списке заданий пользователя.
# Схема задания в списке заданий пользователя
class TaskChallengeListItem(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    alarm_id: int
    task_type: Literal["math", "phrase"]
    level: str
    question: str
    is_completed: bool
    created_at: datetime


# Для Насти: ответ со списком заданий и общим количеством.
class TaskChallengeListResponse(BaseModel):
    tasks: list[TaskChallengeListItem]
    total: int


# Схема отправки математического ответа
class MathAnswer(BaseModel):
    challenge_id: int
    answer: str = Field(min_length=1, max_length=255)
    response_time_seconds: float | None = Field(
        default=None,
        ge=0
    )


# Схема отправки фразы
class PhraseAnswer(BaseModel):
    challenge_id: int
    answer: str = Field(min_length=1, max_length=255)
    response_time_seconds: float | None = Field(
        default=None,
        ge=0
    )


# Схема результата проверки задания
class TaskCheckResponse(BaseModel):
    challenge_id: int
    result_id: int
    is_correct: bool
    message: str
    correct_answer: str | None = None


# Схема сохранённого результата
class TaskResultResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    user_id: int
    alarm_id: int
    challenge_id: int
    task_type: str
    level: str
    is_correct: bool
    response_time_seconds: float | None
    created_at: datetime


# Схема общей статистики
class StatisticsResponse(BaseModel):
    total_tasks: int
    correct_tasks: int
    incorrect_tasks: int
    accuracy_percent: float
    average_response_time_seconds: float | None


# Схема истории выполнения заданий
class StatisticsHistoryResponse(BaseModel):
    results: list[TaskResultResponse]
    total: int


# Элемент графика пробуждения
class WakeUpScheduleItem(BaseModel):
    alarm_id: int
    time: str
    date: date
    weekday: int
    scheduled_for: datetime
    task: str
    level: str
    melody: str
    volume: int
    days: list[int]


# Сводка по одному дню графика
class WakeUpScheduleDay(BaseModel):
    date: date
    weekday: int
    count: int


# Общая сводка графика пробуждения
class WakeUpScheduleSummary(BaseModel):
    total: int
    active_alarms: int
    days_with_wakeups: int
    earliest_time: str | None
    latest_time: str | None
    average_time: str | None
    next_wakeup: WakeUpScheduleItem | None
    by_day: list[WakeUpScheduleDay]


# Ответ с графиком пробуждения
class WakeUpScheduleResponse(BaseModel):
    generated_at: datetime
    window_start: date
    window_end: date
    days: int
    utc_offset_minutes: int
    items: list[WakeUpScheduleItem]
    summary: WakeUpScheduleSummary