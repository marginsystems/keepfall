import { Group, PerspectiveCamera, Scene, Vector3 } from 'three'
import type { Vector4 } from 'three'
import { loadActors } from './body/index.ts'
import { bindControls } from './game/controls.ts'
import { expose } from './game/debug.ts'
import type { Game } from './game/debug.ts'
import { createHud, find } from './game/hud.ts'
import { react, trail } from './game/react.ts'
import { createSound } from './game/sound.ts'
import { createKeys } from './input.ts'
import { createClock } from './loop.ts'
import { placeHero } from './sim/hero.ts'
import { STEP, blend, clamp, distance, heading, mix, smooth } from './sim/math.ts'
import type { V3 } from './sim/math.ts'
import { SEA } from './sim/pieces.ts'
import { createPilot, steerPilot } from './sim/pilot.ts'
import { shapesIn } from './sim/shapes.ts'
import { createStage, respawn, restart, startWorld, step } from './sim/world.ts'
import { createFollow } from './view/camera.ts'
import { dressHero } from './view/hero.ts'
import { createEffects } from './view/effects.ts'
import { createFortress, setPose } from './view/fortress.ts'
import { loadLighting } from './view/light.ts'
import { createLoader } from './view/load.ts'
import { createOptics } from './view/optics.ts'
import { loadProps } from './view/props.ts'
import { loadSky } from './view/sky.ts'
import { loadSurfaces } from './view/surfaces.ts'
import { createWater } from './view/water.ts'
import { buildWorld } from './world/build.ts'

const hud = createHud()
const query = new URLSearchParams(location.search)
const BASE = import.meta.env.BASE_URL

