
import logging
from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..database import get_db
from ..dependencies import get_current_user
from ..email_service import send_password_reset_email
from ..models import PasswordResetToken, User, utcnow
from ..schemas import (
    MessageResponse,
    PasswordResetConfirm,
    PasswordResetRequest,
    PasswordResetResponse,
    UserLogin,
    UserRegister,
    UserResponse,
    TokenResponse
)
from ..security import (
    create_access_token,
    generate_password_reset_token,
    get_password_reset_token_expire_minutes,
    hash_password,
    hash_password_reset_token,
    verify_password
)

logger = logging.getLogger(__name__)

router = APIRouter(
    prefix="/auth",
    tags=["Authentication"]
)


@router.post(
    "/register",
    response_model=UserResponse,
    status_code=status.HTTP_201_CREATED
)
def register(
    user_data: UserRegister,
    db: Session = Depends(get_db)
):
    existing_user = db.query(User).filter(
        User.email == user_data.email
    ).first()

    if existing_user:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="User with this email already exists"
        )

    user = User(
        email=user_data.email,
        hashed_password=hash_password(user_data.password)
    )

    db.add(user)

    try:
        db.commit()
        db.refresh(user)
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="User with this email already exists"
        )

    return user


@router.post(
    "/login",
    response_model=TokenResponse
)
def login(
    user_data: UserLogin,
    db: Session = Depends(get_db)
):
    user = db.query(User).filter(
        User.email == user_data.email
    ).first()

    if (
        user is None
        or not verify_password(
            user_data.password,
            user.hashed_password
        )
    ):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect email or password"
        )

    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="User account is inactive"
        )

    access_token = create_access_token(user.id)

    return {
        "access_token": access_token,
        "token_type": "bearer"
    }


@router.post(
    "/forgot-password",
    response_model=PasswordResetResponse
)
def forgot_password(
    request_data: PasswordResetRequest,
    db: Session = Depends(get_db)
):
    expires_in_minutes = get_password_reset_token_expire_minutes()

    response = PasswordResetResponse(
        message=(
            "Если аккаунт с таким email существует, "
            "мы отправили письмо со ссылкой для восстановления пароля."
        ),
        expires_in_minutes=expires_in_minutes
    )

    user = db.query(User).filter(
        User.email == request_data.email
    ).first()

    # Не раскрываем, существует ли аккаунт с таким email.
    if user is None or not user.is_active:
        return response

    token = generate_password_reset_token()

    # У пользователя может быть только один активный токен.
    db.query(PasswordResetToken).filter(
        PasswordResetToken.user_id == user.id,
        PasswordResetToken.used_at.is_(None)
    ).delete(synchronize_session=False)

    reset_token = PasswordResetToken(
        user_id=user.id,
        token_hash=hash_password_reset_token(token),
        expires_at=utcnow() + timedelta(minutes=expires_in_minutes)
    )

    db.add(reset_token)
    db.commit()

    try:
        send_password_reset_email(
            recipient_email=user.email,
            reset_token=token,
            expires_in_minutes=expires_in_minutes
        )
    except Exception:
        logger.exception(
            "Не удалось отправить письмо восстановления пароля для %s",
            user.email
        )

        # Если письмо не ушло, не оставляем «висящий» активный токен.
        db.delete(reset_token)
        db.commit()

    return response


@router.post(
    "/reset-password",
    response_model=MessageResponse
)
def reset_password(
    reset_data: PasswordResetConfirm,
    db: Session = Depends(get_db)
):
    token_hash = hash_password_reset_token(reset_data.token)

    reset_token = db.query(PasswordResetToken).filter(
        PasswordResetToken.token_hash == token_hash,
        PasswordResetToken.used_at.is_(None)
    ).first()

    if reset_token is None or reset_token.expires_at < utcnow():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Ссылка для восстановления недействительна или истекла"
        )

    user = db.query(User).filter(
        User.id == reset_token.user_id
    ).first()

    if user is None or not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Не удалось восстановить пароль для этого аккаунта"
        )

    now = utcnow()

    user.hashed_password = hash_password(reset_data.new_password)
    reset_token.used_at = now

    # Остальные активные токены пользователя становятся недействительными.
    db.query(PasswordResetToken).filter(
        PasswordResetToken.user_id == user.id,
        PasswordResetToken.id != reset_token.id,
        PasswordResetToken.used_at.is_(None)
    ).update(
        {"used_at": now},
        synchronize_session=False
    )

    db.commit()

    return {
        "message": (
            "Пароль успешно изменён. "
            "Теперь можно войти с новым паролем."
        )
    }


@router.get(
    "/me",
    response_model=UserResponse
)
def get_me(
    current_user: User = Depends(get_current_user)
):
    return current_user
