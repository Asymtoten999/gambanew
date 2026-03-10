import React, { useState, useEffect } from 'react'
import { supabase } from './supabaseClient'
import Login from './components/Login'
import Dashboard from './components/Dashboard'
import RoomDetail from './components/RoomDetail'
import Winnings from './components/Winnings'

function App() {
  const [session, setSession] = useState(null)
  const [loading, setLoading] = useState(true)
  const [currentView, setCurrentView] = useState('dashboard') // dashboard, room, winnings
  const [currentRoom, setCurrentRoom] = useState(null)

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session)
      setLoading(false)
    })

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session)
    })

    return () => subscription.unsubscribe()
  }, [])

  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-blue-100 via-white to-gray-50 flex items-center justify-center">
        <div className="text-2xl font-semibold text-gray-700">Loading...</div>
      </div>
    )
  }

  if (!session) {
    return <Login />
  }

  if (currentView === 'winnings') {
    return (
      <Winnings
        session={session}
        onBack={() => setCurrentView('dashboard')}
        onLogout={() => {
          supabase.auth.signOut()
          setCurrentView('dashboard')
        }}
      />
    )
  }

  if (currentView === 'room' && currentRoom) {
    return (
      <RoomDetail
        roomId={currentRoom}
        session={session}
        onBack={() => {
          setCurrentView('dashboard')
          setCurrentRoom(null)
        }}
      />
    )
  }

  return (
    <Dashboard
      session={session}
      onRoomSelect={(roomId) => {
        setCurrentRoom(roomId)
        setCurrentView('room')
      }}
      onWinningsClick={() => setCurrentView('winnings')}
      onLogout={() => {
        supabase.auth.signOut()
      }}
    />
  )
}

export default App