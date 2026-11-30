
import random
import re
from decimal import Decimal, InvalidOperation

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from ..database import get_db
from ..dependencies import get_current_user
from ..models import (
    Alarm,
    AlarmOccurrence,
    TaskChallenge,
    TaskResult,
    User,
    utcnow
)
from ..schemas import (
    TaskChallengeListResponse,
    TaskChallengeResponse,
    MathAnswer,
    PhraseAnswer,
    TaskCheckResponse
)


router = APIRouter(
    prefix="/tasks",
    tags=["Tasks"]
)


# Грамматические задания: предложение с ошибкой -> правильный вариант.
GRAMMAR_TASKS = {
    "лёгкая": (
        ("Он пошол в школу.", "Он пошёл в школу."),
        ("Я незнаю этого слова.", "Я не знаю этого слова."),
        ("Это мой новая книга.", "Это моя новая книга."),
        ("У меня нет время.", "У меня нет времени."),
        ("Она купила новый платье.", "Она купила новое платье."),
        ("Мы живём в большом дом.", "Мы живём в большом доме."),
        ("Я вижу красивую девушка.", "Я вижу красивую девушку."),
        ("Она читает интересный книга.", "Она читает интересную книгу."),
        ("Я хочу стать врач.", "Я хочу стать врачом."),
        ("Он купил новая машина.", "Он купил новую машину."),
        ("Мы идём в школа.", "Мы идём в школу."),
        ("У него есть красивый собака.", "У него есть красивая собака."),
    ),
    "средняя": (
        ("На столе лежит книги.", "На столе лежат книги."),
        ("Он пришёл с школы.", "Он пришёл из школы."),
        ("Мы говорили о новый фильм.", "Мы говорили о новом фильме."),
        ("Я горжусь свой брат.", "Я горжусь своим братом."),
        (
            "Она подарила мне интересная книга.",
            "Она подарила мне интересную книгу."
        ),
        ("Он не пришёл из-за дождь.", "Он не пришёл из-за дождя."),
        ("Мы встретились в центр города.", "Мы встретились в центре города."),
        ("Я хочу поехать в Москва.", "Я хочу поехать в Москву."),
        ("Он был в школа вчера.", "Он был в школе вчера."),
        (
            "Я не могу привыкнуть с этому шуму.",
            "Я не могу привыкнуть к этому шуму."
        ),
        ("Она интересуется историю.", "Она интересуется историей."),
        ("Она гордится своей работы.", "Она гордится своей работой."),
        ("Он увлекается музыка.", "Он увлекается музыкой."),
    ),
    "сложная": (
        (
            "Он поступил в университет благодаря родителей.",
            "Он поступил в университет благодаря родителям."
        ),
        (
            "Несмотря на дождя, мы пошли гулять.",
            "Несмотря на дождь, мы пошли гулять."
        ),
        ("Я сделал это ради тебе.", "Я сделал это ради тебя."),
        (
            "Он был занят подготовка к экзамену.",
            "Он был занят подготовкой к экзамену."
        ),
        (
            "Мы обсудили результаты исследование.",
            "Мы обсудили результаты исследования."
        ),
        (
            "Он отличается от своих друзьях.",
            "Он отличается от своих друзей."
        ),
        ("Я удивлён его успехов.", "Я удивлён его успехами."),
        (
            "Мы должны были встретится раньше.",
            "Мы должны были встретиться раньше."
        ),
        (
            "Он не только прочитал книгу, а и написал отзыв.",
            "Он не только прочитал книгу, но и написал отзыв."
        ),
        (
            "Вопреки прогноза, дождь прекратился.",
            "Вопреки прогнозу, дождь прекратился."
        ),
        (
            "Согласно расписания, урок начнётся в девять.",
            "Согласно расписанию, урок начнётся в девять."
        ),
        (
            "Он поступил вопреки советов родителей.",
            "Он поступил вопреки советам родителей."
        ),
    ),
}


def get_owned_alarm(
    alarm_id: int,
    user: User,
    db: Session
) -> Alarm:
    alarm = db.query(Alarm).filter(
        Alarm.id == alarm_id,
        Alarm.user_id == user.id
    ).first()

    if alarm is None:
        raise HTTPException(
            status_code=404,
            detail="Alarm not found"
        )

    return alarm


