import React, { useEffect, useMemo, useState } from 'react'
import { supabase } from '../supabaseClient'

function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  let out = ''
  for (let i = 0; i < 6; i++) out += chars[Math.floor(Math.random() * chars.length)]
  return out
}

export default function Dashboard({ session, onRoomSelect, onWinningsClick, onLogout }) {
  const username = useMemo(() => {
    const meta = session?.user?.user_metadata
    const email = session?.user?.email
    return meta?.username || (email ? email.split('@')[0] : 'user')
  }, [session])
  const userId = session?.user?.id

  const [rooms, setRooms] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const [createDescription, setCreateDescription] = useState('')
  const [creating, setCreating] = useState(false)

  const [joinCode, setJoinCode] = useState('')
  const [joining, setJoining] = useState(false)

  // Username editing state
  const [editingUsername, setEditingUsername] = useState(false)
  const [newUsername, setNewUsername] = useState(username)

  // Function to update username
  const updateUsername = async () => {
    if (!newUsername.trim() || newUsername === username) {
      setEditingUsername(false)
      return
    }

    try {
      const { error } = await supabase.auth.updateUser({
        data: { username: newUsername.trim() }
      })

      if (error) throw error
      
      alert('Username updated! Please refresh the page.')
      setEditingUsername(false)
      window.location.reload()
    } catch (err) {
      console.error('Error updating username:', err)
      alert('Failed to update username')
    }
  }

  const loadRooms = async () => {
    setError('')
    setLoading(true)
    try {
      if (!userId) throw new Error('No valid user ID found')

      const { data: hostedRooms, error: hostedError } = await supabase
        .from('rooms')
        .select('*')
        .eq('host_id', userId)
      if (hostedError) throw hostedError

      const { data: memberRows, error: membersError } = await supabase
        .from('members')
        .select('room_id')
        .eq('username', username)
      if (membersError) throw membersError

      const roomIds = Array.from(new Set((memberRows || []).map((r) => r.room_id).filter(Boolean)))
      let memberRooms = []
      if (roomIds.length > 0) {
        const { data, error: memberRoomsError } = await supabase.from('rooms').select('*').in('id', roomIds)
        if (memberRoomsError) throw memberRoomsError
        memberRooms = data || []
      }

      const byId = new Map()
      for (const r of hostedRooms || []) byId.set(r.id, r)
      for (const r of memberRooms || []) byId.set(r.id, r)
      const merged = Array.from(byId.values())
      merged.sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
      setRooms(merged)
    } catch (err) {
      setError(err?.message ?? 'Failed to load rooms')
    } finally {
      setLoading(false)
    }
  }

  const ensureMemberRow = async (roomId) => {
    if (!username) throw new Error('Invalid username')
    const { data: existing, error: existingError } = await supabase
      .from('members')
      .select('id')
      .eq('room_id', roomId)
      .eq('username', username)
      .maybeSingle()
    if (existingError) throw existingError
    if (existing?.id) return

    const { error: insertError } = await supabase.from('members').insert({
      room_id: roomId,
      username,
      balance: 0,
      initial_bet: 0,
    })
    if (insertError) throw insertError
  }

  const createRoom = async () => {
    setError('')

    if (!userId) {
      setError('You must be signed in to create a room.')
      return
    }

    const description = createDescription.trim()
    if (!description) {
      setError('Room description is required')
      return
    }

    setCreating(true)
    try {
      const roomCode = generateRoomCode()
      const { data: created, error: createError } = await supabase
        .from('rooms')
        .insert({
          host_id: userId,
          room_code: roomCode,
          description,
          status: 'betting',
        })
        .select('*')
        .single()
      if (createError) throw createError

      await ensureMemberRow(created.id)

      setCreateDescription('')
      await loadRooms()
      onRoomSelect?.(created.id)
    } catch (err) {
      setError(err?.message ?? 'Failed to create room')
    } finally {
      setCreating(false)
    }
  }

  const joinRoom = async () => {
    setError('')
    const code = joinCode.trim().toUpperCase()
    if (!code) {
      setError('Enter a room code')
      return
    }

    setJoining(true)
    try {
      const { data: room, error: roomError } = await supabase
        .from('rooms')
        .select('*')
        .eq('room_code', code)
        .single()
      if (roomError) throw roomError

      await ensureMemberRow(room.id)
      setJoinCode('')
      await loadRooms()
      onRoomSelect?.(room.id)
    } catch (err) {
      setError(err?.message ?? 'Failed to join room')
    } finally {
      setJoining(false)
    }
  }

  const deleteRoom = async (roomId) => {
    if (!window.confirm('Delete this room?')) return
    
    try {
      await supabase.from('members').delete().eq('room_id', roomId)
      await supabase.from('rooms').delete().eq('id', roomId)
      loadRooms()
    } catch (err) {
      console.error('Error deleting room:', err)
      setError('Failed to delete room')
    }
  }

  useEffect(() => {
    loadRooms()
  }, [username])

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-100 via-white to-gray-50">
      <div className="max-w-5xl mx-auto p-4 md:p-6">
        {/* Header */}
        <div className="bg-white/70 backdrop-blur-xl rounded-2xl shadow-xl p-6 mb-6 flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
          <div>
            <h1 className="text-3xl font-bold text-gray-900">Dashboard</h1>
            {editingUsername ? (
              <div className="flex items-center gap-2 mt-2">
                <input
                  type="text"
                  value={newUsername}
                  onChange={(e) => setNewUsername(e.target.value)}
                  className="px-3 py-1 border-2 border-blue-400 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  placeholder="New username"
                />
                <button
                  onClick={updateUsername}
                  className="px-3 py-1 bg-green-600 text-white text-sm font-bold rounded-lg hover:bg-green-700"
                >
                  Save
                </button>
                <button
                  onClick={() => {
                    setEditingUsername(false)
                    setNewUsername(username)
                  }}
                  className="px-3 py-1 bg-gray-300 text-gray-800 text-sm font-bold rounded-lg hover:bg-gray-400"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <p className="text-gray-600">
                Signed in as{' '}
                <button
                  onClick={() => setEditingUsername(true)}
                  className="font-semibold text-blue-600 hover:text-blue-800 hover:underline"
                >
                  {username}
                </button>
              </p>
            )}
          </div>
          <div className="flex items-center gap-3">
            <button
              onClick={onWinningsClick}
              className="px-6 py-3 rounded-xl bg-green-600 text-white font-bold hover:bg-green-700 transition"
            >
              💰 Winnings
            </button>
            <button
              onClick={onLogout}
              className="px-4 py-3 rounded-xl bg-gray-900 text-white font-bold hover:bg-black transition"
            >
              Log out
            </button>
          </div>
        </div>

        {error && <div className="bg-red-50 border-2 border-red-200 text-red-800 rounded-2xl p-4 mb-6 font-semibold">{error}</div>}

        {/* Create & Join Rooms */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white/70 backdrop-blur-xl rounded-2xl shadow-xl p-6">
            <h2 className="font-bold text-2xl mb-4 text-gray-900">Create a room</h2>
            <div className="space-y-3">
              <textarea
                value={createDescription}
                onChange={(e) => setCreateDescription(e.target.value)}
                placeholder="Room description"
                rows={3}
                className="w-full px-4 py-3 border-2 border-gray-300 rounded-xl text-lg focus:outline-none focus:ring-4 focus:ring-blue-400"
              />
              <button
                onClick={createRoom}
                disabled={creating}
                className="w-full py-4 bg-blue-600 text-white text-lg font-bold rounded-xl hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition"
              >
                {creating ? 'Creating…' : 'Create room'}
              </button>
            </div>
          </div>

          <div className="bg-white/70 backdrop-blur-xl rounded-2xl shadow-xl p-6">
            <h2 className="font-bold text-2xl mb-4 text-gray-900">Join a room</h2>
            <div className="space-y-3">
              <input
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                placeholder="Enter code (e.g. A1B2C3)"
                className="w-full px-4 py-3 border-2 border-gray-300 rounded-xl text-lg focus:outline-none focus:ring-4 focus:ring-blue-400 font-mono tracking-wider"
              />
              <button
                onClick={joinRoom}
                disabled={joining}
                className="w-full py-4 bg-green-600 text-white text-lg font-bold rounded-xl hover:bg-green-700 disabled:opacity-50 disabled:cursor-not-allowed transition"
              >
                {joining ? 'Joining…' : 'Join room'}
              </button>
            </div>
          </div>
        </div>

        {/* Your rooms */}
        <div className="bg-white/70 backdrop-blur-xl rounded-2xl shadow-xl p-6 mt-6">
          <div className="flex items-center justify-between gap-4 mb-4">
            <h2 className="font-bold text-2xl text-gray-900">Your rooms</h2>
            <button
              onClick={loadRooms}
              className="px-4 py-2 rounded-xl border-2 border-gray-300 font-bold text-gray-800 hover:bg-white transition"
            >
              Refresh
            </button>
          </div>

          {loading ? (
            <p className="text-gray-600 font-semibold">Loading…</p>
          ) : rooms.length === 0 ? (
            <p className="text-gray-600">No rooms yet. Create one or join with a code.</p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {rooms.map((room) => (
                <div
                  key={room.id}
                  className="text-left border-2 border-gray-200 rounded-2xl p-5 hover:border-blue-300 hover:bg-white/60 transition"
                >
                  <button
                    onClick={() => onRoomSelect?.(room.id)}
                    className="w-full text-left"
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div className="min-w-0 flex-1">
                        <p className="text-xl font-bold text-gray-900 truncate">
                          {room.description || 'Untitled room'}
                        </p>
                        <p className="text-sm text-gray-500 mt-3">
                          Code: <span className="font-mono font-bold">{room.room_code ?? '—'}</span>
                        </p>
                      </div>
                      <span
                        className={`shrink-0 px-3 py-2 rounded-full text-sm font-bold ${
                          room.status === 'betting'
                            ? 'bg-green-100 text-green-800'
                            : room.status === 'started'
                              ? 'bg-orange-100 text-orange-800'
                              : 'bg-gray-100 text-gray-800'
                        }`}
                      >
                        {room.status === 'betting' ? 'Open' : room.status === 'started' ? 'Live' : 'Finished'}
                      </span>
                    </div>
                  </button>

                  {/* Delete button for finished games */}
                  {room.status === 'finished' && (
                    <button
                      onClick={() => deleteRoom(room.id)}
                      className="w-full mt-3 py-2 bg-red-600 text-white font-bold rounded-xl hover:bg-red-700 transition"
                    >
                      Delete Game
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}