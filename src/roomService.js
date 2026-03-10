import { supabase } from './supabaseClient';

// Create Room
export const createRoom = async (userId, description) => {
  const roomCode = Math.random().toString(36).substring(2, 8).toUpperCase();
  const { data, error } = await supabase.from('rooms').insert({
    host_id: userId,
    room_code: roomCode,
    description
  }).select();
  return { data, error, roomCode };
};

// Join Room
export const joinRoom = async (userId, roomCode) => {
  const { data: room } = await supabase.from('rooms').select('*').eq('room_code', roomCode).single();
  if (!room) return { error: 'Room not found' };
  const { data, error } = await supabase.from('room_participants').insert({
    room_id: room.id,
    user_id: userId
  });
  return { data, error, room };
};

// Add Money
export const addMoney = async (roomId, userId, amount) => {
  const { data: participant } = await supabase
    .from('room_participants')
    .select('*')
    .eq('room_id', roomId)
    .eq('user_id', userId)
    .single();

  await supabase.from('room_participants').update({
    contribution: participant.contribution + amount
  }).eq('id', participant.id);

  await supabase.from('users').update({
    balance: supabase.raw('balance - ?', [amount])
  }).eq('id', userId);
};

// Finish Bet & Payout
export const finishBet = async (roomId, winnerIds) => {
  const { data: participants } = await supabase.from('room_participants').select('*').eq('room_id', roomId);

  const totalPot = participants.reduce((acc, p) => acc + p.contribution, 0);
  const winners = participants.filter(p => winnerIds.includes(p.user_id));
  const totalWinnerContribution = winners.reduce((acc, p) => acc + p.contribution, 0);

  for (let w of winners) {
    const share = (w.contribution / totalWinnerContribution) * totalPot;
    await supabase.from('users').update({ balance: supabase.raw('balance + ?', [share]) }).eq('id', w.user_id);
  }

  await supabase.from('rooms').update({ status: 'completed' }).eq('id', roomId);
  await supabase.from('room_participants').delete().eq('room_id', roomId);
};