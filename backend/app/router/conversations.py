"""会话管理路由：列表 / 新建 / 重命名 / 就地改设置 / 删除。"""

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from ..database import get_db
from ..deps import get_current_user
from ..models import Conversation, User
from ..schemas import ConversationCreate, ConversationOut, ConversationUpdate

router = APIRouter(
    prefix="/api/conversations", tags=["conversations"], dependencies=[Depends(get_current_user)]
)


def _get_owned_conversation(cid: int, user: User, db: Session) -> Conversation:
    """按 id 取属于当前用户的会话；不存在或不属于该用户 → 404。"""
    conv = db.get(Conversation, cid)
    if conv is None or conv.user_id != user.id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="会话不存在"
        )
    return conv


@router.get("", response_model=list[ConversationOut])
def list_conversations(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return (
        db.query(Conversation)
        .filter(Conversation.user_id == user.id)
        .order_by(Conversation.updated_at.desc())
        .all()
    )


@router.post("", status_code=status.HTTP_201_CREATED, response_model=ConversationOut)
def create_conversation(
    body: ConversationCreate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    conv = Conversation(
        user_id=user.id,
        title=body.title if body.title else "新会话",
        model=body.model,
        thinking=body.thinking,
        search=body.search,
    )
    db.add(conv)
    db.commit()
    db.refresh(conv)
    return conv


@router.patch("/{cid}", response_model=ConversationOut)
def update_conversation(
    cid: int,
    body: ConversationUpdate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    conv = _get_owned_conversation(cid, user, db)
    data = body.model_dump(exclude_unset=True)
    for field, value in data.items():
        setattr(conv, field, value)
    db.commit()
    db.refresh(conv)
    return conv


@router.delete("/{cid}", status_code=status.HTTP_204_NO_CONTENT)
def delete_conversation(
    cid: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    conv = _get_owned_conversation(cid, user, db)
    db.delete(conv)  # 级联删消息（relationship cascade）
    db.commit()