def generate_math_task(level: str) -> tuple[str, str]:
    if level == "лёгкая":
        operation = random.choice(["+", "-"])
        a = random.randint(1, 20)
        b = random.randint(1, 20)

        if operation == "-":
            a, b = max(a, b), min(a, b)
            answer = a - b
        else:
            answer = a + b

    elif level == "сложная":
        operation = random.choice(["+", "-", "*", "/"])

        if operation == "*":
            a = random.randint(2, 12)
            b = random.randint(3, 9)
            answer = a * b

        elif operation == "/":
            b = random.randint(2, 9)
            answer = random.randint(2, 12)
            a = b * answer

        elif operation == "-":
            a = random.randint(20, 99)
            b = random.randint(1, a)
            answer = a - b

        else:
            a = random.randint(10, 60)
            b = random.randint(10, 39)
            answer = a + b

    else:
        operation = random.choice(["+", "-", "*"])
        a = random.randint(2, 50)
        b = random.randint(2, 50)

        if operation == "+":
            answer = a + b

        elif operation == "-":
            a, b = max(a, b), min(a, b)
            answer = a - b

        else:
            a = random.randint(2, 12)
            b = random.randint(2, 9)
            answer = a * b

    question = f"{a} {operation} {b}"

    return question, str(answer)


def generate_grammar_task(level: str) -> tuple[str, str]:
    tasks = GRAMMAR_TASKS.get(
        level,
        GRAMMAR_TASKS["средняя"]
    )

    error_sentence, correct_sentence = random.choice(tasks)

    return error_sentence, correct_sentence


def normalize_grammar(value: str) -> str:
    text = value.casefold().replace("ё", "е").replace("—", "-")
    text = re.sub(r"\s+", " ", text).strip()
    text = re.sub(r"\s+([,.;:!?])", r"\1", text)

    # Финальную точку можно не ставить.
    return text.rstrip(" .")


def check_math_answer(
    user_answer: str,
    correct_answer: str
) -> bool:
    try:
        return Decimal(user_answer.strip()) == Decimal(correct_answer)
    except (InvalidOperation, ValueError):
        return False


def get_active_occurrence(
    alarm: Alarm,
    user: User,
    db: Session
) -> AlarmOccurrence | None:
    return (
        db.query(AlarmOccurrence)
        .filter(
            AlarmOccurrence.alarm_id == alarm.id,
            AlarmOccurrence.user_id == user.id,
            AlarmOccurrence.status == "ringing"
        )
        .order_by(AlarmOccurrence.started_at.desc())
        .first()
    )


def get_or_create_challenge(
    alarm: Alarm,
    user: User,
    task_type: str,
    db: Session
) -> TaskChallenge:
    """
    Если для активного срабатывания уже существует задание,
    возвращаем его.

    Новое задание создаём только при отсутствии активного задания.
    """

    occurrence = get_active_occurrence(
        alarm,
        user,
        db
    )

    if occurrence is not None and occurrence.challenge_id is not None:
        existing_challenge = db.query(TaskChallenge).filter(
            TaskChallenge.id == occurrence.challenge_id,
            TaskChallenge.user_id == user.id,
            TaskChallenge.alarm_id == alarm.id,
            TaskChallenge.task_type == task_type
        ).first()

        if existing_challenge is not None:
            if not existing_challenge.is_completed:
                return existing_challenge

            raise HTTPException(
                status_code=409,
                detail="The active alarm occurrence has a completed task"
            )

        raise HTTPException(
            status_code=409,
            detail="The active alarm occurrence has an invalid task reference"
        )

    if task_type == "math":
        question, answer = generate_math_task(alarm.level)
    else:
        question, answer = generate_grammar_task(alarm.level)

    challenge = TaskChallenge(
        user_id=user.id,
        alarm_id=alarm.id,
        task_type=task_type,
        level=alarm.level,
        question=question,
        expected_answer=answer
    )

    db.add(challenge)
    db.flush()

    if occurrence is not None:
        occurrence.challenge_id = challenge.id

    db.commit()
    db.refresh(challenge)

    return challenge


def save_task_result(
    challenge: TaskChallenge,
    user: User,
    is_correct: bool,
    response_time_seconds: float | None,
    db: Session,
    correct_answer: str | None = None
) -> TaskCheckResponse:
    result = TaskResult(
        user_id=user.id,
        alarm_id=challenge.alarm_id,
        challenge_id=challenge.id,
        task_type=challenge.task_type,
        level=challenge.level,
        is_correct=is_correct,
        response_time_seconds=response_time_seconds
    )

    # Задание завершается только при правильном ответе.
    # При неправильном ответе пользователь может попробовать снова.
    if is_correct:
        challenge.is_completed = True

    db.add(result)

    if is_correct:
        alarm = db.query(Alarm).filter(
            Alarm.id == challenge.alarm_id,
            Alarm.user_id == user.id
        ).first()

        if alarm is not None:
            alarm.enabled = False

        occurrence = db.query(AlarmOccurrence).filter(
            AlarmOccurrence.alarm_id == challenge.alarm_id,
            AlarmOccurrence.user_id == user.id,
            AlarmOccurrence.challenge_id == challenge.id,
            AlarmOccurrence.status == "ringing"
        ).first()

        if occurrence is not None:
            occurrence.status = "completed"
            occurrence.completed_at = utcnow()

    db.commit()
    db.refresh(result)

    if is_correct:
        message = "Правильный ответ!"

    elif correct_answer:
        message = (
            f"Неправильный ответ. "
            f"Правильный вариант: {correct_answer}"
        )

    else:
        message = (
            "Неправильный ответ. "
            "Попробуйте ещё раз в следующий раз."
        )

    return TaskCheckResponse(
        challenge_id=challenge.id,
        result_id=result.id,
        is_correct=is_correct,
        message=message,
        correct_answer=correct_answer
    )


