import type { ChatMessage } from '../types'
import Markdown from './Markdown'
import ThinkingBlock from './ThinkingBlock'

/** Renders a single user/assistant message, with thinking separated from the answer. */
export default function MessageBubble({ message }: { message: ChatMessage }) {
  const isUser = message.role === 'user'
  return (
    <div className={`message ${isUser ? 'message-user' : 'message-assistant'}`}>
      <div className="message-label">{isUser ? '你' : '助手'}</div>
      {message.reasoning_content ? (
        <ThinkingBlock reasoning={message.reasoning_content} />
      ) : null}
      <Markdown content={message.content} />
      {message.interrupted && <div className="interrupted-tag">已停止生成</div>}
    </div>
  )
}