async function boot(): Promise<void> {
  const canvas = find('#game', HTMLCanvasElement)
  const scene = new Scene()
  const camera = new PerspectiveCamera(55, 1, 0.1, 3000)
  const optics = createOptics(canvas, scene, camera, SEA)
  const sharp = Math.min(16, optics.renderer.capabilities.getMaxAnisotropy())
  const load = createLoader(BASE, (k) => hud.progress(k))

  const stage = createStage()
  const built = buildWorld(stage.level.pieces)
  const actors = loadActors(load, BASE, query.has('plain')).then((make) => make(stage.ground))
  const sky = await loadSky(load, optics.renderer, scene)
  const light = await loadLighting(load, sky, built.stamp)
  const [surfaces, props, actor] = await Promise.all([
    loadSurfaces(load, light, sharp),
    loadProps(load, light, built.scenery.props, sharp),
    actors,
  ])
  const from = clamp(Number(query.get('from') ?? 0) || 0, 0, stage.level.checkpoints.length - 1)
  const world = startWorld(stage, () => actor.mover, from)
  const fortress = createFortress(built, world.pieces, surfaces, light)
  const water = createWater(sky, optics.reflection, optics.mirror, stage.level.pieces, built.scenery.stacks)
  const effects = createEffects(sky, surfaces.moving('rubble'))
  const carrier = new Group()
  carrier.add(actor.root)
  dressHero(actor.root, light)
  scene.add(fortress.group, props.group, water.mesh, effects.group, carrier)

  const follow = createFollow(camera)
  const sound = createSound()
  const keys = createKeys()
  const clock = createClock()
  const craft = { effects, follow, water, sound, hud }
  let pilot = createPilot()
  let before: V3 = world.hero.at
  let time = 0
  let fade = 1
  let stride = 0
  let course = 0
  let warned = false
  const focus = new Vector3()

  const game: Game = {
    world,
    scene,
    camera,
    optics,
    light,
    sky,
    auto: true,
    fixed: null,
    exposure: 0.62,
    tick,
    frame,
    begin,
    place([x, y, z]) {
      placeHero(world.hero, world.pieces, { x, y, z }, 0)
      cut()
    },
  }

  function cut(): void {
    before = world.hero.at
    follow.reset(world.hero.at, world.hero.yaw)
    course = world.hero.yaw
    effects.clear()
    pilot = createPilot()
  }

  function begin(auto: boolean, at = 0): void {
    game.auto = auto
    restart(world, at)
    cut()
    fade = 1
    if (hud.screen !== 'film') hud.show(auto ? 'title' : 'play')
    if (!auto) {
      hud.hint('Keep running. You leap gaps on your own.', 4)
      canvas.focus()
    }
  }

  function tick(): void {
    before = world.hero.at
    const controls = game.auto ? steerPilot(pilot, world) : keys.controls(follow.yaw)
    const was = world.outcome
    for (const e of step(world, controls)) {
      react(e, world, craft)
      if (e.type === 'escaped' && !game.auto) hud.result(e.seconds, world.falls)
    }
    if (was === 'fallen' && world.outcome === 'running') cut()
    if (distance(before, world.hero.at) > 3) before = world.hero.at
    const s = world.hero.mover.state
    if (s.mode === 'ground' && s.speed > 1) {
      stride += s.speed * STEP
      if (stride > 1.7) {
        stride = 0
        sound.play('step')
      }
    }
  }

  function frame(dt: number, t: number, draw = true): void {
    time += dt
    const hero = world.hero
    const at = mix(before, hero.at, t)
    setPose(carrier, blend(hero.carrier.before, hero.carrier.pose, t))
    carrier.updateMatrixWorld(true)
    actor.show(t, dt)
    fortress.update(world.pieces, t, time)
    props.update(time)
    trail(world, craft, dt)
    effects.update(dt)

    const link = world.director.route?.[0]
    if (link && !game.auto) {
      const goal = heading(link.end.x - at.x, link.end.z - at.z)
      if (Math.hypot(link.end.x - at.x, link.end.z - at.z) > 3) course = clamp(goal, -0.6, 0.6)
    } else if (game.auto) course = 0
    const look = hands.takeLook()
    if (!game.auto) follow.turn(look.x, look.y)
    follow.update(
      dt,
      { at, velocity: hero.velocity, yaw: hero.yaw, mode: hero.mover.state.mode, course, show: game.auto },
      shapesIn(world.pieces, undefined, at, 14).filter((s) => s.block.look !== 'hidden'),
    )
    if (game.fixed) {
      camera.position.set(...game.fixed.eye)
      camera.lookAt(...game.fixed.at)
    }

    const touch = light.uniforms.touch.value as Vector4
    touch.set(at.x, at.y, at.z, hero.mover.state.mode === 'ground' ? 0.45 : 0)
    focus.set(at.x + Math.sin(follow.yaw) * 12, at.y, at.z + Math.cos(follow.yaw) * 12)
    sky.follow(focus)
    water.update(time, camera.position)

    if (world.outcome === 'fallen') fade = smooth((world.since - 0.8) / 0.7)
    else fade = Math.max(0, fade - dt * 2)
    if (world.outcome === 'escaped') {
      if (game.auto && world.since > 3 && hud.screen === 'title') begin(true)
      else if (!game.auto && world.since > 1.2 && hud.screen === 'play') hud.show('end')
    }
    if (hero.held && !game.auto && hero.mover.state.speed < 0.5 && !warned) {
      warned = true
      hud.hint('Too far to leap from here. Wait for a way, or press jump to try anyway.')
    }
    hud.time(world.seconds, at.z / world.level.finish)
    hud.tick(dt)
    if (!draw) return
    const speed = Math.hypot(hero.velocity.x, hero.velocity.z)
    optics.draw(water.mesh, {
      focus: follow.distance,
      exposure: game.exposure,
      fade: hud.screen === 'film' && world.outcome !== 'fallen' ? 0 : fade,
      rush: hero.air ? clamp((speed - 6) / 5) * 0.6 : 0,
      time,
    })
  }

  const toggle = (): void => hud.sound(sound.toggle())
  const hands = bindControls({
    canvas,
    keys,
    start: () => {
      if (hud.screen === 'title') begin(false, from)
    },
    key: (code) => {
      if (code === 'KeyM') toggle()
      if (code === 'Enter' && (hud.screen === 'title' || hud.screen === 'end')) begin(false, from)
      if (code === 'KeyR' && hud.screen === 'play') {
        respawn(world)
        cut()
      }
    },
  })
  const press = (id: string, fn: () => void): void => {
    const b = find(id, HTMLButtonElement)
    b.addEventListener('click', () => {
      b.blur()
      fn()
    })
  }
  press('#play', () => begin(false, from))
  press('#again', () => begin(false))
  press('#sound', toggle)

  const resize = (): void => optics.resize(canvas.clientWidth, canvas.clientHeight, Math.min(2, devicePixelRatio))
  window.addEventListener('resize', resize)
  resize()
  cut()

  if (query.has('film')) {
    hud.show('film')
    expose(game)
    return
  }
  if (query.has('play')) begin(false, from)
  else hud.show('title')
  expose(game)
  let last = performance.now()
  document.addEventListener('visibilitychange', () => clock.reset())
  const loop = (now: number): void => {
    const dt = Math.min(0.1, Math.max(0, (now - last) / 1000))
    last = now
    frame(dt, clock.advance(dt, tick))
    requestAnimationFrame(loop)
  }
  requestAnimationFrame(loop)
}

boot().catch((e: unknown) => {
  console.error(e)
  hud.fail(`The game could not start. ${e instanceof Error ? e.message : ''}`)
})
