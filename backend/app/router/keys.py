"""key 管理路由：列表 / 绑定 / 设默认 / 解绑（默认顺延）。"""

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import update
from sqlalchemy.orm import Session

from ..config import get_settings
from ..database import get_db
from ..deps import get_current_user
from ..models import APIKey, User
from ..schemas import KeyCreate, KeyOut, KeyUpdate
from ..security import encrypt_key

router = APIRouter(
    prefix="/api/keys", tags=["keys"], dependencies=[Depends(get_current_user)]
)


def _get_owned_key(kid: int, user: User, db: Session) -> APIKey:
    key = db.get(APIKey, kid)
    if key is None or key.user_id != user.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="key 不存在")
    return key


@router.get("", response_model=list[KeyOut])
def list_keys(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return (
        db.query(APIKey)
        .filter(APIKey.user_id == user.id)
        .order_by(APIKey.created_at.asc())
        .all()
    )


@router.post("", status_code=status.HTTP_201_CREATED, response_model=KeyOut)
def bind_key(
    body: KeyCreate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """绑定新 key。用户尚无任何 key 时自动设为默认。"""
    secret = get_settings().secret_key
    has_any = db.query(APIKey).filter(APIKey.user_id == user.id).first()
    key = APIKey(
        user_id=user.id,
        key_encrypted=encrypt_key(body.key, secret),
        label=body.label,
        # 首个 key → 默认(True)；后续 key → 非默认(None，保证唯一约束只约束默认行)
        is_default=True if has_any is None else None,
    )
    db.add(key)
    db.commit()
    db.refresh(key)
    return key


@router.patch("/{kid}", response_model=KeyOut)
def update_key(
    kid: int,
    body: KeyUpdate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    key = _get_owned_key(kid, user, db)
    if body.label is not None:
        key.label = body.label
    if body.is_default:
        # 把该用户全部 key 的 is_default 清空，再仅置目标为默认
        db.execute(update(APIKey).where(APIKey.user_id == user.id).values(is_default=None))
        key.is_default = True
    db.commit()
    db.refresh(key)
    return key


@router.delete("/{kid}", status_code=status.HTTP_204_NO_CONTENT)
def delete_key(
    kid: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    key = _get_owned_key(kid, user, db)
    was_default = key.is_default
    db.delete(key)
    db.commit()
    # 若删掉的是默认 key 且仍有其他 key，未默认的最早一个成为默认
    if was_default:
        next_key = (
            db.query(APIKey)
            .filter(APIKey.user_id == user.id, APIKey.is_default.is_(None))
            .order_by(APIKey.created_at.asc())
            .first()
        )
        if next_key is not None:
            next_key.is_default = True
            db.commit()
