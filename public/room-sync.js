// One ordered stream per view of a room. Only full snapshots may start a new
// sequence. Dropped, late or reordered patches never reach the game UI.
(() => {
  'use strict';
  const options = opts => ({ ...opts, auth: { ...opts.auth, roomSync: 1 } });

  function listen(socket, render) {
    let state = null, revision = 0, retry = null, announced = null;
    const clear = () => {
      clearTimeout(retry);
      state = retry = announced = null;
      revision = 0;
    };
    function restore() {
      if (retry || !socket.connected) return;
      retry = setTimeout(() => {
        // Also recovers the seat, clock and private inventory if the request
        // never made it through an apparently connected transport.
        if (socket.connected) socket.disconnect().connect();
      }, 4000);
      socket.emit('state:refresh');
    }
    function publish() {
      // The host may optimistically change its view while a command is in flight.
      const view = { ...state };
      if (view.askedIds) view.askedIds = view.askedIds.slice();
      if (view.askedIndices) view.askedIndices = view.askedIndices.slice();
      render(view);
    }
    socket.on('disconnect', clear);
    socket.on('showResults', ({ players }) => { announced = players; });
    socket.on('state', (full, seq) => {
      clear();
      state = full;
      revision = seq || 0;
      publish();
    });
    socket.on('state:patch', (seq, patch, roster) => {
      if (retry) return;
      if (!state || seq !== revision + 1) return restore();
      const changes = { ...patch };
      if (changes.results === true) {
        if (!announced) return restore();
        changes.results = announced;
      }
      announced = null;
      if (changes.race && !changes.race.deadlines) {
        if (!state.race || changes.race.deadline !== state.race.deadline) return restore();
        changes.race = { ...changes.race, deadlines: state.race.deadlines };
      }
      if (roster) {
        const players = new Map(state.players.map(player => [player.id, player]));
        for (const id of roster.remove) players.delete(id);
        for (const player of roster.put) players.set(player.id, player);
        if (players.size !== roster.count) return restore();
        changes.players = [...players.values()];
      }
      state = { ...state, ...changes };
      revision = seq;
      publish();
    });
  }

  const sync = { options, listen };
  if (typeof module !== 'undefined' && module.exports) module.exports = sync;
  if (typeof window !== 'undefined') window.QuizRoomSync = sync;
})();
