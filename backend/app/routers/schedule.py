from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from ..database import get_db
from ..dependencies import get_current_user
from ..models import Alarm, User, utcnow
from ..schemas import WakeUpScheduleResponse
from ..wake_schedule import build_wakeup_schedule


router = APIRouter(
    prefix="/schedule",
    tags=["Wake-up schedule"]
)


@router.get(
    "",
    response_model=WakeUpScheduleResponse
)
def get_wakeup_schedule(
    days: int = Query(default=7, ge=1, le=14),
    utc_offset_minutes: int = Query(default=0, ge=-840, le=840),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    alarms = (
        db.query(Alarm)
        .filter(Alarm.user_id == current_user.id)
        .order_by(Alarm.time)
        .all()
    )

    return build_wakeup_schedule(
        alarms=alarms,
        now_utc=utcnow(),
        days=days,
        utc_offset_minutes=utc_offset_minutes
    )
