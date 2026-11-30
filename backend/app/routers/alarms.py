
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from ..database import get_db
from ..dependencies import get_current_user
from ..models import Alarm, AlarmOccurrence, User, utcnow
from ..schemas import AlarmCreate, AlarmUpdate, AlarmResponse


router = APIRouter(
    prefix="/alarms",
    tags=["Alarms"]
)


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
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Alarm not found"
        )

    return alarm


def ensure_not_ringing(
    alarm: Alarm,
    db: Session
) -> None:
    occurrence = db.query(AlarmOccurrence).filter(
        AlarmOccurrence.alarm_id == alarm.id,
        AlarmOccurrence.user_id == alarm.user_id,
        AlarmOccurrence.status == "ringing"
    ).first()

    if occurrence:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Cannot modify alarm while it is ringing. Solve the task first."
        )


@router.get(
    "",
    response_model=list[AlarmResponse]
)
def get_alarms(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    return (
        db.query(Alarm)
        .filter(Alarm.user_id == current_user.id)
        .order_by(Alarm.time)
        .all()
    )


@router.post(
    "",
    response_model=AlarmResponse,
    status_code=status.HTTP_201_CREATED
)
def create_alarm(
    alarm_data: AlarmCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    alarm = Alarm(
        user_id=current_user.id,
        **alarm_data.model_dump()
    )

    db.add(alarm)
    db.commit()
    db.refresh(alarm)

    return alarm


@router.get(
    "/active-occurrence"
)
def get_active_occurrence(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    occurrence = (
        db.query(AlarmOccurrence)
        .filter(
            AlarmOccurrence.user_id == current_user.id,
            AlarmOccurrence.status == "ringing"
        )
        .order_by(AlarmOccurrence.started_at.desc())
        .first()
    )

    if occurrence is None:
        return None

    return {
        "id": occurrence.id,
        "alarm_id": occurrence.alarm_id,
        "scheduled_for": occurrence.scheduled_for,
        "status": occurrence.status,
        "challenge_id": occurrence.challenge_id
    }


@router.post(
    "/{alarm_id}/trigger"
)
def trigger_alarm(
    alarm_id: int,
    scheduled_for: datetime,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    alarm = get_owned_alarm(
        alarm_id,
        current_user,
        db
    )

    if not alarm.enabled:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Alarm is disabled"
        )

    # Store timestamps as naive UTC, consistent with the models.
    if scheduled_for.tzinfo is not None:
        scheduled_for = scheduled_for.astimezone(
            timezone.utc
        ).replace(tzinfo=None)

    occurrence = db.query(AlarmOccurrence).filter(
        AlarmOccurrence.alarm_id == alarm.id,
        AlarmOccurrence.scheduled_for == scheduled_for
    ).first()

    if occurrence is None:
        occurrence = AlarmOccurrence(
            user_id=current_user.id,
            alarm_id=alarm.id,
            scheduled_for=scheduled_for,
            status="ringing",
            started_at=utcnow()
        )
        db.add(occurrence)
        db.commit()
        db.refresh(occurrence)

    return {
        "id": occurrence.id,
        "alarm_id": occurrence.alarm_id,
        "scheduled_for": occurrence.scheduled_for,
        "status": occurrence.status,
        "challenge_id": occurrence.challenge_id
    }


@router.get(
    "/{alarm_id}",
    response_model=AlarmResponse
)
def get_alarm(
    alarm_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    return get_owned_alarm(
        alarm_id,
        current_user,
        db
    )


@router.put(
    "/{alarm_id}",
    response_model=AlarmResponse
)
def update_alarm(
    alarm_id: int,
    alarm_data: AlarmUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    alarm = get_owned_alarm(
        alarm_id,
        current_user,
        db
    )

    ensure_not_ringing(alarm, db)

    for field, value in alarm_data.model_dump().items():
        setattr(alarm, field, value)

    db.commit()
    db.refresh(alarm)

    return alarm


@router.patch(
    "/{alarm_id}/toggle",
    response_model=AlarmResponse
)
def toggle_alarm(
    alarm_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    alarm = get_owned_alarm(
        alarm_id,
        current_user,
        db
    )

    ensure_not_ringing(alarm, db)

    alarm.enabled = not alarm.enabled

    db.commit()
    db.refresh(alarm)

    return alarm


@router.delete(
    "/{alarm_id}",
    status_code=status.HTTP_204_NO_CONTENT
)
def delete_alarm(
    alarm_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    alarm = get_owned_alarm(
        alarm_id,
        current_user,
        db
    )

    ensure_not_ringing(alarm, db)

    db.delete(alarm)
    db.commit()

    return None
