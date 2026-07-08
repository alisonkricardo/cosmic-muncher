(function(){
  const TILE = 20;
  const COLS = 19;
  const ROWS = 21;

  // Maze legend: # wall, . dot, o power pellet, space = open path (incl. tunnel/ghost house), P player start, G ghost start
  const mazeStrings = [
    "###################",
    "#........#........#",
    "#.##.###.#.###.##.#",
    "#o##.###.#.###.##o#",
    "#.................#",
    "#.##.#.#####.#.##.#",
    "#....#...#...#....#",
    "####.###.#.###.####",
    "   #.#       #.#   ",
    "####.# ##-## #.####",
    "    .  #GGG#  .    ",
    "####.# ##### #.####",
    "   #.#       #.#   ",
    "####.###.#.###.####",
    "#....#...#...#....#",
    "#.##.#.#####.#.##.#",
    "#........P........#",
    "#o##.###.#.###.##o#",
    "#.##.###.#.###.##.#",
    "#........#........#",
    "###################",
  ];

  let grid = [];
  let totalDots = 0;
  let playerStart = {col: 9, row: 16};
  let ghostStarts = [];

  function buildGrid(){
    grid = [];
    totalDots = 0;
    ghostStarts = [];
    for (let r = 0; r < ROWS; r++){
      const row = [];
      for (let c = 0; c < COLS; c++){
        const ch = mazeStrings[r][c];
        if (ch === 'P'){ playerStart = {col:c, row:r}; row.push(' '); }
        else if (ch === 'G'){ ghostStarts.push({col:c, row:r}); row.push(' '); }
        else if (ch === '-'){ row.push('-'); }
        else { row.push(ch); }
        if (row[c] === '.' || row[c] === 'o') totalDots++;
      }
      grid.push(row);
    }
    while (ghostStarts.length < 4){
      ghostStarts.push({col: 9, row: 10});
    }
  }
  buildGrid();

  function cellAt(col, row){
    if (row < 0 || row >= ROWS) return '#';
    let c = col;
    if (c < 0) c = COLS - 1;
    if (c >= COLS) c = 0;
    return grid[row][c];
  }
  function isWalkable(col, row, isGhost){
    const v = cellAt(col, row);
    if (v === '#') return false;
    if (v === '-' && !isGhost) return false;
    return true;
  }

  // ---------- Canvas / rendering ----------
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');

  // starfield background (fixed random field)
  const stars = [];
  for (let i = 0; i < 80; i++){
    stars.push({
      x: Math.random()*canvas.width,
      y: Math.random()*canvas.height,
      r: Math.random()*1.3 + 0.3,
      tw: Math.random()*Math.PI*2
    });
  }

  function drawBackground(t){
    ctx.fillStyle = '#000006';
    ctx.fillRect(0,0,canvas.width,canvas.height);
    for (const s of stars){
      const a = 0.4 + 0.6*Math.abs(Math.sin(t/600 + s.tw));
      ctx.fillStyle = `rgba(180,210,255,${a.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI*2);
      ctx.fill();
    }
  }

  function drawMaze(){
    for (let r = 0; r < ROWS; r++){
      for (let c = 0; c < COLS; c++){
        const v = grid[r][c];
        const cx = c*TILE + TILE/2;
        const cy = r*TILE + TILE/2;
        if (v === '#'){
          ctx.strokeStyle = '#3a6cff';
          ctx.lineWidth = 2;
          ctx.shadowColor = '#3a6cff';
          ctx.shadowBlur = 6;
          ctx.strokeRect(c*TILE+2, r*TILE+2, TILE-4, TILE-4);
          ctx.shadowBlur = 0;
        } else if (v === '.'){
          ctx.fillStyle = '#ffe066';
          ctx.shadowColor = '#ffe066';
          ctx.shadowBlur = 4;
          ctx.beginPath();
          ctx.arc(cx, cy, 2, 0, Math.PI*2);
          ctx.fill();
          ctx.shadowBlur = 0;
        } else if (v === 'o'){
          const pulse = 3 + Math.sin(performance.now()/150)*1.5;
          ctx.fillStyle = '#ff5fd6';
          ctx.shadowColor = '#ff5fd6';
          ctx.shadowBlur = 12;
          ctx.beginPath();
          ctx.arc(cx, cy, pulse, 0, Math.PI*2);
          ctx.fill();
          ctx.shadowBlur = 0;
        }
      }
    }
  }

  // ---------- Entities ----------
  function tileCenterPx(col, row){
    return { x: col*TILE + TILE/2, y: row*TILE + TILE/2 };
  }

  const DIRS = {
    up: {dx:0, dy:-1}, down: {dx:0, dy:1}, left: {dx:-1, dy:0}, right: {dx:1, dy:0}, none: {dx:0, dy:0}
  };

  function makePlayer(){
    return {
      col: playerStart.col, row: playerStart.row,
      dir: {dx:0, dy:0}, nextDir: {dx:0, dy:0},
      speed: 0.055,
      mouthPhase: 0,
      lives: 3,
      alive: true,
    };
  }

  const GHOST_COLORS = ['#ff4d4d', '#ff8fd6', '#4dfff2', '#ffb84d'];
  const SCATTER_TARGETS = [
    {col: COLS-2, row: 1}, {col: 1, row: 1}, {col: COLS-2, row: ROWS-2}, {col: 1, row: ROWS-2}
  ];

  function makeGhosts(){
    return ghostStarts.map((g, i) => ({
      id: i,
      col: g.col, row: g.row,
      dir: {dx:0, dy:-1},
      speed: 0.032 + i*0.0015,
      color: GHOST_COLORS[i % GHOST_COLORS.length],
      mode: 'house', // house -> scatter/chase -> frightened -> eaten
      houseTimer: i*60,
      frightTimer: 0,
      scatterTarget: SCATTER_TARGETS[i % SCATTER_TARGETS.length],
    }));
  }

  let player = makePlayer();
  let ghosts = makeGhosts();
  let score = 0;
  let level = 1;
  let dotsEaten = 0;
  let modeTimer = 0;
  let globalMode = 'scatter'; // scatter | chase
  let frightenedGlobal = false;
  let frightenedClock = 0;
  let gameState = 'menu'; // menu | playing | dead | won | gameover
  let deathTimer = 0;
  let readyTimer = 0;

  function resetPositions(){
    player.col = playerStart.col; player.row = playerStart.row;
    player.dir = {dx:0,dy:0}; player.nextDir = {dx:0,dy:0};
    ghosts = makeGhosts();
    modeTimer = 0; globalMode = 'scatter';
    frightenedGlobal = false; frightenedClock = 0;
    readyTimer = 90;
  }

  function resetLevel(){
    buildGrid();
    dotsEaten = 0;
    resetPositions();
  }

  // BFS pathfinding: returns first-step direction from (sc,sr) toward (tc,tr)
  function bfsNextDir(sc, sr, tc, tr, isGhost, avoidCol, avoidRow){
    if (sc === tc && sr === tr) return null;
    const key = (c,r) => r*1000+c;
    const visited = new Set([key(sc,sr)]);
    const queue = [{col:sc, row:sr, first:null}];
    let qi = 0;
    const dirList = [DIRS.up, DIRS.down, DIRS.left, DIRS.right];
    while (qi < queue.length){
      const cur = queue[qi++];
      for (const d of dirList){
        let nc = cur.col + d.dx;
        let nr = cur.row + d.dy;
        if (nc < 0) nc = COLS-1; if (nc >= COLS) nc = 0;
        if (nr < 0 || nr >= ROWS) continue;
        if (!isWalkable(nc, nr, isGhost)) continue;
        const k = key(nc,nr);
        if (visited.has(k)) continue;
        visited.add(k);
        const first = cur.first || d;
        if (nc === tc && nr === tr) return first;
        queue.push({col:nc, row:nr, first});
        if (queue.length > 500) return null; // safety cap
      }
    }
    return null;
  }

  function alignedToGrid(entity){
    const fc = entity.col - Math.round(entity.col);
    const fr = entity.row - Math.round(entity.row);
    return Math.abs(fc) < entity.speed*0.6 && Math.abs(fr) < entity.speed*0.6;
  }

  function updatePlayer(){
    if (readyTimer > 0) return;
    // try turning at intersections
    if (alignedToGrid(player)){
      player.col = Math.round(player.col);
      player.row = Math.round(player.row);
      if (player.nextDir.dx || player.nextDir.dy){
        if (isWalkable(player.col + player.nextDir.dx, player.row + player.nextDir.dy, false)){
          player.dir = player.nextDir;
        }
      }
      if (!isWalkable(player.col + player.dir.dx, player.row + player.dir.dy, false)){
        player.dir = {dx:0, dy:0};
      }
    }
    player.col += player.dir.dx * player.speed;
    player.row += player.dir.dy * player.speed;
    if (player.col < -0.5) player.col = COLS - 0.5;
    if (player.col > COLS - 0.5) player.col = -0.5;

    player.mouthPhase += 0.25;

    // eat dot/pellet
    const rc = Math.round(player.col), rr = Math.round(player.row);
    if (Math.abs(player.col - rc) < 0.15 && Math.abs(player.row - rr) < 0.15){
      const v = cellAt(rc, rr);
      if (v === '.'){
        grid[rr][((rc%COLS)+COLS)%COLS] = ' ';
        score += 10; dotsEaten++;
        updateHUD();
      } else if (v === 'o'){
        grid[rr][((rc%COLS)+COLS)%COLS] = ' ';
        score += 50; dotsEaten++;
        startFrightened();
        updateHUD();
      }
    }
    if (dotsEaten >= totalDots){
      gameState = 'won';
      showOverlay('SECTOR CLEARED!', `Score: ${score}<br>All energy dots collected.`, 'NEXT SECTOR');
    }
  }

  function startFrightened(){
    frightenedGlobal = true;
    frightenedClock = 380;
    for (const g of ghosts){
      if (g.mode !== 'eaten' && g.mode !== 'house'){
        g.mode = 'frightened';
        g.dir = {dx:-g.dir.dx, dy:-g.dir.dy};
      }
    }
  }

  function ghostTargetTile(g){
    if (g.mode === 'eaten') return {col:9, row:10};
    if (g.mode === 'frightened') return null; // random
    if (g.mode === 'scatter') return g.scatterTarget;
    // chase: each ghost has flavor
    const pc = Math.round(player.col), pr = Math.round(player.row);
    if (g.id === 0) return {col:pc, row:pr}; // direct chase
    if (g.id === 1){ // ambush ahead of player
      const d = player.dir;
      return {col: pc + d.dx*4, row: pr + d.dy*4};
    }
    if (g.id === 2){ // flank via first ghost + player vector
      return {col: pc + (pc - Math.round(ghosts[0].col)), row: pr + (pr - Math.round(ghosts[0].row))};
    }
    return g.scatterTarget; // shy one prefers corner unless close
  }

  function updateGhost(g){
    if (g.mode === 'house'){
      g.houseTimer--;
      if (g.houseTimer <= 0){
        // move up out of the house
        const doorCol = 9;
        if (g.col !== doorCol){
          g.col += (g.col < doorCol ? 1 : -1) * g.speed;
          if (Math.abs(g.col - doorCol) < g.speed) g.col = doorCol;
        } else if (g.row > 9){
          g.row -= g.speed;
        } else {
          g.row = 9;
          g.mode = frightenedGlobal ? 'frightened' : globalMode;
          g.dir = {dx:0, dy:-1};
        }
      }
      return;
    }

    if (alignedToGrid(g)){
      g.col = Math.round(g.col);
      g.row = Math.round(g.row);

      if (g.mode === 'eaten' && g.col === 9 && g.row === 10){
        g.mode = 'house';
        g.houseTimer = 40;
        g.row = 10;
        return;
      }

      let chosenDir = null;
      if (g.mode === 'frightened'){
        const options = [DIRS.up, DIRS.down, DIRS.left, DIRS.right].filter(d => {
          if (d.dx === -g.dir.dx && d.dy === -g.dir.dy) return false;
          return isWalkable(g.col + d.dx, g.row + d.dy, true);
        });
        if (options.length === 0){
          chosenDir = isWalkable(g.col - g.dir.dx, g.row - g.dir.dy, true) ? {dx:-g.dir.dx, dy:-g.dir.dy} : {dx:0,dy:0};
        } else {
          chosenDir = options[Math.floor(Math.random()*options.length)];
        }
      } else {
        const target = ghostTargetTile(g);
        const isGhostFlag = true;
        const step = bfsNextDir(g.col, g.row, ((target.col%COLS)+COLS)%COLS, target.row, isGhostFlag);
        if (step) chosenDir = step;
        else {
          const options = [DIRS.up, DIRS.down, DIRS.left, DIRS.right].filter(d =>
            !(d.dx === -g.dir.dx && d.dy === -g.dir.dy) && isWalkable(g.col + d.dx, g.row + d.dy, true)
          );
          chosenDir = options.length ? options[Math.floor(Math.random()*options.length)] : {dx:-g.dir.dx,dy:-g.dir.dy};
        }
      }
      g.dir = chosenDir;
    }

    const spd = g.mode === 'eaten' ? g.speed*2.2 : (g.mode === 'frightened' ? g.speed*0.6 : g.speed);
    g.col += g.dir.dx * spd;
    g.row += g.dir.dy * spd;
    if (g.col < -0.5) g.col = COLS - 0.5;
    if (g.col > COLS - 0.5) g.col = -0.5;
  }

  function updateGhosts(){
    modeTimer++;
    if (!frightenedGlobal){
      const scatterDur = 240, chaseDur = 600;
      if (globalMode === 'scatter' && modeTimer > scatterDur){ globalMode = 'chase'; modeTimer = 0;
        for (const g of ghosts) if (g.mode === 'scatter' || g.mode === 'chase') g.mode = 'chase';
      } else if (globalMode === 'chase' && modeTimer > chaseDur){ globalMode = 'scatter'; modeTimer = 0;
        for (const g of ghosts) if (g.mode === 'scatter' || g.mode === 'chase') g.mode = 'scatter';
      }
    } else {
      frightenedClock--;
      if (frightenedClock <= 0){
        frightenedGlobal = false;
        for (const g of ghosts) if (g.mode === 'frightened') g.mode = globalMode;
      }
    }
    for (const g of ghosts) updateGhost(g);
  }

  function checkCollisions(){
    if (readyTimer > 0) return;
    for (const g of ghosts){
      if (g.mode === 'house' || g.mode === 'eaten') continue;
      const dist = Math.hypot(g.col - player.col, g.row - player.row);
      if (dist < 0.6){
        if (g.mode === 'frightened'){
          g.mode = 'eaten';
          score += 200;
          updateHUD();
        } else {
          playerDies();
          return;
        }
      }
    }
  }

  function playerDies(){
    player.lives--;
    updateHUD();
    gameState = 'dead';
    deathTimer = 70;
  }

  // ---------- Rendering entities ----------
  function drawPlayer(){
    const {x, y} = tileCenterPx(player.col, player.row);
    const angle = Math.abs(Math.sin(player.mouthPhase)) * 0.28 * Math.PI;
    let facing = 0;
    if (player.dir.dx === 1) facing = 0;
    else if (player.dir.dx === -1) facing = Math.PI;
    else if (player.dir.dy === -1) facing = -Math.PI/2;
    else if (player.dir.dy === 1) facing = Math.PI/2;

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(facing);
    ctx.fillStyle = '#7cf8ff';
    ctx.shadowColor = '#7cf8ff';
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.arc(0, 0, TILE/2 - 1, angle, Math.PI*2 - angle);
    ctx.lineTo(0,0);
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.restore();
  }

  function drawGhost(g){
    if (g.mode === 'house' && g.houseTimer > 20) {
      // still waiting, draw dim
    }
    const {x, y} = tileCenterPx(g.col, g.row);
    let color = g.color;
    let eyesOnly = false;
    if (g.mode === 'frightened'){
      color = (frightenedClock < 90 && Math.floor(frightenedClock/10)%2===0) ? '#ffffff' : '#2b3fff';
    }
    if (g.mode === 'eaten'){ eyesOnly = true; }

    ctx.save();
    ctx.translate(x, y);
    if (!eyesOnly){
      ctx.fillStyle = color;
      ctx.shadowColor = color;
      ctx.shadowBlur = 8;
      const r = TILE/2 - 2;
      ctx.beginPath();
      ctx.arc(0, -1, r, Math.PI, 0, false);
      ctx.lineTo(r, r-2);
      for (let i = 0; i < 3; i++){
        const bx = r - (2*r/3)*(i+0.5);
        ctx.quadraticCurveTo(bx + r/3, r+2, bx, r-2);
      }
      ctx.lineTo(-r, r-2);
      ctx.closePath();
      ctx.fill();
      ctx.shadowBlur = 0;
    }
    // eyes
    const lookX = g.dir.dx * 2, lookY = g.dir.dy * 2;
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(-4, -2, 3, 0, Math.PI*2); ctx.fill();
    ctx.beginPath(); ctx.arc(4, -2, 3, 0, Math.PI*2); ctx.fill();
    ctx.fillStyle = '#0033aa';
    ctx.beginPath(); ctx.arc(-4+lookX, -2+lookY, 1.4, 0, Math.PI*2); ctx.fill();
    ctx.beginPath(); ctx.arc(4+lookX, -2+lookY, 1.4, 0, Math.PI*2); ctx.fill();
    ctx.restore();
  }

  // ---------- HUD ----------
  function updateHUD(){
    document.getElementById('score').textContent = 'SCORE: ' + score;
    document.getElementById('level').textContent = 'SECTOR ' + level;
    const livesEl = document.getElementById('lives');
    livesEl.innerHTML = 'SHIPS: ' + '🚀'.repeat(Math.max(player.lives,0));
  }

  // ---------- Overlay ----------
  const overlay = document.getElementById('overlay');
  const controlsBar = document.getElementById('controls');
  function showOverlay(title, msg, btnText){
    overlay.innerHTML = `<h1>${title}</h1><p>${msg}</p><button id="startBtn">${btnText}</button>`;
    overlay.style.display = 'flex';
    controlsBar.style.display = 'none';
    document.getElementById('startBtn').addEventListener('click', onOverlayButton);
  }
  function hideOverlay(){
    overlay.style.display = 'none';
    controlsBar.style.display = 'flex';
  }

  function startFresh(){
    score = 0; level = 1; player = makePlayer();
    resetLevel();
    gameState = 'playing';
    updateHUD();
    hideOverlay();
  }

  function onOverlayButton(){
    if (gameState === 'won'){
      level++;
      resetLevel();
      gameState = 'playing';
      updateHUD();
      hideOverlay();
    } else {
      startFresh();
    }
  }
  document.getElementById('startBtn').addEventListener('click', onOverlayButton);

  // ---------- Play / Pause / Restart / Stop controls ----------
  function resumeOrStart(){
    if (gameState === 'paused'){
      gameState = 'playing';
    } else if (gameState === 'menu' || gameState === 'gameover' || gameState === 'stopped'){
      startFresh();
    } else if (gameState === 'won'){
      onOverlayButton();
    }
  }
  function pauseGame(){
    if (gameState === 'playing') gameState = 'paused';
  }
  function stopGame(){
    if (gameState === 'playing' || gameState === 'paused' || gameState === 'dead' || gameState === 'won'){
      gameState = 'stopped';
      showOverlay('MISSION STOPPED', `Final Score: ${score}`, 'PLAY AGAIN');
    }
  }

  const playBtn = document.getElementById('playBtn');
  const pauseBtn = document.getElementById('pauseBtn');
  const restartBtn = document.getElementById('restartBtn');
  const stopBtn = document.getElementById('stopBtn');
  playBtn.addEventListener('click', resumeOrStart);
  pauseBtn.addEventListener('click', pauseGame);
  restartBtn.addEventListener('click', startFresh);
  stopBtn.addEventListener('click', stopGame);

  function updateControls(){
    playBtn.disabled = gameState === 'playing';
    pauseBtn.disabled = gameState !== 'playing';
    stopBtn.disabled = !(gameState === 'playing' || gameState === 'paused' || gameState === 'dead' || gameState === 'won');
  }

  // ---------- Input ----------
  function setDir(name){
    if (gameState !== 'playing') return;
    player.nextDir = DIRS[name];
  }
  window.addEventListener('keydown', (e) => {
    const map = {
      ArrowUp:'up', ArrowDown:'down', ArrowLeft:'left', ArrowRight:'right',
      w:'up', s:'down', a:'left', d:'right', W:'up', S:'down', A:'left', D:'right'
    };
    if (map[e.key]){ setDir(map[e.key]); e.preventDefault(); }
  });
  for (const btn of document.querySelectorAll('#touchpad button[data-dir]')){
    btn.addEventListener('touchstart', (e) => { e.preventDefault(); setDir(btn.dataset.dir); });
    btn.addEventListener('click', () => setDir(btn.dataset.dir));
  }

  // ---------- Main loop ----------
  function tick(t){
    drawBackground(t);
    drawMaze();

    if (gameState === 'playing'){
      if (readyTimer > 0) readyTimer--;
      else {
        updatePlayer();
        updateGhosts();
        checkCollisions();
      }
    } else if (gameState === 'dead'){
      deathTimer--;
      if (deathTimer <= 0){
        if (player.lives <= 0){
          gameState = 'gameover';
          showOverlay('SHIP DESTROYED', `Final Score: ${score}<br>The alien swarm got you this time.`, 'RESTART MISSION');
        } else {
          resetPositions();
          gameState = 'playing';
        }
      }
    }

    if (gameState !== 'gameover' && gameState !== 'stopped'){
      drawPlayer();
      for (const g of ghosts) drawGhost(g);
    }

    if (readyTimer > 0 && gameState === 'playing'){
      ctx.fillStyle = '#ffe066';
      ctx.font = 'bold 16px monospace';
      ctx.textAlign = 'center';
      ctx.shadowColor = '#ffe066';
      ctx.shadowBlur = 8;
      ctx.fillText('READY?', canvas.width/2, canvas.height/2 - 20);
      ctx.shadowBlur = 0;
    }

    if (gameState === 'paused'){
      ctx.fillStyle = 'rgba(0,0,10,0.45)';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = '#ffe066';
      ctx.font = 'bold 22px monospace';
      ctx.textAlign = 'center';
      ctx.shadowColor = '#ffe066';
      ctx.shadowBlur = 10;
      ctx.fillText('PAUSED', canvas.width/2, canvas.height/2);
      ctx.shadowBlur = 0;
    }

    updateControls();
    requestAnimationFrame(tick);
  }

  updateHUD();
  updateControls();
  requestAnimationFrame(tick);
})();
