import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'

export type CompanionPose = 'idle' | 'attention' | 'thinking' | 'speaking' | 'error'

export function createRelayMind(canvas: HTMLCanvasElement, onLost: () => void) {
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.12
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  const scene = new THREE.Scene()
  const room = new RoomEnvironment()
  const pmrem = new THREE.PMREMGenerator(renderer)
  const environment = pmrem.fromScene(room, .025)
  scene.environment = environment.texture
  scene.environmentIntensity = .72
  scene.environmentRotation.y = .7
  room.dispose()
  pmrem.dispose()
  const camera = new THREE.PerspectiveCamera(38, 1, .1, 50)
  camera.position.set(1.8, .6, 6.5)
  const controls = new OrbitControls(camera, canvas)
  controls.enablePan = false
  controls.enableDamping = true
  controls.dampingFactor = .09
  controls.minDistance = 5.2
  controls.maxDistance = 9
  controls.minPolarAngle = Math.PI * .25
  controls.maxPolarAngle = Math.PI * .75
  controls.update()
  controls.saveState()
  scene.add(new THREE.HemisphereLight(0xe9f3ff, 0x727577, .38))
  for (const [color, intensity, x, y, z] of [[0xfff5e9, 2.5, -3, 5, 6], [0xc5e8f3, 1.9, 4, 2, -4], [0xffffff, .35, -4, 0, 3]]) {
    const light = new THREE.DirectionalLight(color, intensity)
    light.position.set(x, y, z)
    if (intensity === 2.5) {
      light.castShadow = true
      light.shadow.mapSize.set(512, 512)
      light.shadow.camera.left = light.shadow.camera.bottom = -3
      light.shadow.camera.right = light.shadow.camera.top = 3
      light.shadow.normalBias = .025
      light.shadow.bias = -.0001
    }
    scene.add(light)
  }
  const body = new THREE.Group()
  const shell = new THREE.Group()
  scene.add(body)
  body.add(shell)

  // A deterministic brushed finish adds fine surface detail without a texture request.
  const finishCanvas = document.createElement('canvas')
  finishCanvas.width = finishCanvas.height = 256
  const finishContext = finishCanvas.getContext('2d')!
  const pixels = finishContext.createImageData(256, 256)
  let seed = 73
  for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    const value = 128 + seed % 17 - 8 + Math.sin(y * 1.7) * 7
    const index = (y * 256 + x) * 4
    pixels.data[index] = pixels.data[index + 1] = pixels.data[index + 2] = value
    pixels.data[index + 3] = 255
  }
  finishContext.putImageData(pixels, 0, 0)
  const finish = new THREE.CanvasTexture(finishCanvas)
  finish.wrapS = finish.wrapT = THREE.RepeatWrapping
  finish.repeat.set(3, 3)
  const porcelain = new THREE.MeshPhysicalMaterial({ color: 0xd9dedb, metalness: .04, roughness: .3, clearcoat: .36, clearcoatRoughness: .2, bumpMap: finish, bumpScale: .0015 })
  const steel = new THREE.MeshPhysicalMaterial({ color: 0x879193, metalness: .96, roughness: .29, anisotropy: .35, bumpMap: finish, bumpScale: .002 })
  const dark = new THREE.MeshStandardMaterial({ color: 0x222a2d, metalness: .82, roughness: .32 })
  const rubber = new THREE.MeshStandardMaterial({ color: 0x0e1517, metalness: .02, roughness: .8 })
  const polished = new THREE.MeshStandardMaterial({ color: 0xa9b4b6, metalness: 1, roughness: .14 })
  const irisMetal = new THREE.MeshStandardMaterial({ color: 0x364346, metalness: .9, roughness: .3 })
  const accent = new THREE.MeshStandardMaterial({ color: 0x70c6c2, emissive: 0x448e8b, emissiveIntensity: .26, metalness: .12, roughness: .3 })
  const glassMaterial = new THREE.MeshPhysicalMaterial({ color: 0x98bec0, metalness: 0, roughness: .025, transmission: .65, thickness: .12, ior: 1.46, clearcoat: 1, clearcoatRoughness: .02, envMapIntensity: 1.2 })
  const mesh = (geometry: THREE.BufferGeometry, material: THREE.Material, parent: THREE.Object3D = body) => {
    const object = new THREE.Mesh(geometry, material)
    object.castShadow = true
    object.receiveShadow = true
    parent.add(object)
    return object
  }
  const box = (x: number, y: number, z: number, material: THREE.Material, parent: THREE.Object3D) => mesh(new RoundedBoxGeometry(x, y, z, 3, Math.min(x, y, z) * .16), material, parent)
  const bolt = (parent: THREE.Object3D, x: number, y: number, z: number, size = .024) => {
    const head = mesh(new THREE.CylinderGeometry(size, size, .012, 16), steel, parent)
    head.rotation.x = Math.PI / 2
    head.position.set(x, y, z)
    const socket = mesh(new THREE.CylinderGeometry(size * .43, size * .43, .002, 6), rubber, parent)
    socket.rotation.x = Math.PI / 2
    socket.position.set(x, y, z + .007)
  }
  mesh(new THREE.SphereGeometry(.88, 48, 32), dark, shell)
  for (let i = 0; i < 8; i++) {
    mesh(new THREE.SphereGeometry(.9, 16, 32, i * Math.PI / 4 + .009, Math.PI / 4 - .018, .64, Math.PI - .64), porcelain, shell).rotation.x = Math.PI / 2
  }
  mesh(new THREE.TorusGeometry(.903, .018, 8, 64), steel, shell).rotation.y = Math.PI / 2
  const eye = new THREE.Group()
  eye.position.z = .8
  shell.add(eye)
  const collarProfile = [[.424, -.08], [.5, -.08], [.538, -.04], [.55, .025], [.528, .128], [.435, .128], [.424, .1]].map(([r, z]) => new THREE.Vector2(r, z))
  mesh(new THREE.LatheGeometry(collarProfile, 64), dark, eye).rotation.x = Math.PI / 2
  mesh(new THREE.RingGeometry(.443, .52, 64), steel, eye).position.z = .133
  mesh(new THREE.TorusGeometry(.52, .007, 8, 64), polished, eye).position.z = .137
  mesh(new THREE.TorusGeometry(.437, .012, 8, 64), rubber, eye).position.z = .134
  mesh(new THREE.CircleGeometry(.429, 64), new THREE.MeshStandardMaterial({ color: 0x071316, metalness: .48, roughness: .17 }), eye).position.z = .092
  mesh(new THREE.TorusGeometry(.31, .0065, 8, 64), polished, eye).position.z = .119
  const pupil = new THREE.Group()
  eye.add(pupil)
  pupil.position.z = .124
  for (let i = 0; i < 10; i++) {
    const blade = new THREE.Shape()
    blade.moveTo(.133, 0)
    blade.quadraticCurveTo(.21, -.065, .298, -.07)
    blade.lineTo(.322, .103)
    blade.quadraticCurveTo(.19, .063, .108, .09)
    blade.closePath()
    const leaf = mesh(new THREE.ShapeGeometry(blade, 10), irisMetal, pupil)
    leaf.rotation.z = i * Math.PI / 5
    leaf.position.z = i * .0003
  }
  const sensor = mesh(new THREE.SphereGeometry(.039, 24, 16), accent, eye)
  sensor.scale.z = .35
  sensor.position.z = .1
  const lensProfile = [new THREE.Vector2(0, .13), new THREE.Vector2(.43, .13)]
  for (let i = 24; i >= 0; i--) {
    const r = i / 24 * .43
    lensProfile.push(new THREE.Vector2(r, .145 + .062 * (1 - (r / .43) ** 2)))
  }
  const lens = mesh(new THREE.LatheGeometry(lensProfile, 64), glassMaterial, eye)
  lens.rotation.x = Math.PI / 2
  lens.castShadow = false
  for (let i = 0; i < 8; i++) bolt(eye, Math.cos(i * Math.PI / 4 + .18) * .49, Math.sin(i * Math.PI / 4 + .18) * .49, .141, .017)
  const rear = new THREE.Group()
  rear.rotation.y = Math.PI
  rear.position.z = -.89
  shell.add(rear)
  mesh(new THREE.CircleGeometry(.31, 48), rubber, rear).position.z = .015
  mesh(new THREE.TorusGeometry(.325, .027, 8, 48), steel, rear)
  for (let i = -3; i <= 3; i++) box(.42 - Math.abs(i) * .035, .014, .025, dark, rear).position.set(0, i * .054, .025)
  const arc = (radius: number, width: number, depth: number, sweep: number, material: THREE.Material, parent: THREE.Object3D) => {
    const outer = radius + width / 2, inner = radius - width / 2
    const shape = new THREE.Shape()
    shape.absarc(0, 0, outer, 0, sweep, false)
    shape.lineTo(Math.cos(sweep) * inner, Math.sin(sweep) * inner)
    shape.absarc(0, 0, inner, sweep, 0, true)
    shape.closePath()
    const geometry = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: .006, bevelSize: .006, bevelSegments: 2, steps: 1, curveSegments: 48 })
    geometry.translate(0, 0, -depth / 2)
    return mesh(geometry, material, parent)
  }
  const rings = [1.27, 1.61].map((radius, index) => {
    const ring = new THREE.Group()
    body.add(ring)
    arc(radius, .1 - index * .01, .085, Math.PI * 1.65, steel, ring)
    arc(radius - .005, .014, .009, Math.PI * 1.57, dark, ring).position.z = .052
    arc(radius - .005, .005, .004, Math.PI * .64, accent, ring).position.z = .059
    for (let i = 0; i < 5; i++) {
      const a = i * .94 + .25
      const clamp = box(.12, .09, .12, dark, ring)
      clamp.position.set(Math.cos(a) * radius, Math.sin(a) * radius, 0)
      clamp.rotation.z = a
      bolt(ring, clamp.position.x, clamp.position.y, .065, .023)
    }
    return ring
  })
  for (const sign of [-1, 1]) {
    const connector = mesh(new THREE.CylinderGeometry(.066, .066, .32, 24), polished, shell)
    connector.rotation.z = Math.PI / 2
    connector.position.set(sign * .99, 0, 0)
  }
  for (const sign of [-1, 1]) for (const distance of [.9, 1.09, 1.16]) {
    const bearing = mesh(new THREE.CylinderGeometry(.105, .105, .045, 24), distance === 1.09 ? rubber : polished, shell)
    bearing.rotation.z = Math.PI / 2
    bearing.position.set(sign * distance, 0, 0)
  }

  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  let pose: CompanionPose = 'idle', motion = true, visible = true, disposed = false
  let raf = 0, last = 0, time = 0, settle = 20, pointerX = 0, pointerY = 0, expansion = 0
  const phases = [0, 1.9]
  const normalColor = new THREE.Color(0x70c6c2), errorColor = new THREE.Color(0xc49443)
  function schedule() { if (!raf && !disposed && visible && !document.hidden) raf = requestAnimationFrame(render) }
  function wake() { settle = motion && !reduced.matches ? 20 : 1; schedule() }
  function render(timestamp: number) {
    raf = 0
    if (disposed || !visible || document.hidden) return
    const delta = Math.min(.035, (timestamp - (last || timestamp)) / 1000)
    last = timestamp
    const animate = motion && !reduced.matches
    if (animate) time += delta
    const thinking = pose === 'thinking', speaking = pose === 'speaking'
    expansion = THREE.MathUtils.lerp(expansion, thinking ? -.12 : speaking || pose === 'attention' ? .08 : 0, animate ? .1 : 1)
    body.position.y = animate ? Math.sin(time * .8) * .035 : 0
    body.rotation.y = animate ? THREE.MathUtils.lerp(body.rotation.y, pointerX * .6, .08) : 0
    body.rotation.x = animate ? THREE.MathUtils.lerp(body.rotation.x, pointerY * .32, .08) : 0
    rings.forEach((ring, i) => {
      if (animate) phases[i] += (i ? -1 : 1) * delta * (thinking ? .35 : .1)
      ring.rotation.set((i ? -.58 : .68) + Math.sin(time * .18 + i) * .11, Math.sin(time * .12 + i) * .18, phases[i])
      ring.scale.setScalar(1 + expansion)
    })
    pupil.rotation.z = Math.sin(time * (thinking ? .9 : .2)) * (thinking ? .1 : .016)
    pupil.scale.setScalar(thinking ? .92 : speaking ? 1 + Math.sin(time * 6) * .025 : 1)
    accent.color.copy(pose === 'error' ? errorColor : normalColor)
    accent.emissive.copy(accent.color)
    accent.emissiveIntensity = speaking ? .32 + Math.sin(time * 5) * .06 : .22
    controls.update()
    renderer.render(scene, camera)
    canvas.dataset.ready = 'true'
    canvas.dataset.frame = String(Number(canvas.dataset.frame || 0) + 1)
    if (settle > 0) settle--
    if (animate || settle > 0) schedule()
  }
  function resize() {
    const { width, height } = canvas.getBoundingClientRect()
    if (!width || !height) return
    renderer.setSize(width, height, false)
    camera.aspect = width / height
    camera.updateProjectionMatrix()
    wake()
  }
  function pointer(event: PointerEvent) {
    if (event.pointerType !== 'mouse' || event.buttons || !motion || reduced.matches) return
    // Track the whole workspace without saturating when the model sits in a corner.
    pointerX = THREE.MathUtils.clamp(event.clientX / innerWidth * 2 - 1, -1, 1)
    pointerY = THREE.MathUtils.clamp(event.clientY / innerHeight * 2 - 1, -1, 1)
    wake()
  }
  function leave() { pointerX = pointerY = 0; wake() }
  function visibility() { cancelAnimationFrame(raf); raf = 0; last = 0; if (!document.hidden) wake() }
  function contextLost(event: Event) { event.preventDefault(); dispose(); onLost() }
  const resizeObserver = new ResizeObserver(resize)
  const intersectionObserver = new IntersectionObserver(entries => { visible = entries[0].isIntersecting; visibility() })
  resizeObserver.observe(canvas)
  intersectionObserver.observe(canvas)
  controls.addEventListener('change', wake)
  window.addEventListener('pointermove', pointer)
  document.documentElement.addEventListener('pointerleave', leave)
  window.addEventListener('blur', leave)
  canvas.addEventListener('webglcontextlost', contextLost)
  document.addEventListener('visibilitychange', visibility)
  reduced.addEventListener('change', wake)
  function dispose() {
    if (disposed) return
    disposed = true
    cancelAnimationFrame(raf)
    resizeObserver.disconnect()
    intersectionObserver.disconnect()
    controls.dispose()
    const geometries = new Set<THREE.BufferGeometry>(), materials = new Set<THREE.Material>()
    scene.traverse(object => {
      if (object instanceof THREE.DirectionalLight) object.shadow.map?.dispose()
      if (object instanceof THREE.Mesh) {
        geometries.add(object.geometry)
        for (const material of Array.isArray(object.material) ? object.material : [object.material]) materials.add(material)
      }
    })
    geometries.forEach(geometry => geometry.dispose())
    materials.forEach(material => material.dispose())
    finish.dispose()
    environment.dispose()
    renderer.dispose()
    window.removeEventListener('pointermove', pointer)
    document.documentElement.removeEventListener('pointerleave', leave)
    window.removeEventListener('blur', leave)
    canvas.removeEventListener('webglcontextlost', contextLost)
    document.removeEventListener('visibilitychange', visibility)
    reduced.removeEventListener('change', wake)
  }
  resize()
  return {
    setPose(value: CompanionPose) { pose = value; wake() },
    setMotion(value: boolean) { motion = value; wake() },
    reset() { controls.reset(); leave() },
    zoom(direction: number) {
      const offset = camera.position.clone().sub(controls.target)
      offset.setLength(THREE.MathUtils.clamp(offset.length() * (direction > 0 ? .88 : 1.12), controls.minDistance, controls.maxDistance))
      camera.position.copy(controls.target).add(offset)
      controls.update()
      wake()
    },
    dispose
  }
}
