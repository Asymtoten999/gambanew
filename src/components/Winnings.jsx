import React, { useState, useEffect } from 'react'
import { supabase } from '../supabaseClient'

export default function Winnings({ session, onBack, onLogout }) {
  const [settlements, setSettlements] = useState([])
  const [balances, setBalances] = useState({})
  const [requests, setRequests] = useState([])
  const [loading, setLoading] = useState(true)

  const username = session.user.user_metadata?.username || session.user.email.split('@')[0]

  useEffect(() => {
    loadSettlements()
    loadRequests()

    const channel = supabase
      .channel('winnings')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'settlements' }, () => {
        loadSettlements()
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'settlement_requests' }, () => {
        loadRequests()
      })
      .subscribe()

    return () => supabase.removeChannel(channel)
  }, [])

  const loadSettlements = async () => {
    const { data } = await supabase.from('settlements').select('*')
    if (data) {
      setSettlements(data)
      calculateBalances(data)
    }
    setLoading(false)
  }

  const loadRequests = async () => {
    const { data } = await supabase.from('settlement_requests').select('*').eq('status', 'pending')
    setRequests(data || [])
  }

  const calculateBalances = (settlementsData) => {
    const balanceMap = {}

    // Calculate each user's net balance from all settlements
    settlementsData.forEach(s => {
      // Only count settlements where from_username equals to_username (net position from games)
      if (s.from_username === s.to_username) {
        balanceMap[s.from_username] = (balanceMap[s.from_username] || 0) + s.amount
      }
    })

    // Filter out users with near-zero balances
    const activeUsers = Object.keys(balanceMap).filter(u => Math.abs(balanceMap[u]) > 0.01)

    // Now simplify debts: negative balances owe positive balances
    const simplified = {}
    const debtors = activeUsers.filter(u => balanceMap[u] < -0.01).map(u => ({ user: u, amount: -balanceMap[u] }))
    const creditors = activeUsers.filter(u => balanceMap[u] > 0.01).map(u => ({ user: u, amount: balanceMap[u] }))

    // Greedy algorithm to minimize number of transactions
    while (debtors.length > 0 && creditors.length > 0) {
      const debtor = debtors[0]
      const creditor = creditors[0]

      const amount = Math.min(debtor.amount, creditor.amount)

      if (!simplified[debtor.user]) simplified[debtor.user] = {}
      simplified[debtor.user][creditor.user] = amount

      debtor.amount -= amount
      creditor.amount -= amount

      if (debtor.amount < 0.01) debtors.shift()
      if (creditor.amount < 0.01) creditors.shift()
    }

    setBalances(simplified)
  }

  const requestSettlement = async (toUser, amount) => {
    try {
      await supabase.from('settlement_requests').insert({
        from_username: username,
        to_username: toUser,
        amount: amount,
        status: 'pending'
      })
      await loadRequests()
    } catch (err) {
      console.error('Error requesting settlement:', err)
      alert('Failed to send settlement request')
    }
  }

  const handleRequest = async (requestId, accept) => {
    try {
      const request = requests.find(r => r.id === requestId)
      if (!request) return

      if (accept) {
        // When someone pays their debt, we record two offsetting entries:
        // 1. The payer's balance increases by the amount they paid
        // 2. The receiver's balance decreases by the amount they received
        await supabase.from('settlements').insert([
          {
            from_username: request.from_username,
            to_username: request.from_username,
            amount: request.amount // Payer's debt is reduced
          },
          {
            from_username: request.to_username,
            to_username: request.to_username,
            amount: -request.amount // Receiver's credit is reduced
          }
        ])

        await supabase.from('settlement_requests').delete().eq('id', requestId)
        alert('Settlement accepted! ✅')
      } else {
        await supabase.from('settlement_requests').delete().eq('id', requestId)
        alert('Settlement declined ❌')
      }

      await loadSettlements()
      await loadRequests()
    } catch (err) {
      console.error('Error handling request:', err)
      alert('Failed to process settlement')
    }
  }

  const myDebts = balances[username] || {}
  const peopleOweMe = {}
  Object.keys(balances).forEach(user => {
    if (balances[user] && balances[user][username]) {
      peopleOweMe[user] = balances[user][username]
    }
  })

  const myRequests = requests.filter(r => r.from_username === username)
  const requestsToMe = requests.filter(r => r.to_username === username)

  const hasPendingRequest = (toUser) => {
    return myRequests.some(r => r.to_username === toUser && r.status === 'pending')
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-100 via-white to-gray-50">
      <div className="max-w-4xl mx-auto p-4 md:p-6">
        <div className="bg-white/70 backdrop-blur-xl rounded-2xl shadow-xl p-6 mb-6 flex flex-col md:flex-row justify-between items-center gap-4">
          <div>
            <h1 className="text-3xl font-bold text-gray-900">💰 Winnings</h1>
            <p className="text-gray-600">{username}'s Balance Sheet</p>
          </div>
          <div className="flex gap-3">
            <button onClick={onBack} className="px-4 py-3 rounded-xl bg-blue-600 text-white font-bold hover:bg-blue-700">
              Dashboard
            </button>
            <button onClick={onLogout} className="px-4 py-3 rounded-xl bg-gray-900 text-white font-bold hover:bg-black">
              Logout
            </button>
          </div>
        </div>

        {loading ? (
          <p className="text-center text-gray-600">Loading...</p>
        ) : (
          <>
            {/* You Owe */}
            <div className="bg-white/70 backdrop-blur-xl rounded-2xl shadow-xl p-6 mb-6">
              <h2 className="font-bold text-2xl mb-4 text-red-600">You Owe</h2>
              {Object.keys(myDebts).length === 0 ? (
                <p className="text-gray-500">You don't owe anyone! 🎉</p>
              ) : (
                <div className="space-y-3">
                  {Object.entries(myDebts).map(([user, amount]) => {
                    const isPending = hasPendingRequest(user)
                    return (
                      <div key={user} className="flex justify-between items-center border-2 border-red-200 rounded-xl p-4">
                        <div>
                          <p className="font-bold text-lg">{user}</p>
                          <p className="text-red-600 font-bold text-xl">-CHF {amount.toFixed(2)}</p>
                        </div>
                        <button
                          onClick={() => requestSettlement(user, amount)}
                          disabled={isPending}
                          className={`px-6 py-2 font-bold rounded-xl transition ${
                            isPending
                              ? 'bg-gray-300 text-gray-600 cursor-not-allowed'
                              : 'bg-green-600 text-white hover:bg-green-700'
                          }`}
                        >
                          {isPending ? 'Pending...' : 'Settle'}
                        </button>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>

            {/* People Owe You */}
            <div className="bg-white/70 backdrop-blur-xl rounded-2xl shadow-xl p-6 mb-6">
              <h2 className="font-bold text-2xl mb-4 text-green-600">People Owe You</h2>
              {Object.keys(peopleOweMe).length === 0 ? (
                <p className="text-gray-500">Nobody owes you money</p>
              ) : (
                <div className="space-y-3">
                  {Object.entries(peopleOweMe).map(([user, amount]) => (
                    <div key={user} className="flex justify-between items-center border-2 border-green-200 rounded-xl p-4">
                      <div>
                        <p className="font-bold text-lg">{user}</p>
                        <p className="text-green-600 font-bold text-xl">+CHF {amount.toFixed(2)}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Pending Requests You Sent */}
            {myRequests.length > 0 && (
              <div className="bg-white/70 backdrop-blur-xl rounded-2xl shadow-xl p-6 mb-6">
                <h2 className="font-bold text-xl mb-4 text-gray-900">⏳ Pending Settlement Requests</h2>
                <div className="space-y-3">
                  {myRequests.map(req => (
                    <div key={req.id} className="border-2 border-gray-300 rounded-xl p-4 bg-gray-50">
                      <p className="font-semibold text-gray-900">Waiting for {req.to_username} to confirm</p>
                      <p className="text-gray-600 text-sm mt-1">Amount: CHF {req.amount.toFixed(2)}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Settlement Requests To You */}
            {requestsToMe.length > 0 && (
              <div className="bg-white/70 backdrop-blur-xl rounded-2xl shadow-xl p-6">
                <h2 className="font-bold text-xl mb-4 text-gray-900">📬 Settlement Requests</h2>
                <div className="space-y-3">
                  {requestsToMe.map(req => (
                    <div key={req.id} className="border-2 border-yellow-300 bg-yellow-50 rounded-xl p-4">
                      <p className="font-semibold text-gray-900">{req.from_username} says they paid you</p>
                      <p className="text-gray-600 mb-3 text-sm mt-1">Amount: CHF {req.amount.toFixed(2)}</p>
                      <div className="flex gap-3">
                        <button
                          onClick={() => handleRequest(req.id, true)}
                          className="flex-1 py-2 bg-green-600 text-white font-bold rounded-xl hover:bg-green-700 transition"
                        >
                          ✅ Confirm
                        </button>
                        <button
                          onClick={() => handleRequest(req.id, false)}
                          className="flex-1 py-2 bg-red-600 text-white font-bold rounded-xl hover:bg-red-700 transition"
                        >
                          ❌ Decline
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}