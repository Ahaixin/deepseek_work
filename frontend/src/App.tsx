import { Link } from 'react-router-dom'
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { AuthProvider, useAuth } from './store/auth'
import { ConversationsProvider } from './store/convo'
import Chat from './pages/Chat'
import Login from './pages/Login'
import Register from './pages/Register'

function HeaderAccount() {
  const { user, token, logout } = useAuth()
  if (!token) {
    return (
      <nav className="auth-nav">
        <Link to="/login">登录</Link>
        <Link to="/register">注册</Link>
      </nav>
    )
  }
  return (
    <nav className="auth-nav">
      <span className="auth-user">{user?.username ?? '已登录'}</span>
      <button type="button" className="auth-logout" onClick={logout}>
        登出
      </button>
    </nav>
  )
}

function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <ConversationsProvider>
          <div className="app" data-testid="app-shell">
          <header className="app-header">
            <span className="brand">DeepSeek Chat</span>
            <HeaderAccount />
          </header>
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route path="/register" element={<Register />} />
            <Route path="/" element={<Chat />} />
          </Routes>
          </div>
        </ConversationsProvider>
      </AuthProvider>
    </BrowserRouter>
  )
}

export default App