def get_owned_challenge(
    challenge_id: int,
    task_type: str,
    user: User,
    db: Session
) -> TaskChallenge:

    challenge = db.query(TaskChallenge).filter(
        TaskChallenge.id == challenge_id,
        TaskChallenge.user_id == user.id,
        TaskChallenge.task_type == task_type
    ).first()

    if challenge is None:
        raise HTTPException(
            status_code=404,
            detail="Task challenge not found"
        )

    if challenge.is_completed:
        raise HTTPException(
            status_code=400,
            detail="This task has already been completed"
        )

    return challenge


# Список заданий пользователя с фильтрацией и пагинацией.
@router.get(
    "",
    response_model=TaskChallengeListResponse
)
def get_task_list(
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    alarm_id: int | None = Query(default=None, ge=1),
    is_completed: bool | None = Query(default=None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    query = db.query(TaskChallenge).filter(
        TaskChallenge.user_id == current_user.id
    )

    if alarm_id is not None:
        query = query.filter(
            TaskChallenge.alarm_id == alarm_id
        )

    if is_completed is not None:
        query = query.filter(
            TaskChallenge.is_completed.is_(is_completed)
        )

    total = query.count()

    tasks = (
        query
        .order_by(
            TaskChallenge.created_at.desc(),
            TaskChallenge.id.desc()
        )
        .offset(offset)
        .limit(limit)
        .all()
    )

    return TaskChallengeListResponse(
        tasks=tasks,
        total=total
    )


@router.get(
    "/math",
    response_model=TaskChallengeResponse
)
def get_math_task(
    alarm_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    alarm = get_owned_alarm(
        alarm_id,
        current_user,
        db
    )

    if alarm.task != "Математика":
        raise HTTPException(
            status_code=400,
            detail="This alarm does not use math tasks"
        )

    challenge = get_or_create_challenge(
        alarm,
        current_user,
        "math",
        db
    )

    return TaskChallengeResponse(
        id=challenge.id,
        task_type="math",
        level=challenge.level,
        question=challenge.question,
        created_at=challenge.created_at
    )


@router.post(
    "/math/check",
    response_model=TaskCheckResponse
)
def check_math_task(
    answer_data: MathAnswer,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    challenge = get_owned_challenge(
        answer_data.challenge_id,
        "math",
        current_user,
        db
    )

    is_correct = check_math_answer(
        answer_data.answer,
        challenge.expected_answer
    )

    return save_task_result(
        challenge,
        current_user,
        is_correct,
        answer_data.response_time_seconds,
        db,
        correct_answer=(
            None if is_correct else challenge.expected_answer
        )
    )


@router.get(
    "/phrase",
    response_model=TaskChallengeResponse
)
def get_phrase_task(
    alarm_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    alarm = get_owned_alarm(
        alarm_id,
        current_user,
        db
    )

    if alarm.task != "Ввод фразы":
        raise HTTPException(
            status_code=400,
            detail="This alarm does not use grammar tasks"
        )

    challenge = get_or_create_challenge(
        alarm,
        current_user,
        "phrase",
        db
    )

    return TaskChallengeResponse(
        id=challenge.id,
        task_type="phrase",
        level=challenge.level,
        question=challenge.question,
        created_at=challenge.created_at
    )


@router.post(
    "/phrase/check",
    response_model=TaskCheckResponse
)
def check_phrase_task(
    answer_data: PhraseAnswer,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    challenge = get_owned_challenge(
        answer_data.challenge_id,
        "phrase",
        current_user,
        db
    )

    is_correct = (
        normalize_grammar(answer_data.answer)
        == normalize_grammar(challenge.expected_answer)
    )

    return save_task_result(
        challenge,
        current_user,
        is_correct,
        answer_data.response_time_seconds,
        db,
        correct_answer=(
            None if is_correct else challenge.expected_answer
        )
    )
