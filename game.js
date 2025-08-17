;(function () {
  // =====================
  // Настройки игры
  // =====================
  var TILE = 32 // размер тайла в пикселях
  var MAP_W = 40 // ширина карты
  var MAP_H = 24 // высота карты

  var PLAYER_MAX_HP = 100 // здоровье игрока
  var ENEMY_HP = 20 // здоровье врага — 2 удара без меча
  var PLAYER_DMG = 10 // базовый урон игрока
  var PLAYER_DMG_SWORD = 20 // урон с мечом — убивает с 1 удара
  var ENEMY_DMG = 10 // урон врага по игроку, если соседствует
  var POTION_HEAL = 30 // лечение от зелья

  var ENEMY_COUNT = 14 // сколько врагов сгенерировать
  var POTION_COUNT = 10 // сколько зелий положить
  var SWORD_COUNT = 2 // сколько мечей положить

  var IMG = {
    FLOOR: "images/tile-.png",
    WALL: "images/tile-W.png",
    PLAYER: "images/tile-P.png",
    ENEMY: "images/tile-E.png",
    POTION: "images/tile-HP.png",
    SWORD: "images/tile-SW.png",
  }

  // =====================
  // Технические переменные
  // =====================
  var canvas = document.getElementById("game")
  var ctx = canvas.getContext("2d")
  var hudHPBar = document.querySelector("#hpbar > div")
  var hudHPText = document.getElementById("hptext")
  var hudSword = document.getElementById("sword")
  var hudKills = document.getElementById("kills")
  var logEl = document.getElementById("log")
  var overlay = document.getElementById("overlay")
  var ovTitle = document.getElementById("ov-title")
  var ovMsg = document.getElementById("ov-msg")
  var restartBtn = document.getElementById("restart")

  // Карта и сущности
  var map // 2D массив: 1 — стена, 0 — пол
  var items // 2D массив: 'HP' | 'SW' | null
  var occ // 2D массив занятости сущностями (id врага или 'P' для игрока)
  var enemies // массив врагов {id,x,y,hp}
  var player // {x,y,hp,hasSword, dmg}
  var killed // счётчик убийств

  var images = {} // загруженные изображения
  var loaded = 0,
    toLoad = 0

  // =====================
  // Вспомогательные функции
  // =====================
  function clamp(v, a, b) {
    return Math.max(a, Math.min(b, v))
  }
  function rnd(n) {
    return Math.floor(Math.random() * n)
  }

  function forEachCell(fn) {
    for (var y = 0; y < MAP_H; y++) for (var x = 0; x < MAP_W; x++) fn(x, y)
  }

  function inBounds(x, y) {
    return x >= 0 && y >= 0 && x < MAP_W && y < MAP_H
  }

  function isWall(x, y) {
    return map[y][x] === 1
  }
  function isFloor(x, y) {
    return map[y][x] === 0
  }

  function isFree(x, y) {
    return inBounds(x, y) && isFloor(x, y) && !occ[y][x]
  }

  function distManh(ax, ay, bx, by) {
    return Math.abs(ax - bx) + Math.abs(ay - by)
  }

  function log(msg) {
    logEl.textContent = msg
  }

  function setHUD() {
    var hpPct = clamp(player.hp / PLAYER_MAX_HP, 0, 1)
    hudHPBar.style.width = Math.round(hpPct * 100) + "%"
    hudHPText.textContent = player.hp + " / " + PLAYER_MAX_HP
    hudSword.textContent = "Меч: " + (player.hasSword ? "да" : "нет")
    hudKills.textContent = "Убийств: " + killed
  }

  function loadImages(done) {
    var k
    for (k in IMG) toLoad++
    var onLoad = function () {
      loaded++
      if (loaded >= toLoad) done()
    }
    for (k in IMG) {
      images[k] = new Image()
      images[k].onload = onLoad
      images[k].src = IMG[k]
    }
  }

  // =====================
  // Генерация карты (простая «бродилка» + комнаты)
  // =====================
  function makeArray(w, h, fill) {
    var a = new Array(h)
    for (var y = 0; y < h; y++) {
      a[y] = new Array(w)
      for (var x = 0; x < w; x++) a[y][x] = fill
    }
    return a
  }

  function generateMap() {
    // Старт: всё стены
    map = makeArray(MAP_W, MAP_H, 1)

    // Карвер коридоров: случайный бродяга
    var x = Math.floor(MAP_W / 2),
      y = Math.floor(MAP_H / 2)
    var steps = 2400 // чем больше, тем больше пустот
    while (steps-- > 0) {
      map[y][x] = 0 // пол
      // немного расширяем проходы
      if (Math.random() < 0.2) {
        if (inBounds(x + 1, y)) map[y][x + 1] = 0
        if (inBounds(x - 1, y)) map[y][x - 1] = 0
      }
      var r = rnd(4)
      if (r === 0 && x < MAP_W - 2) x++
      else if (r === 1 && x > 1) x--
      else if (r === 2 && y < MAP_H - 2) y++
      else if (r === 3 && y > 1) y--
    }

    // Добавим 10 случайных «комнат»
    for (var i = 0; i < 10; i++) {
      var rw = 3 + rnd(6),
        rh = 3 + rnd(6)
      var rx = 1 + rnd(MAP_W - rw - 2),
        ry = 1 + rnd(MAP_H - rh - 2)
      for (var yy = ry; yy < ry + rh; yy++)
        for (var xx = rx; xx < rx + rw; xx++) map[yy][xx] = 0
    }

    // Гарантируем стены по периметру
    for (var xx = 0; xx < MAP_W; xx++) {
      map[0][xx] = 1
      map[MAP_H - 1][xx] = 1
    }
    for (var yy = 0; yy < MAP_H; yy++) {
      map[yy][0] = 1
      map[yy][MAP_W - 1] = 1
    }

    // Контейнеры
    items = makeArray(MAP_W, MAP_H, null)
    occ = makeArray(MAP_W, MAP_H, 0)
  }

  function randomFloorCell() {
    var x,
      y,
      tries = 0
    do {
      x = rnd(MAP_W)
      y = rnd(MAP_H)
      tries++
      if (tries > 5000) break
    } while (!isFree(x, y))
    return { x: x, y: y }
  }

  function placePlayer() {
    var c = randomFloorCell()
    player = {
      x: c.x,
      y: c.y,
      hp: PLAYER_MAX_HP,
      hasSword: false,
      dmg: PLAYER_DMG,
    }
    occ[player.y][player.x] = "P"
  }

  function placeEnemies(n) {
    enemies = []
    var i, c
    for (i = 0; i < n; i++) {
      c = randomFloorCell()
      // не рядом со стартом игрока
      if (distManh(c.x, c.y, player.x, player.y) < 6) {
        i--
        continue
      }
      var e = { id: i + 1, x: c.x, y: c.y, hp: ENEMY_HP }
      enemies.push(e)
      occ[c.y][c.x] = e.id
    }
  }

  function placeItems(kind, count) {
    for (var i = 0; i < count; i++) {
      var c = randomFloorCell()
      // избегаем клетки игрока и врагов
      if (occ[c.y][c.x]) {
        i--
        continue
      }
      if (items[c.y][c.x]) {
        i--
        continue
      }
      items[c.y][c.x] = kind // 'HP' или 'SW'
    }
  }

  // =====================
  // Рендер
  // =====================
  function draw() {
    // фон
    ctx.fillStyle = "#000"
    ctx.fillRect(0, 0, canvas.width, canvas.height)

    // тайлы пола / стен
    var y, x
    for (y = 0; y < MAP_H; y++) {
      for (x = 0; x < MAP_W; x++) {
        var img = map[y][x] ? images.WALL : images.FLOOR
        ctx.drawImage(img, x * TILE, y * TILE, TILE, TILE)
      }
    }

    // предметы
    for (y = 0; y < MAP_H; y++) {
      for (x = 0; x < MAP_W; x++) {
        var it = items[y][x]
        if (!it) continue
        if (it === "HP")
          ctx.drawImage(images.POTION, x * TILE, y * TILE, TILE, TILE)
        else if (it === "SW")
          ctx.drawImage(images.SWORD, x * TILE, y * TILE, TILE, TILE)
      }
    }

    // враги
    for (var i = 0; i < enemies.length; i++) {
      var e = enemies[i]
      ctx.drawImage(images.ENEMY, e.x * TILE, e.y * TILE, TILE, TILE)
      // полоска HP врага
      ctx.fillStyle = "rgba(255,0,0,.85)"
      var w = Math.max(0, Math.round((e.hp / ENEMY_HP) * TILE))
      ctx.fillRect(e.x * TILE, e.y * TILE - 4, w, 3)
    }

    // игрок
    ctx.drawImage(images.PLAYER, player.x * TILE, player.y * TILE, TILE, TILE)
    // HP игрока
    ctx.fillStyle = "rgba(48,209,88,.95)"
    var pw = Math.max(0, Math.round((player.hp / PLAYER_MAX_HP) * TILE))
    ctx.fillRect(player.x * TILE, player.y * TILE - 4, pw, 3)
  }

  // =====================
  // Поиск пути (BFS) для 4-соседей
  // =====================
  function bfsNextStep(sx, sy, tx, ty) {
    if (sx === tx && sy === ty) return null
    var q = [],
      head = 0
    var visited = makeArray(MAP_W, MAP_H, 0)
    var prev = makeArray(MAP_W, MAP_H, null)
    q.push([sx, sy])
    visited[sy][sx] = 1
    var dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] // 4-направления
    while (head < q.length) {
      var cur = q[head++]
      var cx = cur[0],
        cy = cur[1]
      for (var i = 0; i < 4; i++) {
        var nx = cx + dirs[i][0],
          ny = cy + dirs[i][1]
        if (!inBounds(nx, ny) || isWall(nx, ny)) continue
        // нельзя проходить через других врагов; игрок как цель — можно
        var occCell = occ[ny][nx]
        if (occCell && !(nx === tx && ny === ty)) continue
        if (!visited[ny][nx]) {
          visited[ny][nx] = 1
          prev[ny][nx] = [cx, cy]
          q.push([nx, ny])
          if (nx === tx && ny === ty) {
            head = q.length
            break
          }
        }
      }
    }
    if (!visited[ty][tx]) return null // пути нет
    // восстанавливаем шаг назад от цели
    var px = tx,
      py = ty,
      step
    while (px !== sx || py !== sy) {
      step = [px, py]
      var p = prev[py][px]
      px = p[0]
      py = p[1]
    }
    // Первый шаг по пути от старта
    return step
  }

  // =====================
  // Игровая логика
  // =====================
  function tryMovePlayer(dx, dy) {
    var nx = player.x + dx,
      ny = player.y + dy
    if (!inBounds(nx, ny) || isWall(nx, ny)) return false
    // занято врагом? нельзя зайти, надо бить пробелом
    if (occ[ny][nx] && occ[ny][nx] !== "P") {
      log("Враг преграждает путь. Нажмите ПРОБЕЛ, чтобы ударить.")
      return false
    }

    // снять занятость старой клетки
    occ[player.y][player.x] = 0
    player.x = nx
    player.y = ny
    occ[player.y][player.x] = "P"

    // Подобрать предмет, если есть
    var it = items[ny][nx]
    if (it === "HP") {
      var before = player.hp
      player.hp = clamp(player.hp + POTION_HEAL, 0, PLAYER_MAX_HP)
      items[ny][nx] = null
      log("Вы выпили зелье (+" + (player.hp - before) + " HP).")
    } else if (it === "SW") {
      items[ny][nx] = null
      player.hasSword = true
      player.dmg = PLAYER_DMG_SWORD
      log("Вы подняли меч. Теперь враги падают с одного удара!")
    } else {
      log("")
    }

    return true
  }

  function tryAttack() {
    // найдём любого соседнего врага (4-направления)
    var dirs = [
      [0, -1],
      [1, 0],
      [0, 1],
      [-1, 0],
    ]
    for (var i = 0; i < 4; i++) {
      var nx = player.x + dirs[i][0],
        ny = player.y + dirs[i][1]
      if (!inBounds(nx, ny)) continue
      var occCell = occ[ny][nx]
      if (occCell && occCell !== "P") {
        // найти врага по id
        var id = occCell
        for (var j = 0; j < enemies.length; j++)
          if (enemies[j].id === id) {
            enemies[j].hp -= player.dmg
            log("Удар (−" + player.dmg + " HP врагу).")
            if (enemies[j].hp <= 0) {
              // враг умирает
              occ[enemies[j].y][enemies[j].x] = 0
              enemies.splice(j, 1)
              killed++
              log("Враг повержен!")
            }
            return true // действие совершено (1 удар за ход)
          }
      }
    }
    log("Никого рядом.")
    return false
  }

  function enemiesTurn() {
    // 1) если соседствуют — бьют
    var i, e
    for (i = 0; i < enemies.length; i++) {
      e = enemies[i]
      if (distManh(e.x, e.y, player.x, player.y) === 1) {
        player.hp = clamp(player.hp - ENEMY_DMG, 0, PLAYER_MAX_HP)
      }
    }
    // 2) попытка смещения к игроку (если не соседствуют)
    var newOcc = makeArray(MAP_W, MAP_H, 0)
    newOcc[player.y][player.x] = "P"
    for (i = 0; i < enemies.length; i++) {
      e = enemies[i]
      if (distManh(e.x, e.y, player.x, player.y) === 1) {
        // остались на месте после удара
        newOcc[e.y][e.x] = e.id
        continue
      }
      var step = bfsNextStep(e.x, e.y, player.x, player.y)
      if (step) {
        var nx = step[0],
          ny = step[1]
        // если целевая клетка свободна в этом ходу — идём
        if (!newOcc[ny][nx]) {
          e.x = nx
          e.y = ny
          newOcc[ny][nx] = e.id
        } else {
          newOcc[e.y][e.x] = e.id
        }
      } else {
        newOcc[e.y][e.x] = e.id // не нашли путь
      }
    }
    occ = newOcc

    if (player.hp <= 0) {
      showOverlay("Вы погибли", "Вас окружили враги. Убийств: " + killed + ".")
    }
  }

  // =====================
  // Ввод
  // =====================
  var turnLock = false // чтобы не обрабатывать повторные keydown во время хода

  function doTurn(afterAction) {
    // Один игрок-ход => Все враги-ход => перерисовка
    enemiesTurn()
    setHUD()
    draw()
    turnLock = false
    if (enemies.length === 0)
      showOverlay("Победа!", "Вы уничтожили всех врагов.")
    if (typeof afterAction === "function") afterAction()
  }

  function onKeyDown(e) {
    if (turnLock || overlay.style.display === "flex") return
    var code = e.which || e.keyCode
    var acted = false
    if (code === 65) {
      acted = tryMovePlayer(-1, 0)
    } // A
    else if (code === 68) {
      acted = tryMovePlayer(1, 0)
    } // D
    else if (code === 87) {
      acted = tryMovePlayer(0, -1)
    } // W
    else if (code === 83) {
      acted = tryMovePlayer(0, 1)
    } // S
    else if (code === 32) {
      acted = tryAttack()
    } // Space

    if (acted) {
      turnLock = true
      // завершить ход после небольшого таймаута для ощущения шага
      setTimeout(function () {
        doTurn()
      }, 20)
      e.preventDefault()
    }
  }

  // =====================
  // Оверлей / рестарт
  // =====================
  function showOverlay(title, msg) {
    ovTitle.textContent = title
    ovMsg.textContent = msg
    overlay.style.display = "flex"
  }
  function hideOverlay() {
    overlay.style.display = "none"
  }

  restartBtn.addEventListener("click", function () {
    hideOverlay()
    start()
  })

  // =====================
  // Старт игры
  // =====================
  function start() {
    generateMap()
    placePlayer()
    placeEnemies(ENEMY_COUNT)
    placeItems("SW", SWORD_COUNT)
    placeItems("HP", POTION_COUNT)
    killed = 0
    setHUD()
    draw()
    log("Найдите меч и выживайте!")
    turnLock = false
  }

  // Загрузка изображений и запуск
  loadImages(function () {
    window.addEventListener("keydown", onKeyDown, false)
    start()
  })
})()
