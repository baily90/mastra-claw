import { useState, useEffect } from 'react'
import Login from './pages/Login'
import Chat from './pages/Chat'
import { getToken } from './lib/api'

export default function App() {
  const [authed, setAuthed] = useState(!!getToken())
  const [theme, setTheme] = useState<string>(() => localStorage.getItem('theme') || 'dark')

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    localStorage.setItem('theme', theme)
  }, [theme])

  useEffect(() => {
    const onStorage = () => setAuthed(!!getToken())
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  if (!authed) return <Login onAuthed={() => setAuthed(true)} />
  return <Chat onLogout={() => setAuthed(false)} theme={theme} onToggleTheme={() => setTheme(t => t === 'dark' ? 'light' : 'dark')} />
}
