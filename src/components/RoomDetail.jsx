import React, { useState, useEffect } from 'react'
import { supabase } from '../supabaseClient'

export default function RoomDetail({ roomId, session, onBack }) {
  const [room, setRoom] = useState(null)
  const [members, setMembers] = useState([])
  const [amount, setAmount] = useState('')
  const [selectedWinners, setSelectedWinners] = useState(new Set())
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  const username = session.user.user_metadata?.username || session.user.email.split('@')[0]
  const userId = session.user.id

  useEffect(() => {
    loadRoom()
    loadMembers()

    const roomChannel = supabase
      .channel(`room-${roomId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'rooms', filter: `id=eq.${roomId}` }, () => {
        loadRoom()
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'members', filter: `room_id=eq.${roomId}` }, () => {
        loadMembers()
      })
      .subscribe()

    return () => {
      supabase.removeChannel(roomChannel)
    }
  }, [roomId])

  const loadRoom = async () => {
    const { data } = await supabase
      .from('rooms')
      .select('*')
      .eq('id', roomId)
      .single()
    setRoom(data)
    setLoading(false)
  }

  const loadMembers = async () => {
    const { data } = await supabase
      .from('members')
      .select('*')
      .eq('room_id', roomId)
    setMembers(data || [])
  }

  const addMoney = async () => {
    const amt = parseFloat(amount)
    if (!amt || amt <= 0) {
      setError('Please enter a valid amount')
      return
    }

    setError('')
    const existingMember = members.find(m => m.username === username)

    try {
      if (existingMember) {
        await supabase
          .from('members')
          .update({ balance: existingMember.balance + amt })
          .eq('id', existingMember.id)
      } else {
        await supabase.from('members').insert({
          room_id: roomId,
          username,
          balance: amt,
          initial_bet: 0
        })
      }

      setAmount('')
      loadMembers()
    } catch (err) {
      console.error('Error adding money:', err)
      setError('Error adding money')
    }
  }

  const removeMoney = async () => {
    const amt = parseFloat(amount)
    if (!amt || amt <= 0) {
      setError('Please enter a valid amount')
      return
    }

    setError('')
    const existingMember = members.find(m => m.username === username)

    if (!existingMember) {
      setError('You have no money in the pool')
      return
    }

    if (existingMember.balance < amt) {
      setError(`You only have CHF ${existingMember.balance.toFixed(2)} in the pool`)
      return
    }

    try {
      const newBalance = existingMember.balance - amt

      if (newBalance <= 0) {
        await supabase.from('members').delete().eq('id', existingMember.id)
      } else {
        await supabase.from('members').update({ balance: newBalance }).eq('id', existingMember.id)
      }

      setAmount('')
      loadMembers()
    } catch (err) {
      console.error('Error removing money:', err)
      setError('Error removing money')
    }
  }

  const startGame = async () => {
    try {
      for (const member of members) {
        await supabase.from('members').update({ initial_bet: member.balance }).eq('id', member.id)
      }

      await supabase.from('rooms').update({ status: 'started' }).eq('id', roomId)
      loadRoom()
      loadMembers()
    } catch (err) {
      console.error('Error starting game:', err)
      alert('Error starting game')
    }
  }

  const finishGame = async () => {
  if (selectedWinners.size === 0) {
    alert('Please select at least one winner')
    return
  }

  try {
    const winnerMembers = members.filter(m => selectedWinners.has(m.id))
    const loserMembers = members.filter(m => !selectedWinners.has(m.id))
    const totalWinningBets = winnerMembers.reduce((sum, m) => sum + m.initial_bet, 0)

    if (totalWinningBets === 0) {
      alert('Winners must have placed bets')
      return
    }

    const totalPool = members.reduce((sum, m) => sum + m.balance, 0)

    // Calculate new balances and record settlements
    for (const member of members) {
      let finalBalance = 0
      
      if (selectedWinners.has(member.id)) {
        const proportion = member.initial_bet / totalWinningBets
        finalBalance = totalPool * proportion
      }

      const netChange = finalBalance - member.initial_bet

      // Only record settlement if there was a net change (won or lost)
      // Don't record self-settlements
      if (netChange !== 0) {
        await supabase.from('settlements').insert({
          from_username: member.username,
          to_username: member.username, // This represents the member's net position
          amount: netChange
        })
      }

      await supabase.from('members').update({ balance: finalBalance }).eq('id', member.id)
    }

    await supabase.from('rooms').update({ status: 'finished' }).eq('id', roomId)
    setSelectedWinners(new Set())
    loadRoom()
    loadMembers()
  } catch (err) {
    console.error('Error finishing game:', err)
    alert('Error finishing game')
  }
}

  const toggleWinner = (memberId) => {
    const newSet = new Set(selectedWinners)
    if (newSet.has(memberId)) {
      newSet.delete(memberId)
    } else {
      newSet.add(memberId)
    }
    setSelectedWinners(newSet)
  }

  if (loading || !room) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-blue-100 via-white to-gray-50 flex items-center justify-center">
        <div className="text-2xl font-semibold text-gray-700">Loading...</div>
      </div>
    )
  }

  const isHost = room.host_id && room.host_id === userId
  const totalPool = members.reduce((sum, m) => sum + m.balance, 0)

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-100 via-white to-gray-50">
      <div className="max-w-4xl mx-auto p-4 md:p-6">
        <button onClick={onBack} className="mb-4 text-blue-600 hover:text-blue-800 font-semibold text-lg">
          ← Back
        </button>

        <div className="bg-white/70 backdrop-blur-xl rounded-2xl shadow-xl p-6 mb-6">
          <h1 className="text-3xl font-bold text-gray-900 mb-2">{room.description || 'Room'}</h1>
          <p className="text-sm text-gray-500">Code: <span className="font-mono font-bold">{room.room_code}</span></p>
          <p className="text-sm text-gray-500 mt-1">
            Status: <span className={`font-bold ${
              room.status === 'betting' ? 'text-green-600' : room.status === 'started' ? 'text-orange-600' : 'text-gray-600'
            }`}>
              {room.status === 'betting' ? 'Betting Open' : room.status === 'started' ? 'In Progress' : 'Finished'}
            </span>
          </p>
        </div>

        <div className="bg-white/70 backdrop-blur-xl rounded-2xl shadow-xl p-6 mb-6">
          <h2 className="font-bold text-2xl mb-4">Members</h2>
          {members.length === 0 ? (
            <p className="text-gray-500 text-center py-4">No members yet</p>
          ) : (
            <div className="space-y-3">
              {members.map(member => (
                <div key={member.id} className="border-2 border-gray-200 rounded-xl p-4">
                  <div className="flex justify-between items-center">
                    <div className="flex-1">
                      <div className="flex items-center gap-2 mb-1">
                        <span className="font-bold text-lg">{member.username}</span>
                        {isHost && room.host_id === userId && member.username === username && (
                          <span className="text-xs bg-blue-100 text-blue-800 px-2 py-1 rounded-full font-bold">Host</span>
                        )}
                        {room.status === 'finished' && member.balance > member.initial_bet && <span className="text-2xl">👑</span>}
                      </div>
                      <p className="font-semibold">In Pool: CHF {member.balance.toFixed(2)}</p>
                      {room.status === 'finished' && (
                        <p className={`text-sm font-bold ${member.balance >= member.initial_bet ? 'text-green-600' : 'text-red-600'}`}>
                          {member.balance >= member.initial_bet ? 'Won' : 'Lost'}: {member.balance >= member.initial_bet ? '+' : ''}CHF {(member.balance - member.initial_bet).toFixed(2)}
                        </p>
                      )}
                    </div>
                    {room.status === 'started' && isHost && (
                      <button onClick={() => toggleWinner(member.id)}>
                        {selectedWinners.has(member.id) ? (
                          <div className="w-10 h-10 rounded-full bg-green-500 flex items-center justify-center">
                            <span className="text-white text-2xl">✓</span>
                          </div>
                        ) : (
                          <div className="w-10 h-10 rounded-full border-4 border-gray-300"></div>
                        )}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-gradient-to-r from-green-400 to-blue-500 rounded-2xl shadow-xl p-6 mb-6 text-center">
          <p className="text-white text-lg font-semibold mb-2">Total Pool</p>
          <p className="text-white text-5xl font-bold">CHF {totalPool.toFixed(2)}</p>
        </div>

        {room.status === 'betting' && (
          <div className="bg-white/70 backdrop-blur-xl rounded-2xl shadow-xl p-6 mb-6">
            <h3 className="font-bold text-xl mb-4">Manage Your Bet</h3>
            <input
              type="number"
              placeholder="Enter amount"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="w-full px-4 py-3 border-2 border-gray-300 rounded-xl mb-3 text-lg focus:outline-none focus:ring-4 focus:ring-blue-400"
            />
            {error && <p className="text-red-500 text-sm mb-3 text-center font-semibold">{error}</p>}
            <div className="grid grid-cols-2 gap-3">
              <button onClick={addMoney} className="py-4 bg-blue-600 text-white font-bold rounded-xl hover:bg-blue-700">
                Add Money
              </button>
              <button onClick={removeMoney} className="py-4 bg-red-600 text-white font-bold rounded-xl hover:bg-red-700">
                Remove Money
              </button>
            </div>
          </div>
        )}

        {isHost && (
          <div className="bg-white/70 backdrop-blur-xl rounded-2xl shadow-xl p-6">
            {room.status === 'betting' && (
              <button onClick={startGame} disabled={totalPool === 0} className="w-full py-4 bg-green-600 text-white font-bold rounded-xl hover:bg-green-700 disabled:opacity-50">
                Start Game
              </button>
            )}
            {room.status === 'started' && (
              <>
                <button onClick={finishGame} disabled={selectedWinners.size === 0} className="w-full py-4 bg-green-600 text-white font-bold rounded-xl hover:bg-green-700 disabled:opacity-50 mb-3">
                  Finish & Distribute Winnings
                </button>
                <p className="text-center text-gray-600 font-semibold">Select winners by clicking circles above</p>
              </>
            )}
            {room.status === 'finished' && (
              <div className="text-center py-4">
                <p className="text-4xl mb-2">🎉</p>
                <p className="text-green-600 font-bold text-2xl">Game Complete!</p>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}