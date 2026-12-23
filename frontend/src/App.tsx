import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { AuthProvider } from './store/auth'
import { ConversationsProvider } from './store/convo'
import Chat from './pages/Chat'
import Login from './pages/Login'
import Register from './pages/Register'

function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <ConversationsProvider>
          <div className="app" data-testid="app-shell">
          <header className="app-header">
            <span className="brand">DeepSeek Chat</span>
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
