/* global QuizArt */
(() => {
  const rollMs = 2300;
  const still = window.matchMedia('(prefers-reduced-motion: reduce)');

  // Advance by real elapsed time. Even a slow projector cannot delay the quiz.
  function layer(parent, size) {
    const canvas = document.createElement('canvas');
    canvas.className = 'quiz-show ' + size;
    canvas.setAttribute('aria-hidden', 'true');
    canvas.hidden = true;
    canvas.width = size === 'full' ? 1280 : 640;
    canvas.height = canvas.width * 9 / 16;
    parent.prepend(canvas);
    let frame, timer, end, resize;
    function clear() {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
      clearTimeout(end);
      if (resize) window.removeEventListener('resize', resize);
      resize = null;
      canvas.hidden = true;
      delete canvas.dataset.cue;
    }
    function play(cue, ms, data = {}, offset = 0, done) {
      clear();
      if (!window.QuizArt?.draw) return;
      // The title has a vertical composition. Keep the original 16:9 stage
      // for the next question, even on a phone or a 4:3 projector.
      function fit() {
        if (size !== 'full') return;
        const tall = cue === 'opening' && innerHeight > innerWidth * 9 / 16;
        const width = tall ? Math.max(720, Math.min(1280, Math.round(innerWidth * devicePixelRatio))) : 1280;
        const height = tall ? Math.round(width * Math.min(2.6, innerHeight / innerWidth)) : 720;
        if (canvas.width !== width) canvas.width = width;
        if (canvas.height !== height) canvas.height = height;
      }
      fit();
      const start = performance.now() - offset;
      canvas.dataset.cue = cue;
      canvas.style.setProperty('--cue-ms', ms + 'ms');
      canvas.hidden = false;
      const draw = () => {
        const elapsed = (performance.now() - start) / 1000;
        const time = still.matches ? (cue === 'countdown' ? Math.floor(elapsed) + .35 : 1.2) : elapsed;
        QuizArt.draw(canvas, cue, time, data);
        if (!still.matches) frame = requestAnimationFrame(draw);
        else if (cue === 'countdown') timer = setTimeout(draw, 1000 - elapsed % 1 * 1000);
      };
      if (size === 'full' && cue === 'opening') {
        resize = () => { fit(); if (still.matches) QuizArt.draw(canvas, cue, 1.2, data); };
        window.addEventListener('resize', resize);
      }
      // Keep the deadline separate from the draw cycle (background tabs can pause RAF).
      end = setTimeout(() => {
        clear();
        if (done) done();
      }, ms);
      draw();
    }
    return {
      get cue() { return canvas.dataset.cue; },
      play, clear
    };
  }

  function mount(socket, { projector = false, dialog } = {}) {
    const main = layer(document.body, 'full');
    const card = projector ? layer(document.querySelector('.aud-ledger'), 'card') : null;
    const results = dialog ? layer(dialog.querySelector('.results-modal') || dialog, 'in-dialog') : main;
    let counting, teams = [];
    function teamData(id) {
      const team = teams.find(t => t.id === id);
      return team && { name: team.name, color: window.QuizTeams?.color(team) || '#344ed8' };
    }
    function stop() {
      counting = null;
      card?.clear();
      main.clear();
      if (dialog) results.clear();
    }
    for (const event of ['disconnect', 'roomClosed', 'quizReplayed', 'hideResults', 'questionPrepared', 'nextQuestion']) {
      socket.on(event, stop);
    }
    dialog?.addEventListener('close', () => results.clear());
    socket.on('opening', () => main.play('opening', 2500));
    socket.on('questionStart', ({ qNumber }) => {
      main.clear();
      if (projector) main.play('question', 1680, { number: String(qNumber) });
    });
    socket.on('showResults', ({ players, teamRule }) => {
      stop();
      if (!players.length) return;
      const name = players.filter(p => p.score === players[0].score).map(p => p.nickname);
      results.play('roll', rollMs, {}, 0, () => {
        if (projector) main.play('winner', 3000, {
          name, teamRule, team: teamData(players[0].id), score: players[0].score
        });
      });
    });
    if (!projector) return;

    // Keep the question and timer visible during play. The card briefly takes
    // the queue's place and leaves the individual item animations intact.
    socket.on('itemAnimation', event => {
      const item = window.ITEM_CATALOG?.find(i => i.id === event.itemId);
      if (item && event.phase !== 'use' && !counting && card.cue !== 'item') {
        card.play('item', 1540, { item: item.name });
      }
    });
    socket.on('judgement', ({ type, auto, teamId, points }) => {
      if (card.cue !== 'item') card.clear();
      counting = null;
      if (auto) main.play('countdown', 820, {}, 3000);
      else main.play(type === 'correct' ? 'correct' : 'wrong', type === 'correct' ? 1190 : 760,
        { team: teamData(teamId), points });
    });
    socket.on('questionResume', stop);
    socket.on('timersStop', () => {
      if (card.cue === 'countdown') card.clear();
      counting = null;
    });
    return {
      update(s, previous) {
        teams = s.teams || [];
        if (!s.hostConnected) return stop();
        if (counting && counting !== (s.answerDeadline || s.autoAdvanceDeadline)) {
          counting = null;
          card.clear();
        }
        if (s.answeringId && previous && s.answerDeadline !== previous.answerDeadline) {
          const player = s.players.find(p => p.id === s.answeringId);
          if (player) card.play('buzz', main.cue ? 1900 : 1200,
            { name: player.nickname, team: teamData(player.teamId) });
        }
        if (s.questionStartedAt && main.cue === 'question') main.clear();
      },
      countdown(deadline, ms) {
        if (counting === deadline) return;
        counting = deadline;
        card.play('countdown', ms, {}, 3000 - ms);
      }
    };
  }
  window.QuizShow = { mount, rollMs };
})();
