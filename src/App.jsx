import { useCallback, useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { houses, streets } from './data/houses.js'
import './App.css'

// ---------- Plan du quartier : un rond-point au centre, une rue par thème ----------
// Des petites rues : chaussée étroite, trottoirs fins.
const roadHalf = 2.3
const sidewalkOuter = 3.6
// Distance entre l'axe de la rue et le centre de chaque maison.
const houseOffsetX = 10.1
const islandRadius = 4.2
const ringRoadOuter = 8.4
const ringSidewalkOuter = 10
const firstHouseAt = 22
const houseSpacing = 14
const startDistance = 22
// Rue d'arrivée au sud (on regarde le rond-point), puis les rues à thème : à gauche, en face, à droite.
const streetDirections = [[-1, 0], [0, -1], [1, 0]]
const layoutStreets = [
  { id: 'entree', direction: [0, 1], length: 34, houses: [] },
  ...streets.map((street, index) => {
    const count = street.to - street.from + 1
    return { ...street, direction: streetDirections[index], length: firstHouseAt + (Math.ceil(count / 2) - 1) * houseSpacing + 10 }
  }),
].map((street) => {
  const [dx, dz] = street.direction
  // n : la perpendiculaire. Côté -1 = à gauche quand on s'éloigne du rond-point.
  return { ...street, dx, dz, nx: -dz, nz: dx }
})
const streetPoint = (street, along, across) => ({ x: street.dx * along + street.nx * across, z: street.dz * along + street.nz * across })
const startPoint = streetPoint(layoutStreets[0], startDistance, 0)

// Où se trouve chaque maison, et dans quel sens elle regarde (sa façade fait face à la rue).
function housePlacement(house) {
  const street = layoutStreets[house.street + 1]
  const along = firstHouseAt + house.row * houseSpacing - (house.side === 1 ? 2 : 0)
  const center = streetPoint(street, along, house.side * houseOffsetX)
  const frontX = -house.side * street.nx
  const frontZ = -house.side * street.nz
  return { street, along, center, yaw: Math.atan2(frontX, frontZ) }
}

// À quelle distance on est sorti des rues (0 = on est bien sur la chaussée ou un trottoir).
function outsideStreets(x, z) {
  const radius = Math.hypot(x, z)
  const ringIn = islandRadius + 0.45
  const ringOut = ringSidewalkOuter - 0.35
  if (radius >= ringIn && radius <= ringOut) return 0
  let best = radius > ringOut ? radius - ringOut : ringIn - radius
  for (const street of layoutStreets) {
    const along = x * street.dx + z * street.dz
    const across = x * street.nx + z * street.nz
    const alongOut = along < ringRoadOuter - 1 ? ringRoadOuter - 1 - along : Math.max(0, along - (street.length - 0.6))
    const acrossOut = Math.max(0, Math.abs(across) - (sidewalkOuter - 0.3))
    if (alongOut === 0 && acrossOut === 0) return 0
    best = Math.min(best, Math.hypot(alongOut, acrossOut))
  }
  return best
}

// Ce qu'il y a au sol à cet endroit : île du rond-point, chaussée, trottoir ou pelouse.
function surfaceAt(x, z) {
  const radius = Math.hypot(x, z)
  if (radius < islandRadius) return 'island'
  if (radius < ringRoadOuter) return 'road'
  let surface = radius < ringSidewalkOuter ? 'sidewalk' : 'grass'
  for (const street of layoutStreets) {
    const along = x * street.dx + z * street.dz
    const across = Math.abs(x * street.nx + z * street.nz)
    if (along < ringRoadOuter - 1 || along > street.length) continue
    if (across < roadHalf) return 'road'
    if (across < sidewalkOuter) surface = 'sidewalk'
  }
  return surface
}
const foliage = ['#d2a237', '#c8902c', '#ddb24c', '#b97a28', '#c46a2a']

const materials = (color, options = {}) => new THREE.MeshStandardMaterial({
  color,
  roughness: 0.84,
  flatShading: true,
  ...options,
})

// ---------- Performance : fusion des éléments immobiles ----------
// La rue compte plus de 2 600 petites pièces 3D (planches, fenêtres, marches…). Les dessiner une à une
// coûte des milliers d'appels au processeur graphique par image : c'est ce qui faisait ramer.
// On fusionne donc toutes les pièces immobiles qui ont le même aspect en un seul objet.
function materialSignature(material) {
  const color = (value) => (value?.isColor ? value.getHexString() : '')
  return [
    material.type, color(material.color), color(material.emissive), material.emissiveIntensity, material.roughness, material.metalness,
    material.map?.uuid, material.emissiveMap?.uuid, material.alphaMap?.uuid, material.normalMap?.uuid, material.gradientMap?.uuid,
    material.transparent, material.opacity, material.side, material.alphaTest, material.depthWrite, material.depthTest, material.blending,
    material.polygonOffset, material.polygonOffsetFactor, material.polygonOffsetUnits, material.fog, material.toneMapped, material.flatShading, material.wireframe,
  ].join('|')
}

function mergeStaticMeshes(root, { keep = [], mutable = [] } = {}) {
  root.updateMatrixWorld(true)
  const kept = new Set()
  for (const object of keep) object?.traverse?.((child) => kept.add(child))
  const mutableMaterials = new Set(mutable)
  const groups = new Map()
  root.traverse((object) => {
    if (!object.isMesh || object.isInstancedMesh || object.isSkinnedMesh || kept.has(object)) return
    if (Array.isArray(object.material) || !object.material.visible || object.material.vertexColors) return
    if (object.children.length || Object.keys(object.geometry.morphAttributes || {}).length) return
    for (let parent = object; parent; parent = parent.parent) if (!parent.visible) return
    const material = object.material
    const key = `${mutableMaterials.has(material) ? material.uuid : materialSignature(material)}|${object.castShadow}|${object.receiveShadow}|${object.renderOrder}`
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(object)
  })
  const inverseRoot = new THREE.Matrix4().copy(root.matrixWorld).invert()
  const matrix = new THREE.Matrix4()
  let before = 0
  let after = 0
  for (const meshes of groups.values()) {
    before += meshes.length
    if (meshes.length < 2) { after += meshes.length; continue }
    const geometries = meshes.map((mesh) => {
      const geometry = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone()
      for (const name of Object.keys(geometry.attributes)) if (!['position', 'normal', 'uv'].includes(name)) geometry.deleteAttribute(name)
      if (!geometry.attributes.normal) geometry.computeVertexNormals()
      if (!geometry.attributes.uv) geometry.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(geometry.attributes.position.count * 2), 2))
      geometry.clearGroups()
      matrix.multiplyMatrices(inverseRoot, mesh.matrixWorld)
      geometry.applyMatrix4(matrix)
      // Une pièce retournée (échelle négative) a ses faces à l'envers : on remet les triangles dans le bon sens.
      if (matrix.determinant() < 0) {
        for (const attribute of Object.values(geometry.attributes)) {
          const size = attribute.itemSize
          const array = attribute.array
          for (let index = 0; index < attribute.count; index += 3) {
            for (let k = 0; k < size; k += 1) {
              const a = (index + 1) * size + k
              const b = (index + 2) * size + k
              const swap = array[a]
              array[a] = array[b]
              array[b] = swap
            }
          }
        }
      }
      return geometry
    })
    const merged = mergeGeometries(geometries, false)
    geometries.forEach((geometry) => geometry.dispose())
    if (!merged) { after += meshes.length; continue }
    merged.computeBoundingSphere()
    const mesh = new THREE.Mesh(merged, meshes[0].material)
    mesh.castShadow = meshes[0].castShadow
    mesh.receiveShadow = meshes[0].receiveShadow
    mesh.renderOrder = meshes[0].renderOrder
    mesh.userData.merged = true
    root.add(mesh)
    for (const original of meshes) original.parent?.remove(original)
    after += 1
  }
  return { before, after }
}

function addBox(parent, material, position, size, rotation = [0, 0, 0]) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), material)
  mesh.position.set(...position)
  mesh.rotation.set(...rotation)
  mesh.receiveShadow = true
  mesh.castShadow = true
  parent.add(mesh)
  return mesh
}

function makeLabel(text, background = '#efe8da', color = '#2d2a2f') {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 96
  const context = canvas.getContext('2d')
  context.fillStyle = background
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.fillStyle = color
  context.font = 'bold 42px Georgia, serif'
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  context.fillText(text, canvas.width / 2, canvas.height / 2)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return new THREE.MeshBasicMaterial({ map: texture, side: THREE.DoubleSide })
}

function makeCanvasTexture(size, draw) {
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  draw(canvas.getContext('2d'), size)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.wrapS = THREE.RepeatWrapping
  texture.wrapT = THREE.RepeatWrapping
  texture.anisotropy = 4
  return texture
}

let textureCache = null
function getTextures() {
  if (textureCache) return textureCache
  // Bardage horizontal clair : teinté ensuite par la couleur de chaque maison.
  const siding = makeCanvasTexture(256, (context, size) => {
    const board = size / 8
    for (let index = 0; index < 8; index += 1) {
      const y = index * board
      const gradient = context.createLinearGradient(0, y, 0, y + board)
      gradient.addColorStop(0, '#ffffff')
      gradient.addColorStop(0.75, '#efefef')
      gradient.addColorStop(1, '#c4c4c4')
      context.fillStyle = gradient
      context.fillRect(0, y, size, board)
      context.fillStyle = 'rgba(60, 50, 40, .5)'
      context.fillRect(0, y + board - 2, size, 2)
    }
    for (let index = 0; index < 420; index += 1) {
      context.fillStyle = `rgba(0, 0, 0, ${Math.random() * 0.04})`
      context.fillRect(Math.random() * size, Math.random() * size, 8 + Math.random() * 24, 1)
    }
  })
  // Bardeaux de toiture décalés, avec une ombre sous chaque rang.
  const shingles = makeCanvasTexture(256, (context, size) => {
    const row = size / 8
    context.fillStyle = '#4a4a4a'
    context.fillRect(0, 0, size, size)
    for (let line = 0; line < 8; line += 1) {
      let x = line % 2 ? -16 : 0
      while (x < size) {
        const width = 20 + Math.random() * 26
        const light = 196 + Math.floor(Math.random() * 54)
        context.fillStyle = `rgb(${light}, ${light}, ${light})`
        context.fillRect(x + 1, line * row, width - 2, row - 2)
        context.fillStyle = 'rgba(0, 0, 0, .2)'
        context.fillRect(x + 1, line * row + row - 8, width - 2, 6)
        x += width
      }
    }
  })
  // Enduit : un crépi presque uni, avec un léger grain.
  const stucco = makeCanvasTexture(256, (context, size) => {
    context.fillStyle = '#f2f2f2'
    context.fillRect(0, 0, size, size)
    for (let index = 0; index < 2600; index += 1) {
      const light = 200 + Math.floor(Math.random() * 55)
      context.fillStyle = `rgba(${light}, ${light}, ${light}, .5)`
      context.fillRect(Math.random() * size, Math.random() * size, 2, 2)
    }
  })
  // Tôle ondulée / rideau métallique : bandes horizontales.
  const ribbed = makeCanvasTexture(256, (context, size) => {
    const rib = size / 16
    for (let index = 0; index < 16; index += 1) {
      const gradient = context.createLinearGradient(0, index * rib, 0, index * rib + rib)
      gradient.addColorStop(0, '#ffffff')
      gradient.addColorStop(0.5, '#d8d8d8')
      gradient.addColorStop(1, '#9a9a9a')
      context.fillStyle = gradient
      context.fillRect(0, index * rib, size, rib)
    }
  })
  textureCache = { siding, shingles, stucco, ribbed }
  return textureCache
}

// UV en mètres pour que la texture garde la même échelle sur toutes les boîtes.
function worldBoxUV(geometry, [width, height, depth], tile) {
  const uv = geometry.attributes.uv
  const faces = [[depth, height], [depth, height], [width, depth], [width, depth], [width, height], [width, height]]
  for (let face = 0; face < 6; face += 1) {
    for (let corner = 0; corner < 4; corner += 1) {
      const index = face * 4 + corner
      uv.setXY(index, uv.getX(index) * faces[face][0] / tile, uv.getY(index) * faces[face][1] / tile)
    }
  }
  uv.needsUpdate = true
}

function addTexturedBox(parent, material, position, size, rotation = [0, 0, 0], tile = 1.6) {
  const mesh = addBox(parent, material, position, size, rotation)
  worldBoxUV(mesh.geometry, size, tile)
  return mesh
}

function addGableWall(parent, material, baseWidth, rise, position, rotationY = 0, tile = 1.6) {
  const shape = new THREE.Shape()
  shape.moveTo(-baseWidth / 2, 0)
  shape.lineTo(baseWidth / 2, 0)
  shape.lineTo(0, rise)
  shape.closePath()
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: 0.14, bevelEnabled: false })
  geometry.translate(0, 0, -0.07)
  const uv = geometry.attributes.uv
  for (let index = 0; index < uv.count; index += 1) uv.setXY(index, uv.getX(index) / tile, uv.getY(index) / tile)
  const mesh = new THREE.Mesh(geometry, material)
  mesh.position.set(...position)
  mesh.rotation.y = rotationY
  mesh.castShadow = true
  mesh.receiveShadow = true
  parent.add(mesh)
  return mesh
}

// Pan de toit : faîtage le long de l'axe x local du pivot, pente vers +z local.
// direction : 0 → pente vers +z, PI → vers -z, PI/2 → vers +x, -PI/2 → vers -x.
function addRoofSlab(parent, palette, { origin, ridgeY, eaveY, run, length, direction, leafAnchors }) {
  const pivot = new THREE.Group()
  pivot.position.set(origin[0], 0, origin[1])
  pivot.rotation.y = direction
  parent.add(pivot)
  const thickness = 0.16
  const drop = ridgeY - eaveY
  const slopeLength = Math.hypot(run, drop)
  const angle = Math.atan2(drop, run)
  const slab = addTexturedBox(pivot, palette.roof, [0, (ridgeY + eaveY) / 2, run / 2], [length, thickness, slopeLength], [angle, 0, 0])
  addBox(slab, palette.trim, [0, -0.03, slopeLength / 2], [length + 0.04, thickness + 0.1, 0.07])
  for (const side of [-1, 1]) addBox(slab, palette.trim, [side * length / 2, -0.03, 0], [0.07, thickness + 0.1, slopeLength])
  if (leafAnchors) {
    const count = Math.round(length * slopeLength * 0.9)
    for (let index = 0; index < count; index += 1) {
      const anchor = new THREE.Object3D()
      anchor.position.set((Math.random() - 0.5) * length * 0.95, thickness / 2 + 0.012, (Math.random() - 0.5) * slopeLength * 0.95)
      anchor.rotation.set(-Math.PI / 2, 0, Math.random() * Math.PI * 2)
      slab.add(anchor)
      leafAnchors.push(anchor)
    }
  }
  return slab
}

function addWindow(parent, { x, y, z, width, height, rotationY = 0, palette, lit = false }) {
  const group = new THREE.Group()
  group.position.set(x, y, z)
  group.rotation.y = rotationY
  parent.add(group)
  const trim = palette.trim
  const casing = 0.11
  addBox(group, lit ? palette.glassLit : palette.glass, [0, 0, 0.025], [width, height, 0.03])
  addBox(group, trim, [-(width / 2 + casing / 2), 0, 0.06], [casing, height + casing * 2, 0.08])
  addBox(group, trim, [width / 2 + casing / 2, 0, 0.06], [casing, height + casing * 2, 0.08])
  addBox(group, trim, [0, height / 2 + casing * 0.85, 0.07], [width + casing * 3, casing * 1.5, 0.1])
  addBox(group, trim, [0, -height / 2 - casing / 2, 0.09], [width + casing * 2.6, casing * 0.9, 0.16])
  addBox(group, trim, [0, 0, 0.05], [width, 0.06, 0.04])
  for (const offset of [-width / 6, width / 6]) addBox(group, trim, [offset, height / 4, 0.05], [0.03, height / 2, 0.03])
  addBox(group, trim, [0, height / 4, 0.05], [width, 0.03, 0.03])
  return group
}

function addRailing(parent, palette, from, to, baseY) {
  const [x1, z1] = from
  const [x2, z2] = to
  const length = Math.hypot(x2 - x1, z2 - z1)
  if (length < 0.15) return
  const alongX = Math.abs(x2 - x1) > Math.abs(z2 - z1)
  const center = [(x1 + x2) / 2, (z1 + z2) / 2]
  const railSize = alongX ? [length, 0.07, 0.09] : [0.09, 0.07, length]
  addBox(parent, palette.trim, [center[0], baseY + 0.88, center[1]], railSize)
  addBox(parent, palette.trim, [center[0], baseY + 0.12, center[1]], railSize)
  const count = Math.floor(length / 0.17)
  for (let index = 1; index < count; index += 1) {
    const t = index / count
    addBox(parent, palette.trim, [x1 + (x2 - x1) * t, baseY + 0.5, z1 + (z2 - z1) * t], [0.045, 0.72, 0.045])
  }
}

// Panneau BD planté sur la pelouse : numéro de la maison et son titre.
const signRedraws = []

function drawHouseSign(canvas, house) {
  const context = canvas.getContext('2d')
  const { width, height } = canvas
  const display = '"Bangers", "Impact", "Arial Black", sans-serif'
  context.clearRect(0, 0, width, height)
  context.fillStyle = '#1f1b1d'
  context.fillRect(0, 0, width, height)
  context.fillStyle = '#f6d36b'
  context.fillRect(10, 10, width - 20, height - 20)
  context.fillStyle = '#1f1b1d'
  context.fillRect(10, 10, width - 20, 62)
  context.fillStyle = '#f6d36b'
  context.font = `40px ${display}`
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  context.fillText(house.title.toUpperCase(), width / 2, 44)
  const words = house.shortName.toUpperCase().split(' ')
  let size = 74
  let lines = []
  while (size > 30) {
    context.font = `${size}px ${display}`
    lines = []
    let line = ''
    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word
      if (context.measureText(candidate).width > width - 70 && line) {
        lines.push(line)
        line = word
      } else {
        line = candidate
      }
    }
    lines.push(line)
    const widest = Math.max(...lines.map((text) => context.measureText(text).width))
    if (lines.length <= 2 && widest <= width - 70 && lines.length * size * 1.02 <= height - 110) break
    size -= 4
  }
  const top = 72 + (height - 72 - lines.length * size * 1.02) / 2 + size * 0.52
  lines.forEach((text, index) => {
    const y = top + index * size * 1.02
    context.lineWidth = Math.max(6, size * 0.1)
    context.lineJoin = 'round'
    context.strokeStyle = '#1f1b1d'
    context.fillStyle = '#1f1b1d'
    context.fillText(text, width / 2 + 4, y + 4)
    context.fillStyle = '#d9543a'
    context.strokeText(text, width / 2, y)
    context.fillText(text, width / 2, y)
  })
}

function addHouseSign(group, scene, house, { x, z }) {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 300
  drawHouseSign(canvas, house)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 8
  signRedraws.push(() => {
    drawHouseSign(canvas, house)
    texture.needsUpdate = true
  })
  const sign = new THREE.Group()
  sign.position.set(x, 0, z)
  sign.rotation.y = x > 0 ? -0.25 : 0.25
  group.add(sign)
  const wood = materials('#5b4030', { roughness: 0.8 })
  for (const side of [-1, 1]) addBox(sign, wood, [side * 0.62, 0.75, -0.02], [0.08, 1.5, 0.08])
  addBox(sign, materials('#1f1b1d'), [0, 1.2, -0.01], [1.42, 0.86, 0.05])
  // Le carton est nettement décollé du fond noir (et décalé en profondeur) : plus de scintillement.
  const face = new THREE.MeshStandardMaterial({ map: texture, emissiveMap: texture, emissive: '#ffffff', emissiveIntensity: 0.15, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })
  const board = new THREE.Mesh(new THREE.PlaneGeometry(1.36, 0.8), face)
  board.position.set(0, 1.2, 0.045)
  sign.add(board)
  scene.userData.glow?.push({ material: face, day: 0.12, night: 0.55 })
}

// Redessine les panneaux une fois la police BD chargée.
function refreshHouseSigns() {
  if (!document.fonts?.load) return
  document.fonts.load('64px "Bangers"').then(() => signRedraws.forEach((redraw) => redraw())).catch(() => {})
}

function makeHouse(scene, house, index) {
  const { facade } = house
  if (facade.kind === 'local') return makeLocal(scene, house)
  const textures = getTextures()
  const { shingles } = textures
  const leafAnchors = scene.userData.leafAnchors || (scene.userData.leafAnchors = [])
  const group = new THREE.Group()
  const width = 5.6 + (index % 3) * 0.3
  const depth = 6.2
  const frontZ = depth / 2
  const frontFace = frontZ
  const baseY = 0.45
  // Une maison à étage a des murs deux fois plus hauts (et une deuxième rangée de fenêtres).
  const storeys = facade.storeys || 1
  const groundHeight = 2.9
  const wallHeight = storeys === 2 ? 5.3 : groundHeight
  const wallTop = baseY + wallHeight
  const hasGarage = facade.shape === 'awning' || facade.shape === 'balcony'
  const porchWidth = 2.9
  const porchDepth = 1.7
  const porchX = width / 2 - porchWidth / 2 - 0.3
  const doorWidth = 0.95
  const doorHeight = 2.2
  const doorX = porchX - 0.45
  const leftCenter = (-width / 2 + porchX - porchWidth / 2) / 2
  // Au coucher du soleil, la plupart des fenêtres sont allumées.
  const lit = (n) => (index + n) % 3 !== 1
  const wallColor = new THREE.Color(facade.wallColor)
  const palette = {
    wall: new THREE.MeshStandardMaterial({ map: textures.siding, color: wallColor, roughness: 0.9 }),
    roof: new THREE.MeshStandardMaterial({ map: shingles, color: new THREE.Color(facade.roofColor).multiplyScalar(1.25), roughness: 0.95 }),
    trim: materials(facade.trimColor, { roughness: 0.7 }),
    door: materials(facade.doorColor, { roughness: 0.6 }),
    doorPanel: materials(new THREE.Color(facade.doorColor).multiplyScalar(0.78), { roughness: 0.6 }),
    glass: materials('#8ea6ad', { roughness: 0.12, metalness: 0.25, emissive: '#ffcf8a', emissiveIntensity: 0.04 }),
    glassLit: materials('#f3d49a', { roughness: 0.3, emissive: '#ffae4a', emissiveIntensity: 0.85 }),
    dark: materials('#231f1c'),
    brass: materials('#b8913f', { metalness: 0.5, roughness: 0.35 }),
    foundation: materials('#8c877e', { roughness: 0.95 }),
    deck: materials('#7d5f45', { roughness: 0.9 }),
    brick: materials('#86483a', { roughness: 0.95 }),
    concrete: materials('#a39e94', { roughness: 0.95 }),
    bush: materials(index % 2 ? '#5b6138' : '#6b6a3a'),
    bushAutumn: materials(index % 2 ? '#a3592a' : '#b9862f'),
  }

  // Socle et murs (creux, pour que la porte puisse s'ouvrir).
  addBox(group, palette.foundation, [0, (baseY - 0.1) / 2, 0], [width + 0.14, baseY + 0.1, depth + 0.14])
  const wallThickness = 0.18
  const wallY = baseY + wallHeight / 2
  addTexturedBox(group, palette.wall, [0, wallY, -depth / 2 + wallThickness / 2], [width, wallHeight, wallThickness])
  addTexturedBox(group, palette.wall, [-width / 2 + wallThickness / 2, wallY, 0], [wallThickness, wallHeight, depth])
  addTexturedBox(group, palette.wall, [width / 2 - wallThickness / 2, wallY, 0], [wallThickness, wallHeight, depth])
  const doorOpening = doorWidth + 0.04
  const frontWallZ = depth / 2 - wallThickness / 2
  const leftSegment = doorX - doorOpening / 2 + width / 2
  const rightSegment = width / 2 - doorX - doorOpening / 2
  addTexturedBox(group, palette.wall, [-width / 2 + leftSegment / 2, wallY, frontWallZ], [leftSegment, wallHeight, wallThickness])
  addTexturedBox(group, palette.wall, [width / 2 - rightSegment / 2, wallY, frontWallZ], [rightSegment, wallHeight, wallThickness])
  const headerHeight = wallTop - (baseY + doorHeight)
  addTexturedBox(group, palette.wall, [doorX, wallTop - headerHeight / 2, frontWallZ], [doorOpening, headerHeight, wallThickness])
  addBox(group, palette.dark, [doorX, baseY + 1.2, frontZ - 0.9], [1.8, 2.4, 0.05])
  addBox(group, palette.trim, [0, wallTop - 0.09, 0], [width + 0.06, 0.18, depth + 0.06])
  for (const cornerX of [-width / 2, width / 2]) {
    for (const cornerZ of [-depth / 2, depth / 2]) addBox(group, palette.trim, [cornerX, wallY, cornerZ], [0.15, wallHeight, 0.15])
  }

  // Toit : à deux pans, pentu ou plat (maison moderne).
  const roofType = facade.roof || 'gable'
  const pitched = roofType === 'gable' || roofType === 'steep'
  const eaveY = wallTop - 0.2
  const roofRun = depth / 2 + 0.55
  const roofLength = width + 0.8
  let ridgeY = wallTop + (facade.floors === 2 ? 2.4 : 1.85)
  if (roofType === 'steep') ridgeY = wallTop + (facade.floors === 2 ? 2.9 : 2.4)
  if (pitched) {
    for (const direction of [0, Math.PI]) {
      addRoofSlab(group, palette, { origin: [0, 0], ridgeY, eaveY, run: roofRun, length: roofLength, direction, leafAnchors })
    }
    addBox(group, palette.roof, [0, ridgeY + 0.07, 0], [roofLength, 0.12, 0.26])
    for (const side of [-1, 1]) {
      addGableWall(group, palette.wall, depth, (ridgeY - wallTop) * 0.96, [side * (width / 2 - 0.08), wallTop, 0], Math.PI / 2)
    }
    addWindow(group, { x: width / 2 + 0.01, y: wallTop + 0.6, z: 0, width: 0.5, height: 0.5, rotationY: Math.PI / 2, palette, lit: lit(1) })
  } else {
    // Toit plat débordant, avec un acrotère sombre : look moderne.
    addBox(group, palette.roof, [0, wallTop + 0.08, 0], [width + 0.7, 0.22, depth + 0.7])
    addBox(group, palette.trim, [0, wallTop + 0.24, depth / 2 + 0.33], [width + 0.7, 0.12, 0.06])
    addBox(group, palette.trim, [0, wallTop + 0.24, -depth / 2 - 0.33], [width + 0.7, 0.12, 0.06])
    for (const side of [-1, 1]) addBox(group, palette.trim, [side * (width / 2 + 0.33), wallTop + 0.24, 0], [0.06, 0.12, depth + 0.7])
    ridgeY = wallTop + 0.6
  }

  // Cheminée en brique.
  const chimneyHeight = ridgeY + 0.7 - (wallTop - 0.4)
  addBox(group, palette.brick, [width / 2 - 1.0, wallTop - 0.4 + chimneyHeight / 2, -1.0], [0.7, chimneyHeight, 0.62])
  addBox(group, palette.foundation, [width / 2 - 1.0, ridgeY + 0.74, -1.0], [0.84, 0.1, 0.76])

  // Fenêtres de façade et des côtés.
  if (facade.shape === 'bay') {
    const bayWidth = 2.1
    const bayDepth = 0.6
    const bayTop = baseY + 2.45
    addTexturedBox(group, palette.wall, [leftCenter, (baseY + 0.25 + bayTop) / 2, frontZ + bayDepth / 2], [bayWidth, bayTop - baseY - 0.25, bayDepth])
    addBox(group, palette.foundation, [leftCenter, (baseY + 0.25) / 2, frontZ + bayDepth / 2], [bayWidth + 0.05, baseY + 0.25, bayDepth + 0.05])
    addWindow(group, { x: leftCenter, y: baseY + 1.4, z: frontZ + bayDepth, width: 1.5, height: 1.25, palette, lit: true })
    addRoofSlab(group, palette, { origin: [leftCenter, frontZ], ridgeY: bayTop + 0.42, eaveY: bayTop, run: bayDepth + 0.2, length: bayWidth + 0.3, direction: 0 })
  } else {
    ;[-0.48, 0.48].forEach((offset, windowIndex) => {
      addWindow(group, { x: leftCenter + offset, y: baseY + 1.45, z: frontFace, width: 0.78, height: 1.25, palette, lit: lit(windowIndex) })
    })
  }
  addWindow(group, { x: porchX + 0.75, y: baseY + 1.45, z: frontFace, width: 0.82, height: 1.25, palette, lit: lit(2) })
  for (const side of [-1, 1]) {
    for (const offsetZ of [-1.4, 1.2]) {
      addWindow(group, { x: side * width / 2, y: baseY + 1.45, z: offsetZ, width: 0.8, height: 1.2, rotationY: side * Math.PI / 2, palette, lit: lit(side + 3) && offsetZ > 0 })
    }
  }
  addWindow(group, { x: 0, y: baseY + 1.45, z: -depth / 2, width: 0.9, height: 1.2, rotationY: Math.PI, palette })

  // Étage : une rangée de fenêtres en façade et sur les côtés, et un bandeau entre les deux niveaux.
  if (storeys === 2) {
    const upperY = baseY + groundHeight + 1.25
    addBox(group, palette.trim, [0, baseY + groundHeight + 0.05, frontFace + 0.03], [width + 0.06, 0.14, 0.08])
    for (const x of [leftCenter - 0.48, leftCenter + 0.48, porchX + 0.1, porchX + 1.0]) {
      addWindow(group, { x, y: upperY, z: frontFace, width: 0.72, height: 1.1, palette, lit: lit(Math.round(x * 3)) })
    }
    for (const side of [-1, 1]) {
      for (const offsetZ of [-1.4, 1.2]) {
        addWindow(group, { x: side * width / 2, y: upperY, z: offsetZ, width: 0.75, height: 1.05, rotationY: side * Math.PI / 2, palette, lit: lit(side + 4) && offsetZ < 0 })
      }
    }
  }

  // Aile en L sur le côté (pour les maisons sans garage) : un volume plus bas, avec son propre toit.
  if (facade.wing && !hasGarage) {
    const wingWidth = 3.0
    const wingDepth = 4.2
    const wingHeight = 2.6
    const wingX = -(width / 2 + wingWidth / 2 - 0.05)
    const wingZ = -depth / 2 + wingDepth / 2 + 0.2
    const wingTop = baseY + wingHeight
    addBox(group, palette.foundation, [wingX, (baseY - 0.1) / 2, wingZ], [wingWidth + 0.1, baseY + 0.1, wingDepth + 0.1])
    addTexturedBox(group, palette.wall, [wingX, baseY + wingHeight / 2, wingZ], [wingWidth, wingHeight, wingDepth])
    addBox(group, palette.trim, [wingX, wingTop - 0.08, wingZ], [wingWidth + 0.06, 0.16, wingDepth + 0.06])
    const wingRidge = wingTop + 1.3
    for (const direction of [Math.PI / 2, -Math.PI / 2]) {
      addRoofSlab(group, palette, { origin: [wingX, wingZ], ridgeY: wingRidge, eaveY: wingTop - 0.15, run: wingWidth / 2 + 0.35, length: wingDepth + 0.5, direction, leafAnchors })
    }
    addGableWall(group, palette.wall, wingWidth, wingRidge - wingTop - 0.1, [wingX, wingTop, wingZ + wingDepth / 2 - 0.06])
    addWindow(group, { x: wingX, y: baseY + 1.35, z: wingZ + wingDepth / 2, width: 1.3, height: 1.1, palette, lit: lit(5) })
  }

  // Lucarne pour les maisons avec un grenier.
  if (facade.floors === 2 && pitched && storeys === 1) {
    const dormerX = facade.shape === 'bay' ? porchX : leftCenter
    const dormerZ = frontZ - 0.35
    const surfaceY = ridgeY - (dormerZ / roofRun) * (ridgeY - eaveY)
    const dormerWidth = 1.6
    const dormerTop = surfaceY + 1.1
    const dormerBottom = surfaceY - 0.3
    addTexturedBox(group, palette.wall, [dormerX, (dormerTop + dormerBottom) / 2, dormerZ - 1.0], [dormerWidth, dormerTop - dormerBottom, 2.0])
    addWindow(group, { x: dormerX, y: surfaceY + 0.55, z: dormerZ, width: 0.95, height: 0.7, palette, lit: lit(1) })
    for (const direction of [Math.PI / 2, -Math.PI / 2]) {
      addRoofSlab(group, palette, { origin: [dormerX, dormerZ - 0.9], ridgeY: dormerTop + 0.55, eaveY: dormerTop - 0.05, run: dormerWidth / 2 + 0.2, length: 2.35, direction, leafAnchors })
    }
    addGableWall(group, palette.wall, dormerWidth, 0.55, [dormerX, dormerTop, dormerZ - 0.02])
  }

  // Porche couvert à colonnes, sous un pignon en façade.
  const porchFrontZ = frontZ + porchDepth
  const porchEave = baseY + groundHeight - 0.1
  addBox(group, palette.deck, [porchX, baseY - 0.06, frontZ + porchDepth / 2], [porchWidth, 0.12, porchDepth])
  addBox(group, palette.foundation, [porchX, (baseY - 0.12) / 2, frontZ + porchDepth / 2], [porchWidth - 0.1, baseY - 0.12, porchDepth - 0.1])
  for (let step = 0; step < 3; step += 1) {
    const top = baseY - (step + 1) * 0.15
    addBox(group, palette.deck, [doorX, top / 2, porchFrontZ + step * 0.3 + 0.15], [1.25, top, 0.3])
  }
  const columnInset = 0.15
  const columnHeight = porchEave - baseY
  for (const side of [-1, 1]) {
    const columnX = porchX + side * (porchWidth / 2 - columnInset)
    addBox(group, palette.trim, [columnX, baseY + columnHeight / 2, porchFrontZ - columnInset], [0.2, columnHeight, 0.2])
    addBox(group, palette.trim, [columnX, baseY + 0.12, porchFrontZ - columnInset], [0.3, 0.24, 0.3])
    addRailing(group, palette, [columnX, porchFrontZ - columnInset - 0.12], [columnX, frontZ + 0.1], baseY)
  }
  addRailing(group, palette, [porchX - porchWidth / 2 + columnInset + 0.1, porchFrontZ - columnInset], [doorX - 0.66, porchFrontZ - columnInset], baseY)
  addRailing(group, palette, [doorX + 0.66, porchFrontZ - columnInset], [porchX + porchWidth / 2 - columnInset - 0.1, porchFrontZ - columnInset], baseY)
  addBox(group, palette.trim, [porchX, porchEave - 0.12, porchFrontZ - columnInset], [porchWidth, 0.26, 0.26])
  addBox(group, palette.trim, [porchX, porchEave + 0.02, frontZ + porchDepth / 2], [porchWidth, 0.06, porchDepth])
  if (roofType === 'flat') {
    // Maison moderne : un auvent plat au lieu du petit pignon.
    addBox(group, palette.roof, [porchX, porchEave + 0.12, frontZ + porchDepth / 2 + 0.1], [porchWidth + 0.3, 0.16, porchDepth + 0.4])
    addBox(group, palette.trim, [porchX, porchEave + 0.22, porchFrontZ + 0.3], [porchWidth + 0.3, 0.1, 0.05])
  } else {
    const porchRoofBack = 0.9
    const porchRoofFront = porchFrontZ + 0.3
    const porchRidge = porchEave + 1.35
    for (const direction of [Math.PI / 2, -Math.PI / 2]) {
      addRoofSlab(group, palette, {
        origin: [porchX, (porchRoofBack + porchRoofFront) / 2],
        ridgeY: porchRidge,
        eaveY: porchEave - 0.05,
        run: porchWidth / 2 + 0.3,
        length: porchRoofFront - porchRoofBack,
        direction,
        leafAnchors,
      })
    }
    addGableWall(group, palette.wall, porchWidth + 0.1, porchRidge - porchEave - 0.1, [porchX, porchEave + 0.05, porchFrontZ - 0.05])
    addWindow(group, { x: porchX, y: porchEave + 0.5, z: porchFrontZ + 0.02, width: 0.42, height: 0.42, palette, lit: lit(2) })
  }

  // Porte d'entrée, montée sur une charnière à gauche.
  addBox(group, palette.trim, [doorX - doorWidth / 2 - 0.07, baseY + doorHeight / 2, frontFace + 0.04], [0.13, doorHeight + 0.08, 0.1])
  addBox(group, palette.trim, [doorX + doorWidth / 2 + 0.07, baseY + doorHeight / 2, frontFace + 0.04], [0.13, doorHeight + 0.08, 0.1])
  addBox(group, palette.trim, [doorX, baseY + doorHeight + 0.1, frontFace + 0.05], [doorWidth + 0.4, 0.18, 0.12])
  const doorPivot = new THREE.Group()
  doorPivot.position.set(doorX - doorWidth / 2, baseY, frontFace - 0.05)
  addBox(doorPivot, palette.door, [doorWidth / 2, doorHeight / 2, 0], [doorWidth, doorHeight, 0.08])
  addBox(doorPivot, palette.glass, [doorWidth / 2, doorHeight * 0.74, 0.045], [doorWidth * 0.62, doorHeight * 0.28, 0.02])
  addBox(doorPivot, palette.doorPanel, [doorWidth / 2, doorHeight * 0.3, 0.045], [doorWidth * 0.62, doorHeight * 0.36, 0.02])
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), palette.brass)
  knob.position.set(doorWidth - 0.12, 1.0, 0.07)
  doorPivot.add(knob)
  group.add(doorPivot)

  const lamp = addBox(group, materials('#ffd38a', { emissive: '#ffb347', emissiveIntensity: 1.4 }), [doorX + 0.78, baseY + 2.15, frontFace + 0.12], [0.16, 0.24, 0.16])
  lamp.castShadow = false
  scene.userData.glow?.push(
    { material: lamp.material, day: 0.3, night: 2.4 },
    { material: palette.glassLit, day: 0.25, night: 1.5 },
    { material: palette.glass, day: 0.04, night: 0.2 },
  )
  addBox(group, palette.dark, [doorX + 0.78, baseY + 2.3, frontFace + 0.12], [0.22, 0.05, 0.22])

  const buttonPlate = addBox(group, palette.trim, [doorX - 0.8, baseY + 1.25, frontFace + 0.03], [0.26, 0.4, 0.05])
  const button = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.08, 20), palette.brass)
  button.rotation.x = Math.PI / 2
  button.position.set(doorX - 0.8, baseY + 1.3, frontFace + 0.08)
  button.userData.houseId = house.id
  group.add(button)
  const buttonLabel = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.08), makeLabel('SONNER'))
  buttonLabel.position.set(doorX - 0.8, baseY + 1.13, frontFace + 0.06)
  group.add(buttonLabel)
  const addressPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.14), makeLabel(String(house.number).padStart(2, '0')))
  addressPlate.position.set(doorX + 0.78, baseY + 1.75, frontFace + 0.03)
  group.add(addressPlate)

  // Garage en bois sur le côté.
  const pathEnd = houseOffsetX - sidewalkOuter + 0.1
  if (hasGarage) {
    const garageWidth = 3.2
    const garageDepth = depth - 1.0
    const garageFront = frontZ - 0.4
    const garageX = -(width / 2 + garageWidth / 2 - 0.05)
    const garageZ = garageFront - garageDepth / 2
    const garageTop = 2.85
    addBox(group, palette.foundation, [garageX, 0.03, garageZ], [garageWidth + 0.1, 0.18, garageDepth + 0.1])
    addTexturedBox(group, palette.wall, [garageX, (0.12 + garageTop) / 2, garageZ], [garageWidth, garageTop - 0.12, garageDepth])
    const doorMaterial = materials('#a0622c', { roughness: 0.75 })
    const panelMaterial = materials('#87501f', { roughness: 0.8 })
    addBox(group, doorMaterial, [garageX, 0.12 + 1.05, garageFront + 0.04], [2.5, 2.1, 0.08])
    for (let column = 0; column < 4; column += 1) {
      const panelX = garageX - 0.93 + column * 0.62
      addBox(group, palette.glass, [panelX, 1.88, garageFront + 0.085], [0.46, 0.26, 0.02])
      for (let row = 0; row < 2; row += 1) addBox(group, panelMaterial, [panelX, 0.55 + row * 0.62, garageFront + 0.085], [0.48, 0.46, 0.02])
    }
    addBox(group, palette.trim, [garageX, 2.3, garageFront + 0.06], [2.8, 0.14, 0.12])
    for (const side of [-1, 1]) addBox(group, palette.trim, [garageX + side * 1.33, 1.2, garageFront + 0.05], [0.14, 2.2, 0.1])
    const garageRidge = garageTop + 1.15
    for (const direction of [Math.PI / 2, -Math.PI / 2]) {
      addRoofSlab(group, palette, { origin: [garageX, garageZ + 0.15], ridgeY: garageRidge, eaveY: garageTop - 0.12, run: garageWidth / 2 + 0.35, length: garageDepth + 0.6, direction, leafAnchors })
    }
    addGableWall(group, palette.wall, garageWidth, garageRidge - garageTop - 0.1, [garageX, garageTop, garageFront - 0.06])
    addBox(group, palette.concrete, [garageX, 0.02, (garageFront + pathEnd) / 2], [2.8, 0.06, pathEnd - garageFront])
  }

  // Petite clôture blanche devant le jardin (ouverte devant l'allée).
  if (facade.fence && !hasGarage) {
    const fenceZ = pathEnd - 0.5
    const picket = palette.trim
    for (let x = -width / 2 - 0.9; x <= width / 2 + 0.9; x += 0.28) {
      if (Math.abs(x - doorX) < 0.7) continue
      addBox(group, picket, [x, 0.42, fenceZ], [0.07, 0.84, 0.04])
    }
    for (const [from, to] of [[-width / 2 - 0.9, doorX - 0.7], [doorX + 0.7, width / 2 + 0.9]]) {
      for (const y of [0.3, 0.66]) addBox(group, picket, [(from + to) / 2, y, fenceZ - 0.03], [to - from, 0.06, 0.03])
    }
  }

  // Allée en dalles jusqu'au trottoir, buissons au pied de la façade.
  const stepsEnd = porchFrontZ + 0.9
  for (let slabZ = stepsEnd + 0.35; slabZ < pathEnd - 0.2; slabZ += 0.8) {
    addBox(group, palette.concrete, [doorX, 0.0, slabZ], [0.95, 0.06, 0.6])
  }
  for (const [bushX, autumn, size] of [[-width / 2 + 0.45, false, 0.5], [porchX - porchWidth / 2 - 0.35, true, 0.42], [width / 2 + 0.2, false, 0.46]]) {
    if (hasGarage && bushX < -width / 2 + 1) continue
    const bush = new THREE.Mesh(new THREE.DodecahedronGeometry(size, 0), autumn ? palette.bushAutumn : palette.bush)
    bush.scale.set(1.2, 0.85, 1)
    bush.rotation.y = index + bushX
    bush.position.set(bushX, size * 0.6, frontZ + 0.45)
    group.add(bush)
  }

  addHouseSign(group, scene, house, { x: doorX + (index % 2 ? -1.35 : 1.35), z: pathEnd - 0.75 })

  const placement = housePlacement(house)
  group.position.set(placement.center.x, 0, placement.center.z)
  group.rotation.y = placement.yaw
  scene.add(group)
  group.updateMatrixWorld(true)

  const bellPosition = group.localToWorld(new THREE.Vector3(doorX - 0.8, 1.5, frontFace + 0.12))
  const approach = group.localToWorld(new THREE.Vector3(doorX, 0, frontFace + 1.45))
  button.userData.house = house
  button.userData.door = doorPivot
  button.userData.approach = approach
  button.userData.bellPosition = bellPosition
  button.userData.side = house.side
  // Face à la porte, et le point de la rue juste devant (pour y déposer le visiteur).
  button.userData.yaw = placement.yaw
  const spotAlong = approach.x * placement.street.dx + approach.z * placement.street.dz
  button.userData.streetSpot = streetPoint(placement.street, spotAlong, house.side * 1.2)
  buttonPlate.userData.houseId = house.id
  return button
}

// La maison des Sources n'est pas une vraie maison : c'est un local technique,
// pour montrer qu'il n'y a rien à « visiter » ici, seulement des références rangées.
function localPlateTexture() {
  return makeTexture(512, 192, (context) => {
    context.fillStyle = '#f2c94c'
    context.fillRect(0, 0, 512, 192)
    context.fillStyle = '#1f1b1d'
    context.fillRect(8, 8, 496, 176)
    context.fillStyle = '#f2c94c'
    context.textAlign = 'center'
    context.font = 'bold 64px "Chalkboard SE", "Comic Sans MS", sans-serif'
    context.fillText('LOCAL · SOURCES', 256, 92, 470)
    context.font = '30px "Chalkboard SE", "Comic Sans MS", sans-serif'
    context.fillText('Archives et références · accès libre', 256, 148, 470)
  })
}

function makeLocal(scene, house) {
  const { facade } = house
  const { stucco, ribbed } = getTextures()
  const group = new THREE.Group()
  const width = 5.2
  const depth = 4.4
  const height = 2.9
  const baseY = 0.12
  const frontZ = depth / 2
  const doorWidth = 0.95
  const doorHeight = 2.1
  const doorX = width / 2 - 1.05
  const concrete = new THREE.MeshStandardMaterial({ map: stucco, color: facade.wallColor, roughness: 0.95 })
  const metal = materials('#8d969c', { roughness: 0.45, metalness: 0.55 })
  const dark = materials('#1d1c1f')
  const steel = materials(facade.doorColor, { roughness: 0.5, metalness: 0.45 })

  // Dalle, murs en béton, toit plat avec acrotère et gouttière.
  addBox(group, materials('#8c877e', { roughness: 0.95 }), [0, baseY / 2, 0], [width + 0.3, baseY, depth + 0.3])
  const wallY = baseY + height / 2
  addTexturedBox(group, concrete, [0, wallY, -0.1], [width, height, depth - 0.2])
  addBox(group, dark, [doorX, baseY + doorHeight / 2, frontZ - 0.12], [doorWidth + 0.1, doorHeight + 0.05, 0.1])
  addBox(group, materials(facade.roofColor, { roughness: 0.9 }), [0, baseY + height + 0.1, 0], [width + 0.4, 0.2, depth + 0.4])
  addBox(group, materials('#5a5d62'), [0, baseY + height + 0.28, frontZ + 0.17], [width + 0.4, 0.16, 0.06])
  addBox(group, metal, [-width / 2 - 0.12, (baseY + height) / 2, frontZ + 0.1], [0.09, baseY + height, 0.09])

  // Rideau métallique baissé, avec une bande jaune et noire.
  const shutterWidth = 2.5
  const shutterX = -width / 2 + 0.3 + shutterWidth / 2
  addTexturedBox(group, new THREE.MeshStandardMaterial({ map: ribbed, color: '#a7aeb3', roughness: 0.5, metalness: 0.5 }), [shutterX, baseY + 1.1, frontZ - 0.02], [shutterWidth, 2.2, 0.06], [0, 0, 0], 1)
  addBox(group, metal, [shutterX, baseY + 2.3, frontZ + 0.04], [shutterWidth + 0.2, 0.22, 0.14])
  const hazard = makeTexture(256, 32, (context) => {
    context.fillStyle = '#f2c94c'
    context.fillRect(0, 0, 256, 32)
    context.fillStyle = '#1f1b1d'
    for (let x = -32; x < 256; x += 32) {
      context.beginPath()
      context.moveTo(x, 32); context.lineTo(x + 16, 0); context.lineTo(x + 32, 0); context.lineTo(x + 16, 32)
      context.fill()
    }
  })
  const band = new THREE.Mesh(new THREE.PlaneGeometry(shutterWidth, 0.16), new THREE.MeshStandardMaterial({ map: hazard, roughness: 0.7 }))
  band.position.set(shutterX, baseY + 0.12, frontZ + 0.016)
  group.add(band)

  // Plaque « LOCAL · SOURCES » au-dessus de la porte, et une lampe grillagée.
  const plateTexture = localPlateTexture()
  const plateMaterial = new THREE.MeshStandardMaterial({ map: plateTexture, emissiveMap: plateTexture, emissive: '#ffffff', emissiveIntensity: 0.2, roughness: 0.8 })
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 0.71), plateMaterial)
  plate.position.set(doorX - 0.2, baseY + doorHeight + 0.5, frontZ + 0.012)
  group.add(plate)
  const lamp = addBox(group, materials('#ffd38a', { emissive: '#ffb347', emissiveIntensity: 1.4 }), [doorX + 0.85, baseY + 2.25, frontZ + 0.12], [0.2, 0.16, 0.16])
  lamp.castShadow = false
  for (const offset of [-0.07, 0, 0.07]) addBox(group, dark, [doorX + 0.85 + offset, baseY + 2.25, frontZ + 0.21], [0.015, 0.18, 0.015])
  scene.userData.glow?.push({ material: lamp.material, day: 0.3, night: 2.4 }, { material: plateMaterial, day: 0.15, night: 0.5 })

  // Grille d'aération et coffret électrique.
  addBox(group, metal, [doorX + 0.85, baseY + 0.7, frontZ + 0.02], [0.5, 0.35, 0.05])
  for (let slat = -2; slat <= 2; slat += 1) addBox(group, dark, [doorX + 0.85, baseY + 0.7 + slat * 0.06, frontZ + 0.05], [0.44, 0.02, 0.02])
  addBox(group, materials('#c9c4b8'), [-width / 2 - 0.02, baseY + 1.5, 0.6], [0.08, 0.6, 0.45])

  // Cartons « ARCHIVES », une palette et une poubelle devant.
  const cardboard = materials('#b68a55', { roughness: 0.95 })
  const archiveLabel = makeLabel('ARCHIVES', '#efe6d0', '#3b2a1c')
  for (const [x, y, z, size, turn] of [[-width / 2 - 0.55, 0.25, frontZ + 0.5, 0.5, 0.2], [-width / 2 - 0.5, 0.72, frontZ + 0.45, 0.44, -0.1], [-width / 2 - 1.15, 0.22, frontZ + 0.9, 0.44, 0.5]]) {
    const box = addBox(group, cardboard, [x, y, z], [size, size * 0.9, size], [0, turn, 0])
    const label = new THREE.Mesh(new THREE.PlaneGeometry(size * 0.7, size * 0.26), archiveLabel)
    label.position.set(0, 0, size / 2 + 0.005)
    box.add(label)
  }
  addBox(group, materials('#9a7b52', { roughness: 0.95 }), [-width / 2 - 0.55, 0.07, frontZ + 0.5], [1.0, 0.12, 0.8])
  const bin = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.27, 0.9, 12), materials('#3f5a45', { roughness: 0.7 }))
  bin.position.set(width / 2 + 0.5, 0.45, frontZ + 0.3)
  group.add(bin)
  addBox(group, materials('#2f4433'), [width / 2 + 0.5, 0.93, frontZ + 0.3], [0.66, 0.06, 0.66])

  // Porte en acier, sur charnière (elle s'ouvre comme les autres).
  addBox(group, metal, [doorX, baseY + doorHeight + 0.06, frontZ + 0.03], [doorWidth + 0.24, 0.12, 0.08])
  for (const side of [-1, 1]) addBox(group, metal, [doorX + side * (doorWidth / 2 + 0.06), baseY + doorHeight / 2, frontZ + 0.03], [0.1, doorHeight, 0.08])
  const doorPivot = new THREE.Group()
  doorPivot.position.set(doorX - doorWidth / 2, baseY, frontZ - 0.02)
  addBox(doorPivot, steel, [doorWidth / 2, doorHeight / 2, 0], [doorWidth, doorHeight, 0.07])
  addBox(doorPivot, metal, [doorWidth - 0.14, 1.0, 0.06], [0.2, 0.04, 0.05])
  addBox(doorPivot, dark, [doorWidth / 2, doorHeight * 0.8, 0.04], [doorWidth * 0.5, 0.18, 0.01])
  group.add(doorPivot)

  // Sonnette et numéro, comme sur les maisons.
  const frontFace = frontZ
  const buttonPlate = addBox(group, metal, [doorX - 0.8, baseY + 1.25, frontFace + 0.03], [0.26, 0.4, 0.05])
  const button = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.08, 20), materials('#b8913f', { metalness: 0.5, roughness: 0.35 }))
  button.rotation.x = Math.PI / 2
  button.position.set(doorX - 0.8, baseY + 1.3, frontFace + 0.08)
  button.userData.houseId = house.id
  group.add(button)
  const buttonLabel = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.08), makeLabel('SONNER'))
  buttonLabel.position.set(doorX - 0.8, baseY + 1.13, frontFace + 0.06)
  group.add(buttonLabel)
  const addressPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.14), makeLabel(String(house.number).padStart(2, '0')))
  addressPlate.position.set(doorX + 0.85, baseY + 1.75, frontFace + 0.03)
  group.add(addressPlate)

  // Allée en béton jusqu'au trottoir.
  const pathEnd = houseOffsetX - sidewalkOuter + 0.1
  addBox(group, materials('#a39e94', { roughness: 0.95 }), [doorX, 0.01, (frontZ + pathEnd) / 2], [1.2, 0.05, pathEnd - frontZ])
  addHouseSign(group, scene, house, { x: doorX + 1.6, z: pathEnd - 0.75 })

  const placement = housePlacement(house)
  group.position.set(placement.center.x, 0, placement.center.z)
  group.rotation.y = placement.yaw
  scene.add(group)
  group.updateMatrixWorld(true)

  const approach = group.localToWorld(new THREE.Vector3(doorX, 0, frontFace + 1.45))
  button.userData.house = house
  button.userData.door = doorPivot
  button.userData.approach = approach
  button.userData.bellPosition = group.localToWorld(new THREE.Vector3(doorX - 0.8, 1.5, frontFace + 0.12))
  button.userData.side = house.side
  button.userData.yaw = placement.yaw
  const spotAlong = approach.x * placement.street.dx + approach.z * placement.street.dz
  button.userData.streetSpot = streetPoint(placement.street, spotAlong, house.side * 1.2)
  buttonPlate.userData.houseId = house.id
  return button
}

// Texture d'une feuille d'érable (blanche, teintée ensuite par la couleur de chaque feuille).
let leafTextureCache = null
function leafShapeTexture() {
  if (leafTextureCache) return leafTextureCache
  const size = 128
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const context = canvas.getContext('2d')
  const cx = size / 2
  const cy = size * 0.56
  // Contour : 5 lobes pointus, plus une petite échancrure à la base.
  context.beginPath()
  const steps = 200
  for (let index = 0; index <= steps; index += 1) {
    const angle = (index / steps) * Math.PI * 2
    const lobe = Math.abs(Math.cos(angle * 2.5))
    const tooth = 0.06 * Math.abs(Math.sin(angle * 12.5))
    const base = Math.abs(angle - Math.PI) < Math.PI * 0.12 ? 0.6 : 1
    const radius = size * 0.44 * (0.42 + 0.58 * lobe ** 1.8 + tooth) * base
    const px = cx + Math.sin(angle) * radius
    const py = cy - Math.cos(angle) * radius
    if (index === 0) context.moveTo(px, py)
    else context.lineTo(px, py)
  }
  context.closePath()
  const gradient = context.createRadialGradient(cx, cy, 4, cx, cy, size * 0.5)
  gradient.addColorStop(0, '#ffffff')
  gradient.addColorStop(1, '#cfc6b8')
  context.fillStyle = gradient
  context.fill()
  context.lineWidth = 2.5
  context.strokeStyle = 'rgba(70, 45, 25, .55)'
  context.stroke()
  // Nervures et tige.
  context.strokeStyle = 'rgba(90, 55, 25, .5)'
  context.lineWidth = 2
  for (const angle of [0, 1.26, -1.26, 2.4, -2.4]) {
    context.beginPath()
    context.moveTo(cx, cy)
    context.lineTo(cx + Math.sin(angle) * size * 0.36, cy - Math.cos(angle) * size * 0.36)
    context.stroke()
  }
  context.lineWidth = 3.5
  context.strokeStyle = 'rgba(90, 55, 25, .8)'
  context.beginPath()
  context.moveTo(cx, cy)
  context.quadraticCurveTo(cx + 3, cy + size * 0.25, cx - 2, size - 4)
  context.stroke()
  leafTextureCache = new THREE.CanvasTexture(canvas)
  leafTextureCache.colorSpace = THREE.SRGBColorSpace
  return leafTextureCache
}

function addTree(scene, x, z, scale = 1, variation = 0) {
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.12 * scale, 0.22 * scale, 2.4 * scale, 6), materials('#5b4334'))
  trunk.position.set(x, 1.2 * scale, z)
  scene.add(trunk)
  const tiers = 6
  for (let index = 0; index < tiers; index += 1) {
    const t = index / (tiers - 1)
    const radius = (1.4 - t * 1.0) * scale
    const tier = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 0.55, radius, 0.55 * scale, 7),
      materials(foliage[(variation + index) % foliage.length]),
    )
    tier.position.set(
      x + Math.sin(index * 2.3 + variation) * 0.14 * scale,
      (1.55 + index * 0.52) * scale,
      z + Math.cos(index * 1.7 + variation) * 0.14 * scale,
    )
    tier.rotation.set(Math.sin(index + variation) * 0.08, index * 0.9 + variation, Math.cos(index * 2 + variation) * 0.08)
    scene.add(tier)
  }
  // Tapis de feuilles au pied de l'arbre : il reste sur la pelouse et ne touche plus le trottoir (plus de scintillement).
  const pile = new THREE.Mesh(new THREE.CylinderGeometry(0.75 * scale, 0.95 * scale, 0.06, 14), materials('#b98a32', { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }))
  pile.position.set(x, 0.0, z)
  scene.add(pile)
}

function addPine(scene, x, z, scale = 1) {
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.14 * scale, 0.2 * scale, 1.2 * scale, 5), materials('#4a3528'))
  trunk.position.set(x, 0.6 * scale, z)
  scene.add(trunk)
  const needles = materials('#3f4b33')
  for (const [y, radius, height] of [[1.6, 1.25, 1.9], [2.6, 0.95, 1.6], [3.45, 0.6, 1.3]]) {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(radius * scale, height * scale, 7), needles)
    cone.position.set(x, y * scale, z)
    scene.add(cone)
  }
}

// Lampadaire : (towardX, towardZ) indique de quel côté se penche le bras (vers la chaussée).
function addStreetLamp(scene, x, z, towardX = -Math.sign(x) || 1, towardZ = 0) {
  const length = Math.hypot(towardX, towardZ) || 1
  const ux = towardX / length
  const uz = towardZ / length
  const metal = materials('#2f2e33', { roughness: 0.5, metalness: 0.4 })
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 4.2, 8), metal)
  pole.position.set(x, 2.1, z)
  scene.add(pole)
  const arm = addBox(scene, metal, [x + ux * 0.35, 4.1, z + uz * 0.35], [0.06, 0.06, 0.75], [0, Math.atan2(ux, uz), 0])
  arm.castShadow = false
  const bulb = addBox(scene, materials('#ffe2a8', { emissive: '#ffbf5e', emissiveIntensity: 1.6 }), [x + ux * 0.68, 3.95, z + uz * 0.68], [0.24, 0.18, 0.24])
  bulb.castShadow = false
  const cone = new THREE.Mesh(
    new THREE.ConeGeometry(1.5, 3.85, 18, 1, true),
    new THREE.MeshBasicMaterial({ color: '#ffcf7a', transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }),
  )
  cone.position.set(x + ux * 0.68, 1.95, z + uz * 0.68)
  cone.userData.noShadow = true
  scene.add(cone)
  // Une flaque de lumière chaude au sol, sous chaque lampadaire.
  const pool = new THREE.Mesh(
    new THREE.CircleGeometry(1.9, 24),
    new THREE.MeshBasicMaterial({ color: '#ffb85c', transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }),
  )
  pool.rotation.x = -Math.PI / 2
  pool.position.set(x + ux * 0.68, 0.05, z + uz * 0.68)
  pool.userData.noShadow = true
  scene.add(pool)
  scene.userData.glow?.push(
    { material: bulb.material, day: 0.15, night: 2.6 },
    { material: cone.material, property: 'opacity', day: 0, night: 0.05 },
    { material: pool.material, property: 'opacity', day: 0, night: 0.16 },
  )
}

// Panneau de rue façon BD : nom de la rue, thème et numéros des maisons.
function streetSignTexture(title, subtitle, note, color) {
  return makeCanvasTexture(512, (context) => {
    context.canvas.height = 256
    context.fillStyle = '#1f1b1d'
    context.fillRect(0, 0, 512, 256)
    context.fillStyle = color
    context.fillRect(10, 10, 492, 236)
    context.fillStyle = '#1f1b1d'
    context.textAlign = 'center'
    context.font = 'bold 54px "Chalkboard SE", "Comic Sans MS", sans-serif'
    context.fillText(title.toUpperCase(), 256, 92, 470)
    context.font = 'bold 34px "Chalkboard SE", "Comic Sans MS", sans-serif'
    context.fillText(subtitle, 256, 158, 470)
    if (note) {
      context.font = '28px "Chalkboard SE", "Comic Sans MS", sans-serif'
      context.fillText(note, 256, 210, 470)
    }
  })
}

const streetColors = ['#f2c94c', '#8fd3c7', '#f4a6a0']

function addStreetSign(scene, street, index, { x, z, yaw }) {
  // Deux poteaux, de chaque côté du panneau (jamais devant le texte).
  const postMaterial = materials('#2f2e33', { roughness: 0.5, metalness: 0.4 })
  for (const end of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 3.3, 8), postMaterial)
    post.position.set(x + Math.cos(yaw) * end * 1.18, 1.65, z - Math.sin(yaw) * end * 1.18)
    scene.add(post)
  }
  const texture = streetSignTexture(street.name, street.theme, `Maisons ${street.from} à ${street.to}`, streetColors[index % streetColors.length])
  const board = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.1, 0.07), [
    materials('#1f1b1d'), materials('#1f1b1d'), materials('#1f1b1d'), materials('#1f1b1d'),
    new THREE.MeshStandardMaterial({ map: texture, roughness: 0.8 }),
    new THREE.MeshStandardMaterial({ map: texture, roughness: 0.8 }),
  ])
  board.position.set(x, 2.75, z)
  board.rotation.y = yaw
  scene.add(board)
}

// Le poteau du rond-point : une flèche par rue, qui pointe vers elle.
function addSignpost(scene) {
  const wood = materials('#7a5a3c', { roughness: 0.9 })
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 4.2, 8), wood)
  pole.position.set(0, 0.12 + 2.1, 0)
  scene.add(pole)
  // Flèche dessinée vers la droite (tip) ou vers la gauche, texte toujours à l'endroit.
  const arrowTexture = (street, index, pointsLeft) => makeCanvasTexture(512, (context) => {
    context.canvas.height = 128
    context.save()
    if (pointsLeft) { context.translate(512, 0); context.scale(-1, 1) }
    context.fillStyle = streetColors[index % streetColors.length]
    context.beginPath()
    context.moveTo(0, 0); context.lineTo(440, 0); context.lineTo(512, 64); context.lineTo(440, 128); context.lineTo(0, 128)
    context.closePath(); context.fill()
    context.lineWidth = 10; context.strokeStyle = '#1f1b1d'; context.stroke()
    context.restore()
    context.fillStyle = '#1f1b1d'
    context.textAlign = 'center'
    context.font = 'bold 50px "Chalkboard SE", "Comic Sans MS", sans-serif'
    context.fillText(street.name.toUpperCase(), pointsLeft ? 297 : 215, 82, 400)
  })
  layoutStreets.slice(1).forEach((street, index) => {
    const height = 3.7 - index * 0.62
    const angle = Math.atan2(-street.dz, street.dx)
    // Deux faces dos à dos : vue de chaque côté, la flèche pointe vers la rue et le texte se lit bien.
    for (const [pointsLeft, turn] of [[false, 0], [true, Math.PI]]) {
      const texture = arrowTexture(street, index, pointsLeft)
      texture.wrapS = THREE.ClampToEdgeWrapping
      const plank = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.6), new THREE.MeshStandardMaterial({ map: texture, transparent: true, alphaTest: 0.5, roughness: 0.85 }))
      plank.position.set(street.dx * 1.32, height, street.dz * 1.32)
      plank.rotation.y = angle + turn
      scene.add(plank)
    }
  })
}

function addCrossing(scene, street, along) {
  const paint = materials('#e7e1d1', { roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })
  for (let stripe = -1.6; stripe <= 1.6; stripe += 0.8) {
    const point = streetPoint(street, along, stripe)
    const mark = new THREE.Mesh(new THREE.PlaneGeometry(0.45, 1.5), paint)
    mark.rotation.set(-Math.PI / 2, 0, Math.atan2(street.dx, street.dz))
    mark.position.set(point.x, 0.008, point.z)
    scene.add(mark)
  }
}

function createStreet(scene) {
  scene.userData.leafAnchors = []
  scene.userData.glow = []
  scene.userData.wet = []
  scene.background = new THREE.Color('#c9a88e')
  scene.fog = new THREE.Fog('#c9a88e', 45, 175)

  addWeatherEffects(scene)
  const sun = new THREE.DirectionalLight('#ffcf96', 2.7)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  Object.assign(sun.shadow.camera, { left: -32, right: 32, top: 32, bottom: -32, near: 1, far: 140 })
  sun.shadow.bias = -0.0004
  sun.shadow.normalBias = 0.03
  scene.add(sun)
  scene.add(sun.target)
  scene.userData.sun = sun

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(280, 280), materials('#7d7444', { roughness: 1 }))
  ground.rotation.x = -Math.PI / 2
  ground.position.set(0, -0.04, 0)
  scene.add(ground)

  const roadMaterial = materials('#4f4e52', { roughness: 0.95 })
  scene.userData.wet.push({ material: roadMaterial, dry: roadMaterial.color.clone(), wetColor: new THREE.Color('#2c2c33'), roughness: 0.95 })
  const sidewalkMaterial = materials('#a8a399', { roughness: 0.95 })
  scene.userData.wet.push({ material: sidewalkMaterial, dry: sidewalkMaterial.color.clone(), wetColor: new THREE.Color('#77746e'), roughness: 0.95 })
  // Bordure en pierre claire, au même niveau que le trottoir surélevé (plus de petit muret).
  const curbMaterial = materials('#c9c4b8', { roughness: 0.9 })
  const jointMaterial = materials('#8f8b82')
  const sidewalkTop = 0.12
  // Un morceau d'anneau en relief (trottoir ou bordure du rond-point), entre deux angles au sol.
  const ringPiece = (inner, outer, start, length, top, material) => {
    const shape = new THREE.Shape()
    const steps = 32
    for (let step = 0; step <= steps; step += 1) {
      const angle = start + (length * step) / steps
      const point = [Math.cos(angle) * outer, -Math.sin(angle) * outer]
      if (step === 0) shape.moveTo(...point)
      else shape.lineTo(...point)
    }
    for (let step = steps; step >= 0; step -= 1) {
      const angle = start + (length * step) / steps
      shape.lineTo(Math.cos(angle) * inner, -Math.sin(angle) * inner)
    }
    const mesh = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: top, bevelEnabled: false, curveSegments: 1 }), material)
    mesh.rotation.x = -Math.PI / 2
    scene.add(mesh)
    return mesh
  }
  const roadMarking = materials('#d9d4c5', { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })
  const sidewalkWidth = sidewalkOuter - roadHalf

  // Le rond-point : chaussée en anneau, trottoir tout autour (ouvert là où partent les rues).
  const ringRoad = new THREE.Mesh(new THREE.RingGeometry(islandRadius - 0.1, ringRoadOuter + 0.05, 72), roadMaterial)
  ringRoad.rotation.x = -Math.PI / 2
  ringRoad.position.y = -0.02
  scene.add(ringRoad)
  const gap = Math.asin(roadHalf / ((ringRoadOuter + ringSidewalkOuter) / 2)) + 0.02
  const streetAngles = layoutStreets.map((street) => Math.atan2(street.dz, street.dx)).sort((a, b) => a - b)
  streetAngles.forEach((angle, index) => {
    const next = streetAngles[(index + 1) % streetAngles.length] + (index === streetAngles.length - 1 ? Math.PI * 2 : 0)
    const start = angle + gap
    const length = next - gap - start
    // Trottoir surélevé en arc, avec sa bordure claire côté chaussée.
    ringPiece(ringRoadOuter + 0.2, ringSidewalkOuter, start, length, sidewalkTop, sidewalkMaterial)
    ringPiece(ringRoadOuter, ringRoadOuter + 0.2, start, length, sidewalkTop + 0.005, curbMaterial)
  })
  // Pointillés au milieu de l'anneau.
  for (let step = 0; step < 28; step += 1) {
    const angle = (step / 28) * Math.PI * 2
    const radius = (islandRadius + ringRoadOuter) / 2
    const dash = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.8), roadMarking)
    dash.rotation.set(-Math.PI / 2, 0, -angle)
    dash.position.set(Math.cos(angle) * radius, 0.006, Math.sin(angle) * radius)
    scene.add(dash)
  }

  // L'île au centre : bordure, pelouse, massif fleuri et le poteau des directions.
  const islandCurb = new THREE.Mesh(new THREE.CylinderGeometry(islandRadius, islandRadius, 0.22, 48), curbMaterial)
  islandCurb.position.y = 0.06
  scene.add(islandCurb)
  const islandLawn = new THREE.Mesh(new THREE.CylinderGeometry(islandRadius - 0.16, islandRadius - 0.16, 0.06, 48), materials('#6f7a3e', { roughness: 1 }))
  islandLawn.position.y = 0.16
  scene.add(islandLawn)
  const flowerColors = ['#d46a3a', '#f2c94c', '#c9566a', '#f4e1b5']
  for (let index = 0; index < 26; index += 1) {
    const angle = index * 2.39996
    const radius = 1.3 + (index % 5) * 0.45
    const flower = new THREE.Mesh(new THREE.DodecahedronGeometry(0.16 + (index % 3) * 0.05, 0), materials(flowerColors[index % flowerColors.length]))
    flower.position.set(Math.cos(angle) * radius, 0.27, Math.sin(angle) * radius)
    scene.add(flower)
  }
  addSignpost(scene)
  for (const angle of [Math.PI / 4, (3 * Math.PI) / 4, (5 * Math.PI) / 4, (7 * Math.PI) / 4]) {
    addTree(scene, Math.cos(angle) * 2.9, Math.sin(angle) * 2.9, 0.62, Math.round(angle * 3))
  }
  // Lampadaires autour du rond-point, entre les rues, penchés vers la chaussée.
  for (const angle of [Math.PI / 4, (3 * Math.PI) / 4, (5 * Math.PI) / 4, (7 * Math.PI) / 4]) {
    addStreetLamp(scene, Math.cos(angle) * 9.55, Math.sin(angle) * 9.55, -Math.cos(angle), -Math.sin(angle))
  }

  // Chaque rue : chaussée étroite, trottoirs fins, bordures, passage piéton, lampadaires et arbres.
  layoutStreets.forEach((street, streetIndex) => {
    const roadStart = ringRoadOuter - 0.6
    const roadLength = street.length - roadStart
    const yaw = Math.atan2(street.dx, street.dz)
    const middle = streetPoint(street, roadStart + roadLength / 2, 0)
    const road = new THREE.Mesh(new THREE.PlaneGeometry(roadHalf * 2, roadLength), roadMaterial)
    road.rotation.set(-Math.PI / 2, 0, yaw)
    road.position.set(middle.x, -0.019, middle.z)
    scene.add(road)
    const walkStart = ringSidewalkOuter - 1.2
    const walkLength = street.length - walkStart
    for (const side of [-1, 1]) {
      // Trottoir surélevé (une dalle) et sa bordure claire, au même niveau, côté chaussée.
      const slab = streetPoint(street, walkStart + walkLength / 2, side * (roadHalf + 0.2 + (sidewalkWidth - 0.2) / 2))
      addBox(scene, sidewalkMaterial, [slab.x, sidewalkTop / 2, slab.z], [sidewalkWidth - 0.2, sidewalkTop, walkLength], [0, yaw, 0])
      const curbMiddle = streetPoint(street, walkStart + walkLength / 2, side * (roadHalf + 0.1))
      addBox(scene, curbMaterial, [curbMiddle.x, (sidewalkTop + 0.005) / 2, curbMiddle.z], [0.2, sidewalkTop + 0.005, walkLength], [0, yaw, 0])
      for (let along = ringSidewalkOuter + 0.8; along < street.length; along += 1.6) {
        const point = streetPoint(street, along, side * (roadHalf + sidewalkWidth / 2))
        const joint = new THREE.Mesh(new THREE.BoxGeometry(sidewalkWidth - 0.05, 0.012, 0.03), jointMaterial)
        joint.rotation.y = yaw
        joint.position.set(point.x, sidewalkTop + 0.004, point.z)
        scene.add(joint)
      }
    }
    for (let along = ringSidewalkOuter + 4; along < street.length - 1; along += 6) {
      const point = streetPoint(street, along, 0)
      const dash = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 2.4), roadMarking)
      dash.rotation.set(-Math.PI / 2, 0, yaw)
      dash.position.set(point.x, 0.006, point.z)
      scene.add(dash)
    }
    addCrossing(scene, street, ringSidewalkOuter + 1.4)

    // Fin de rue : une haie et deux arbres.
    const end = streetPoint(street, street.length + 0.6, 0)
    addBox(scene, materials('#4f5a2f', { roughness: 1 }), [end.x, 0.55, end.z], [sidewalkOuter * 2 + 1, 1.1, 0.9], [0, yaw, 0])
    for (const side of [-1, 1]) {
      const tree = streetPoint(street, street.length + 2.2, side * 2.6)
      addTree(scene, tree.x, tree.z, 1.05, streetIndex * 3 + side)
    }

    // Lampadaires en quinconce, sur le trottoir, penchés vers la chaussée.
    let lampSide = streetIndex % 2 ? 1 : -1
    for (let along = ringSidewalkOuter + 6; along < street.length - 3; along += 12) {
      const point = streetPoint(street, along, lampSide * (sidewalkOuter - 0.3))
      addStreetLamp(scene, point.x, point.z, -lampSide * street.nx, -lampSide * street.nz)
      lampSide = -lampSide
    }

    // Arbres sur les pelouses, entre les maisons, et une rangée de fond derrière.
    for (let along = firstHouseAt - 7; along < street.length; along += houseSpacing) {
      for (const side of [-1, 1]) {
        const front = streetPoint(street, along + (side === 1 ? -2 : 0), side * (sidewalkOuter + 1.1))
        addTree(scene, front.x, front.z, 0.85, streetIndex * 7 + Math.round(along) + side)
        const back = streetPoint(street, along + 3, side * (houseOffsetX + 9 + (Math.round(along) % 3)))
        if (Math.round(along / houseSpacing) % 2) addPine(scene, back.x, back.z, 1.15)
        else addTree(scene, back.x, back.z, 1.2, streetIndex + Math.round(along))
      }
    }
    if (streetIndex === 0) {
      // Rue d'arrivée : pas de maisons, des arbres plus serrés de chaque côté.
      for (let along = ringSidewalkOuter + 5; along < street.length; along += 5.5) {
        for (const side of [-1, 1]) {
          const point = streetPoint(street, along, side * (sidewalkOuter + 1.6 + ((Math.round(along) + side) % 3) * 0.6))
          if ((Math.round(along) + side) % 2) addPine(scene, point.x, point.z, 1 + (Math.round(along) % 3) * 0.12)
          else addTree(scene, point.x, point.z, 1, Math.round(along) + side)
        }
      }
    } else {
      const sign = streetPoint(street, ringSidewalkOuter + 2.4, -(sidewalkOuter + 0.15))
      addStreetSign(scene, street, streetIndex - 1, { x: sign.x, z: sign.z, yaw })
    }
  })

  // Collines tout autour du quartier.
  const hillMaterials = ['#6f6a42', '#7d6a3f', '#5f5f3c', '#86703f'].map((color) => materials(color, { roughness: 1 }))
  for (let index = 0; index < 16; index += 1) {
    const angle = (index / 16) * Math.PI * 2
    const hill = new THREE.Mesh(new THREE.SphereGeometry(1, 9, 6), hillMaterials[index % hillMaterials.length])
    hill.scale.set(22 + (index % 3) * 6, 8 + (index % 2) * 5, 12)
    hill.position.set(Math.cos(angle) * 105, 1, Math.sin(angle) * 105)
    hill.rotation.y = -angle + Math.PI / 2
    scene.add(hill)
  }

  // Feuilles mortes au sol (une seule instance pour toutes), en vraie forme de feuille d'érable.
  const leafTexture = leafShapeTexture()
  const leafGeometry = new THREE.PlaneGeometry(0.24, 0.24)
  const leafMaterial = new THREE.MeshStandardMaterial({ map: leafTexture, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.9 })
  const groundLeaves = new THREE.InstancedMesh(leafGeometry, leafMaterial, 1800)
  const dummy = new THREE.Object3D()
  const leafColor = new THREE.Color()
  const leafHeight = { road: 0.014, sidewalk: 0.135, grass: -0.02, island: 0.2 }
  for (let index = 0; index < groundLeaves.count; index += 1) {
    // Surtout le long des rues : on tire une rue, puis un point près d'elle.
    const street = layoutStreets[index % layoutStreets.length]
    const point = index % 5 === 0
      ? { x: (Math.random() - 0.5) * 22, z: (Math.random() - 0.5) * 22 }
      : streetPoint(street, ringRoadOuter + Math.random() * (street.length - ringRoadOuter), (Math.random() - 0.5) * 16)
    dummy.position.set(point.x, leafHeight[surfaceAt(point.x, point.z)], point.z)
    dummy.rotation.set(-Math.PI / 2 + (Math.random() - 0.5) * 0.15, 0, Math.random() * Math.PI * 2)
    dummy.scale.setScalar(0.7 + Math.random() * 0.6)
    dummy.updateMatrix()
    groundLeaves.setMatrixAt(index, dummy.matrix)
    groundLeaves.setColorAt(index, leafColor.set(foliage[index % foliage.length]))
  }
  groundLeaves.userData.noShadow = true
  groundLeaves.receiveShadow = true
  scene.add(groundLeaves)
  scene.userData.leafGeometry = leafGeometry
  scene.userData.leafMaterial = leafMaterial

  const fallingLeaves = []
  // Légèrement auto-éclairées : vues d'en dessous, contre le ciel, elles ne deviennent plus des traits noirs.
  const fallingMaterials = foliage.map((color) => new THREE.MeshStandardMaterial({ color, map: leafTexture, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.9, emissive: color, emissiveMap: leafTexture, emissiveIntensity: 0.45 }))
  for (let index = 0; index < 90; index += 1) {
    const leaf = new THREE.Mesh(leafGeometry, fallingMaterials[index % fallingMaterials.length])
    leaf.userData.noShadow = true
    // Elles tombent autour du visiteur, où qu'il soit dans le quartier.
    leaf.userData.reset = (player, initial = false) => {
      const angle = Math.random() * Math.PI * 2
      const distance = 2 + Math.random() * 9
      leaf.position.set((player?.x || 0) + Math.cos(angle) * distance, initial ? 0.4 + Math.random() * 3.6 : 2.6 + Math.random() * 1.8, (player?.z || 0) + Math.sin(angle) * distance)
      leaf.userData.speed = 0.35 + Math.random() * 0.45
      leaf.userData.sway = Math.random() * Math.PI * 2
    }
    leaf.userData.reset({ x: startPoint.x, z: startPoint.z }, true)
    scene.add(leaf)
    fallingLeaves.push(leaf)
  }
  scene.userData.fallingLeaves = fallingLeaves
}

// À appeler une fois les maisons posées : feuilles sur les toits et ombres.
function finishStreet(scene, buttons = []) {
  scene.updateMatrixWorld(true)
  const anchors = scene.userData.leafAnchors || []
  if (anchors.length) {
    const roofLeaves = new THREE.InstancedMesh(scene.userData.leafGeometry, scene.userData.leafMaterial, anchors.length)
    const color = new THREE.Color()
    anchors.forEach((anchor, index) => {
      roofLeaves.setMatrixAt(index, anchor.matrixWorld)
      roofLeaves.setColorAt(index, color.set(foliage[index % foliage.length]))
    })
    roofLeaves.userData.noShadow = true
    scene.add(roofLeaves)
  }
  scene.traverse((object) => {
    if (!object.isMesh || object.userData.noShadow) return
    object.castShadow = object.castShadow !== false
    object.receiveShadow = true
  })
  // Tout ce qui bouge reste à part : ciel, astres, nuages, pluie, feuilles qui tombent, portes, sonnettes.
  const data = scene.userData
  mergeStaticMeshes(scene, {
    keep: [data.sky, data.sunDisc, data.sunHalo, data.moon, data.stars, data.rain, ...(data.clouds || []), ...(data.fallingLeaves || []), ...buttons, ...buttons.map((button) => button.userData.door)],
    mutable: [...(data.glow || []).map((item) => item.material), ...(data.wet || []).map((item) => item.material)],
  })
}

// ---------- Lumière : trois ambiances au choix, sans cycle ----------
// Le soleil se couche au nord-ouest : de la rue d'arrivée, on le voit devant soi, un peu à gauche.
// Les lampes du quartier sont allumées ; on choisit seulement si c'est un peu plus sombre ou plus clair.
const sunsetAzimuth = Math.atan2(-0.78, -0.62)
const lightPreset = (elevation, values) => ({
  timeOfDay: 0.74,
  sunAngle: Math.PI - Math.asin(elevation),
  sunHeight: elevation,
  sunAzimuth: sunsetAzimuth,
  night: 0,
  lights: 1,
  cloud: 0.16,
  rain: 0,
  wind: 0.25,
  icon: '☀',
  ...values,
})
const lightPresets = {
  soir: lightPreset(0.12, { day: 0.36, night: 0.12, golden: 1, sunStrength: 2.4, phase: 'SOIR', label: 'SOIR', icon: '☾', clock: '19:20', interiorSky: 'crepuscule' }),
  coucher: lightPreset(0.3, { day: 0.6, golden: 1, sunStrength: 3.6, phase: 'CRÉPUSCULE', label: 'COUCHER DE SOLEIL', clock: '18:42', interiorSky: 'dore' }),
  journee: lightPreset(0.45, { day: 0.88, golden: 0.5, sunStrength: 3.1, lights: 0.4, phase: 'FIN D’APRÈS-MIDI', label: 'FIN DE JOURNÉE', clock: '17:30', interiorSky: 'dore' }),
}
const lightModes = [
  { id: 'soir', label: 'Soir', hint: 'Un peu plus sombre' },
  { id: 'coucher', label: 'Coucher de soleil', hint: 'L’ambiance de départ' },
  { id: 'journee', label: 'Fin de journée', hint: 'Un peu plus clair' },
]

function getWeather(mode = 'coucher') {
  return lightPresets[mode] || lightPresets.coucher
}

function interiorSkyFor(weather) {
  if (weather.interiorSky) return weather.interiorSky
  if (weather.night > 0.6) return 'nuit'
  if (weather.rain > 0.5) return 'pluie'
  if (weather.golden > 0.45) return weather.sunHeight > 0.08 ? 'dore' : 'crepuscule'
  return 'jour'
}

const skyPalettes = {
  night: ['#0b1128', '#1b2547', '#343a5e'].map((hex) => new THREE.Color(hex)),
  day: ['#5f93c4', '#9ec3dc', '#e6dcc2'].map((hex) => new THREE.Color(hex)),
  golden: ['#5d5878', '#b18f8c', '#ecc394'].map((hex) => new THREE.Color(hex)),
  storm: ['#4d545e', '#737a82', '#9a9c98'].map((hex) => new THREE.Color(hex)),
}
const scratchColor = new THREE.Color()

function skyColorsFor(weather, targets) {
  targets.forEach((target, index) => {
    target.copy(skyPalettes.night[index]).lerp(skyPalettes.day[index], weather.day)
    target.lerp(skyPalettes.golden[index], weather.golden * 0.85 * (1 - weather.night))
    scratchColor.copy(skyPalettes.storm[index]).multiplyScalar(0.22 + 0.78 * weather.day)
    target.lerp(scratchColor, weather.cloud * 0.72)
  })
}

function addWeatherEffects(scene) {
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(180, 32, 16),
    new THREE.ShaderMaterial({
      uniforms: { top: { value: new THREE.Color() }, middle: { value: new THREE.Color() }, horizon: { value: new THREE.Color() } },
      vertexShader: 'varying vec3 vPosition; void main() { vPosition = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform vec3 top; uniform vec3 middle; uniform vec3 horizon; varying vec3 vPosition;
        void main() {
          float h = normalize(vPosition).y;
          vec3 color = h > 0.22 ? mix(middle, top, clamp((h - 0.22) / 0.6, 0.0, 1.0)) : mix(horizon, middle, clamp((h + 0.05) / 0.27, 0.0, 1.0));
          gl_FragColor = vec4(color, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      side: THREE.BackSide,
      depthWrite: false,
    }),
  )
  sky.userData.noShadow = true
  scene.add(sky)

  const sunDisc = new THREE.Mesh(new THREE.SphereGeometry(7, 16, 10), new THREE.MeshBasicMaterial({ color: '#fff3c4', fog: false, transparent: true }))
  const sunHalo = new THREE.Mesh(new THREE.SphereGeometry(15, 16, 10), new THREE.MeshBasicMaterial({ color: '#ffd89a', fog: false, transparent: true, opacity: 0.25, depthWrite: false }))
  const moon = new THREE.Mesh(new THREE.SphereGeometry(4.5, 16, 10), new THREE.MeshBasicMaterial({ color: '#f1ead2', fog: false, transparent: true }))
  for (const mesh of [sunDisc, sunHalo, moon]) {
    mesh.userData.noShadow = true
    scene.add(mesh)
  }

  const starPositions = []
  for (let index = 0; index < 700; index += 1) {
    const theta = Math.random() * Math.PI * 2
    const y = 0.08 + Math.random() * 0.92
    const radius = Math.sqrt(1 - y * y)
    starPositions.push(Math.cos(theta) * radius * 165, y * 165, Math.sin(theta) * radius * 165)
  }
  const starGeometry = new THREE.BufferGeometry()
  starGeometry.setAttribute('position', new THREE.Float32BufferAttribute(starPositions, 3))
  const stars = new THREE.Points(starGeometry, new THREE.PointsMaterial({ color: '#fff6dd', size: 1.7, sizeAttenuation: false, transparent: true, fog: false, depthWrite: false }))
  stars.frustumCulled = false
  scene.add(stars)

  // Nuages ronds en aplats façon BD : sphères lisses et ombrage en trois tons (cel-shading).
  const toneSteps = new Uint8Array([140, 205, 255])
  const cloudTones = new THREE.DataTexture(toneSteps, toneSteps.length, 1, THREE.RedFormat)
  cloudTones.minFilter = THREE.NearestFilter
  cloudTones.magFilter = THREE.NearestFilter
  cloudTones.needsUpdate = true
  const cloudMaterial = new THREE.MeshToonMaterial({ color: '#fbf3ea', gradientMap: cloudTones, transparent: true, opacity: 0.95 })
  const puffGeometry = new THREE.SphereGeometry(1, 28, 18)
  const clouds = []
  for (let index = 0; index < 18; index += 1) {
    const cloud = new THREE.Group()
    const addPuff = (x, y, z, radius, flatten = 0.78) => {
      const mesh = new THREE.Mesh(puffGeometry, cloudMaterial)
      mesh.position.set(x, y, z)
      mesh.scale.set(radius * 1.15, radius * flatten, radius)
      mesh.userData.noShadow = true
      cloud.add(mesh)
    }
    // Une base large et plate, puis des bosses plus hautes au centre : un cumulus.
    const baseCount = 4 + (index % 3)
    const span = (baseCount - 1) * 3.6
    for (let puff = 0; puff < baseCount; puff += 1) {
      const x = -span / 2 + puff * 3.6 + (Math.random() - 0.5) * 1.2
      const edge = 1 - Math.abs(x) / (span / 2 + 3)
      addPuff(x, 0, (Math.random() - 0.5) * 3, 2.6 + edge * 1.8 + Math.random() * 0.6, 0.55)
    }
    const topCount = 2 + (index % 2)
    for (let puff = 0; puff < topCount; puff += 1) {
      const x = (puff - (topCount - 1) / 2) * 4 + (Math.random() - 0.5) * 1.5
      addPuff(x, 2.4 + Math.random() * 1.2, (Math.random() - 0.5) * 2, 3.2 + Math.random() * 1.4, 0.82)
    }
    cloud.userData.offsetZ = -150 + Math.random() * 230
    cloud.userData.height = 38 + Math.random() * 18
    cloud.position.x = -130 + Math.random() * 260
    cloud.userData.threshold = index / 18
    scene.add(cloud)
    clouds.push(cloud)
  }

  const dropCount = 1400
  const drops = new Float32Array(dropCount * 3)
  for (let index = 0; index < dropCount; index += 1) {
    drops[index * 3] = (Math.random() - 0.5) * 50
    drops[index * 3 + 1] = Math.random() * 22
    drops[index * 3 + 2] = (Math.random() - 0.5) * 50 - 8
  }
  const rainGeometry = new THREE.BufferGeometry()
  rainGeometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(dropCount * 6), 3))
  const rain = new THREE.LineSegments(rainGeometry, new THREE.LineBasicMaterial({ color: '#c4cfdb', transparent: true, opacity: 0 }))
  rain.frustumCulled = false
  scene.add(rain)

  const hemisphere = new THREE.HemisphereLight('#d6cfe0', '#5a4a35', 1.45)
  scene.add(hemisphere)
  Object.assign(scene.userData, { sky, sunDisc, sunHalo, moon, stars, clouds, cloudMaterial, rain, drops, hemisphere })
}

const lightColors = {
  day: new THREE.Color('#fff1dc'),
  golden: new THREE.Color('#ffb070'),
  moon: new THREE.Color('#9fb3ff'),
  hemiDay: new THREE.Color('#d8dde8'),
  hemiGolden: new THREE.Color('#e6c9c0'),
  hemiNight: new THREE.Color('#3a4670'),
  groundDay: new THREE.Color('#5a4a35'),
  groundNight: new THREE.Color('#1c1a16'),
  cloudLight: new THREE.Color('#fbf3ea'),
  cloudGolden: new THREE.Color('#f3c2a4'),
  cloudStorm: new THREE.Color('#6a7078'),
}
const sunDirection = new THREE.Vector3()
const moonDirection = new THREE.Vector3()

function updateWorld(scene, player, delta, time, weather) {
  const data = scene.userData
  const { sky, sun, hemisphere } = data
  const anchor = new THREE.Vector3(player.x, 0, player.z)

  // Ciel, brouillard et astres.
  skyColorsFor(weather, [sky.material.uniforms.top.value, sky.material.uniforms.middle.value, sky.material.uniforms.horizon.value])
  sky.position.copy(anchor)
  scene.fog.color.copy(sky.material.uniforms.horizon.value)
  scene.fog.near = 45 - weather.rain * 22
  scene.fog.far = 175 - weather.rain * 75
  if (weather.sunAzimuth !== undefined) {
    const flat = Math.cos(Math.asin(weather.sunHeight))
    sunDirection.set(Math.cos(weather.sunAzimuth) * flat, weather.sunHeight, Math.sin(weather.sunAzimuth) * flat).normalize()
  } else {
    sunDirection.set(-Math.cos(weather.sunAngle), Math.sin(weather.sunAngle), 0.35).normalize()
  }
  moonDirection.set(Math.cos(weather.sunAngle), -Math.sin(weather.sunAngle), -0.3).normalize()
  data.sunDisc.position.copy(anchor).addScaledVector(sunDirection, 160)
  data.sunHalo.position.copy(data.sunDisc.position)
  data.sunDisc.visible = weather.sunHeight > -0.12
  data.sunHalo.visible = data.sunDisc.visible
  data.sunDisc.material.opacity = 1 - weather.cloud * 0.92
  data.sunHalo.material.opacity = (0.15 + weather.golden * 0.3) * (1 - weather.cloud)
  data.sunDisc.material.color.copy(lightColors.day).lerp(lightColors.golden, weather.golden * 0.7)
  data.moon.position.copy(anchor).addScaledVector(moonDirection, 160)
  data.moon.visible = weather.night > 0.05
  data.moon.material.opacity = weather.night * (1 - weather.cloud * 0.85)
  data.stars.position.copy(anchor)
  data.stars.material.opacity = weather.night * (1 - weather.cloud * 0.95)
  data.stars.visible = data.stars.material.opacity > 0.01

  // Soleil (ou lune) qui tourne, ombres qui suivent le joueur.
  const useMoon = weather.sunHeight < -0.05
  const lightDirection = useMoon ? moonDirection : sunDirection
  // Les ombres sont calculées autour de ce que le visiteur regarde.
  sun.target.position.set(player.x - Math.sin(player.yaw || 0) * 10, 0, player.z - Math.cos(player.yaw || 0) * 10)
  sun.position.copy(sun.target.position).addScaledVector(lightDirection, 45)
  const sunPart = (weather.sunStrength ?? 2.7) * THREE.MathUtils.smoothstep(weather.sunHeight, -0.05, 0.25) * (1 - weather.cloud * 0.75)
  const moonPart = 0.5 * weather.night * (1 - weather.cloud * 0.6)
  sun.intensity = useMoon ? moonPart : sunPart
  sun.color.copy(useMoon ? lightColors.moon : lightColors.day).lerp(lightColors.golden, useMoon ? 0 : weather.golden * 0.8)
  hemisphere.intensity = 0.32 + 1.15 * weather.day * (1 - weather.cloud * 0.35) + 0.12 * weather.night
  hemisphere.color.copy(lightColors.hemiNight).lerp(lightColors.hemiDay, weather.day).lerp(lightColors.hemiGolden, weather.golden * 0.6 * weather.day)
  hemisphere.groundColor.copy(lightColors.groundNight).lerp(lightColors.groundDay, weather.day)

  // Lampadaires, porches et fenêtres qui s'allument le soir.
  const glow = weather.lights ?? Math.max(weather.night, weather.cloud * 0.35, 1 - weather.day)
  for (const item of data.glow || []) {
    item.material[item.property || 'emissiveIntensity'] = THREE.MathUtils.lerp(item.day, item.night, glow)
  }

  // Nuages qui dérivent avec le vent.
  const cloudMaterial = data.cloudMaterial
  cloudMaterial.color.copy(lightColors.cloudLight).lerp(lightColors.cloudGolden, weather.golden * 0.7).lerp(lightColors.cloudStorm, weather.rain * 0.8).multiplyScalar(0.3 + 0.7 * weather.day)
  for (const cloud of data.clouds) {
    cloud.visible = cloud.userData.threshold < 0.2 + weather.cloud * 0.8
    cloud.position.x += (1.5 + weather.wind * 7) * delta
    if (cloud.position.x > 130) cloud.position.x = -130
    cloud.position.z = player.z + cloud.userData.offsetZ
    cloud.position.y = cloud.userData.height - weather.cloud * 8
  }

  // Pluie.
  const rain = data.rain
  rain.visible = weather.rain > 0.02
  rain.material.opacity = weather.rain * 0.5
  if (rain.visible) {
    const drops = data.drops
    const positions = rain.geometry.attributes.position.array
    const slant = 0.06 + weather.wind * 0.12
    for (let index = 0; index < drops.length / 3; index += 1) {
      drops[index * 3 + 1] -= 19 * delta
      if (drops[index * 3 + 1] < 0) drops[index * 3 + 1] += 22
      const x = player.x + drops[index * 3]
      const y = drops[index * 3 + 1]
      const z = player.z + drops[index * 3 + 2]
      positions.set([x, y, z, x - slant, y + 0.5, z], index * 6)
    }
    rain.geometry.attributes.position.needsUpdate = true
  }

  // Route mouillée.
  for (const item of data.wet || []) {
    item.material.color.copy(item.dry).lerp(item.wetColor, weather.rain)
    item.material.roughness = THREE.MathUtils.lerp(item.roughness, 0.3, weather.rain)
  }

  // Feuilles qui tombent, plus nombreuses quand il y a du vent.
  const active = Math.round(18 + weather.wind * 72)
  ;(data.fallingLeaves || []).forEach((leaf, index) => {
    leaf.visible = index < active
    if (!leaf.visible) return
    const leafData = leaf.userData
    leaf.position.y -= leafData.speed * (0.7 + weather.wind * 0.8) * delta
    leaf.position.x += (Math.sin(time * 1.3 + leafData.sway) * 0.6 + weather.wind * 1.8) * delta
    leaf.position.z += Math.cos(time * 0.9 + leafData.sway) * 0.4 * delta
    leaf.rotation.set(-1.1 + Math.sin(time * 2.1 + leafData.sway) * 0.7, Math.sin(time * 1.3 + leafData.sway) * 0.5, time * (0.6 + weather.wind) + leafData.sway)
    if (leaf.position.y < 0.05 || Math.hypot(leaf.position.x - player.x, leaf.position.z - player.z) > 16) leafData.reset(player)
  })

}

// ---------- Intérieurs : textures et décor BD ----------

const comicInk = '#1f1b1d'
const comicColors = ['#e3b04b', '#d46a3a', '#5d8a96', '#8fae7c', '#c9566a', '#7a6aa8', '#f2d27a', '#4e7884']
const comicFont = '"Chalkboard SE", "Comic Sans MS", "Marker Felt", sans-serif'
const bubbleLines = ['Ding dong !', 'Entrez !', 'Bonjour !', 'Quelle vue !', 'Hmm…', '?!', 'Par ici !', 'Chut…', 'Toc toc !', 'Et alors ?', 'Un thé ?', 'Fais comme chez toi !', 'Tiens, un voisin !', 'Ça alors !', 'Pas de bruit…', 'Bienvenue !']
const soundWords = ['BAM!', 'DING!', 'ZIP!', 'POUF!', 'CRAC!', 'WOUF!', 'BOUM!', 'SPLASH!', 'VLAN!', 'TCHAC!', 'MIAOU!', 'PLOC!']
const albumTitles = ['LA RUELLE', 'LES VOISINS', 'L’AUTOMNE', 'LA PORTE BLEUE', 'NUIT CALME', 'LE GRENIER', 'BELLE ÉPOQUE', 'LE FACTEUR']

function seededRandom(seed) {
  let state = seed >>> 0
  return () => {
    state += 0x6d2b79f5
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function makeTexture(width, height, draw, repeat = false) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  draw(canvas.getContext('2d'), width, height)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 4
  if (repeat) {
    texture.wrapS = THREE.RepeatWrapping
    texture.wrapT = THREE.RepeatWrapping
  }
  return texture
}

function drawBubble(context, x, y, width, height, text, tailX, tailY) {
  context.fillStyle = '#fffdf6'
  context.strokeStyle = comicInk
  context.lineWidth = Math.max(2, height * 0.06)
  context.beginPath()
  context.moveTo(x - width * 0.12, y + height * 0.36)
  context.lineTo(tailX, tailY)
  context.lineTo(x + width * 0.08, y + height * 0.4)
  context.closePath()
  context.fill()
  context.stroke()
  context.beginPath()
  context.ellipse(x, y, width / 2, height / 2, 0, 0, Math.PI * 2)
  context.fill()
  context.stroke()
  context.beginPath()
  context.moveTo(x - width * 0.1, y + height * 0.3)
  context.lineTo(x + width * 0.06, y + height * 0.34)
  context.strokeStyle = '#fffdf6'
  context.stroke()
  context.fillStyle = comicInk
  context.font = `bold ${Math.round(height * 0.34)}px ${comicFont}`
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  context.fillText(text, x, y + 1, width * 0.86)
}

function drawBurst(context, x, y, radius, text, color) {
  context.beginPath()
  const points = 14
  for (let index = 0; index < points * 2; index += 1) {
    const angle = (index / (points * 2)) * Math.PI * 2
    const r = index % 2 ? radius * 0.62 : radius
    context.lineTo(x + Math.cos(angle) * r * 1.25, y + Math.sin(angle) * r)
  }
  context.closePath()
  context.fillStyle = color
  context.fill()
  context.lineWidth = Math.max(2, radius * 0.06)
  context.strokeStyle = comicInk
  context.stroke()
  context.font = `bold ${Math.round(radius * 0.62)}px ${comicFont}`
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  context.lineWidth = Math.max(2, radius * 0.08)
  context.strokeText(text, x, y)
  context.fillStyle = '#fff8e6'
  context.fillText(text, x, y)
}

function drawCharacter(context, x, groundY, size, color, rng) {
  context.lineWidth = Math.max(1.5, size * 0.05)
  context.strokeStyle = comicInk
  context.fillStyle = color
  context.beginPath()
  context.moveTo(x - size * 0.32, groundY)
  context.lineTo(x - size * 0.24, groundY - size * 0.9)
  context.quadraticCurveTo(x, groundY - size * 1.05, x + size * 0.24, groundY - size * 0.9)
  context.lineTo(x + size * 0.32, groundY)
  context.closePath()
  context.fill()
  context.stroke()
  context.fillStyle = '#f1d2b0'
  context.beginPath()
  context.arc(x, groundY - size * 1.25, size * 0.3, 0, Math.PI * 2)
  context.fill()
  context.stroke()
  context.fillStyle = ['#3a2a22', '#c77a35', '#2b2b33', '#e0c070'][Math.floor(rng() * 4)]
  context.beginPath()
  context.arc(x, groundY - size * 1.3, size * 0.31, Math.PI * 1.05, Math.PI * 1.95)
  context.fill()
  context.fillStyle = comicInk
  for (const side of [-1, 1]) {
    context.beginPath()
    context.arc(x + side * size * 0.1, groundY - size * 1.24, size * 0.035, 0, Math.PI * 2)
    context.fill()
  }
}

function drawHouseSketch(context, x, groundY, width, wallColor, roofColor) {
  const height = width * 0.62
  context.lineWidth = Math.max(1.5, width * 0.03)
  context.strokeStyle = comicInk
  context.fillStyle = wallColor
  context.fillRect(x - width / 2, groundY - height, width, height)
  context.strokeRect(x - width / 2, groundY - height, width, height)
  context.fillStyle = roofColor
  context.beginPath()
  context.moveTo(x - width * 0.62, groundY - height)
  context.lineTo(x, groundY - height - width * 0.42)
  context.lineTo(x + width * 0.62, groundY - height)
  context.closePath()
  context.fill()
  context.stroke()
  context.fillStyle = '#7a3a22'
  context.fillRect(x - width * 0.1, groundY - height * 0.55, width * 0.2, height * 0.55)
  context.strokeRect(x - width * 0.1, groundY - height * 0.55, width * 0.2, height * 0.55)
  context.fillStyle = '#f3d49a'
  for (const side of [-1, 1]) {
    context.fillRect(x + side * width * 0.3 - width * 0.08, groundY - height * 0.75, width * 0.16, width * 0.14)
    context.strokeRect(x + side * width * 0.3 - width * 0.08, groundY - height * 0.75, width * 0.16, width * 0.14)
  }
}

function drawPanel(context, x, y, width, height, rng) {
  context.save()
  context.beginPath()
  context.rect(x, y, width, height)
  context.clip()
  const skies = [['#f2c48d', '#b18f8c'], ['#9cc3d0', '#e8f0e6'], ['#3f3a5c', '#6e5f86'], ['#f4dc9a', '#e8a25a']]
  const [skyTop, skyBottom] = skies[Math.floor(rng() * skies.length)]
  const gradient = context.createLinearGradient(0, y, 0, y + height)
  gradient.addColorStop(0, skyTop)
  gradient.addColorStop(1, skyBottom)
  context.fillStyle = gradient
  context.fillRect(x, y, width, height)
  if (rng() > 0.5) {
    context.fillStyle = 'rgba(31, 27, 29, .13)'
    for (let dotY = y + 4; dotY < y + height; dotY += 7) {
      for (let dotX = x + ((dotY / 7) % 2) * 3.5; dotX < x + width; dotX += 7) {
        context.beginPath()
        context.arc(dotX, dotY, 1.4, 0, Math.PI * 2)
        context.fill()
      }
    }
  }
  const groundY = y + height * (0.72 + rng() * 0.12)
  context.fillStyle = ['#b98a32', '#8a7f45', '#a8a399'][Math.floor(rng() * 3)]
  context.fillRect(x, groundY, width, height)
  const scene = rng()
  if (scene < 0.35) {
    drawHouseSketch(context, x + width * (0.3 + rng() * 0.2), groundY, Math.min(width, height) * 0.55, '#e4dac6', '#4e7884')
    context.fillStyle = '#d2a237'
    context.beginPath()
    const treeX = x + width * 0.82
    context.moveTo(treeX - width * 0.1, groundY)
    context.lineTo(treeX, groundY - height * 0.55)
    context.lineTo(treeX + width * 0.1, groundY)
    context.fill()
    context.stroke()
  } else {
    const size = Math.min(height * 0.32, width * 0.3)
    drawCharacter(context, x + width * 0.32, groundY + size * 0.05, size, comicColors[Math.floor(rng() * comicColors.length)], rng)
    if (rng() > 0.4) drawCharacter(context, x + width * 0.7, groundY + size * 0.05, size * 0.9, comicColors[Math.floor(rng() * comicColors.length)], rng)
  }
  if (rng() > 0.72) {
    drawBurst(context, x + width * 0.7, y + height * 0.3, Math.min(width, height) * 0.2, soundWords[Math.floor(rng() * soundWords.length)], '#e3b04b')
  } else if (rng() > 0.25) {
    const bubbleWidth = Math.min(width * 0.62, 150)
    drawBubble(context, x + width * 0.48, y + height * 0.22, bubbleWidth, Math.min(height * 0.26, 44), bubbleLines[Math.floor(rng() * bubbleLines.length)], x + width * 0.35, groundY - height * 0.32)
  }
  context.restore()
  context.lineWidth = 3
  context.strokeStyle = comicInk
  context.strokeRect(x, y, width, height)
}

const comicPageCache = new Map()
function comicPageTexture(seed) {
  if (comicPageCache.has(seed)) return comicPageCache.get(seed)
  const texture = makeTexture(384, 512, (context, width, height) => {
    const rng = seededRandom(seed * 97 + 13)
    context.fillStyle = '#f7f1e3'
    context.fillRect(0, 0, width, height)
    const margin = 20
    const gutter = 10
    let top = margin
    if (seed % 3 === 0) {
      context.fillStyle = comicInk
      context.font = `bold 30px ${comicFont}`
      context.textAlign = 'left'
      context.textBaseline = 'top'
      context.fillText(albumTitles[seed % albumTitles.length], margin, margin - 2)
      top += 40
    }
    const rows = 3
    const rowHeight = (height - top - margin - gutter * (rows - 1)) / rows
    for (let row = 0; row < rows; row += 1) {
      const columns = 1 + Math.floor(rng() * 3)
      const usable = width - margin * 2 - gutter * (columns - 1)
      const weights = Array.from({ length: columns }, () => 0.7 + rng())
      const total = weights.reduce((sum, weight) => sum + weight, 0)
      let left = margin
      weights.forEach((weight) => {
        const panelWidth = usable * weight / total
        drawPanel(context, left, top, panelWidth, rowHeight, rng)
        left += panelWidth + gutter
      })
      top += rowHeight + gutter
    }
    context.fillStyle = '#6e6458'
    context.font = `14px ${comicFont}`
    context.textAlign = 'right'
    context.fillText(String((seed % 46) + 3), width - margin, height - 16)
  })
  comicPageCache.set(seed, texture)
  return texture
}

const albumCoverCache = new Map()
function albumCoverTexture(seed) {
  if (albumCoverCache.has(seed)) return albumCoverCache.get(seed)
  const texture = makeTexture(256, 340, (context, width, height) => {
    const rng = seededRandom(seed * 31 + 7)
    const color = comicColors[seed % comicColors.length]
    context.fillStyle = color
    context.fillRect(0, 0, width, height)
    drawPanel(context, 18, 70, width - 36, height - 120, rng)
    context.fillStyle = comicInk
    context.font = `bold 28px ${comicFont}`
    context.textAlign = 'center'
    context.textBaseline = 'middle'
    context.fillText(albumTitles[seed % albumTitles.length], width / 2, 38, width - 30)
    context.fillStyle = '#fff8e6'
    context.fillRect(0, height - 40, width, 40)
    context.fillStyle = comicInk
    context.font = `bold 16px ${comicFont}`
    context.fillText(`TOME ${(seed % 9) + 1}`, width / 2, height - 20)
    context.lineWidth = 6
    context.strokeStyle = comicInk
    context.strokeRect(3, 3, width - 6, height - 6)
  })
  albumCoverCache.set(seed, texture)
  return texture
}

function signTexture(kind, text, color = '#e3b04b') {
  const key = `sign-${kind}-${text}-${color}`
  if (comicPageCache.has(key)) return comicPageCache.get(key)
  const texture = makeTexture(512, 320, (context, width, height) => {
    if (kind === 'burst') drawBurst(context, width / 2, height / 2, height * 0.42, text, color)
    else drawBubble(context, width / 2, height * 0.42, width * 0.88, height * 0.62, text, width * 0.3, height * 0.96)
  })
  comicPageCache.set(key, texture)
  return texture
}

let interiorTextureCache = null
function getInteriorTextures() {
  if (interiorTextureCache) return interiorTextureCache
  const wood = makeTexture(512, 512, (context, size) => {
    const plank = size / 8
    for (let row = 0; row < 8; row += 1) {
      let x = row % 2 ? -size * 0.3 : 0
      while (x < size) {
        const length = size * (0.45 + Math.random() * 0.4)
        const light = 190 + Math.floor(Math.random() * 60)
        context.fillStyle = `rgb(${light}, ${light - 6}, ${light - 14})`
        context.fillRect(x, row * plank, length, plank)
        context.strokeStyle = 'rgba(60, 40, 25, .18)'
        context.lineWidth = 1
        for (let grain = 0; grain < 5; grain += 1) {
          const grainY = row * plank + 6 + Math.random() * (plank - 12)
          context.beginPath()
          context.moveTo(x, grainY)
          context.bezierCurveTo(x + length * 0.3, grainY + 3, x + length * 0.6, grainY - 3, x + length, grainY)
          context.stroke()
        }
        context.fillStyle = 'rgba(40, 25, 15, .55)'
        context.fillRect(x, row * plank, 2, plank)
        x += length
      }
      context.fillStyle = 'rgba(40, 25, 15, .5)'
      context.fillRect(0, row * plank + plank - 2, size, 2)
    }
  }, true)
  const wallpaper = makeTexture(256, 256, (context, size) => {
    context.fillStyle = '#ffffff'
    context.fillRect(0, 0, size, size)
    context.fillStyle = 'rgba(0, 0, 0, .05)'
    for (let x = 0; x < size; x += 32) context.fillRect(x, 0, 12, size)
    context.fillStyle = 'rgba(0, 0, 0, .07)'
    for (let y = 16; y < size; y += 64) {
      for (let x = 22; x < size; x += 64) {
        const offsetX = (y / 64) % 2 ? 32 : 0
        context.beginPath()
        context.arc((x + offsetX) % size, y, 4, 0, Math.PI * 2)
        context.fill()
      }
    }
  }, true)
  const beadboard = makeTexture(128, 128, (context, size) => {
    context.fillStyle = '#ffffff'
    context.fillRect(0, 0, size, size)
    for (let x = 0; x < size; x += 16) {
      context.fillStyle = 'rgba(0, 0, 0, .16)'
      context.fillRect(x, 0, 2, size)
      context.fillStyle = 'rgba(255, 255, 255, .8)'
      context.fillRect(x + 2, 0, 1, size)
    }
  }, true)
  const windowView = makeTexture(512, 384, (context, width, height) => {
    const gradient = context.createLinearGradient(0, 0, 0, height)
    gradient.addColorStop(0, '#6f6888')
    gradient.addColorStop(0.55, '#c99c8e')
    gradient.addColorStop(0.8, '#ecc394')
    context.fillStyle = gradient
    context.fillRect(0, 0, width, height)
    context.fillStyle = '#8a7a52'
    context.fillRect(0, height * 0.78, width, height)
    const roofs = ['#4e7884', '#6a4a3c', '#5d6b73']
    for (let index = 0; index < 4; index += 1) {
      const x = 40 + index * 130
      context.fillStyle = '#d9cdb7'
      context.fillRect(x, height * 0.6, 90, height * 0.18)
      context.fillStyle = roofs[index % roofs.length]
      context.beginPath()
      context.moveTo(x - 12, height * 0.6)
      context.lineTo(x + 45, height * 0.47)
      context.lineTo(x + 102, height * 0.6)
      context.fill()
      context.fillStyle = '#f3c77a'
      context.fillRect(x + 14, height * 0.65, 14, 14)
      context.fillRect(x + 60, height * 0.65, 14, 14)
    }
    for (let index = 0; index < 5; index += 1) {
      const x = 15 + index * 115
      context.fillStyle = ['#d2a237', '#c8902c', '#b97a28'][index % 3]
      context.beginPath()
      context.moveTo(x - 26, height * 0.8)
      context.lineTo(x, height * 0.42)
      context.lineTo(x + 26, height * 0.8)
      context.fill()
    }
  })
  const rug = makeTexture(512, 512, (context, size) => {
    context.fillStyle = '#ffffff'
    context.fillRect(0, 0, size, size)
    context.strokeStyle = 'rgba(0, 0, 0, .35)'
    for (const inset of [18, 34, 70]) {
      context.lineWidth = inset === 34 ? 10 : 4
      context.strokeRect(inset, inset, size - inset * 2, size - inset * 2)
    }
    context.fillStyle = 'rgba(0, 0, 0, .18)'
    for (let y = 100; y < size - 100; y += 48) {
      for (let x = 100; x < size - 100; x += 48) {
        context.save()
        context.translate(x + 12, y + 12)
        context.rotate(Math.PI / 4)
        context.fillRect(-9, -9, 18, 18)
        context.restore()
      }
    }
  })
  interiorTextureCache = { wood, wallpaper, beadboard, windowView, rug }
  return interiorTextureCache
}

function scaledPlane(width, height, tile) {
  const geometry = new THREE.PlaneGeometry(width, height)
  const uv = geometry.attributes.uv
  for (let index = 0; index < uv.count; index += 1) uv.setXY(index, uv.getX(index) * width / tile, uv.getY(index) * height / tile)
  return geometry
}

function addPicture(parent, texture, { position, width, height, rotationY = 0, frame, mat = true, depth = 0.05 }) {
  const group = new THREE.Group()
  group.position.set(...position)
  group.rotation.y = rotationY
  parent.add(group)
  const border = mat ? 0.08 : 0.03
  addBox(group, frame, [0, 0, 0], [width + border * 2 + 0.08, height + border * 2 + 0.08, depth])
  if (mat) addBox(group, materials('#f3ede0'), [0, 0, depth / 2], [width + border * 2, height + border * 2, 0.01])
  const picture = new THREE.Mesh(new THREE.PlaneGeometry(width, height), new THREE.MeshStandardMaterial({ map: texture, roughness: 0.8 }))
  picture.position.z = depth / 2 + 0.012
  group.add(picture)
  return group
}

function addSign(parent, texture, { position, width, height, rotationY = 0 }) {
  const sign = new THREE.Mesh(
    new THREE.PlaneGeometry(width, height),
    new THREE.MeshBasicMaterial({ map: texture, color: '#ece2d0', transparent: true, alphaTest: 0.1, side: THREE.DoubleSide }),
  )
  sign.position.set(...position)
  sign.rotation.y = rotationY
  sign.userData.noShadow = true
  parent.add(sign)
  return sign
}

const spineMaterials = new Map()
function spineMaterial(color) {
  if (!spineMaterials.has(color)) spineMaterials.set(color, materials(color, { roughness: 0.6 }))
  return spineMaterials.get(color)
}

// Rangée d'albums debout : x croissant dans le repère du parent, dos vers +z.
function addAlbumRow(parent, { start, length, rng, faceOut = 0, seedBase = 0 }) {
  let x = 0
  let index = 0
  while (x < length - 0.05) {
    if (faceOut && index % 9 === 4 && x + 0.26 < length) {
      const cover = new THREE.Mesh(new THREE.PlaneGeometry(0.23, 0.31), new THREE.MeshStandardMaterial({ map: albumCoverTexture(seedBase + index), roughness: 0.55 }))
      cover.position.set(start[0] + x + 0.13, start[1] + 0.16, start[2] + 0.02)
      cover.rotation.x = -0.12
      parent.add(cover)
      x += 0.27
    } else {
      const thickness = 0.018 + rng() * 0.014
      const height = 0.29 + rng() * 0.03
      const spine = addBox(parent, spineMaterial(comicColors[Math.floor(rng() * comicColors.length)]), [start[0] + x + thickness / 2, start[1] + height / 2, start[2] - 0.11], [thickness, height, 0.23])
      spine.rotation.z = rng() > 0.93 ? 0.12 : 0
      x += thickness + 0.003
    }
    index += 1
  }
}

function addAlbumStack(parent, x, y, z, count, rng, seedBase) {
  let height = y
  for (let index = 0; index < count; index += 1) {
    const album = new THREE.Group()
    album.position.set(x + (rng() - 0.5) * 0.04, height, z + (rng() - 0.5) * 0.04)
    album.rotation.y = (rng() - 0.5) * 0.4
    addBox(album, spineMaterial(comicColors[Math.floor(rng() * comicColors.length)]), [0, 0.011, 0], [0.24, 0.022, 0.32])
    if (index === count - 1) {
      const cover = new THREE.Mesh(new THREE.PlaneGeometry(0.235, 0.315), new THREE.MeshStandardMaterial({ map: albumCoverTexture(seedBase), roughness: 0.55 }))
      cover.rotation.x = -Math.PI / 2
      cover.position.y = 0.0235
      album.add(cover)
    }
    parent.add(album)
    height += 0.024
  }
}

function addFigurine(parent, x, y, z, color, scale = 1, rotationY = 0) {
  const group = new THREE.Group()
  group.position.set(x, y, z)
  group.rotation.y = rotationY
  group.scale.setScalar(scale)
  addBox(group, materials('#2a2523'), [0, 0.01, 0], [0.12, 0.02, 0.12])
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 0.12, 8), materials(color, { roughness: 0.4 }))
  body.position.y = 0.08
  group.add(body)
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), materials('#f1d2b0', { roughness: 0.5 }))
  head.position.y = 0.18
  group.add(head)
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.047, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), materials('#3a2a22'))
  hair.position.y = 0.19
  group.add(hair)
  const bubble = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), materials('#fffdf6', { roughness: 0.3 }))
  bubble.scale.set(1.3, 0.8, 0.3)
  bubble.position.set(0.07, 0.27, 0)
  group.add(bubble)
  parent.add(group)
  return group
}

function addPlant(parent, x, z, scale, potColor, leafColor) {
  const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.2 * scale, 0.15 * scale, 0.36 * scale, 10), materials(potColor, { roughness: 0.7 }))
  pot.position.set(x, 0.18 * scale, z)
  parent.add(pot)
  const leaves = materials(leafColor)
  for (let index = 0; index < 7; index += 1) {
    const angle = index * 0.9
    const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.07 * scale, 0.6 * scale, 4), leaves)
    leaf.position.set(x + Math.cos(angle) * 0.1 * scale, 0.58 * scale, z + Math.sin(angle) * 0.1 * scale)
    leaf.rotation.set(Math.sin(angle) * 0.5, 0, -Math.cos(angle) * 0.5)
    parent.add(leaf)
  }
}

// ---------- Fenêtres : vraie ouverture, vue en profondeur sur la ruelle ----------

const skyVariants = {
  jour: { top: '#5f93c4', mid: '#9ec3dc', horizon: '#e6dcc2', ground: '#8a8048', tint: 'rgba(255, 255, 255, 0)', light: '#fff1dc', lightIntensity: 6, lit: 0, hemi: 1.0 },
  crepuscule: { top: '#5d5878', mid: '#b18f8c', horizon: '#ecc394', ground: '#7d7444', tint: 'rgba(120, 80, 110, .18)', light: '#f2c9a0', lightIntensity: 4, lit: 0.45, hemi: 0.85 },
  dore: { top: '#7fa3c0', mid: '#e8c48e', horizon: '#f8dc9e', ground: '#9a8a4a', tint: 'rgba(255, 190, 90, .12)', light: '#ffd59a', lightIntensity: 6.5, lit: 0.05, hemi: 1.0 },
  nuit: { top: '#0f1630', mid: '#25305a', horizon: '#4a4a72', ground: '#24231e', tint: 'rgba(12, 18, 48, .62)', light: '#8fa3d6', lightIntensity: 1.6, lit: 0.85, hemi: 0.6 },
  pluie: { top: '#5a626c', mid: '#848b92', horizon: '#a8aaa6', ground: '#5c5d40', tint: 'rgba(70, 80, 95, .35)', light: '#c8d0d8', lightIntensity: 3, lit: 0.55, hemi: 0.75 },
}

const outsideCache = new Map()
function cachedTexture(key, create) {
  if (!outsideCache.has(key)) outsideCache.set(key, create())
  return outsideCache.get(key)
}

function skyTexture(variant) {
  return cachedTexture(`sky-${variant}`, () => makeTexture(1024, 512, (context, width, height) => {
    const sky = skyVariants[variant]
    const rng = seededRandom(variant.length * 101)
    const horizonY = height / 2
    const gradient = context.createLinearGradient(0, 0, 0, horizonY)
    gradient.addColorStop(0, sky.top)
    gradient.addColorStop(0.6, sky.mid)
    gradient.addColorStop(1, sky.horizon)
    context.fillStyle = gradient
    context.fillRect(0, 0, width, horizonY)
    context.fillStyle = sky.ground
    context.fillRect(0, horizonY, width, height - horizonY)
    if (variant === 'nuit') {
      for (let index = 0; index < 420; index += 1) {
        context.fillStyle = `rgba(255, 248, 220, ${0.3 + rng() * 0.7})`
        context.fillRect(rng() * width, rng() * horizonY * 0.85, rng() > 0.92 ? 2 : 1, rng() > 0.92 ? 2 : 1)
      }
      for (const moonX of [width * 0.25, width * 0.75]) {
        const glow = context.createRadialGradient(moonX, 120, 10, moonX, 120, 70)
        glow.addColorStop(0, 'rgba(255, 244, 210, .55)')
        glow.addColorStop(1, 'rgba(255, 244, 210, 0)')
        context.fillStyle = glow
        context.fillRect(moonX - 70, 50, 140, 140)
        context.fillStyle = '#f6eed2'
        context.beginPath()
        context.arc(moonX, 120, 18, 0, Math.PI * 2)
        context.fill()
        context.fillStyle = sky.top
        context.beginPath()
        context.arc(moonX + 8, 114, 16, 0, Math.PI * 2)
        context.fill()
      }
    }
    if (variant === 'dore') {
      const glow = context.createLinearGradient(0, horizonY - 90, 0, horizonY)
      glow.addColorStop(0, 'rgba(255, 210, 120, 0)')
      glow.addColorStop(1, 'rgba(255, 210, 120, .6)')
      context.fillStyle = glow
      context.fillRect(0, horizonY - 90, width, 90)
    }
    const cloudCount = variant === 'pluie' ? 70 : variant === 'nuit' ? 10 : 26
    for (let index = 0; index < cloudCount; index += 1) {
      const x = rng() * width
      const y = horizonY * (variant === 'pluie' ? 0.15 + rng() * 0.75 : 0.35 + rng() * 0.55)
      const scale = 0.6 + rng() * 1.4
      context.fillStyle = variant === 'pluie' ? `rgba(90, 96, 104, ${0.35 + rng() * 0.3})`
        : variant === 'nuit' ? 'rgba(60, 64, 100, .45)'
          : variant === 'dore' ? 'rgba(255, 236, 205, .55)' : 'rgba(250, 210, 190, .45)'
      for (let puff = 0; puff < 5; puff += 1) {
        context.beginPath()
        context.ellipse(x + (puff - 2) * 16 * scale, y + Math.sin(puff * 1.7) * 4 * scale, 22 * scale, 9 * scale, 0, 0, Math.PI * 2)
        context.fill()
      }
    }
  }))
}

function streetViewTexture(variant) {
  return cachedTexture(`street-${variant}`, () => makeTexture(2048, 512, (context, width, height) => {
    const sky = skyVariants[variant]
    const rng = seededRandom(variant.length * 977 + 3)
    const walls = ['#e4dac6', '#b9c4bf', '#d8c7a8', '#a9b5ae', '#c7b49b', '#9fb0b3']
    const roofs = ['#4e7884', '#6a4a3c', '#5d6b73', '#56705f', '#3f4a4f']
    const groundY = height - 20
    const windows = []
    const lamps = []
    context.fillStyle = '#7d7444'
    context.fillRect(0, groundY, width, 20)
    for (let index = 0; index < 6; index += 1) {
      const centerX = 170 + index * 340 + (rng() - 0.5) * 30
      const houseWidth = 210 + rng() * 40
      const wallHeight = 130
      const left = centerX - houseWidth / 2
      const top = groundY - wallHeight
      context.fillStyle = walls[index % walls.length]
      context.fillRect(left, top, houseWidth, wallHeight)
      context.fillStyle = 'rgba(0, 0, 0, .12)'
      for (let line = top + 8; line < groundY; line += 9) context.fillRect(left, line, houseWidth, 1.5)
      context.fillStyle = roofs[index % roofs.length]
      context.beginPath()
      context.moveTo(left - 22, top + 4)
      context.lineTo(centerX, top - 92)
      context.lineTo(left + houseWidth + 22, top + 4)
      context.closePath()
      context.fill()
      context.fillStyle = '#f1ece2'
      context.fillRect(left - 22, top, houseWidth + 44, 6)
      const porchX = centerX + (index % 2 ? -50 : 50)
      context.fillStyle = roofs[(index + 2) % roofs.length]
      context.beginPath()
      context.moveTo(porchX - 62, top + 46)
      context.lineTo(porchX, top + 2)
      context.lineTo(porchX + 62, top + 46)
      context.fill()
      context.fillStyle = '#f1ece2'
      for (const offset of [-50, 50]) context.fillRect(porchX + offset - 4, top + 44, 8, wallHeight - 44)
      context.fillStyle = '#7a3a22'
      context.fillRect(porchX - 14, groundY - 62, 28, 62)
      windows.push([centerX + (index % 2 ? 55 : -55), top + 42, 34, 40])
      windows.push([porchX + (index % 2 ? 26 : -26), top + 56, 22, 30])
      windows.push([centerX - 14, top - 50, 26, 22])
      context.fillStyle = '#86483a'
      context.fillRect(centerX + houseWidth * 0.28, top - 80, 18, 50)
      if (index < 5) {
        const treeX = centerX + 170
        context.fillStyle = '#5b4334'
        context.fillRect(treeX - 5, groundY - 70, 10, 70)
        for (let tier = 0; tier < 5; tier += 1) {
          context.fillStyle = ['#d2a237', '#c8902c', '#ddb24c', '#b97a28', '#c46a2a'][(tier + index) % 5]
          const tierWidth = 70 - tier * 12
          const tierY = groundY - 70 - tier * 26
          context.beginPath()
          context.moveTo(treeX - tierWidth, tierY)
          context.lineTo(treeX - tierWidth * 0.5, tierY - 30)
          context.lineTo(treeX + tierWidth * 0.5, tierY - 30)
          context.lineTo(treeX + tierWidth, tierY)
          context.closePath()
          context.fill()
        }
        lamps.push(centerX + 250)
      }
    }
    context.globalCompositeOperation = 'source-atop'
    context.fillStyle = sky.tint
    context.fillRect(0, 0, width, height)
    context.globalCompositeOperation = 'source-over'
    for (const [x, y, windowWidth, windowHeight] of windows) {
      const lit = rng() < sky.lit
      context.fillStyle = '#f1ece2'
      context.fillRect(x - 3, y - 3, windowWidth + 6, windowHeight + 6)
      context.fillStyle = lit ? '#ffd27a' : variant === 'nuit' ? '#2a3150' : '#8ea6ad'
      if (lit) {
        context.shadowColor = 'rgba(255, 200, 100, .9)'
        context.shadowBlur = variant === 'nuit' ? 18 : 8
      }
      context.fillRect(x, y, windowWidth, windowHeight)
      context.shadowBlur = 0
      context.fillStyle = 'rgba(241, 236, 226, .85)'
      context.fillRect(x + windowWidth / 2 - 1, y, 2, windowHeight)
      context.fillRect(x, y + windowHeight / 2 - 1, windowWidth, 2)
    }
    for (const x of lamps) {
      context.fillStyle = '#2f2e33'
      context.fillRect(x - 2, groundY - 120, 4, 120)
      context.fillRect(x - 2, groundY - 120, 22, 3)
      context.fillStyle = '#ffe2a8'
      if (variant !== 'dore') {
        context.shadowColor = 'rgba(255, 200, 110, 1)'
        context.shadowBlur = variant === 'nuit' ? 30 : 14
      }
      context.fillRect(x + 12, groundY - 118, 10, 8)
      context.shadowBlur = 0
    }
  }))
}

function branchTexture(variant, seed) {
  return cachedTexture(`branch-${variant}-${seed % 3}`, () => makeTexture(512, 512, (context) => {
    const rng = seededRandom(seed * 13 + 5)
    const darken = variant === 'nuit' ? 0.35 : variant === 'pluie' ? 0.7 : 1
    const shade = (hex) => {
      const color = new THREE.Color(hex).multiplyScalar(darken)
      return `#${color.getHexString()}`
    }
    context.strokeStyle = shade('#4a3528')
    context.lineCap = 'round'
    const branch = (x, y, angle, length, thickness, depth) => {
      if (depth === 0 || length < 12) return
      const endX = x + Math.cos(angle) * length
      const endY = y + Math.sin(angle) * length
      context.lineWidth = thickness
      context.beginPath()
      context.moveTo(x, y)
      context.quadraticCurveTo((x + endX) / 2 + (rng() - 0.5) * 20, (y + endY) / 2 + (rng() - 0.5) * 20, endX, endY)
      context.stroke()
      if (depth <= 2) {
        for (let leaf = 0; leaf < 7; leaf += 1) {
          context.fillStyle = shade(['#d2a237', '#c8902c', '#ddb24c', '#b97a28', '#c46a2a'][Math.floor(rng() * 5)])
          context.beginPath()
          context.ellipse(endX + (rng() - 0.5) * 50, endY + (rng() - 0.5) * 40, 9 + rng() * 6, 5 + rng() * 3, rng() * Math.PI, 0, Math.PI * 2)
          context.fill()
        }
      }
      branch(endX, endY, angle - 0.4 - rng() * 0.3, length * 0.7, thickness * 0.65, depth - 1)
      branch(endX, endY, angle + 0.3 + rng() * 0.3, length * 0.65, thickness * 0.6, depth - 1)
    }
    branch(0, 40, 0.35, 170, 22, 5)
  }))
}

function rainTexture() {
  return cachedTexture('rain', () => makeTexture(256, 256, (context, size) => {
    const rng = seededRandom(42)
    for (let index = 0; index < 90; index += 1) {
      const x = rng() * size
      const y = rng() * size
      const length = 10 + rng() * 26
      context.strokeStyle = `rgba(220, 232, 240, ${0.2 + rng() * 0.35})`
      context.lineWidth = 1 + rng() * 1.2
      context.beginPath()
      context.moveTo(x, y)
      context.lineTo(x + 1, y + length)
      context.stroke()
      context.fillStyle = 'rgba(230, 240, 248, .45)'
      context.beginPath()
      context.arc(x + 1, y + length, 1.8, 0, Math.PI * 2)
      context.fill()
    }
  }, true))
}

// Mur percé d'une ouverture. Repère local : mur selon x, face intérieure vers +z.
function addWallWithOpening(parent, material, { position, rotationY, length, height, thickness, opening }) {
  const group = new THREE.Group()
  group.position.set(...position)
  group.rotation.y = rotationY
  parent.add(group)
  const pieces = []
  if (!opening) {
    pieces.push(addTexturedBox(group, material, [0, height / 2, 0], [length, height, thickness], undefined, 1.4))
  } else {
    const { x, bottom, width, height: openingHeight } = opening
    const leftWidth = x - width / 2 + length / 2
    const rightWidth = length / 2 - x - width / 2
    const topHeight = height - bottom - openingHeight
    pieces.push(addTexturedBox(group, material, [-length / 2 + leftWidth / 2, height / 2, 0], [leftWidth, height, thickness], undefined, 1.4))
    pieces.push(addTexturedBox(group, material, [length / 2 - rightWidth / 2, height / 2, 0], [rightWidth, height, thickness], undefined, 1.4))
    pieces.push(addTexturedBox(group, material, [x, bottom / 2, 0], [width, bottom, thickness], undefined, 1.4))
    pieces.push(addTexturedBox(group, material, [x, height - topHeight / 2, 0], [width, topHeight, thickness], undefined, 1.4))
  }
  pieces.forEach((piece) => { piece.castShadow = false })
  return group
}

function addSleepingCat(parent, x, y, z, color) {
  const fur = materials(color, { roughness: 0.9 })
  const body = new THREE.Mesh(new THREE.IcosahedronGeometry(0.13, 1), fur)
  body.scale.set(1.4, 0.7, 1)
  body.position.set(x, y + 0.09, z)
  parent.add(body)
  const head = new THREE.Mesh(new THREE.IcosahedronGeometry(0.075, 1), fur)
  head.position.set(x + 0.16, y + 0.1, z + 0.04)
  parent.add(head)
  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.025, 0.05, 4), fur)
    ear.position.set(x + 0.17, y + 0.17, z + 0.04 + side * 0.035)
    parent.add(ear)
  }
  const tail = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.022, 6, 12, Math.PI), fur)
  tail.rotation.x = -Math.PI / 2
  tail.position.set(x - 0.02, y + 0.03, z + 0.03)
  parent.add(tail)
}

function addWindowUnit(wall, palette, rng, style, animated, { x, bottom, width, height, thickness }) {
  const sky = skyVariants[style.sky]
  const innerZ = thickness / 2
  const centerY = bottom + height / 2
  const trim = palette.trim
  // Embrasure, rebord profond et chambranle.
  addBox(wall, trim, [x, bottom + height + 0.02, 0], [width, 0.04, thickness])
  for (const side of [-1, 1]) addBox(wall, trim, [x + side * (width / 2 - 0.02), centerY, 0], [0.04, height, thickness])
  addBox(wall, palette.woodLight, [x, bottom - 0.01, innerZ + 0.08], [width + 0.34, 0.06, thickness + 0.36])
  addBox(wall, trim, [x, bottom - 0.1, innerZ + 0.04], [width + 0.24, 0.12, 0.06])
  addBox(wall, trim, [x, bottom + height + 0.1, innerZ + 0.03], [width + 0.4, 0.16, 0.08])
  for (const side of [-1, 1]) addBox(wall, trim, [x + side * (width / 2 + 0.07), centerY, innerZ + 0.03], [0.12, height + 0.12, 0.06])

  // Châssis et petits-bois.
  const sashZ = -0.02
  const bar = 0.035
  addBox(wall, trim, [x, bottom + 0.04, sashZ], [width, 0.08, 0.06])
  addBox(wall, trim, [x, bottom + height - 0.04, sashZ], [width, 0.08, 0.06])
  for (const side of [-1, 1]) addBox(wall, trim, [x + side * (width / 2 - 0.04), centerY, sashZ], [0.08, height, 0.06])
  const verticals = []
  const horizontals = []
  if (style.panes === 'grid6') {
    verticals.push(...[-1, 1].map((i) => [i * width / 6, bottom, bottom + height]))
    horizontals.push(...[0.25, 0.5, 0.75].map((t) => [bottom + height * t, t === 0.5 ? 0.07 : bar]))
  } else if (style.panes === 'cross') {
    verticals.push([0, bottom, bottom + height])
    horizontals.push([bottom + height * 0.5, 0.06])
  } else if (style.panes === 'grid9') {
    verticals.push(...[-1, 1].map((i) => [i * width / 6, bottom, bottom + height]))
    horizontals.push(...[1 / 3, 2 / 3].map((t) => [bottom + height * t, bar]))
  } else {
    const transomY = bottom + height * 0.72
    horizontals.push([transomY, 0.07])
    verticals.push(...[-1, 1].map((i) => [i * width / 6, transomY, bottom + height]))
    verticals.push([0, bottom, transomY])
  }
  for (const [offset, from, to] of verticals) addBox(wall, trim, [x + offset, (from + to) / 2, sashZ], [bar, to - from, 0.04])
  for (const [y, size] of horizontals) addBox(wall, trim, [x, y, sashZ], [width, size, 0.05])
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(width, height), new THREE.MeshStandardMaterial({ color: '#cfe3ea', transparent: true, opacity: 0.1, roughness: 0.05, metalness: 0.6 }))
  glass.position.set(x, centerY, sashZ - 0.01)
  glass.userData.noShadow = true
  wall.add(glass)
  if (style.sky === 'pluie') {
    const rain = new THREE.Mesh(new THREE.PlaneGeometry(width, height), new THREE.MeshBasicMaterial({ map: rainTexture(), transparent: true, depthWrite: false }))
    rain.position.set(x, centerY, sashZ - 0.005)
    rain.userData.noShadow = true
    wall.add(rain)
  }

  // Dehors : la rue d'en face, une branche au premier plan, des feuilles qui tombent.
  const outside = new THREE.Group()
  outside.position.set(x, 0, -thickness / 2)
  wall.add(outside)
  const basic = (options) => new THREE.MeshBasicMaterial({ fog: false, ...options })
  const lawn = new THREE.Mesh(new THREE.PlaneGeometry(70, 45), basic({ color: new THREE.Color(sky.ground).multiplyScalar(0.95) }))
  lawn.rotation.x = -Math.PI / 2
  lawn.position.set(0, -0.02 - (style.groundOffset || 0), -22.5)
  outside.add(lawn)
  const roadColor = style.sky === 'nuit' ? '#1f1f26' : style.sky === 'pluie' ? '#3c3d44' : '#4f4e52'
  const road = new THREE.Mesh(new THREE.PlaneGeometry(70, 6.5), basic({ color: roadColor }))
  road.rotation.x = -Math.PI / 2
  road.position.set(0, 0, -8.5)
  outside.add(road)
  for (const [z, w] of [[-4.6, 1.6], [-12.4, 1.6]]) {
    const walk = new THREE.Mesh(new THREE.PlaneGeometry(70, w), basic({ color: new THREE.Color('#a8a399').lerp(new THREE.Color(roadColor), 0.3) }))
    walk.rotation.x = -Math.PI / 2
    walk.position.set(0, 0.01, z)
    outside.add(walk)
  }
  const street = new THREE.Mesh(new THREE.PlaneGeometry(40, 10), basic({ map: streetViewTexture(style.sky), transparent: true, alphaTest: 0.05 }))
  street.position.set(style.streetShift, 4.95, -14.5)
  outside.add(street)
  if (style.branch) {
    const branch = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.6), basic({ map: branchTexture(style.sky, style.seed), transparent: true, alphaTest: 0.05, side: THREE.DoubleSide }))
    branch.position.set(style.branch * (width / 2 - 0.2), bottom + height + 0.2, -0.9)
    branch.scale.x = -style.branch
    outside.add(branch)
  }
  const leafColors = ['#d2a237', '#c8902c', '#ddb24c', '#b97a28', '#c46a2a']
  for (let index = 0; index < 16; index += 1) {
    const leaf = new THREE.Mesh(new THREE.PlaneGeometry(0.09, 0.06), basic({ color: new THREE.Color(leafColors[index % 5]).multiplyScalar(style.sky === 'nuit' ? 0.4 : 1), side: THREE.DoubleSide }))
    leaf.userData.reset = (initial = false) => {
      leaf.position.set((rng() - 0.5) * 4, initial ? rng() * 4 : 3.5 + rng(), -0.6 - rng() * 4)
      leaf.userData.speed = 0.3 + rng() * 0.4
      leaf.userData.sway = rng() * Math.PI * 2
    }
    leaf.userData.reset(true)
    outside.add(leaf)
    animated.leaves.push(leaf)
  }

  // Rideaux, voilages ou store.
  const curtainZ = innerZ + 0.16
  if (style.curtains === 'drapes') {
    addBox(wall, palette.metal, [x, bottom + height + 0.32, curtainZ], [width + 1.1, 0.035, 0.035])
    for (const side of [-1, 1]) {
      for (let fold = 0; fold < 4; fold += 1) {
        const panel = addBox(wall, palette.curtain, [x + side * (width / 2 + 0.12 + fold * 0.08), bottom + height / 2 - 0.05, curtainZ - 0.02 + (fold % 2) * 0.05], [0.09, height + 0.75, 0.04])
        panel.rotation.z = side * 0.03 * fold
      }
      addBox(wall, palette.accent, [x + side * (width / 2 + 0.24), bottom + 0.45, curtainZ + 0.06], [0.36, 0.06, 0.08])
    }
  } else if (style.curtains === 'cafe') {
    addBox(wall, palette.metal, [x, centerY - 0.05, curtainZ - 0.05], [width + 0.2, 0.025, 0.025])
    for (let fold = 0; fold < 10; fold += 1) {
      addBox(wall, palette.sheer, [x - width / 2 + (fold + 0.5) * width / 10, (bottom + centerY) / 2 - 0.02, curtainZ - 0.06 + (fold % 2) * 0.03], [width / 10 + 0.01, centerY - bottom - 0.08, 0.02])
    }
    addBox(wall, palette.curtain, [x, bottom + height + 0.05, curtainZ], [width + 0.4, 0.3, 0.06])
  } else if (style.curtains === 'blind') {
    addBox(wall, palette.trim, [x, bottom + height + 0.02, curtainZ - 0.06], [width + 0.1, 0.06, 0.06])
    for (let fold = 0; fold < 4; fold += 1) {
      const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, width + 0.06, 8), palette.curtain)
      roll.rotation.z = Math.PI / 2
      roll.position.set(x, bottom + height - 0.06 - fold * 0.09, curtainZ - 0.06 + (fold % 2) * 0.015)
      wall.add(roll)
    }
    addBox(wall, palette.curtain, [x, bottom + height - 0.28, curtainZ - 0.07], [width + 0.04, 0.34, 0.015])
  } else {
    addBox(wall, palette.metal, [x, bottom + height + 0.3, curtainZ], [width + 0.9, 0.03, 0.03])
    for (const side of [-1, 1]) addBox(wall, palette.sheer, [x + side * (width / 2 + 0.05), bottom + height / 2, curtainZ - 0.02], [0.5, height + 0.6, 0.015])
    const valanceWidth = width + 0.5
    for (let fold = 0; fold < 14; fold += 1) {
      const t = (fold + 0.5) / 14
      const drop = 0.26 + Math.sin(t * Math.PI * 3) * 0.05
      addBox(wall, palette.curtain, [x - valanceWidth / 2 + t * valanceWidth, bottom + height + 0.32 - drop / 2, curtainZ + 0.03 + (fold % 2) * 0.025], [valanceWidth / 14 + 0.01, drop, 0.03])
    }
  }

  // Petits objets posés sur le rebord.
  const sillY = bottom + 0.02
  const sillZ = innerZ + 0.12
  style.sillItems.forEach((item, index) => {
    const itemX = x + (index === 0 ? -width / 3 : index === 1 ? width / 4 : width / 12)
    if (item === 'cat') addSleepingCat(wall, itemX, sillY, sillZ, ['#2a2523', '#c77a35', '#d9d0c0', '#7a7a80'][style.seed % 4])
    else if (item === 'plant') addPlant(wall, itemX, sillZ, 0.45, '#c66a42', '#5f7a45')
    else if (item === 'cactus') {
      addPlant(wall, itemX, sillZ, 0.3, '#5d8a96', '#4f6a3f')
    } else if (item === 'albums') addAlbumStack(wall, itemX, sillY, sillZ, 3, rng, style.seed + index)
    else if (item === 'figurine') addFigurine(wall, itemX, sillY, sillZ, comicColors[(style.seed + index) % comicColors.length], 1.3, -0.4)
    else if (item === 'candle') {
      const candle = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.16, 10), materials('#f1ece2'))
      candle.position.set(itemX, sillY + 0.08, sillZ)
      wall.add(candle)
      const flame = new THREE.Mesh(new THREE.ConeGeometry(0.015, 0.05, 6), materials('#ffc25a', { emissive: '#ffb347', emissiveIntensity: 2 }))
      flame.position.set(itemX, sillY + 0.19, sillZ)
      flame.userData.noShadow = true
      flame.castShadow = false
      wall.add(flame)
      animated.flames.push(flame)
    }
  })
}

// ---------- Mobilier en plusieurs styles ----------

function addSofa(parent, palette, { position, rotationY = 0, length = 2.5, style = 'modern' }) {
  const group = new THREE.Group()
  group.position.set(...position)
  group.rotation.y = rotationY
  parent.add(group)
  // Repère local : assise vers +z, longueur selon x.
  if (style === 'chesterfield') {
    for (const x of [-length / 2 + 0.15, length / 2 - 0.15]) {
      for (const z of [-0.32, 0.32]) {
        const foot = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), palette.woodDark)
        foot.position.set(x, 0.06, z)
        group.add(foot)
      }
    }
    addBox(group, palette.fabric, [0, 0.3, 0.02], [length - 0.3, 0.34, 0.86])
    for (const side of [-1, 1]) {
      addBox(group, palette.fabricLight, [side * (length / 4 - 0.08), 0.52, 0.08], [length / 2 - 0.2, 0.12, 0.72])
      addBox(group, palette.fabric, [side * (length / 2 - 0.15), 0.42, 0], [0.3, 0.5, 0.92])
      const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.94, 12), palette.fabric)
      roll.rotation.x = Math.PI / 2
      roll.position.set(side * (length / 2 - 0.15), 0.68, 0)
      group.add(roll)
    }
    addBox(group, palette.fabric, [0, 0.72, -0.38], [length - 0.3, 0.6, 0.18])
    const back = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, length - 0.1, 12), palette.fabric)
    back.rotation.z = Math.PI / 2
    back.position.set(0, 1.02, -0.38)
    group.add(back)
    for (let row = 0; row < 2; row += 1) {
      for (let column = 0; column < 8; column += 1) {
        const button = new THREE.Mesh(new THREE.SphereGeometry(0.018, 6, 4), palette.woodDark)
        button.position.set(-length / 2 + 0.35 + column * (length - 0.7) / 7 + (row % 2) * 0.08, 0.68 + row * 0.2, -0.285)
        group.add(button)
      }
    }
  } else {
    for (const x of [-length / 2 + 0.1, length / 2 - 0.1]) {
      for (const z of [-0.35, 0.35]) addBox(group, palette.woodDark, [x, 0.06, z], [0.07, 0.12, 0.07])
    }
    addBox(group, palette.fabric, [0, 0.27, 0], [length, 0.3, 0.92])
    for (const side of [-1, 1]) {
      addBox(group, palette.fabric, [side * (length / 2 - 0.1), 0.5, 0], [0.2, 0.42, 0.94])
      addBox(group, palette.fabricLight, [side * (length / 4 - 0.02), 0.5, 0.05], [length / 2 - 0.24, 0.16, 0.8])
      const back = addBox(group, palette.fabricLight, [side * (length / 4 - 0.02), 0.82, -0.33], [length / 2 - 0.24, 0.52, 0.22])
      back.rotation.x = -0.12
    }
    addBox(group, palette.fabric, [0, 0.7, -0.42], [length, 0.6, 0.12])
  }
  for (const [x, color] of [[-length / 2 + 0.42, palette.accent], [length / 2 - 0.46, palette.cushion], [length / 2 - 0.82, palette.accent]]) {
    const pillow = addBox(group, color, [x, 0.78, -0.16], [0.38, 0.36, 0.13])
    pillow.rotation.set(-0.25, 0, x > 0 ? -0.15 : 0.15)
  }
  const throwBlanket = addBox(group, palette.accent, [length / 2 - 0.15, 0.74, 0.1], [0.24, 0.02, 0.7])
  throwBlanket.rotation.z = 0.05
  for (let stripe = -1; stripe <= 1; stripe += 1) addBox(group, palette.fabricLight, [length / 2 - 0.15, 0.753, 0.1 + stripe * 0.2], [0.245, 0.02, 0.05])
  return group
}

function addArmchair(parent, palette, { position, rotationY = 0 }) {
  const group = new THREE.Group()
  group.position.set(...position)
  group.rotation.y = rotationY
  parent.add(group)
  for (const x of [-0.38, 0.38]) for (const z of [-0.32, 0.32]) addBox(group, palette.woodDark, [x, 0.07, z], [0.06, 0.14, 0.06])
  addBox(group, palette.fabric, [0, 0.3, 0], [0.95, 0.3, 0.86])
  addBox(group, palette.fabricLight, [0, 0.5, 0.06], [0.6, 0.14, 0.7])
  addBox(group, palette.fabric, [0, 0.78, -0.36], [0.95, 0.75, 0.16])
  for (const side of [-1, 1]) addBox(group, palette.fabric, [side * 0.4, 0.55, 0], [0.16, 0.36, 0.86])
  const pillow = addBox(group, palette.cushion, [0, 0.74, -0.22], [0.42, 0.34, 0.12])
  pillow.rotation.x = -0.2
  return group
}

function addBookcase(parent, palette, rng, { position, rotationY = 0, width = 2.0, height = 2.55, shelves = 5, seedBase = 0 }) {
  const group = new THREE.Group()
  group.position.set(...position)
  group.rotation.y = rotationY
  parent.add(group)
  // Repère local : façade vers +z, largeur selon x.
  const depth = 0.38
  addBox(group, palette.wood, [0, height / 2, -depth / 2 + 0.02], [width, height, 0.04])
  for (const side of [-1, 1]) addBox(group, palette.wood, [side * (width / 2 - 0.03), height / 2, 0], [0.06, height, depth])
  addBox(group, palette.wood, [0, height - 0.03, 0.02], [width + 0.1, 0.06, depth + 0.06])
  addBox(group, palette.woodDark, [0, 0.06, 0.01], [width, 0.12, depth])
  const gap = (height - 0.2) / shelves
  for (let shelf = 0; shelf < shelves; shelf += 1) {
    const shelfY = 0.12 + shelf * gap
    addBox(group, palette.wood, [0, shelfY, 0], [width - 0.08, 0.035, depth - 0.02])
    addAlbumRow(group, { start: [-width / 2 + 0.07, shelfY + 0.018, depth / 2 - 0.03], length: width - 0.16, rng, faceOut: shelf % 2, seedBase: seedBase + shelf * 10 })
  }
  addFigurine(group, -width / 3, height, 0, comicColors[seedBase % comicColors.length], 1.3)
  addFigurine(group, width / 4, height, 0, comicColors[(seedBase + 3) % comicColors.length], 1.1, 0.5)
  return group
}

function addSpinnerRack(parent, palette, { position, seedBase }) {
  const group = new THREE.Group()
  group.position.set(...position)
  parent.add(group)
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 0.06, 16), palette.metal)
  base.position.y = 0.03
  group.add(base)
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.75, 8), palette.metal)
  pole.position.y = 0.9
  group.add(pole)
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.38), new THREE.MeshStandardMaterial({ map: signTexture('burst', 'BD!', '#d46a3a'), transparent: true, alphaTest: 0.1, side: THREE.DoubleSide }))
  sign.position.y = 1.95
  sign.userData.noShadow = true
  group.add(sign)
  let seed = seedBase
  for (let side = 0; side < 4; side += 1) {
    const face = new THREE.Group()
    face.rotation.y = side * Math.PI / 2
    group.add(face)
    for (let tier = 0; tier < 3; tier += 1) {
      const y = 0.45 + tier * 0.45
      addBox(face, palette.metal, [0, y - 0.17, 0.12], [0.5, 0.015, 0.06])
      for (const x of [-0.12, 0.12]) {
        const cover = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.3), new THREE.MeshStandardMaterial({ map: albumCoverTexture(seed), roughness: 0.55 }))
        cover.position.set(x, y, 0.13)
        cover.rotation.x = -0.08
        face.add(cover)
        seed += 1
      }
    }
  }
  return group
}

function addClothesline(parent, palette, { from, to, y, z, seeds }) {
  const length = to - from
  const sag = 0.12
  const points = []
  for (let index = 0; index <= 20; index += 1) {
    const t = index / 20
    points.push(new THREE.Vector3(from + length * t, y - Math.sin(Math.PI * t) * sag, z))
  }
  const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), new THREE.LineBasicMaterial({ color: '#4a3a30' }))
  parent.add(line)
  const pages = []
  seeds.forEach((seed, index) => {
    const t = (index + 1) / (seeds.length + 1)
    const hangY = y - Math.sin(Math.PI * t) * sag
    const pivot = new THREE.Group()
    pivot.position.set(from + length * t, hangY, z)
    parent.add(pivot)
    const page = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.56), new THREE.MeshStandardMaterial({ map: comicPageTexture(seed), roughness: 0.85 }))
    page.position.set(0, -0.29, 0.002)
    pivot.add(page)
    const back = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.56), new THREE.MeshStandardMaterial({ map: comicPageTexture(seed + 200), roughness: 0.85 }))
    back.position.set(0, -0.29, -0.002)
    back.rotation.y = Math.PI
    pivot.add(back)
    addBox(pivot, palette.wood, [-0.12, -0.01, 0.01], [0.025, 0.08, 0.02])
    addBox(pivot, palette.wood, [0.12, -0.01, 0.01], [0.025, 0.08, 0.02])
    pivot.userData.phase = index * 1.3
    pages.push(pivot)
  })
  return pages
}

function addFireplace(parent, palette, rng, seedBase, { x, z }) {
  const group = new THREE.Group()
  group.position.set(x, 0, z)
  parent.add(group)
  addBox(group, palette.brick, [0, 0.68, 0], [1.9, 1.36, 0.5])
  addBox(group, palette.soot, [0, 0.45, 0.2], [1.0, 0.8, 0.14])
  addBox(group, palette.stone, [0, 0.04, 0.45], [2.2, 0.08, 0.5])
  addBox(group, palette.woodDark, [0, 1.4, 0.05], [2.15, 0.1, 0.62])
  for (const offset of [-0.18, 0.18]) {
    const log = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.6, 6), palette.woodDark)
    log.rotation.set(0, offset, Math.PI / 2)
    log.position.set(0, 0.16, 0.24 + offset * 0.3)
    group.add(log)
  }
  const flames = []
  for (const [fx, height, color] of [[-0.15, 0.4, '#ff9a3c'], [0.05, 0.52, '#ffc25a'], [0.2, 0.34, '#ff7a2a']]) {
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.1, height, 6), materials(color, { emissive: color, emissiveIntensity: 2.2 }))
    flame.position.set(fx, 0.22 + height / 2, 0.24)
    flame.userData.noShadow = true
    flame.castShadow = false
    group.add(flame)
    flames.push(flame)
  }
  const glow = new THREE.PointLight('#ff9a4a', 4, 6, 2)
  glow.position.set(0, 0.6, 0.8)
  group.add(glow)
  addAlbumStack(group, -0.7, 1.45, 0.1, 4, rng, seedBase + 2)
  addFigurine(group, 0.45, 1.45, 0.12, comicColors[(seedBase + 1) % comicColors.length], 1.2, -0.3)
  addFigurine(group, 0.72, 1.45, 0.08, comicColors[(seedBase + 5) % comicColors.length], 1.0, 0.4)
  addPicture(group, comicPageTexture(seedBase + 40), { position: [0, 2.3, -0.2], width: 0.75, height: 1.0, frame: palette.woodDark })
  return { flames, glow }
}

function addDrawingDesk(parent, palette, seedBase, { x, z, rotationY = 0, extra }) {
  const group = new THREE.Group()
  group.position.set(x, 0, z)
  group.rotation.y = rotationY
  parent.add(group)
  for (const lx of [-0.7, 0.7]) {
    addBox(group, palette.woodDark, [lx, 0.42, -0.25], [0.06, 0.84, 0.06])
    addBox(group, palette.woodDark, [lx, 0.38, 0.28], [0.06, 0.76, 0.06])
  }
  const board = addBox(group, palette.wood, [0, 0.9, 0.02], [1.55, 0.04, 0.85], [0.35, 0, 0])
  const sheet = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.66), new THREE.MeshStandardMaterial({ map: comicPageTexture(seedBase + 60), roughness: 0.9 }))
  sheet.rotation.x = -Math.PI / 2
  sheet.rotation.z = 0.08
  sheet.position.set(-0.15, 0.025, 0)
  board.add(sheet)
  addBox(board, palette.woodDark, [0, 0.03, 0.42], [1.5, 0.05, 0.04])
  const jar = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.14, 10), materials('#5d8a96', { roughness: 0.3 }))
  jar.position.set(0.62, 1.02, 0.1)
  group.add(jar)
  comicColors.slice(0, 5).forEach((color, index) => {
    const pencil = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.22, 6), materials(color))
    pencil.position.set(0.6 + (index - 2) * 0.015, 1.12, 0.1 + (index % 2) * 0.02)
    pencil.rotation.z = (index - 2) * 0.12
    group.add(pencil)
  })
  const arm = addBox(group, palette.metal, [-0.62, 1.35, -0.25], [0.03, 0.7, 0.03], [0, 0, 0.3])
  arm.castShadow = false
  const shade = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.16, 12, 1, true), materials('#d46a3a', { side: THREE.DoubleSide }))
  shade.position.set(-0.45, 1.68, -0.1)
  shade.rotation.z = -0.6
  group.add(shade)
  const lamp = new THREE.PointLight('#ffd59a', 2.5, 3, 2)
  lamp.position.set(-0.38, 1.5, 0)
  group.add(lamp)
  const stool = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.06, 12), palette.fabric)
  stool.position.set(0, 0.62, 0.75)
  group.add(stool)
  const stoolLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.6, 6), palette.metal)
  stoolLeg.position.set(0, 0.3, 0.75)
  group.add(stoolLeg)
  if (extra === 'ecriture') {
    addBox(group, materials('#2f2e33', { roughness: 0.4 }), [0.35, 1.0, -0.38], [0.42, 0.16, 0.3])
    addBox(group, materials('#f7f1e3'), [0.35, 1.18, -0.48], [0.3, 0.24, 0.01], [-0.2, 0, 0])
  } else if (extra === 'photo') {
    addBox(group, materials('#2a2523'), [0.35, 1.03, -0.36], [0.24, 0.16, 0.12])
    const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.1, 12), materials('#4a4a50', { metalness: 0.5 }))
    lens.rotation.x = Math.PI / 2
    lens.position.set(0.35, 1.03, -0.27)
    group.add(lens)
  } else if (extra === 'atelier') {
    for (const [px, h, color] of [[0.3, 0.22, '#c66a42'], [0.48, 0.16, '#5d8a96'], [0.18, 0.12, '#e4dac6']]) {
      const vase = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, h, 10), materials(color, { roughness: 0.35 }))
      vase.position.set(px, 0.98 + h / 2, -0.4)
      group.add(vase)
    }
  }
}

// ---------- Variantes de papier peint, de sol et de tapis ----------

function wallpaperTexture(variant) {
  return cachedTexture(`wallpaper-${variant}`, () => makeTexture(256, 256, (context, size) => {
    context.fillStyle = '#ffffff'
    context.fillRect(0, 0, size, size)
    if (variant === 0) {
      context.fillStyle = 'rgba(0, 0, 0, .05)'
      for (let x = 0; x < size; x += 32) context.fillRect(x, 0, 12, size)
      context.fillStyle = 'rgba(0, 0, 0, .07)'
      for (let y = 16; y < size; y += 64) {
        for (let x = 22; x < size; x += 64) {
          context.beginPath()
          context.arc((x + ((y / 64) % 2 ? 32 : 0)) % size, y, 4, 0, Math.PI * 2)
          context.fill()
        }
      }
    } else if (variant === 1) {
      context.strokeStyle = 'rgba(0, 0, 0, .08)'
      context.lineWidth = 2
      for (let offset = -size; offset < size * 2; offset += 64) {
        context.beginPath()
        context.moveTo(offset, 0)
        context.lineTo(offset + size, size)
        context.moveTo(offset + size, 0)
        context.lineTo(offset, size)
        context.stroke()
      }
      context.fillStyle = 'rgba(0, 0, 0, .1)'
      for (let y = 0; y <= size; y += 64) for (let x = 0; x <= size; x += 64) context.fillRect(x - 3, y + 29, 6, 6)
    } else if (variant === 2) {
      for (let y = 20; y < size; y += 64) {
        for (let x = 20; x < size; x += 64) {
          const cx = (x + ((y - 20) / 64 % 2 ? 32 : 0)) % size
          context.fillStyle = 'rgba(0, 0, 0, .08)'
          for (let petal = 0; petal < 5; petal += 1) {
            const angle = petal / 5 * Math.PI * 2
            context.beginPath()
            context.ellipse(cx + Math.cos(angle) * 6, y + Math.sin(angle) * 6, 5, 3, angle, 0, Math.PI * 2)
            context.fill()
          }
          context.fillStyle = 'rgba(0, 0, 0, .14)'
          context.beginPath()
          context.arc(cx, y, 2.5, 0, Math.PI * 2)
          context.fill()
        }
      }
    } else if (variant === 3) {
      for (let index = 0; index < 1400; index += 1) {
        context.fillStyle = `rgba(0, 0, 0, ${Math.random() * 0.05})`
        context.fillRect(Math.random() * size, Math.random() * size, 2 + Math.random() * 3, 2 + Math.random() * 3)
      }
    } else {
      context.fillStyle = 'rgba(0, 0, 0, .07)'
      for (let x = 0; x < size; x += 64) context.fillRect(x, 0, 32, size)
      context.fillStyle = 'rgba(0, 0, 0, .05)'
      for (let x = 30; x < size; x += 64) context.fillRect(x, 0, 2, size)
    }
  }, true))
}

function floorTexture(variant) {
  if (variant === 'planks') return getInteriorTextures().wood
  return cachedTexture(`floor-${variant}`, () => makeTexture(512, 512, (context, size) => {
    if (variant === 'tiles') {
      const tile = size / 8
      for (let row = 0; row < 8; row += 1) {
        for (let column = 0; column < 8; column += 1) {
          context.fillStyle = (row + column) % 2 ? '#3f4a52' : '#efe6d6'
          context.fillRect(column * tile, row * tile, tile, tile)
          context.strokeStyle = 'rgba(0, 0, 0, .25)'
          context.strokeRect(column * tile + 0.5, row * tile + 0.5, tile - 1, tile - 1)
        }
      }
      return
    }
    const step = 32
    for (let y = -size; y < size * 2; y += step) {
      for (let x = 0; x < size; x += step * 2) {
        for (const [points, shade] of [
          [[[x, y], [x + step, y - step], [x + step, y], [x, y + step]], 0],
          [[[x + step, y - step], [x + step * 2, y], [x + step * 2, y + step], [x + step, y]], 1],
        ]) {
          const light = 185 + Math.floor(Math.random() * 60) - shade * 12
          context.fillStyle = `rgb(${light}, ${light - 8}, ${light - 18})`
          context.beginPath()
          points.forEach(([px, py], index) => (index ? context.lineTo(px, py) : context.moveTo(px, py)))
          context.closePath()
          context.fill()
          context.strokeStyle = 'rgba(40, 25, 15, .45)'
          context.lineWidth = 1.5
          context.stroke()
        }
      }
    }
  }, true))
}

function rugTexture(variant, colors) {
  return cachedTexture(`rug-${variant}-${colors.join('')}`, () => makeTexture(512, 512, (context, size) => {
    if (variant === 'round') {
      context.fillStyle = colors[0]
      context.fillRect(0, 0, size, size)
      for (let ring = 0; ring < 9; ring += 1) {
        context.strokeStyle = colors[ring % colors.length]
        context.lineWidth = 16
        context.beginPath()
        context.arc(size / 2, size / 2, 30 + ring * 26, 0, Math.PI * 2)
        context.stroke()
      }
      return
    }
    context.fillStyle = colors[0]
    context.fillRect(0, 0, size, size)
    for (let band = 0; band < 9; band += 1) {
      const y = 20 + band * 54
      context.fillStyle = colors[(band % (colors.length - 1)) + 1]
      context.fillRect(0, y, size, 18)
      context.fillStyle = colors[(band + 2) % colors.length]
      for (let x = 0; x < size; x += 32) {
        context.beginPath()
        context.moveTo(x, y + 18)
        context.lineTo(x + 16, y + 36)
        context.lineTo(x + 32, y + 18)
        context.fill()
      }
    }
    context.strokeStyle = 'rgba(0, 0, 0, .3)'
    context.lineWidth = 10
    context.strokeRect(5, 5, size - 10, size - 10)
  }))
}

function comicStripTexture(seed) {
  return cachedTexture(`strip-${seed % 7}`, () => makeTexture(1024, 256, (context, width, height) => {
    const rng = seededRandom(seed * 41 + 9)
    context.fillStyle = '#f7f1e3'
    context.fillRect(0, 0, width, height)
    const gutter = 12
    const panelWidth = (width - gutter * 5) / 4
    for (let index = 0; index < 4; index += 1) drawPanel(context, gutter + index * (panelWidth + gutter), gutter, panelWidth, height - gutter * 2, rng)
  }))
}

function neonTexture(text, color) {
  return cachedTexture(`neon-${text}-${color}`, () => makeTexture(512, 256, (context, width, height) => {
    context.font = `bold 120px ${comicFont}`
    context.textAlign = 'center'
    context.textBaseline = 'middle'
    context.lineJoin = 'round'
    context.shadowColor = color
    for (const blur of [40, 20, 8]) {
      context.shadowBlur = blur
      context.strokeStyle = color
      context.lineWidth = 10
      context.strokeText(text, width / 2, height / 2)
    }
    context.shadowBlur = 0
    context.strokeStyle = '#fffaf0'
    context.lineWidth = 3
    context.strokeText(text, width / 2, height / 2)
  }))
}

function standeeTexture(seed) {
  return cachedTexture(`standee-${seed % 4}`, () => {
    const rng = seededRandom(seed * 3 + 1)
    const art = document.createElement('canvas')
    art.width = 256
    art.height = 640
    const artContext = art.getContext('2d')
    drawCharacter(artContext, 128, 620, 290, comicColors[seed % comicColors.length], rng)
    return makeTexture(256, 640, (context) => {
      const white = document.createElement('canvas')
      white.width = 256
      white.height = 640
      const whiteContext = white.getContext('2d')
      whiteContext.drawImage(art, 0, 0)
      whiteContext.globalCompositeOperation = 'source-in'
      whiteContext.fillStyle = '#fbf6ea'
      whiteContext.fillRect(0, 0, 256, 640)
      for (let step = 0; step < 16; step += 1) {
        const angle = (step / 16) * Math.PI * 2
        context.drawImage(white, Math.cos(angle) * 9, Math.sin(angle) * 9)
      }
      context.drawImage(art, 0, 0)
    })
  })
}

// ---------- Éléments de décor BD supplémentaires ----------

function addStandee(parent, palette, seed, { x, z, rotationY }) {
  const group = new THREE.Group()
  group.position.set(x, 0, z)
  group.rotation.y = rotationY
  parent.add(group)
  const cutout = new THREE.Mesh(new THREE.PlaneGeometry(0.72, 1.8), new THREE.MeshStandardMaterial({ map: standeeTexture(seed), transparent: true, alphaTest: 0.2, side: THREE.DoubleSide, roughness: 0.9 }))
  cutout.position.y = 0.92
  cutout.castShadow = true
  group.add(cutout)
  addBox(group, palette.woodDark, [0, 0.03, -0.1], [0.5, 0.06, 0.3])
  const strut = addBox(group, materials('#b49a78'), [0, 0.5, -0.12], [0.06, 1.0, 0.02])
  strut.rotation.x = 0.25
  addSign(group, signTexture('bubble', bubbleLines[(seed + 3) % bubbleLines.length]), { position: [0.45, 1.95, 0.02], width: 0.8, height: 0.5 })
}

function addBeanbagCorner(parent, palette, rng, seedBase, { x, z }) {
  const beanbag = new THREE.Mesh(new THREE.IcosahedronGeometry(0.5, 1), palette.accent)
  beanbag.scale.set(1.1, 0.62, 1.1)
  beanbag.position.set(x, 0.3, z)
  parent.add(beanbag)
  const dent = new THREE.Mesh(new THREE.IcosahedronGeometry(0.32, 1), palette.cushion)
  dent.scale.set(1, 0.4, 1)
  dent.position.set(x, 0.55, z + 0.05)
  parent.add(dent)
  for (let stack = 0; stack < 3; stack += 1) addAlbumStack(parent, x + 0.65 - stack * 0.28, 0, z - 0.55 + (stack % 2) * 0.2, 4 + stack * 2, rng, seedBase + stack)
}

function addVitrine(parent, palette, rng, seedBase, { x, z, rotationY }) {
  const group = new THREE.Group()
  group.position.set(x, 0, z)
  group.rotation.y = rotationY
  parent.add(group)
  const glass = materials('#d8eef0', { transparent: true, opacity: 0.18, roughness: 0.05, metalness: 0.3 })
  addBox(group, palette.woodDark, [0, 0.1, 0], [0.9, 0.2, 0.45])
  addBox(group, palette.woodDark, [0, 1.92, 0], [0.94, 0.08, 0.49])
  for (const side of [-1, 1]) addBox(group, palette.woodDark, [side * 0.43, 1.0, 0], [0.04, 1.8, 0.45])
  addBox(group, palette.woodDark, [0, 1.0, -0.21], [0.86, 1.8, 0.02])
  const front = addBox(group, glass, [0, 1.0, 0.22], [0.84, 1.7, 0.01])
  front.castShadow = false
  for (let shelf = 0; shelf < 3; shelf += 1) {
    const y = 0.22 + shelf * 0.55
    const plate = addBox(group, glass, [0, y, 0], [0.84, 0.02, 0.42])
    plate.castShadow = false
    for (let index = 0; index < 3; index += 1) addFigurine(group, -0.28 + index * 0.28, y + 0.01, 0.02, comicColors[(seedBase + shelf * 3 + index) % comicColors.length], 1.1 + rng() * 0.4, rng() - 0.5)
  }
  const light = new THREE.PointLight('#fff0cc', 1.2, 1.6, 2)
  light.position.set(0, 1.75, 0.1)
  group.add(light)
}

function addMobile(parent, { x, z, height, seed }) {
  const pieces = []
  for (let index = 0; index < 4; index += 1) {
    const angle = index * Math.PI / 2 + seed
    const pivot = new THREE.Group()
    pivot.position.set(x + Math.cos(angle) * 0.55, height, z + Math.sin(angle) * 0.55)
    parent.add(pivot)
    const drop = 0.5 + (index % 2) * 0.35
    const thread = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, drop, 4), materials('#3a2a22'))
    thread.position.y = -drop / 2
    pivot.add(thread)
    const texture = index % 2 ? signTexture('burst', soundWords[(seed + index) % soundWords.length], comicColors[(seed + index) % comicColors.length]) : signTexture('bubble', bubbleLines[(seed + index) % bubbleLines.length])
    const card = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.39), new THREE.MeshBasicMaterial({ map: texture, color: '#ece2d0', transparent: true, alphaTest: 0.1, side: THREE.DoubleSide }))
    card.position.y = -drop - 0.17
    card.userData.noShadow = true
    pivot.add(card)
    pivot.userData.phase = index * 1.7
    pieces.push(pivot)
  }
  return pieces
}

function addLedges(parent, palette, seedBase, { position, rotationY }) {
  const group = new THREE.Group()
  group.position.set(...position)
  group.rotation.y = rotationY
  parent.add(group)
  for (let row = 0; row < 3; row += 1) {
    const y = row * 0.5
    addBox(group, palette.wood, [0, y, 0.06], [1.6, 0.04, 0.12])
    addBox(group, palette.wood, [0, y + 0.04, 0.115], [1.6, 0.05, 0.015])
    for (let index = 0; index < 4; index += 1) {
      const cover = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.35), new THREE.MeshStandardMaterial({ map: albumCoverTexture(seedBase + row * 4 + index), roughness: 0.55 }))
      cover.position.set(-0.57 + index * 0.38 + (row % 2) * 0.06, y + 0.2, 0.05)
      cover.rotation.x = -0.12
      group.add(cover)
    }
  }
}

function addFrieze(parent, seedBase, walls) {
  for (const { start, end, place, rotationY, skip } of walls) {
    const length = end - start
    const count = Math.round(length / 1.8)
    const step = length / count
    for (let index = 0; index < count; index += 1) {
      const center = start + step * (index + 0.5)
      if (skip && center > skip[0] && center < skip[1]) continue
      const strip = new THREE.Mesh(new THREE.PlaneGeometry(step - 0.06, 0.42), new THREE.MeshStandardMaterial({ map: comicStripTexture(seedBase + index), roughness: 0.85 }))
      const group = new THREE.Group()
      group.rotation.y = rotationY
      group.position.copy(place(center))
      strip.position.y = 2.98
      group.add(strip)
      parent.add(group)
    }
  }
}

function addCoffeeTable(parent, palette, rng, seedBase, { x, z, style }) {
  const table = new THREE.Group()
  table.position.set(x, 0, z)
  parent.add(table)
  let topY = 0.48
  if (style === 'round') {
    const top = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.05, 24), palette.wood)
    top.position.y = 0.45
    table.add(top)
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.1, 0.4, 10), palette.woodDark)
    stem.position.y = 0.22
    table.add(stem)
    for (let leg = 0; leg < 3; leg += 1) {
      const foot = addBox(table, palette.woodDark, [Math.cos(leg * 2.1) * 0.18, 0.03, Math.sin(leg * 2.1) * 0.18], [0.42, 0.05, 0.06], [0, -leg * 2.1, 0])
      foot.castShadow = true
    }
  } else if (style === 'trunk') {
    addBox(table, palette.wood, [0, 0.22, 0], [0.75, 0.44, 1.2])
    addBox(table, palette.woodDark, [0, 0.45, 0], [0.78, 0.04, 1.23])
    for (const strapZ of [-0.4, 0.4]) addBox(table, palette.metal, [0, 0.23, strapZ], [0.78, 0.46, 0.06])
    addBox(table, materials('#b8913f', { metalness: 0.5, roughness: 0.35 }), [0.39, 0.35, 0], [0.02, 0.1, 0.12])
    topY = 0.47
  } else {
    addBox(table, palette.wood, [0, 0.45, 0], [1.0, 0.06, 1.6])
    addBox(table, palette.woodDark, [0, 0.15, 0], [0.9, 0.03, 1.5])
    for (const lx of [-0.44, 0.44]) for (const lz of [-0.74, 0.74]) addBox(table, palette.woodDark, [lx, 0.22, lz], [0.06, 0.44, 0.06])
    addAlbumStack(table, 0.2, 0.165, 0.3, 5, rng, seedBase + 3)
  }
  addAlbumStack(table, -0.12, topY, -0.3, 2 + Math.floor(rng() * 3), rng, seedBase + 1)
  const openAlbum = new THREE.Group()
  openAlbum.position.set(0.05, topY + 0.01, 0.22)
  openAlbum.rotation.y = rng() - 0.5
  table.add(openAlbum)
  for (const side of [-1, 1]) {
    const page = new THREE.Mesh(new THREE.PlaneGeometry(0.23, 0.31), new THREE.MeshStandardMaterial({ map: comicPageTexture(seedBase + (side > 0 ? 5 : 4)), roughness: 0.9 }))
    page.rotation.set(-Math.PI / 2, side * 0.12, 0)
    page.position.set(side * 0.118, 0.012, 0)
    openAlbum.add(page)
  }
  const mug = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.04, 0.1, 12), materials(comicColors[seedBase % comicColors.length], { roughness: 0.4 }))
  mug.position.set(0.25, topY + 0.05, -0.15)
  table.add(mug)
}

function addFloorLamp(parent, palette, { x, z, style, reachX }) {
  const lights = []
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 0.04, 14), palette.metal)
  base.position.set(x, 0.02, z)
  parent.add(base)
  let lampPosition
  if (style === 'arc') {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(x, 0.04, z),
      new THREE.Vector3(x, 1.4, z),
      new THREE.Vector3(x + reachX * 0.35, 2.15, z),
      new THREE.Vector3(x + reachX, 2.0, z),
    ])
    parent.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 30, 0.02, 6), palette.metal))
    const shade = new THREE.Mesh(new THREE.SphereGeometry(0.22, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), materials('#2f2e33', { side: THREE.DoubleSide, metalness: 0.4 }))
    shade.position.set(x + reachX, 1.88, z)
    parent.add(shade)
    lampPosition = [x + reachX, 1.78, z]
  } else if (style === 'tripod') {
    for (let leg = 0; leg < 3; leg += 1) {
      const angle = leg * 2.1
      const legMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 1.55, 6), palette.woodDark)
      legMesh.position.set(x + Math.cos(angle) * 0.14, 0.75, z + Math.sin(angle) * 0.14)
      legMesh.rotation.set(Math.sin(angle) * 0.18, 0, -Math.cos(angle) * 0.18)
      parent.add(legMesh)
    }
    const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.34, 18, 1, true), materials('#f3dfb4', { side: THREE.DoubleSide, emissive: '#ffcf8a', emissiveIntensity: 0.5 }))
    shade.position.set(x, 1.62, z)
    shade.castShadow = false
    parent.add(shade)
    lampPosition = [x, 1.55, z]
  } else {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.6, 8), palette.metal)
    pole.position.set(x, 0.8, z)
    parent.add(pole)
    const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.3, 0.32, 14, 1, true), materials('#f3dfb4', { side: THREE.DoubleSide, emissive: '#ffcf8a', emissiveIntensity: 0.5 }))
    shade.position.set(x, 1.72, z)
    shade.castShadow = false
    parent.add(shade)
    lampPosition = [x, 1.6, z]
  }
  const light = new THREE.PointLight('#ffc47a', 5, 7, 2)
  light.position.set(...lampPosition)
  parent.add(light)
  lights.push(light)
  return lights
}

function addWindowSeat(parent, palette, rng, seedBase, { x, z, width }) {
  addBox(parent, palette.trim, [x, 0.22, z], [width, 0.44, 0.6])
  for (let door = 0; door < 3; door += 1) addBox(parent, palette.wainscot, [x - width / 3 + door * width / 3, 0.22, z + 0.305], [width / 3 - 0.1, 0.3, 0.01])
  addBox(parent, palette.accent, [x, 0.5, z], [width - 0.06, 0.12, 0.56])
  for (const side of [-1, 1]) {
    const pillow = addBox(parent, side > 0 ? palette.cushion : palette.fabricLight, [x + side * (width / 2 - 0.3), 0.7, z - 0.15], [0.36, 0.34, 0.12])
    pillow.rotation.set(-0.3, 0, side * 0.2)
  }
  addAlbumStack(parent, x + 0.2, 0.56, z + 0.05, 3, rng, seedBase + 6)
}

// Œuvres exposées dans la pièce : une planche de BD par image, cliquable.
const workTextureLoader = new THREE.TextureLoader()

const letteringFont = '"Comic Neue", "Chalkboard SE", sans-serif'

// Récitatif de BD (encadré de narration) : numéro, titre et auteur de l'œuvre.
function workLabelTexture(work, index) {
  return makeTexture(640, 220, (context, width, height) => {
    context.fillStyle = '#efe0b4'
    context.fillRect(0, 0, width, height)
    context.fillStyle = 'rgba(31, 27, 29, .09)'
    for (let y = 6; y < height; y += 10) for (let x = (y / 10) % 2 ? 6 : 1; x < width; x += 10) context.fillRect(x, y, 2.4, 2.4)
    context.strokeStyle = comicInk
    context.lineWidth = 10
    context.strokeRect(5, 5, width - 10, height - 10)
    context.fillStyle = comicInk
    context.textBaseline = 'top'
    context.font = `bold 26px ${letteringFont}`
    context.fillText(`ŒUVRE N° ${index + 1}`, 30, 26)
    const title = (work.title || work.caption || '').toUpperCase()
    let size = 54
    do {
      context.font = `bold ${size}px ${letteringFont}`
      size -= 2
    } while (context.measureText(title).width > width - 60 && size > 26)
    context.fillText(title, 30, 66)
    context.font = `italic bold 26px ${letteringFont}`
    context.fillStyle = '#5a5048'
    context.fillText(work.meta || work.credit || '', 30, height - 56, width - 60)
  })
}

// Fond de planche : papier crème, trame légère et grand cadre encré.
function workBoardTexture() {
  return makeTexture(512, 700, (context, width, height) => {
    context.fillStyle = '#f6f0e2'
    context.fillRect(0, 0, width, height)
    context.fillStyle = 'rgba(31, 27, 29, .07)'
    for (let y = 4; y < height; y += 9) for (let x = (y / 9) % 2 ? 4 : 0; x < width; x += 9) context.fillRect(x, y, 2, 2)
    context.strokeStyle = comicInk
    context.lineWidth = 12
    context.strokeRect(18, 18, width - 36, height - 36)
  })
}

// Une planche de BD par œuvre, sur un pied en métal noir, éclairée d'un spot.
function addWorkDisplay(scene, work, index, { x, z, rotationY }) {
  const group = new THREE.Group()
  group.position.set(x, 0, z)
  group.rotation.y = rotationY
  scene.add(group)
  const ink = materials('#1f1b1d', { roughness: 0.5, metalness: 0.3 })
  for (const side of [-1, 1]) addBox(group, ink, [side * 0.62, 0.55, -0.04], [0.045, 1.1, 0.045])
  addBox(group, ink, [0, 0.02, -0.04], [1.5, 0.04, 0.42])
  const boardWidth = 1.6
  const boardHeight = 2.05
  const boardY = 1.55
  addBox(group, ink, [0, boardY, -0.01], [boardWidth + 0.04, boardHeight + 0.04, 0.05])
  const board = new THREE.Mesh(new THREE.PlaneGeometry(boardWidth, boardHeight), new THREE.MeshStandardMaterial({ map: workBoardTexture(), roughness: 0.95 }))
  board.position.set(0, boardY, 0.017)
  group.add(board)
  // L'œuvre, comme une grande case encrée, au bon format une fois l'image chargée.
  const maxWidth = 1.3
  const maxHeight = 1.3
  const centerY = boardY + 0.08
  const caseBorder = addBox(group, ink, [0, centerY, 0.025], [1, 1, 0.012])
  const picture = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshStandardMaterial({ color: '#d8d4cc', roughness: 0.9 }))
  picture.position.set(0, centerY, 0.033)
  picture.userData.noShadow = true
  group.add(picture)
  const label = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.34), new THREE.MeshBasicMaterial({ map: workLabelTexture(work, index), color: '#ece6d8' }))
  label.userData.noShadow = true
  group.add(label)
  const layout = (w, h) => {
    picture.scale.set(w, h, 1)
    caseBorder.scale.set(w + 0.06, h + 0.06, 1)
    // Le récitatif chevauche le coin de la case, comme dans une planche.
    label.position.set(-w / 2 + 0.42, centerY - h / 2 - 0.08, 0.045)
  }
  layout(maxWidth, maxHeight * 0.75)
  workTextureLoader.load(work.src, (texture) => {
    texture.colorSpace = THREE.SRGBColorSpace
    const ratio = texture.image.width / texture.image.height
    const w = ratio > maxWidth / maxHeight ? maxWidth : maxHeight * ratio
    layout(w, w / ratio)
    picture.material.map = texture
    picture.material.color.set('#ffffff')
    picture.material.emissive = new THREE.Color('#ffffff')
    picture.material.emissiveMap = texture
    picture.material.emissiveIntensity = 0.35
    picture.material.needsUpdate = true
  })
  // Petite bulle « … » : il y a quelque chose à raconter.
  const bubble = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.31), new THREE.MeshBasicMaterial({ map: signTexture('bubble', '…'), transparent: true, alphaTest: 0.1, side: THREE.DoubleSide, depthWrite: false }))
  bubble.position.set(boardWidth / 2 - 0.05, boardY + boardHeight / 2 + 0.12, 0.06)
  bubble.userData.noShadow = true
  bubble.userData.baseY = bubble.position.y
  group.add(bubble)
  const spot = new THREE.SpotLight('#fff2dc', 12, 6, 0.45, 0.7, 1.4)
  spot.position.set(0, 3.2, 1.4)
  spot.target.position.set(0, boardY, 0)
  group.add(spot, spot.target)
  const hitArea = new THREE.Mesh(new THREE.BoxGeometry(1.7, 2.7, 0.6), new THREE.MeshBasicMaterial({ visible: false }))
  hitArea.position.set(0, 1.4, 0.1)
  hitArea.userData.workIndex = index
  group.add(hitArea)
  return { index, group, hitArea, bubble, position: new THREE.Vector3(x, 1.5, z) }
}

// ---------- Intérieur du local des Sources : une réserve d'archives, pas une maison ----------
function boxLabelTexture(text, color = '#efe6d0') {
  return makeTexture(256, 96, (context) => {
    context.fillStyle = color
    context.fillRect(0, 0, 256, 96)
    context.strokeStyle = '#3b2a1c'
    context.lineWidth = 6
    context.strokeRect(6, 6, 244, 84)
    context.fillStyle = '#2b2118'
    context.textAlign = 'center'
    context.font = 'bold 40px "Chalkboard SE", "Comic Sans MS", sans-serif'
    context.fillText(text, 128, 64, 230)
  })
}

function corkBoardTexture() {
  return makeTexture(1024, 640, (context) => {
    context.fillStyle = '#b98a56'
    context.fillRect(0, 0, 1024, 640)
    for (let index = 0; index < 5000; index += 1) {
      context.fillStyle = `rgba(${90 + Math.random() * 60}, ${60 + Math.random() * 40}, 30, .35)`
      context.fillRect(Math.random() * 1024, Math.random() * 640, 3, 3)
    }
    context.fillStyle = '#1f1b1d'
    context.textAlign = 'center'
    context.font = 'bold 64px "Chalkboard SE", "Comic Sans MS", sans-serif'
    context.fillText('LES SOURCES', 512, 82)
    const cards = ['OUVRAGES', 'ŒUVRES NUMÉRIQUES', 'OUTILS', 'DESSINATEURS', 'QUESTIONNAIRES', 'INTELLIGENCE ARTIFICIELLE']
    const colors = ['#f6efd9', '#f2d27a', '#cfe4dd', '#f4c7bd', '#f6efd9', '#d9d2ef']
    cards.forEach((card, index) => {
      const x = 60 + (index % 3) * 318
      const y = 140 + Math.floor(index / 3) * 230
      context.save()
      context.translate(x + 140, y + 90)
      context.rotate((index % 2 ? 1 : -1) * 0.035 * (1 + (index % 3)))
      context.fillStyle = 'rgba(0, 0, 0, .25)'
      context.fillRect(-134, -78, 280, 172)
      context.fillStyle = colors[index]
      context.fillRect(-140, -86, 280, 172)
      context.fillStyle = '#c4572e'
      context.beginPath(); context.arc(0, -70, 11, 0, Math.PI * 2); context.fill()
      context.fillStyle = '#2b2118'
      context.font = 'bold 30px "Chalkboard SE", "Comic Sans MS", sans-serif'
      context.fillText(card, 0, -14, 250)
      context.fillStyle = 'rgba(43, 33, 24, .45)'
      for (let line = 0; line < 3; line += 1) context.fillRect(-110, 18 + line * 22, 220 - line * 40, 5)
      context.restore()
    })
  })
}

function createLocalInterior(house) {
  const scene = new THREE.Scene()
  scene.background = new THREE.Color('#141518')
  const rng = seededRandom(house.number * 9173)
  const { stucco, ribbed } = getTextures()
  const width = 7.4
  const backZ = -6.6
  const frontZ = 4.8
  const depth = frontZ - backZ
  const centerZ = (frontZ + backZ) / 2
  const height = 3.2

  const concrete = new THREE.MeshStandardMaterial({ map: stucco, color: '#8f8c86', roughness: 0.95 })
  const blocks = new THREE.MeshStandardMaterial({
    map: makeTexture(256, 256, (context) => {
      context.fillStyle = '#9a9790'
      context.fillRect(0, 0, 256, 256)
      for (let row = 0; row < 8; row += 1) {
        for (let column = -1; column < 3; column += 1) {
          const light = 175 + Math.floor(Math.random() * 30)
          context.fillStyle = `rgb(${light}, ${light - 3}, ${light - 8})`
          context.fillRect(column * 128 + (row % 2 ? 64 : 0) + 3, row * 32 + 3, 122, 26)
        }
      }
    }, true),
    color: '#d8d4cc',
    roughness: 0.95,
  })
  const metal = materials('#6e767c', { roughness: 0.45, metalness: 0.55 })
  const metalDark = materials('#3d4246', { roughness: 0.5, metalness: 0.5 })
  const cardboard = materials('#b68a55', { roughness: 0.95 })
  const cardboardDark = materials('#9c7446', { roughness: 0.95 })
  const wood = materials('#8a6446', { roughness: 0.7 })

  // Coque : dalle béton (avec quelques taches), murs en parpaings, plafond, tuyaux.
  const floor = new THREE.Mesh(scaledPlane(width, depth, 2.4), concrete)
  floor.rotation.x = -Math.PI / 2
  floor.position.set(0, 0, centerZ)
  scene.add(floor)
  for (let stain = 0; stain < 6; stain += 1) {
    const mark = new THREE.Mesh(new THREE.CircleGeometry(0.3 + rng() * 0.5, 16), materials('#6f6c66', { transparent: true, opacity: 0.35, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }))
    mark.rotation.x = -Math.PI / 2
    mark.position.set((rng() - 0.5) * (width - 1.5), 0.003, backZ + 1 + rng() * (depth - 2))
    mark.userData.noShadow = true
    scene.add(mark)
  }
  addTexturedBox(scene, blocks, [0, height / 2, backZ - 0.1], [width + 0.4, height, 0.2], undefined, 2)
  addTexturedBox(scene, blocks, [0, height / 2, frontZ + 0.1], [width + 0.4, height, 0.2], undefined, 2)
  for (const side of [-1, 1]) addTexturedBox(scene, blocks, [side * (width / 2 + 0.1), height / 2, centerZ], [0.2, height, depth], undefined, 2)
  addBox(scene, materials('#5f5d59', { roughness: 0.95 }), [0, height + 0.05, centerZ], [width + 0.4, 0.1, depth + 0.4])
  for (const [x, radius, color] of [[-2.2, 0.08, '#8a8f93'], [-1.8, 0.05, '#b5553b'], [2.6, 0.1, '#7d8a74']]) {
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, depth, 10), materials(color, { roughness: 0.5, metalness: 0.4 }))
    pipe.rotation.x = Math.PI / 2
    pipe.position.set(x, height - 0.2, centerZ)
    scene.add(pipe)
  }
  addBox(scene, metalDark, [0, height - 0.35, centerZ], [0.5, 0.3, depth], undefined)

  // Le rideau métallique, vu de l'intérieur, sur le mur d'entrée.
  addTexturedBox(scene, new THREE.MeshStandardMaterial({ map: ribbed, color: '#9da4a9', roughness: 0.5, metalness: 0.5 }), [-1.6, 1.15, frontZ - 0.04], [2.6, 2.3, 0.06], undefined, 1)
  addBox(scene, metal, [-1.6, 2.4, frontZ - 0.1], [2.8, 0.25, 0.18])

  // Étagères métalliques le long des murs, pleines de boîtes d'archives et de classeurs.
  const labels = ['ARCHIVES', 'OUVRAGES', 'ŒUVRES', 'OUTILS', 'IA', 'DOSSIER', 'A → F', 'G → M', 'N → Z', 'NOTES', 'CROQUIS', '2026']
  const labelMaterials = labels.map((text) => new THREE.MeshStandardMaterial({ map: boxLabelTexture(text), roughness: 0.9 }))
  const binderColors = ['#c4572e', '#3f6670', '#f2c94c', '#4a7a55', '#7a6aa8', '#1f1b1d', '#d46a3a']
  const addShelf = (x, z, rotationY, length) => {
    const shelf = new THREE.Group()
    shelf.position.set(x, 0, z)
    shelf.rotation.y = rotationY
    scene.add(shelf)
    for (const end of [-1, 1]) {
      for (const front of [-1, 1]) addBox(shelf, metalDark, [end * (length / 2), 1.2, front * 0.25], [0.05, 2.4, 0.05])
    }
    for (const y of [0.15, 0.75, 1.35, 1.95, 2.38]) addBox(shelf, metal, [0, y, 0], [length, 0.04, 0.55])
    for (const y of [0.17, 0.77, 1.37, 1.97]) {
      let cursor = -length / 2 + 0.08
      while (cursor < length / 2 - 0.35) {
        if (rng() < 0.55) {
          const boxWidth = 0.38 + rng() * 0.08
          const boxHeight = 0.3 + rng() * 0.08
          const box = addBox(shelf, rng() < 0.5 ? cardboard : cardboardDark, [cursor + boxWidth / 2, y + boxHeight / 2, 0.02], [boxWidth, boxHeight, 0.42])
          const label = new THREE.Mesh(new THREE.PlaneGeometry(boxWidth * 0.75, boxHeight * 0.32), labelMaterials[Math.floor(rng() * labelMaterials.length)])
          label.position.set(0, 0.02, 0.215)
          box.add(label)
          cursor += boxWidth + 0.04
        } else {
          const count = 3 + Math.floor(rng() * 5)
          for (let binder = 0; binder < count && cursor < length / 2 - 0.1; binder += 1) {
            const tilt = binder === count - 1 && rng() < 0.4 ? 0.25 : 0
            addBox(shelf, materials(binderColors[Math.floor(rng() * binderColors.length)], { roughness: 0.8 }), [cursor + 0.04, y + 0.17, 0.05], [0.07, 0.33, 0.3], [0, 0, tilt])
            cursor += 0.08
          }
          cursor += 0.06
        }
      }
    }
  }
  for (const z of [-4.6, -1.8, 1.0]) {
    addShelf(-width / 2 + 0.35, z, Math.PI / 2, 2.4)
    addShelf(width / 2 - 0.35, z, -Math.PI / 2, 2.4)
  }
  addShelf(-1.6, backZ + 0.35, 0, 2.6)

  // Au fond : le tableau en liège des sources, et une armoire à dossiers.
  // Le tableau est nettement décollé de son cadre (et du mur) : plus aucun scintillement.
  addBox(scene, wood, [1.65, 1.65, backZ + 0.03], [2.72, 1.74, 0.05])
  const corkTexture = corkBoardTexture()
  corkTexture.anisotropy = 8
  const board = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.62), new THREE.MeshStandardMaterial({ map: corkTexture, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }))
  board.position.set(1.65, 1.65, backZ + 0.08)
  board.userData.noShadow = true
  scene.add(board)
  addBox(scene, metal, [3.0, 0.7, backZ + 0.45], [0.55, 1.4, 0.65])
  for (let drawer = 0; drawer < 4; drawer += 1) {
    addBox(scene, metalDark, [3.0, 0.22 + drawer * 0.33, backZ + 0.79], [0.48, 0.28, 0.03])
    addBox(scene, materials('#c9c4b8'), [3.0, 0.3 + drawer * 0.33, backZ + 0.82], [0.12, 0.03, 0.03])
  }

  // Une table pliante avec une lampe de bureau, des piles de BD ficelées et un carton ouvert.
  addBox(scene, wood, [0.6, 0.78, -3.2], [1.8, 0.05, 0.85])
  for (const [dx, dz] of [[-0.8, -0.35], [0.8, -0.35], [-0.8, 0.35], [0.8, 0.35]]) addBox(scene, metalDark, [0.6 + dx, 0.38, -3.2 + dz], [0.04, 0.76, 0.04])
  const lampArm = addBox(scene, metalDark, [1.25, 1.05, -3.35], [0.04, 0.5, 0.04], [0, 0, -0.4])
  lampArm.castShadow = false
  const shade = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.18, 12, 1, true), materials('#2f5f73', { side: THREE.DoubleSide }))
  shade.position.set(1.05, 1.3, -3.35)
  shade.rotation.z = 0.6
  scene.add(shade)
  const deskLight = new THREE.PointLight('#ffd59a', 2.2, 4, 2)
  deskLight.position.set(1.0, 1.15, -3.3)
  scene.add(deskLight)
  for (let stack = 0; stack < 3; stack += 1) {
    for (let album = 0; album < 4 + stack; album += 1) {
      addBox(scene, materials(comicColors[(album + stack * 3) % comicColors.length], { roughness: 0.8 }), [0.05 + stack * 0.42, 0.82 + album * 0.03, -3.1 + (album % 2) * 0.02], [0.3, 0.028, 0.4], [0, (album % 3) * 0.08, 0])
    }
  }
  addBox(scene, cardboard, [-0.5, 0.25, -2.5], [0.6, 0.5, 0.5], [0, 0.3, 0])
  addBox(scene, cardboardDark, [-0.62, 0.52, -2.66], [0.6, 0.02, 0.3], [0.9, 0.3, 0])
  addBox(scene, materials('#f6efd9'), [-0.5, 0.48, -2.5], [0.45, 0.06, 0.35], [0, 0.3, 0])

  // Panneau « réserve » au-dessus de l'entrée intérieure, façon plaque jaune.
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 0.71), new THREE.MeshStandardMaterial({ map: localPlateTexture(), roughness: 0.8 }))
  plate.position.set(1.2, 2.6, frontZ - 0.02)
  plate.rotation.y = Math.PI
  scene.add(plate)

  // Néons au plafond : lumière froide, l'un d'eux grésille.
  scene.add(new THREE.HemisphereLight('#dfe6ec', '#4a4640', 0.9))
  const tubes = []
  for (const z of [-4.2, -0.8, 2.6]) {
    const housing = addBox(scene, metalDark, [0, height - 0.08, z], [1.4, 0.06, 0.22])
    housing.castShadow = false
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.25, 10), new THREE.MeshStandardMaterial({ color: '#f4f8ff', emissive: '#eef4ff', emissiveIntensity: 2.2 }))
    tube.rotation.z = Math.PI / 2
    tube.position.set(0, height - 0.15, z)
    tube.userData.noShadow = true
    scene.add(tube)
    const light = new THREE.PointLight('#eaf1ff', 5, 7, 2)
    light.position.set(0, height - 0.3, z)
    scene.add(light)
    tubes.push({ tube, light })
  }
  const key = new THREE.DirectionalLight('#eef2f6', 0.8)
  key.position.set(1, 6, 3)
  key.target.position.set(0, 0, -2)
  key.castShadow = true
  key.shadow.mapSize.set(1024, 1024)
  Object.assign(key.shadow.camera, { left: -6, right: 6, top: 7, bottom: -7, near: 0.5, far: 14 })
  key.shadow.bias = -0.0005
  scene.add(key, key.target)
  scene.traverse((object) => {
    if (!object.isMesh || object.userData.noShadow) return
    object.receiveShadow = true
    object.castShadow = true
  })
  mergeStaticMeshes(scene, { keep: tubes.map((item) => item.tube), mutable: tubes.map((item) => item.tube.material) })

  const camera = new THREE.PerspectiveCamera(74, 1, 0.08, 160)
  camera.rotation.order = 'YXZ'
  camera.position.set(0, 1.66, 4.1)

  const flicker = tubes[1]
  const update = (time) => {
    // Le néon du milieu grésille de temps en temps.
    const off = Math.sin(time * 23) > 0.92 || (Math.sin(time * 0.7) > 0.96 && Math.sin(time * 41) > 0)
    flicker.tube.material.emissiveIntensity = off ? 0.2 : 2.2
    flicker.light.intensity = off ? 0.6 : 5
  }
  return { scene, camera, update, works: [] }
}

function createInterior(house, skyOverride) {
  if (house.facade?.kind === 'local') return createLocalInterior(house)
  const scene = new THREE.Scene()
  scene.background = new THREE.Color('#1d1712')
  const room = house.room
  const n = house.number
  const seedBase = n * 17
  const rng = seededRandom(n * 7919)
  const textures = getInteriorTextures()
  const width = 9
  const backZ = -8
  const frontZ = 4.8
  const depth = frontZ - backZ
  const centerZ = (frontZ + backZ) / 2
  const height = 3.4
  const wallThickness = 0.2
  const pickOther = (list, exclude) => {
    const options = list.filter((item) => item !== exclude)
    return options[Math.floor(rng() * options.length)]
  }

  // Tout ce qui varie d'une maison à l'autre.
  const sofaSide = Math.floor(n / 2) % 2 ? 1 : -1
  const otherSide = -sofaSide
  const variety = {
    sky: skyOverride || ['crepuscule', 'dore', 'nuit', 'pluie'][(n * 3) % 4],
    panes: ['grid6', 'cross', 'grid9', 'transom'][(n + Math.floor(n / 4)) % 4],
    curtains: ['drapes', 'cafe', 'blind', 'valance'][(n * 3 + Math.floor(n / 4) + 1) % 4],
    wallpaper: (n * 2) % 5,
    floor: room.decor === 'cuisine' ? 'tiles' : n % 3 === 0 ? 'herringbone' : 'planks',
    rug: ['pattern', 'round', 'kilim'][(n + 1) % 3],
    sofa: (n * 5) % 4 < 2 ? 'modern' : 'chesterfield',
    table: ['rect', 'round', 'trunk'][(n * 2) % 3],
    lamp: ['standard', 'arc', 'tripod'][(n + 2) % 3],
    gallery: ['trio', 'grid', 'poster'][Math.floor(n / 2) % 3],
    floorSlot: ['spinner', 'standee', 'beanbag', 'vitrine'][(n * 3 + 1 + Math.floor(n / 5)) % 4],
    ceiling: ['clothesline', 'mobile', 'frieze'][(n * 2 + 1) % 3],
    frontWall: ['neon', 'poster', 'burst'][n % 3],
    sideWall: ['bigpage', 'ledges', 'poster'][(n + 2) % 3],
    windowSeat: rng() < 0.45,
  }
  variety.secondSlot = pickOther(['plant', 'standee', 'beanbag', 'spinner'], variety.floorSlot)
  const hasFrieze = variety.ceiling === 'frieze' || rng() < 0.2
  const sillPool = ['cat', 'plant', 'albums', 'figurine', 'candle', 'cactus']
  const sillItems = () => {
    const pool = [...sillPool]
    return Array.from({ length: 2 + Math.floor(rng() * 2) }, () => pool.splice(Math.floor(rng() * pool.length), 1)[0])
  }
  const sky = skyVariants[variety.sky]

  const palette = {
    wall: new THREE.MeshStandardMaterial({ map: wallpaperTexture(variety.wallpaper), color: room.wall, roughness: 0.95 }),
    wainscot: new THREE.MeshStandardMaterial({ map: textures.beadboard, color: new THREE.Color(room.wall).multiplyScalar(0.86), roughness: 0.8 }),
    floor: new THREE.MeshStandardMaterial({
      map: floorTexture(variety.floor),
      color: variety.floor === 'tiles' ? '#ffffff' : new THREE.Color(room.floor).multiplyScalar(1.35),
      roughness: variety.floor === 'tiles' ? 0.35 : 0.62,
    }),
    trim: materials('#f1ece2', { roughness: 0.6 }),
    wood: materials('#8a6446', { roughness: 0.7 }),
    woodLight: materials('#b08a62', { roughness: 0.6 }),
    woodDark: materials('#5b4030', { roughness: 0.7 }),
    fabric: materials(room.furniture, { roughness: 0.95 }),
    fabricLight: materials(new THREE.Color(room.furniture).multiplyScalar(1.18), { roughness: 0.95 }),
    accent: materials(room.accent, { roughness: 0.9 }),
    cushion: materials(comicColors[n % comicColors.length], { roughness: 0.9 }),
    curtain: materials(new THREE.Color(room.accent).multiplyScalar(0.9), { roughness: 0.95 }),
    sheer: materials('#f6f1e6', { transparent: true, opacity: 0.55, roughness: 1 }),
    metal: materials('#2f2e33', { roughness: 0.4, metalness: 0.5 }),
    brick: materials('#86483a', { roughness: 0.95 }),
    stone: materials('#8c877e', { roughness: 0.9 }),
    soot: materials('#1a1513'),
  }
  const animated = { leaves: [], flames: [], swinging: [], neon: null }

  // Coque : sol, murs percés de deux fenêtres, lambris, moulures, poutres.
  const floor = new THREE.Mesh(scaledPlane(width, depth, variety.floor === 'tiles' ? 3.2 : 2.2), palette.floor)
  floor.rotation.x = -Math.PI / 2
  floor.position.set(0, 0, centerZ)
  scene.add(floor)
  const backWindowX = sofaSide * 2.3
  const sideWindowZ = 1.6
  const windowBottom = 1.05
  const windowHeight = 1.45
  const backWall = addWallWithOpening(scene, palette.wall, {
    position: [0, 0, backZ - wallThickness / 2], rotationY: 0, length: width + 0.4, height, thickness: wallThickness,
    opening: { x: backWindowX, bottom: windowBottom, width: 2.0, height: windowHeight },
  })
  const sideWall = addWallWithOpening(scene, palette.wall, {
    position: [-width / 2 - wallThickness / 2, 0, centerZ], rotationY: Math.PI / 2, length: depth, height, thickness: wallThickness,
    opening: { x: -(sideWindowZ - centerZ), bottom: windowBottom, width: 1.5, height: windowHeight },
  })
  addWallWithOpening(scene, palette.wall, { position: [width / 2 + wallThickness / 2, 0, centerZ], rotationY: -Math.PI / 2, length: depth, height, thickness: wallThickness })
  addWallWithOpening(scene, palette.wall, { position: [0, 0, frontZ + wallThickness / 2], rotationY: Math.PI, length: width + 0.4, height, thickness: wallThickness })
  const windowStyle = (seedOffset, groundOffset) => ({
    sky: variety.sky,
    panes: variety.panes,
    curtains: variety.curtains,
    sillItems: sillItems(),
    branch: rng() < 0.7 ? (rng() < 0.5 ? 1 : -1) : 0,
    streetShift: (rng() - 0.5) * 12,
    seed: seedBase + seedOffset,
    groundOffset,
  })
  addWindowUnit(backWall, palette, rng, windowStyle(1, 0), animated, { x: backWindowX, bottom: windowBottom, width: 2.0, height: windowHeight, thickness: wallThickness })
  addWindowUnit(sideWall, palette, rng, windowStyle(2, 0.005), animated, { x: -(sideWindowZ - centerZ), bottom: windowBottom, width: 1.5, height: windowHeight, thickness: wallThickness })
  const outsideSky = new THREE.Mesh(new THREE.SphereGeometry(70, 32, 16), new THREE.MeshBasicMaterial({ map: skyTexture(variety.sky), side: THREE.BackSide, fog: false }))
  outsideSky.position.set(0, 0, centerZ)
  outsideSky.userData.noShadow = true
  scene.add(outsideSky)

  const shell = []
  const wainscotHeight = 0.95
  shell.push(addTexturedBox(scene, palette.wainscot, [0, wainscotHeight / 2, backZ + 0.02], [width, wainscotHeight, 0.04], undefined, 1))
  shell.push(addTexturedBox(scene, palette.wainscot, [0, wainscotHeight / 2, frontZ - 0.02], [width, wainscotHeight, 0.04], undefined, 1))
  for (const side of [-1, 1]) shell.push(addTexturedBox(scene, palette.wainscot, [side * (width / 2 - 0.02), wainscotHeight / 2, centerZ], [0.04, wainscotHeight, depth], undefined, 1))
  for (const [y, size] of [[wainscotHeight, 0.06], [0.07, 0.14], [height - 0.07, 0.14]]) {
    shell.push(addBox(scene, palette.trim, [0, y, backZ + 0.05], [width, size, 0.07]))
    shell.push(addBox(scene, palette.trim, [0, y, frontZ - 0.05], [width, size, 0.07]))
    for (const side of [-1, 1]) shell.push(addBox(scene, palette.trim, [side * (width / 2 - 0.05), y, centerZ], [0.07, size, depth]))
  }
  shell.push(addBox(scene, materials(new THREE.Color(room.wall).multiplyScalar(1.05)), [0, height + 0.05, centerZ], [width + 0.4, 0.1, depth + 0.4]))
  for (let beamZ = backZ + 1.2; beamZ < frontZ; beamZ += 1.8) shell.push(addBox(scene, palette.woodDark, [0, height - 0.1, beamZ], [width, 0.2, 0.22]))
  shell.forEach((mesh) => { mesh.castShadow = false })
  if (hasFrieze) {
    addFrieze(scene, seedBase, [
      { start: -width / 2, end: width / 2, place: (c) => new THREE.Vector3(c, 0, backZ + 0.015), rotationY: 0 },
      { start: -width / 2, end: width / 2, place: (c) => new THREE.Vector3(-c, 0, frontZ - 0.015), rotationY: Math.PI },
      { start: backZ, end: frontZ, place: (c) => new THREE.Vector3(-width / 2 + 0.015, 0, c), rotationY: Math.PI / 2 },
      { start: backZ, end: frontZ, place: (c) => new THREE.Vector3(width / 2 - 0.015, 0, c), rotationY: -Math.PI / 2 },
    ])
  }

  // Porte d'entrée et vestiaire.
  const door = new THREE.Group()
  door.position.set(2.6, 0, frontZ - 0.01)
  door.rotation.y = Math.PI
  scene.add(door)
  addBox(door, materials('#9a5a2c', { roughness: 0.6 }), [0, 1.1, 0], [0.95, 2.2, 0.06])
  for (const y of [0.55, 1.55]) addBox(door, materials('#7d4a24'), [0, y, 0.035], [0.65, 0.7, 0.02])
  for (const side of [-1, 1]) addBox(door, palette.trim, [side * 0.55, 1.1, 0.03], [0.12, 2.3, 0.06])
  addBox(door, palette.trim, [0, 2.3, 0.03], [1.25, 0.14, 0.07])
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.04, 10, 8), materials('#b8913f', { metalness: 0.5, roughness: 0.35 }))
  knob.position.set(-0.36, 1.0, 0.07)
  door.add(knob)
  addBox(scene, palette.accent, [2.6, 0.01, frontZ - 0.55], [1.2, 0.02, 0.7])
  for (let hook = 0; hook < 4; hook += 1) addBox(scene, palette.woodDark, [0.6 + hook * 0.3, 1.75, frontZ - 0.07], [0.04, 0.04, 0.1])
  addBox(scene, palette.woodDark, [1.05, 1.75, frontZ - 0.02], [1.2, 0.1, 0.03])
  addBox(scene, palette.accent, [0.9, 1.4, frontZ - 0.12], [0.18, 0.7, 0.05])
  addBox(scene, palette.fabric, [1.5, 1.35, frontZ - 0.14], [0.36, 0.8, 0.08])
  addSign(scene, signTexture('bubble', 'À bientôt !'), { position: [2.6, 2.75, frontZ - 0.04], width: 1.0, height: 0.62, rotationY: Math.PI })

  // Coin salon : tapis, canapé, table basse, lampe, galerie au mur.
  const loungeX = sofaSide * 1.3
  const rugColors = [room.accent, '#f1ece2', room.furniture, comicColors[n % comicColors.length]]
  if (variety.rug === 'round') {
    const rug = new THREE.Mesh(new THREE.CircleGeometry(1.75, 40), new THREE.MeshStandardMaterial({ map: rugTexture('round', rugColors), roughness: 1 }))
    rug.rotation.x = -Math.PI / 2
    rug.position.set(loungeX, 0.012, -2.6)
    scene.add(rug)
  } else {
    const rug = new THREE.Mesh(new THREE.PlaneGeometry(3.3, 4.3), new THREE.MeshStandardMaterial({
      map: variety.rug === 'kilim' ? rugTexture('kilim', rugColors) : textures.rug,
      color: variety.rug === 'kilim' ? '#ffffff' : room.accent,
      roughness: 1,
    }))
    rug.rotation.x = -Math.PI / 2
    rug.position.set(loungeX, 0.012, -2.6)
    scene.add(rug)
  }
  addSofa(scene, palette, { position: [sofaSide * 3.85, 0, -2.6], rotationY: sofaSide === -1 ? Math.PI / 2 : -Math.PI / 2, length: 2.6, style: variety.sofa })
  addCoffeeTable(scene, palette, rng, seedBase, { x: sofaSide * 1.35, z: -2.6, style: variety.table })
  addFloorLamp(scene, palette, { x: sofaSide * 3.9, z: -0.8, style: variety.lamp, reachX: -sofaSide * 1.4 })
  const galleryX = sofaSide * (width / 2 - 0.04)
  const galleryRotation = -sofaSide * Math.PI / 2
  const frameMaterial = n % 2 ? palette.woodDark : palette.metal
  if (variety.gallery === 'trio') {
    addPicture(scene, comicPageTexture(seedBase + 11), { position: [galleryX, 2.15, -2.6], width: 0.7, height: 0.93, rotationY: galleryRotation, frame: frameMaterial })
    addPicture(scene, comicPageTexture(seedBase + 12), { position: [galleryX, 2.3, -3.75], width: 0.45, height: 0.6, rotationY: galleryRotation, frame: palette.woodDark })
    addPicture(scene, comicPageTexture(seedBase + 13), { position: [galleryX, 1.95, -1.5], width: 0.45, height: 0.6, rotationY: galleryRotation, frame: palette.woodDark })
  } else if (variety.gallery === 'grid') {
    for (const [dz, y, seed] of [[-0.5, 2.45, 11], [0.5, 2.45, 12], [-0.5, 1.75, 13], [0.5, 1.75, 14]]) {
      addPicture(scene, comicPageTexture(seedBase + seed), { position: [galleryX, y, -2.6 + dz], width: 0.4, height: 0.53, rotationY: galleryRotation, frame: frameMaterial, mat: false })
    }
    addSign(scene, signTexture('bubble', bubbleLines[(n + 4) % bubbleLines.length]), { position: [sofaSide * (width / 2 - 0.03), 2.3, -1.3], width: 0.8, height: 0.5, rotationY: galleryRotation })
  } else {
    addPicture(scene, albumCoverTexture(seedBase + 15), { position: [galleryX, 2.1, -2.6], width: 0.85, height: 1.13, rotationY: galleryRotation, frame: frameMaterial, mat: false })
    addPicture(scene, comicPageTexture(seedBase + 12), { position: [galleryX, 2.0, -3.75], width: 0.4, height: 0.53, rotationY: galleryRotation, frame: palette.woodDark })
    addPicture(scene, comicPageTexture(seedBase + 13), { position: [galleryX, 2.0, -1.45], width: 0.4, height: 0.53, rotationY: galleryRotation, frame: palette.woodDark })
  }

  // En face : fauteuil, guéridon, bédéthèque et décor mural.
  addArmchair(scene, palette, { position: [otherSide * 2.7, 0, -2.2], rotationY: otherSide === 1 ? -Math.PI / 2 - 0.35 : Math.PI / 2 + 0.35 })
  const sideTable = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.04, 16), palette.wood)
  sideTable.position.set(otherSide * 3.4, 0.6, -1.2)
  scene.add(sideTable)
  const sideLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.05, 0.6, 8), palette.woodDark)
  sideLeg.position.set(otherSide * 3.4, 0.3, -1.2)
  scene.add(sideLeg)
  addAlbumStack(scene, otherSide * 3.4, 0.62, -1.2, 2, rng, seedBase + 7)
  addBookcase(scene, palette, rng, { position: [otherSide * (width / 2 - 0.22), 0, -4.4], rotationY: -otherSide * Math.PI / 2, width: 1.7 + rng() * 0.6, shelves: 4 + Math.floor(rng() * 2), seedBase: seedBase + 20 })
  const otherWallX = otherSide * (width / 2 - 0.04)
  const otherRotation = -otherSide * Math.PI / 2
  if (variety.sideWall === 'bigpage') {
    addPicture(scene, comicPageTexture(seedBase + 9), { position: [otherWallX, 2.05, -1.5], width: 0.9, height: 1.2, rotationY: otherRotation, frame: palette.woodDark })
  } else if (variety.sideWall === 'ledges') {
    addLedges(scene, palette, seedBase + 100, { position: [otherSide * (width / 2 - 0.01), 1.25, -1.5], rotationY: otherRotation })
  } else {
    addPicture(scene, albumCoverTexture(seedBase + 16), { position: [otherWallX, 2.0, -1.5], width: 0.9, height: 1.2, rotationY: otherRotation, frame: palette.metal, mat: false })
  }

  // Bulle au fond, décor du mur d'entrée.
  addSign(scene, signTexture('bubble', bubbleLines[n % bubbleLines.length]), { position: [0, hasFrieze ? 2.15 : 2.5, backZ + 0.03], width: 1.4, height: 0.88 })
  if (variety.frontWall === 'neon') {
    const neonColor = ['#ff5fa2', '#5ff3ff', '#ffd25f', '#9dff6a'][n % 4]
    const neon = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.8), new THREE.MeshBasicMaterial({ map: neonTexture(['BD', 'WOW!', 'BULLES', 'HOP!', 'ZAP!'][n % 5], neonColor), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }))
    neon.position.set(-1.6, 2.2, frontZ - 0.03)
    neon.rotation.y = Math.PI
    neon.userData.noShadow = true
    scene.add(neon)
    const neonLight = new THREE.PointLight(neonColor, 1.5, 3.5, 2)
    neonLight.position.set(-1.6, 2.2, frontZ - 0.6)
    scene.add(neonLight)
    animated.neon = { mesh: neon, light: neonLight }
  } else if (variety.frontWall === 'poster') {
    addPicture(scene, albumCoverTexture(seedBase + 17), { position: [-1.6, 1.95, frontZ - 0.03], width: 1.0, height: 1.33, rotationY: Math.PI, frame: palette.woodDark, mat: false })
  } else {
    addSign(scene, signTexture('burst', soundWords[n % soundWords.length], comicColors[n % comicColors.length]), { position: [-1.6, 2.3, frontZ - 0.04], width: 1.5, height: 0.94, rotationY: Math.PI })
  }

  // Deux coins libres près de l'entrée, garnis différemment.
  const placeSlot = (kind, x, z, side, seedOffset) => {
    if (kind === 'spinner') addSpinnerRack(scene, palette, { position: [x, 0, z], seedBase: seedBase + seedOffset })
    else if (kind === 'standee') addStandee(scene, palette, n + seedOffset, { x, z, rotationY: -side * Math.PI / 4 })
    else if (kind === 'beanbag') addBeanbagCorner(scene, palette, rng, seedBase + seedOffset, { x, z })
    else if (kind === 'vitrine') addVitrine(scene, palette, rng, seedBase + seedOffset, { x: side * (width / 2 - 0.3), z, rotationY: -side * Math.PI / 2 })
    else addPlant(scene, x, z, 1.7, '#c66a42', '#4f6a3f')
  }
  placeSlot(variety.floorSlot, sofaSide * 3.55, 0.4, sofaSide, 30)
  placeSlot(variety.secondSlot, otherSide * 3.45, 1.9, otherSide, 40)

  // Plafond : fil à planches ou mobile de bulles.
  if (variety.ceiling === 'clothesline') {
    animated.swinging.push(...addClothesline(scene, palette, { from: -4.4, to: 4.4, y: 2.95, z: -0.4, seeds: [1, 2, 3, 4, 5, 6].map((index) => seedBase + 50 + index) }))
  } else if (variety.ceiling === 'mobile') {
    const hub = addBox(scene, palette.woodDark, [0, height - 0.45, -0.6], [1.2, 0.03, 0.03])
    hub.castShadow = false
    animated.swinging.push(...addMobile(scene, { x: 0, z: -0.6, height: height - 0.45, seed: n }))
  }

  // Sous la fenêtre du fond : banquette ou plante.
  if (variety.windowSeat) addWindowSeat(scene, palette, rng, seedBase, { x: backWindowX, z: backZ + 0.32, width: 2.3 })
  else addPlant(scene, sofaSide * 3.8, backZ + 0.6, 1.4, '#c66a42', '#5f7a45')

  // Coin propre à chaque maison (fond, côté opposé à la fenêtre).
  let fire = null
  const decor = room.decor
  const cornerX = otherSide * 2.7
  const cx = (offset) => cornerX + offset * otherSide
  const cornerZ = backZ + 0.75
  if (['salon', 'souvenirs', 'voyage'].includes(decor) || !decor) {
    fire = addFireplace(scene, palette, rng, seedBase, { x: cornerX, z: backZ + 0.28 })
    if (decor === 'voyage') {
      const globe = new THREE.Mesh(new THREE.IcosahedronGeometry(0.28, 2), materials('#5d8a96', { roughness: 0.5 }))
      globe.position.set(cx(-1.8), 1.12, cornerZ + 0.3)
      scene.add(globe)
      const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.16, 0.85, 8), palette.woodDark)
      stand.position.set(cx(-1.8), 0.42, cornerZ + 0.3)
      scene.add(stand)
      for (const [y, size, color] of [[0.18, [0.8, 0.36, 0.5], '#8a4a2a'], [0.5, [0.65, 0.28, 0.42], '#5d6b73']]) addBox(scene, materials(color), [cx(1.3), y, -6.1], size)
    }
  } else if (['dessin', 'atelier', 'ecriture', 'photo'].includes(decor)) {
    addDrawingDesk(scene, palette, seedBase, { x: cornerX, z: cornerZ + 0.3, extra: decor })
    addPicture(scene, comicPageTexture(seedBase + 70), { position: [cx(-0.5), 2.2, backZ + 0.03], width: 0.42, height: 0.56, frame: palette.woodDark })
    addPicture(scene, comicPageTexture(seedBase + 71), { position: [cx(0.5), 2.2, backZ + 0.03], width: 0.42, height: 0.56, frame: palette.woodDark })
  } else if (['bibliotheque', 'lecture', 'curiosites', 'galerie'].includes(decor)) {
    if (decor === 'galerie') {
      for (const [offset, seed] of [[-0.9, 80], [0, 81], [0.9, 82]]) {
        addPicture(scene, comicPageTexture(seedBase + seed), { position: [cx(offset), 1.85, backZ + 0.03], width: 0.62, height: 0.82, frame: palette.metal })
        const spot = new THREE.SpotLight('#ffe2b0', 6, 4, 0.5, 0.6)
        spot.position.set(cx(offset), height - 0.25, backZ + 0.9)
        spot.target.position.set(cx(offset), 1.8, backZ)
        scene.add(spot, spot.target)
      }
      addBox(scene, palette.wood, [cornerX, 0.42, backZ + 1.6], [1.8, 0.08, 0.45])
      for (const x of [-0.75, 0.75]) addBox(scene, palette.woodDark, [cornerX + x, 0.2, backZ + 1.6], [0.08, 0.4, 0.4])
    } else {
      addBookcase(scene, palette, rng, { position: [cornerX, 0, backZ + 0.22], width: 2.4, height: 2.75, shelves: 6, seedBase: seedBase + 90 })
      if (decor === 'curiosites') {
        const dome = new THREE.Mesh(new THREE.SphereGeometry(0.26, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), materials('#d8eef0', { transparent: true, opacity: 0.35, roughness: 0.05 }))
        dome.position.set(cx(-1.6), 0.95, backZ + 1.3)
        scene.add(dome)
        addBox(scene, palette.woodDark, [cx(-1.6), 0.47, backZ + 1.3], [0.6, 0.94, 0.6])
        addFigurine(scene, cx(-1.6), 0.95, backZ + 1.3, '#c9566a', 1.4)
      } else {
        addArmchair(scene, palette, { position: [cx(-1.5), 0, backZ + 1.6], rotationY: otherSide * 0.5 })
      }
    }
  } else if (decor === 'musique') {
    addBox(scene, palette.woodDark, [cornerX, 0.65, backZ + 0.4], [1.6, 1.3, 0.6])
    addBox(scene, palette.woodDark, [cornerX, 0.75, backZ + 0.78], [1.6, 0.06, 0.32])
    addBox(scene, palette.trim, [cornerX, 0.79, backZ + 0.82], [1.5, 0.03, 0.22])
    for (let key = 0; key < 18; key += 1) {
      if ([1, 3, 6, 8, 10].includes(key % 7)) addBox(scene, materials('#1a1513'), [cornerX - 0.72 + key * 0.085, 0.82, backZ + 0.77], [0.045, 0.04, 0.12])
    }
    const music = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.56), new THREE.MeshStandardMaterial({ map: comicPageTexture(seedBase + 61) }))
    music.position.set(cornerX, 1.2, backZ + 0.72)
    music.rotation.x = -0.25
    scene.add(music)
    addBox(scene, palette.fabric, [cornerX, 0.45, backZ + 1.35], [0.9, 0.08, 0.36])
    const guitar = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 8), materials('#c77a35', { roughness: 0.4 }))
    guitar.scale.set(1, 1.25, 0.3)
    guitar.position.set(cx(1.3), 0.35, backZ + 0.5)
    scene.add(guitar)
    addBox(scene, palette.woodDark, [cx(1.3), 0.95, backZ + 0.5], [0.06, 0.8, 0.04])
  } else if (decor === 'cuisine') {
    addBox(scene, palette.fabric, [cornerX, 0.45, backZ + 0.35], [2.6, 0.9, 0.62])
    addBox(scene, palette.stone, [cornerX, 0.93, backZ + 0.35], [2.7, 0.06, 0.68])
    for (let cabinet = 0; cabinet < 4; cabinet += 1) addBox(scene, palette.fabricLight, [cornerX - 0.97 + cabinet * 0.65, 0.45, backZ + 0.67], [0.58, 0.75, 0.02])
    addBox(scene, palette.metal, [cx(0.6), 0.97, backZ + 0.35], [0.6, 0.02, 0.45])
    const kettle = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), materials('#c9566a', { roughness: 0.3 }))
    kettle.position.set(cx(0.6), 1.08, backZ + 0.35)
    scene.add(kettle)
    addBox(scene, palette.wood, [cornerX, 1.75, backZ + 0.18], [2.4, 0.05, 0.3])
    for (let jar = 0; jar < 6; jar += 1) {
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.18, 10), materials(comicColors[jar], { roughness: 0.35 }))
      pot.position.set(cornerX - 1.0 + jar * 0.4, 1.87, backZ + 0.18)
      scene.add(pot)
    }
  } else if (decor === 'plantes' || decor === 'veranda') {
    for (const [offset, z, scale, leaf] of [[-1.1, backZ + 0.6, 1.6, '#5f7a45'], [-0.1, backZ + 0.5, 1.2, '#7a8a45'], [0.9, backZ + 0.7, 1.8, '#4f6a3f'], [1.1, backZ + 1.8, 1.1, '#b97a28']]) {
      addPlant(scene, cx(offset), z, scale, '#c66a42', leaf)
    }
    const hanger = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), materials('#6b7a45'))
    hanger.position.set(otherSide * 1.5, 2.6, -3.2)
    scene.add(hanger)
  } else if (decor === 'tissus') {
    addBox(scene, palette.wood, [cornerX, 0.75, backZ + 0.6], [1.5, 0.06, 0.7])
    for (const x of [-0.65, 0.65]) addBox(scene, palette.woodDark, [cornerX + x, 0.37, backZ + 0.6], [0.06, 0.74, 0.6])
    addBox(scene, materials('#f1ece2', { roughness: 0.4 }), [cx(-0.2), 0.92, backZ + 0.6], [0.5, 0.28, 0.2])
    for (let roll = 0; roll < 5; roll += 1) {
      const fabric = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 1.1, 10), materials(comicColors[roll + 2], { roughness: 0.95 }))
      fabric.position.set(cx(1.1 + (roll % 2) * 0.12), 0.55, backZ + 0.4 + roll * 0.16)
      fabric.rotation.z = 0.08 * (roll - 2)
      scene.add(fabric)
    }
  }

  // Lumières selon l'heure qu'on voit par la fenêtre.
  scene.add(new THREE.HemisphereLight('#ffe9cf', '#4a3a2e', sky.hemi))
  for (const position of [[backWindowX, 2.0, backZ + 1.2], [-width / 2 + 1.2, 2.0, sideWindowZ]]) {
    const windowLight = new THREE.PointLight(sky.light, sky.lightIntensity, 9, 2)
    windowLight.position.set(...position)
    scene.add(windowLight)
  }
  const ceiling = new THREE.DirectionalLight('#ffe2bd', variety.sky === 'nuit' ? 0.9 : 1.3)
  ceiling.position.set(1.5, 6, 2)
  ceiling.target.position.set(-0.5, 0, -3)
  ceiling.castShadow = true
  ceiling.shadow.mapSize.set(1024, 1024)
  Object.assign(ceiling.shadow.camera, { left: -7, right: 7, top: 8, bottom: -8, near: 0.5, far: 14 })
  ceiling.shadow.bias = -0.0005
  ceiling.shadow.normalBias = 0.02
  scene.add(ceiling, ceiling.target)
  const entranceLight = new THREE.PointLight('#ffdcb0', 4, 9, 2)
  entranceLight.position.set(0.5, 2.6, frontZ - 2.2)
  scene.add(entranceLight)
  const pendantX = loungeX
  const pendant = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.24, 14, 1, true), materials(n % 2 ? '#2f2e33' : room.accent, { side: THREE.DoubleSide }))
  pendant.position.set(pendantX, height - 0.55, -2.6)
  scene.add(pendant)
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), materials('#fff2cc', { emissive: '#ffd27a', emissiveIntensity: 2 }))
  bulb.position.set(pendantX, height - 0.66, -2.6)
  scene.add(bulb)
  const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.45, 4), palette.metal)
  cord.position.set(pendantX, height - 0.22, -2.6)
  scene.add(cord)
  const pendantLight = new THREE.PointLight('#ffd59a', variety.sky === 'nuit' ? 6 : 4, 8, 2)
  pendantLight.position.set(pendantX, height - 0.8, -2.6)
  scene.add(pendantLight)

  scene.traverse((object) => {
    if (!object.isMesh || object.userData.noShadow) return
    object.receiveShadow = true
  })

  // Les œuvres de la maison, sur des planches face à l'entrée.
  const workBlocks = (house.content?.blocks || []).filter((block) => block.type === 'image')
  // Disposées en arc de cercle face à l'entrée, quel que soit leur nombre.
  const arcStep = workBlocks.length > 1 ? Math.min(0.7, 1.95 / (workBlocks.length - 1)) : 0
  const arcRadius = workBlocks.length > 3 ? 3.6 : 3.1
  const works = workBlocks.map((work, index) => {
    const angle = (index - (workBlocks.length - 1) / 2) * arcStep
    return addWorkDisplay(scene, work, index, {
      x: Math.sin(angle) * arcRadius,
      z: 3.4 - Math.cos(angle) * arcRadius,
      rotationY: -angle,
    })
  })

  // Même optimisation que dans la rue : on fusionne le décor immobile, on garde à part ce qui s'anime.
  mergeStaticMeshes(scene, {
    keep: [
      ...animated.swinging, ...animated.leaves, ...animated.flames, animated.neon?.mesh,
      ...(fire?.flames || []), ...works.map((work) => work.group),
    ],
    mutable: animated.neon ? [animated.neon.mesh.material] : [],
  })

  const camera = new THREE.PerspectiveCamera(74, 1, 0.08, 160)
  camera.rotation.order = 'YXZ'
  camera.position.set(0, 1.66, 4.1)

  let lastTime = 0
  const update = (time) => {
    const delta = Math.min(time - lastTime, 0.05)
    lastTime = time
    for (const pivot of animated.swinging) pivot.rotation.x = Math.sin(time * 1.1 + pivot.userData.phase) * 0.06
    for (const leaf of animated.leaves) {
      const data = leaf.userData
      leaf.position.y -= data.speed * delta
      leaf.position.x += Math.sin(time * 1.4 + data.sway) * 0.5 * delta
      leaf.rotation.set(time * 1.8 + data.sway, time * 1.2 + data.sway, 0)
      if (leaf.position.y < 0) data.reset()
    }
    for (const flame of animated.flames) flame.scale.y = 0.85 + Math.sin(time * 11 + flame.id) * 0.15
    if (variety.sky === 'pluie') rainTexture().offset.y = (time * 0.35) % 1
    if (animated.neon) {
      const flicker = Math.sin(time * 37) > 0.97 ? 0.4 : 1
      animated.neon.mesh.material.opacity = flicker
      animated.neon.light.intensity = 1.5 * flicker
    }
    works.forEach((work, index) => {
      work.bubble.position.y = work.bubble.userData.baseY + Math.sin(time * 2 + index) * 0.04
    })
    if (fire) {
      fire.flames.forEach((flame, index) => {
        flame.scale.y = 0.85 + Math.sin(time * (7 + index * 2.3) + index) * 0.15
      })
      fire.glow.intensity = 3.6 + Math.sin(time * 9) * 0.5 + Math.sin(time * 13.7) * 0.3
    }
  }
  return { scene, camera, update, works }
}

// ---------- Son : vent, pluie, oiseaux, grillons et pas ----------

function createNoiseBuffer(context, seconds) {
  const buffer = context.createBuffer(1, context.sampleRate * seconds, context.sampleRate)
  const channel = buffer.getChannelData(0)
  for (let index = 0; index < channel.length; index += 1) channel[index] = Math.random() * 2 - 1
  return buffer
}

function connectPanned(audio, node, pan, destination) {
  if (audio.context.createStereoPanner) {
    const panner = audio.context.createStereoPanner()
    panner.pan.value = pan
    node.connect(panner).connect(destination)
  } else {
    node.connect(destination)
  }
}

function playTone(audio, { frequency, endFrequency = frequency, start, duration, gain, type = 'sine', pan = 0, destination = audio.ambience }) {
  const context = audio.context
  const oscillator = context.createOscillator()
  const envelope = context.createGain()
  oscillator.type = type
  oscillator.frequency.setValueAtTime(frequency, start)
  oscillator.frequency.exponentialRampToValueAtTime(endFrequency, start + duration)
  envelope.gain.setValueAtTime(0.0001, start)
  envelope.gain.linearRampToValueAtTime(gain, start + Math.min(0.012, duration / 4))
  envelope.gain.exponentialRampToValueAtTime(0.0001, start + duration)
  oscillator.connect(envelope)
  connectPanned(audio, envelope, pan, destination)
  oscillator.start(start)
  oscillator.stop(start + duration + 0.02)
}

function playNoiseBurst(audio, { start, frequency, q, gain, duration, pan = 0, destination = audio.ambience, attack = 0.004 }) {
  const context = audio.context
  const source = context.createBufferSource()
  source.buffer = audio.noise
  const filter = context.createBiquadFilter()
  filter.type = 'bandpass'
  filter.frequency.value = frequency
  filter.Q.value = q
  const envelope = context.createGain()
  envelope.gain.setValueAtTime(0.0001, start)
  envelope.gain.linearRampToValueAtTime(gain, start + attack)
  envelope.gain.exponentialRampToValueAtTime(0.0001, start + duration)
  source.connect(filter).connect(envelope)
  connectPanned(audio, envelope, pan, destination)
  source.start(start, Math.random() * 2, duration + 0.05)
}

function playBird(audio) {
  const start = audio.context.currentTime + 0.02
  const pan = Math.random() * 1.6 - 0.8
  const base = 2200 + Math.random() * 1800
  const volume = 0.03 + Math.random() * 0.02
  const species = Math.floor(Math.random() * 3)
  if (species === 0) {
    const count = 3 + Math.floor(Math.random() * 4)
    for (let note = 0; note < count; note += 1) {
      playTone(audio, { frequency: base * (1 + note * 0.03), endFrequency: base * 1.35, start: start + note * 0.09, duration: 0.06, gain: volume, pan })
    }
  } else if (species === 1) {
    for (let note = 0; note < 10; note += 1) {
      playTone(audio, { frequency: note % 2 ? base : base * 1.12, endFrequency: note % 2 ? base * 0.97 : base * 1.1, start: start + note * 0.045, duration: 0.03, gain: volume * 0.8, pan })
    }
  } else {
    playTone(audio, { frequency: base * 1.2, endFrequency: base * 1.08, start, duration: 0.18, gain: volume, pan })
    playTone(audio, { frequency: base * 0.9, endFrequency: base * 0.78, start: start + 0.25, duration: 0.22, gain: volume, pan })
  }
}

function playCricket(audio) {
  const start = audio.context.currentTime + 0.02
  const pan = Math.random() * 1.8 - 0.9
  const frequency = 4200 + Math.random() * 400
  for (let pulse = 0; pulse < 3; pulse += 1) {
    playTone(audio, { frequency, endFrequency: frequency * 0.98, start: start + pulse * 0.045, duration: 0.024, gain: 0.012, pan })
  }
}

function createAudio() {
  const AudioContext = window.AudioContext || window.webkitAudioContext
  if (!AudioContext) throw new Error('Cet appareil ne prend pas en charge la lecture audio.')
  const context = new AudioContext()
  const master = context.createGain()
  master.gain.value = 0.85
  master.connect(context.destination)
  const muffle = context.createBiquadFilter()
  muffle.type = 'lowpass'
  muffle.frequency.value = 18000
  const ambience = context.createGain()
  ambience.connect(muffle).connect(master)
  const noise = createNoiseBuffer(context, 3)
  const loop = (offset) => {
    const source = context.createBufferSource()
    source.buffer = noise
    source.loop = true
    source.start(0, offset)
    return source
  }

  // Vent : bruit filtré dont la couleur et le volume ondulent en rafales.
  const windFilter = context.createBiquadFilter()
  windFilter.type = 'bandpass'
  windFilter.frequency.value = 420
  windFilter.Q.value = 0.6
  const windGain = context.createGain()
  windGain.gain.value = 0
  loop(0).connect(windFilter).connect(windGain).connect(ambience)
  const gust = context.createOscillator()
  gust.frequency.value = 0.09
  const gustDepth = context.createGain()
  gustDepth.gain.value = 180
  gust.connect(gustDepth).connect(windFilter.frequency)
  gust.start()
  const swell = context.createOscillator()
  swell.frequency.value = 0.06
  const swellDepth = context.createGain()
  swellDepth.gain.value = 0
  swell.connect(swellDepth).connect(windGain.gain)
  swell.start()

  // Pluie : souffle aigu plus un grondement doux sur les toits.
  const rainHigh = context.createBiquadFilter()
  rainHigh.type = 'highpass'
  rainHigh.frequency.value = 900
  const rainLow = context.createBiquadFilter()
  rainLow.type = 'lowpass'
  rainLow.frequency.value = 7000
  const rainGain = context.createGain()
  rainGain.gain.value = 0
  loop(1.3).connect(rainHigh).connect(rainLow).connect(rainGain).connect(ambience)
  const rumbleFilter = context.createBiquadFilter()
  rumbleFilter.type = 'lowpass'
  rumbleFilter.frequency.value = 380
  const rumbleGain = context.createGain()
  rumbleGain.gain.value = 0
  loop(2.1).connect(rumbleFilter).connect(rumbleGain).connect(ambience)

  const audio = { context, master, ambience, noise, levels: { birds: 0, crickets: 0, rain: 0 } }
  const running = () => context.state === 'running'
  const timers = [
    window.setInterval(() => { if (running() && Math.random() < audio.levels.birds * 0.22) playBird(audio) }, 420),
    window.setInterval(() => { if (running() && Math.random() < audio.levels.crickets * 0.45) playCricket(audio) }, 300),
    window.setInterval(() => {
      if (!running() || Math.random() > audio.levels.rain * 0.8) return
      playNoiseBurst(audio, { start: context.currentTime + 0.01, frequency: 2000 + Math.random() * 3500, q: 4, gain: 0.025 * Math.random(), duration: 0.02, pan: Math.random() * 2 - 1 })
    }, 80),
  ]

  audio.update = ({ wind, rain, day, night, inside }) => {
    const now = context.currentTime
    const windLevel = 0.012 + wind * 0.05 + rain * 0.012
    windGain.gain.setTargetAtTime(windLevel, now, 1.2)
    swellDepth.gain.setTargetAtTime(windLevel * 0.6, now, 1.2)
    gustDepth.gain.setTargetAtTime(120 + wind * 260, now, 1.2)
    rainGain.gain.setTargetAtTime(rain * 0.075, now, 1.5)
    rumbleGain.gain.setTargetAtTime(rain * (inside ? 0.14 : 0.06), now, 1.5)
    muffle.frequency.setTargetAtTime(inside ? 650 : 18000, now, 0.3)
    ambience.gain.setTargetAtTime(inside ? 0.55 : 1, now, 0.3)
    audio.levels.birds = day * (1 - rain) * (1 - wind * 0.5)
    audio.levels.crickets = night * (1 - rain)
    audio.levels.rain = rain
  }
  audio.dispose = () => {
    timers.forEach((timer) => window.clearInterval(timer))
    return context.close()
  }
  return audio
}

const footstepSurfaces = {
  bois: { frequency: 420, q: 1.4, gain: 0.16, thud: 0.09, crunch: 0, splash: 0 },
  feuilles: { frequency: 950, q: 0.8, gain: 0.07, thud: 0.05, crunch: 0.045, splash: 0 },
  mouille: { frequency: 1500, q: 0.7, gain: 0.06, thud: 0.04, crunch: 0, splash: 0.05 },
}

// Pas léger : talon puis pointe, un petit choc sourd, et la texture du sol.
function playFootstep(audio, side, surface = 'feuilles') {
  if (!audio || audio.context.state !== 'running') return
  const settings = footstepSurfaces[surface]
  const start = audio.context.currentTime + 0.005
  const variation = 0.85 + Math.random() * 0.3
  const pan = side ? 0.12 : -0.12
  for (const [offset, level] of [[0, 1], [0.045 + Math.random() * 0.015, 0.55]]) {
    playNoiseBurst(audio, { start: start + offset, frequency: settings.frequency * variation, q: settings.q, gain: settings.gain * level, duration: 0.09, pan, destination: audio.master })
  }
  playTone(audio, { frequency: 90 * variation, endFrequency: 45, start, duration: 0.08, gain: settings.thud, pan, destination: audio.master })
  if (settings.crunch) {
    for (let crackle = 0; crackle < 4; crackle += 1) {
      playNoiseBurst(audio, { start: start + Math.random() * 0.09, frequency: 3500 + Math.random() * 2500, q: 3, gain: settings.crunch * Math.random(), duration: 0.012, pan, destination: audio.master, attack: 0.001 })
    }
  }
  if (settings.splash) {
    playNoiseBurst(audio, { start: start + 0.02, frequency: 2600, q: 0.5, gain: settings.splash, duration: 0.16, pan, destination: audio.master, attack: 0.01 })
  }
}

// Texte simple avec **gras**.
function renderRichText(text) {
  return text.split(/\*\*(.+?)\*\*/g).map((part, index) => (index % 2 ? <strong key={index}>{part}</strong> : part))
}

// Livre feuilletable : couverture rigide, pages souples qui se courbent en tournant.
// Chaque feuille est découpée en fines bandes verticales imbriquées : en donnant à chaque
// bande un petit angle de plus que la précédente, la feuille s'arrondit comme du vrai papier.
const BOOK_STRIPS = 10
const BOOK_FLIP_MS = 950
const bookEase = (t) => (t < 0.5 ? 2 * t * t : 1 - ((-2 * t + 2) ** 2) / 2)
const bookCurve = Array.from({ length: BOOK_STRIPS }, (_, k) => (k / (BOOK_STRIPS - 1)) ** 1.6)

function bookFaces(work) {
  const book = work.book
  const faces = [{ type: 'cover' }, { type: 'endpaper' }]
  for (const src of book.pages) faces.push({ type: 'image', src })
  if (faces.length % 2) faces.push({ type: 'blank' })
  faces.push({ type: 'endpaper' }, { type: 'back' })
  return faces
}

function BookPage({ face, work, side }) {
  const book = work.book
  const title = book.coverTitle || work.title || work.caption
  const classes = `book-page is-${face.type} is-${side}`
  if (face.type === 'cover') {
    return (
      <div className={classes} style={{ '--book-color': book.color }}>
        {book.coverTitle ? (
          <div className="book-cover-made">
            <span className="book-cover-author">{book.coverAuthor}</span>
            <strong>{book.coverTitle}</strong>
            {book.coverNote && <small>{book.coverNote}</small>}
          </div>
        ) : (
          <img src={work.src} alt="" draggable="false" />
        )}
      </div>
    )
  }
  if (face.type === 'back') {
    return (
      <div className={classes} style={{ '--book-color': book.color }}>
        <div className="book-back-text"><strong>{title}</strong>{book.coverAuthor && <span>{book.coverAuthor}</span>}</div>
      </div>
    )
  }
  if (face.type === 'endpaper') return <div className={classes} style={{ '--book-color': book.color }} />
  if (face.type === 'image') {
    return <div className={`${classes} fit-${book.fit || 'contain'}`}><img src={face.src} alt="" draggable="false" /></div>
  }
  return <div className={classes} />
}

function BookLeafStrip({ k, front, back }) {
  return (
    <div className="leaf-strip" style={k ? { left: '100%' } : undefined}>
      <div className="leaf-face is-front">
        <div className="leaf-face-content" style={{ width: `${BOOK_STRIPS * 100}%`, left: `${-k * 100}%` }}>{front}</div>
        <i className="leaf-shade" />
      </div>
      <div className="leaf-face is-back">
        <div className="leaf-face-content" style={{ width: `${BOOK_STRIPS * 100}%`, left: `${-(BOOK_STRIPS - 1 - k) * 100}%` }}>{back}</div>
        <i className="leaf-shade" />
      </div>
      {k < BOOK_STRIPS - 1 && <BookLeafStrip k={k + 1} front={front} back={back} />}
    </div>
  )
}

function Book({ work, controlRef, large, onToggleLarge }) {
  const faces = bookFaces(work)
  const leafCount = faces.length / 2
  const [turned, setTurned] = useState(0)
  const bookRef = useRef(null)
  const leafRefs = useRef([])
  const motion = useRef({ t: Array(leafCount).fill(0), target: Array(leafCount).fill(0), frame: 0, last: 0 })

  const draw = useCallback((index) => {
    const leaf = leafRefs.current[index]
    if (!leaf) return
    const { t, target } = motion.current
    const p = t[index]
    const hard = index === 0 || index === leafCount - 1
    const spine = -180 * bookEase(p)
    const bend = hard ? 0 : -78 * Math.sin(Math.PI * p) * (1 - 1.7 * p)
    const strips = leaf.querySelectorAll('.leaf-strip')
    let previous = 0
    strips.forEach((strip, k) => {
      const angle = spine + bend * bookCurve[k]
      strip.style.transform = `rotateY(${(angle - previous).toFixed(3)}deg)`
      strip.style.setProperty('--shade', (Math.abs(Math.sin((angle * Math.PI) / 180)) * 0.38).toFixed(3))
      previous = angle
    })
    const flat = p === 0 || p === 1
    leaf.classList.toggle('is-flat', flat)
    leaf.firstElementChild.style.transform = p >= 0.5 ? 'rotateY(-180deg)' : ''
    const moving = Math.abs(p - target[index]) > 0.001 || (p > 0.001 && p < 0.999)
    leaf.style.zIndex = moving ? 200 + index : p >= 0.5 ? 1 + index : 1 + leafCount - index
  }, [leafCount])

  // Une seule boucle d'animation pour toutes les feuilles : chacune avance vers sa cible.
  const run = useCallback(() => {
    const state = motion.current
    if (state.frame) return
    const tick = (now) => {
      const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
      const step = reduced ? 1 : Math.min(64, now - (state.last || now)) / BOOK_FLIP_MS
      state.last = now
      let active = false
      state.t.forEach((value, index) => {
        const goal = state.target[index]
        if (value === goal) return
        const next = value < goal ? Math.min(goal, value + step) : Math.max(goal, value - step)
        state.t[index] = next
        draw(index)
        if (next !== goal) active = true
      })
      state.frame = active ? requestAnimationFrame(tick) : 0
      if (!active) state.last = 0
    }
    state.frame = requestAnimationFrame(tick)
  }, [draw])

  useEffect(() => {
    const state = motion.current
    for (let index = 0; index < leafCount; index += 1) draw(index)
    return () => { cancelAnimationFrame(state.frame); state.frame = 0 }
  }, [draw, leafCount])

  const turnedNow = () => motion.current.target.filter((value) => value >= 0.5).length

  const turn = useCallback((direction) => {
    const { target } = motion.current
    const count = target.filter((value) => value >= 0.5).length
    if (direction > 0 && count < leafCount) target[count] = 1
    else if (direction < 0 && count > 0) target[count - 1] = 0
    else return false
    setTurned(target.filter((value) => value >= 0.5).length)
    run()
    return true
  }, [leafCount, run])

  useEffect(() => {
    controlRef.current = turn
    return () => { controlRef.current = null }
  }, [controlRef, turn])

  const sideOf = (event) => {
    const count = turnedNow()
    if (count === 0) return 1
    if (count === leafCount) return -1
    const box = bookRef.current.getBoundingClientRect()
    return event.clientX > box.left + box.width / 2 ? 1 : -1
  }

  // Au survol, le coin de la page se soulève légèrement pour inviter à la tourner.
  const peel = (side) => {
    const { target } = motion.current
    const count = turnedNow()
    target.forEach((value, index) => {
      if (value > 0 && value < 0.5) target[index] = 0
      else if (value >= 0.5 && value < 1) target[index] = 1
    })
    if (side > 0 && count < leafCount) target[count] = 0.07
    if (side < 0 && count > 0) target[count - 1] = 0.93
    run()
  }

  const label = turned === 0 ? 'COUVERTURE' : turned === leafCount ? 'DOS DU LIVRE' : `DOUBLE PAGE ${turned} / ${leafCount - 1}`
  const shift = turned === 0 ? -25 : turned === leafCount ? 25 : 0

  return (
    <div className="book-reader" style={{ '--spread': work.book.ratio * 2 }}>
      <div
        className="book-stage"
        onClick={(event) => turn(sideOf(event))}
        onPointerMove={(event) => { if (event.pointerType === 'mouse') { const side = sideOf(event); if (side !== motion.current.hover) { motion.current.hover = side; peel(side) } } }}
        onPointerLeave={() => { motion.current.hover = 0; peel(0) }}
        role="group"
        aria-label={`Livre : ${work.title || work.caption}. ${label}`}
      >
        <div className="book" ref={bookRef} style={{ transform: `translateX(${shift}%)` }}>
          <span className={`book-block is-left ${turned > 0 ? 'is-shown' : ''}`} aria-hidden="true" />
          <span className={`book-block is-right ${turned < leafCount ? 'is-shown' : ''}`} aria-hidden="true" />
          {Array.from({ length: leafCount }, (_, index) => (
            <div key={index} className="book-leaf is-flat" ref={(element) => { leafRefs.current[index] = element }} style={{ zIndex: leafCount - index }}>
              {/* au repos, la feuille est d'un seul tenant (pas de jointures visibles) */}
              <div className="leaf-flat">
                <div className="leaf-flat-face is-front"><BookPage face={faces[index * 2]} work={work} side="right" /></div>
                <div className="leaf-flat-face is-back"><BookPage face={faces[index * 2 + 1]} work={work} side="left" /></div>
              </div>
              <BookLeafStrip
                k={0}
                front={<BookPage face={faces[index * 2]} work={work} side="right" />}
                back={<BookPage face={faces[index * 2 + 1]} work={work} side="left" />}
              />
            </div>
          ))}
        </div>
      </div>
      <div className="flipbook-controls">
        <button type="button" onClick={() => turn(-1)} disabled={turned === 0} aria-label="Page précédente">‹</button>
        <span className="flipbook-count">{label}</span>
        <button type="button" onClick={() => turn(1)} disabled={turned === leafCount} aria-label="Page suivante">›</button>
        <button type="button" className="book-large-toggle" onClick={onToggleLarge} aria-pressed={large}>{large ? 'RÉDUIRE ⤡' : 'LIRE EN GRAND ⤢'}</button>
      </div>
    </div>
  )
}

// Tutoriel de première visite : une bulle avec une flèche montre chaque élément, étape par étape.
const tutorials = {
  rue: [
    { title: 'Bienvenue dans Créa’Story !', text: 'Voici comment visiter le quartier. Ça ne prend que quelques secondes.' },
    { target: '.houses-toggle', title: 'Choisir une maison', text: 'Chaque maison est une partie de ma présentation. Clique ici : je t’emmène directement devant sa porte.' },
    { target: '.guide', title: 'Se promener', text: 'Tu peux aussi marcher librement : Z Q S D ou les flèches pour avancer, la souris pour regarder. Cette bulle te rappelle toujours quoi faire.' },
    { target: '.controls-toggle', title: 'Les commandes', text: 'Les touches et des flèches cliquables sont rangées dans ce bouton.' },
    { target: '.info-round', title: 'L’heure et la météo', text: 'La ruelle vit au rythme du jour et de la météo. Clique pour voir l’heure ou figer le temps.' },
    { target: '.audio-round', title: 'Le son', text: 'Active l’ambiance sonore ici si tu le souhaites.' },
    { target: '.help-round', title: 'Besoin d’aide ?', text: 'Ce bouton relance ces explications à tout moment.' },
    { title: 'À toi de jouer !', text: 'Approche-toi d’une porte et sonne pour entrer, ou choisis une maison dans la liste.' },
  ],
  maison: [
    { target: '.story-mini-read', title: 'Le texte de la partie', text: 'Promène-toi dans la pièce, puis clique ici pour lire le texte de cette partie.' },
    { target: '.house-story', title: 'Le texte de la partie', text: 'Voici le texte de cette partie. Fais-le défiler pour tout lire.' },
    { target: '.house-actions .is-primary', title: 'Les œuvres', text: 'Quand tu as fini de lire, passe aux œuvres : chacune a sa fiche détaillée.' },
    { target: '.house-actions .is-explore', title: 'Explorer la pièce', text: 'Ferme le texte pour te promener dans la maison : les œuvres y sont exposées, clique dessus pour les découvrir.' },
    { target: '.house-actions .is-exit, .story-mini-exit', title: 'Sortir', text: 'Ce bouton reste toujours visible pour retourner dans la rue (ou touche Échap).' },
  ],
  oeuvre: [
    { target: '.work-card-text', title: 'La fiche de l’œuvre', text: 'Un petit texte sur l’œuvre. Clique sur « En savoir plus » pour lire la suite.' },
    { target: '.book-stage', title: 'Feuilleter', text: 'Clique sur le livre pour l’ouvrir, puis sur les pages pour les tourner.' },
    { target: '.image-focus-nav.is-next', title: 'Œuvre suivante', text: 'Ces flèches (ou ← → au clavier) passent d’une œuvre à l’autre.' },
    { target: '.image-focus-actions', title: 'Fermer ou sortir', text: 'Ferme la fiche pour revenir au texte, ou sors directement de la maison.' },
  ],
}

function Tutorial({ kind, onDone, controlRef }) {
  const steps = tutorials[kind]
  const [index, setIndex] = useState(0)
  const [rect, setRect] = useState(null)
  const step = steps[index]
  const bubbleRef = useRef(null)
  const [bubbleSize, setBubbleSize] = useState({ width: 340, height: 160 })

  const next = useCallback(() => {
    if (index >= steps.length - 1) onDone()
    else setIndex(index + 1)
  }, [index, steps.length, onDone])

  useEffect(() => {
    controlRef.current = { next, skip: onDone }
    return () => { controlRef.current = null }
  }, [controlRef, next, onDone])

  // Suit la position de l'élément montré ; s'il n'existe pas ici, on passe l'étape.
  useEffect(() => {
    if (!step.target) return undefined
    const started = performance.now()
    let found = false
    const measure = () => {
      const element = document.querySelector(step.target)
      if (element) {
        found = true
        const box = element.getBoundingClientRect()
        setRect((previous) => (previous && Math.abs(previous.left - box.left) < 1 && Math.abs(previous.top - box.top) < 1 && Math.abs(previous.width - box.width) < 1 && Math.abs(previous.height - box.height) < 1
          ? previous
          : { left: box.left, top: box.top, width: box.width, height: box.height }))
      } else if (!found && performance.now() - started > 700) {
        setIndex((current) => (current === index ? Math.min(current + 1, steps.length - 1) : current))
        if (index === steps.length - 1) onDone()
      }
    }
    measure()
    const timer = window.setInterval(measure, 200)
    return () => window.clearInterval(timer)
  }, [step.target, index, steps.length, onDone])

  useEffect(() => {
    const element = bubbleRef.current
    if (element) setBubbleSize({ width: element.offsetWidth, height: element.offsetHeight })
  }, [index])

  const target = step.target ? rect : null
  const margin = 10
  let bubbleStyle = { left: '50%', top: '50%', transform: 'translate(-50%, -50%)' }
  let arrow = null
  if (target) {
    const below = target.top + target.height + bubbleSize.height + 40 < window.innerHeight
    const center = target.left + target.width / 2
    const left = Math.min(Math.max(16, center - bubbleSize.width / 2), window.innerWidth - bubbleSize.width - 16)
    const top = below ? target.top + target.height + margin + 22 : Math.max(16, target.top - margin - 22 - bubbleSize.height)
    bubbleStyle = { left, top }
    arrow = { side: below ? 'up' : 'down', left: Math.min(Math.max(22, center - left), bubbleSize.width - 22) }
  }
  if (step.target && !rect) return null

  return (
    <div className="tutorial" role="dialog" aria-modal="true" aria-labelledby="tutorial-title">
      {target ? (
        <div className="tutorial-spot" style={{ left: target.left - margin, top: target.top - margin, width: target.width + margin * 2, height: target.height + margin * 2 }} />
      ) : (
        <div className="tutorial-dim" />
      )}
      <div className="tutorial-bubble" ref={bubbleRef} style={bubbleStyle}>
        {arrow && <span className={`tutorial-arrow is-${arrow.side}`} style={{ left: arrow.left }} aria-hidden="true" />}
        <span className="tutorial-count">{index + 1} / {steps.length}</span>
        <strong id="tutorial-title">{step.title}</strong>
        <p>{step.text}</p>
        <div className="tutorial-actions">
          <button type="button" className="tutorial-skip" onClick={onDone}>Passer</button>
          <button type="button" className="tutorial-next" onClick={next} autoFocus>
            {index === steps.length - 1 ? 'C’EST PARTI !' : 'SUIVANT ➜'}
          </button>
        </div>
      </div>
    </div>
  )
}

// Sonnette « ding-dong » : deux notes de carillon synthétisées (aucun fichier son à charger).
let bellContext = null
function playDoorbell() {
  try {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext
    if (!AudioContextClass) return
    bellContext ||= new AudioContextClass()
    if (bellContext.state === 'suspended') bellContext.resume()
    const now = bellContext.currentTime + 0.02
    const master = bellContext.createGain()
    master.gain.value = 0.22
    master.connect(bellContext.destination)
    // « ding » (mi) puis « dong » (do), avec quelques harmoniques de cloche.
    for (const [frequency, start] of [[659.25, 0], [523.25, 0.42]]) {
      for (const [ratio, level, decay] of [[1, 1, 1.6], [2.76, 0.32, 0.7], [5.4, 0.12, 0.35]]) {
        const oscillator = bellContext.createOscillator()
        const gain = bellContext.createGain()
        oscillator.type = 'sine'
        oscillator.frequency.value = frequency * ratio
        gain.gain.setValueAtTime(0.0001, now + start)
        gain.gain.exponentialRampToValueAtTime(level, now + start + 0.012)
        gain.gain.exponentialRampToValueAtTime(0.0001, now + start + decay)
        oscillator.connect(gain).connect(master)
        oscillator.start(now + start)
        oscillator.stop(now + start + decay + 0.05)
      }
    }
  } catch {
    // Le son n'est qu'un plus : on ignore les erreurs audio.
  }
}

function App() {
  const canvasRef = useRef(null)
  const playerRef = useRef({ x: startPoint.x, z: startPoint.z, yaw: 0, pitch: 0 })
  const keysRef = useRef(new Set())
  const targetRef = useRef(null)
  const fastWalkRef = useRef(false)
  const dragRef = useRef(null)
  const audioRef = useRef(null)
  const activeDoorRef = useRef(null)
  const transitionRef = useRef(null)
  const outsideRef = useRef(null)
  const clockRef = useRef(null)
  const insideRef = useRef(false)
  const runtimeRef = useRef(null)
  const enterRef = useRef(() => {})
  const exitRef = useRef(() => {})
  const [activeDoor, setActiveDoor] = useState(null)
  const [currentHouse, setCurrentHouse] = useState(null)
  const [houseListOpen, setHouseListOpen] = useState(false)
  const [welcomeOpen, setWelcomeOpen] = useState(true)
  // Les explications s'affichent à chaque arrivée sur le site (une fois par visite de page).
  const [tutoDone, setTutoDone] = useState({ rue: false, maison: false, oeuvre: false })
  const tutorialRef = useRef(null)
  const [introOpen, setIntroOpen] = useState(true)
  const introRef = useRef(true)
  // Vrai quand on est entré dans une maison depuis la liste : elle se rouvre à la sortie.
  const pickerReturnRef = useRef(false)
  const closeIntro = () => {
    introRef.current = false
    setIntroOpen(false)
  }
  const [audioEnabled, setAudioEnabled] = useState(false)
  const [fastWalk, setFastWalk] = useState(false)
  const [storyExpanded, setStoryExpanded] = useState(false)
  const [focusImage, setFocusImage] = useState(null)
  // Œuvre dont le texte « En savoir plus » est déplié (se referme quand on change d'œuvre).
  const [moreSrc, setMoreSrc] = useState(null)
  const [storyCollapsed, setStoryCollapsed] = useState(false)
  const [nearWork, setNearWork] = useState(null)
  const nearWorkRef = useRef(null)
  const focusRef = useRef(null)
  const flipRef = useRef(null)
  const autoOpenRef = useRef(null)
  const [bookLargeSrc, setBookLargeSrc] = useState(null)
  const [easyRead, setEasyRead] = useState(() => window.localStorage?.getItem('sunny-side-easy-read') === 'on')
  const [isWalking, setIsWalking] = useState(false)
  const [controlsVisible, setControlsVisible] = useState(() => Boolean(window.matchMedia?.('(pointer: coarse)').matches))
  // Les blocs des commandes se rangent un par un avant de disparaître (comme des cases de BD qu'on retire).
  const [controlsClosing, setControlsClosing] = useState(false)
  const closingTimerRef = useRef(null)
  const toggleControls = () => {
    window.clearTimeout(closingTimerRef.current)
    if (!controlsVisible || controlsClosing) {
      setControlsClosing(false)
      setControlsVisible(true)
      return
    }
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    if (reduced) { setControlsVisible(false); return }
    setControlsClosing(true)
    closingTimerRef.current = window.setTimeout(() => {
      setControlsVisible(false)
      setControlsClosing(false)
    }, 520)
  }
  useEffect(() => () => window.clearTimeout(closingTimerRef.current), [])
  const [infoOpen, setInfoOpen] = useState(false)
  const infoOpenRef = useRef(false)
  infoOpenRef.current = infoOpen
  const infoRef = useRef(null)
  const [distance, setDistance] = useState(0)
  const [isEntering, setIsEntering] = useState(false)
  const [enteringTitle, setEnteringTitle] = useState('')
  const [fade, setFade] = useState(false)
  const [sceneError, setSceneError] = useState('')
  const [audioError, setAudioError] = useState('')
  // Ambiance lumineuse choisie (soir, coucher de soleil, fin de journée), retenue d'une visite à l'autre.
  const [lightMode, setLightMode] = useState(() => {
    try {
      const saved = window.localStorage?.getItem('creastory-lumiere')
      return lightPresets[saved] ? saved : 'coucher'
    } catch {
      return 'coucher'
    }
  })
  const lightModeRef = useRef(lightMode)
  const chooseLight = (mode) => {
    lightModeRef.current = mode
    setLightMode(mode)
    try {
      window.localStorage?.setItem('creastory-lumiere', mode)
    } catch {
      // Stockage indisponible : le choix vaut pour la visite en cours.
    }
  }
  const weatherRef = useRef(getWeather(lightMode))
  const [weatherInfo, setWeatherInfo] = useState(() => ({ phase: weatherRef.current.phase, label: weatherRef.current.label, icon: weatherRef.current.icon, clock: weatherRef.current.clock }))

  const enterHouse = useCallback((button) => {
    if (!button || insideRef.current || transitionRef.current || !clockRef.current) return
    const house = button.userData.house
    const player = playerRef.current
    targetRef.current = null
    outsideRef.current = { ...player }
    transitionRef.current = {
      phase: 'walk',
      start: clockRef.current.elapsedTime,
      fromX: player.x,
      fromZ: player.z,
      fromYaw: player.yaw,
      toX: button.userData.approach.x,
      toZ: button.userData.approach.z,
      // Face à la porte : la caméra regarde vers (-sin yaw, -cos yaw).
      toYaw: button.userData.yaw,
      button,
      house,
      door: button.userData.door,
      duration: Math.max(0.9, Math.min(1.5, Math.hypot(button.userData.approach.x - player.x, button.userData.approach.z - player.z) / 2.2)),
    }
    activeDoorRef.current = null
    setActiveDoor(null)
    setIsEntering(true)
    setEnteringTitle(house.name)
    playDoorbell()
  }, [])
  enterRef.current = enterHouse

  const goToHouse = (house) => {
    const button = runtimeRef.current?.buttons.find((candidate) => candidate.userData.house.id === house.id)
    if (!button) {
      setSceneError(`La sonnette de ${house.title} n’est pas encore prête.`)
      return
    }
    if (insideRef.current || transitionRef.current || !clockRef.current) return
    // Coupure façon montage : fondu au noir, on réapparaît face à la maison, puis la cinématique d'entrée.
    targetRef.current = null
    transitionRef.current = { phase: 'cut', start: clockRef.current.elapsedTime, button, moved: false }
    pickerReturnRef.current = true
    setFade('cut')
    setEnteringTitle(house.name)
    setHouseListOpen(false)
    setWelcomeOpen(false)
  }

  const toggleFastWalk = () => {
    fastWalkRef.current = !fastWalkRef.current
    setFastWalk(fastWalkRef.current)
  }

  const exitHouse = useCallback(() => {
    if (!insideRef.current || transitionRef.current?.phase !== 'settled' || !clockRef.current) return
    transitionRef.current = {
      ...transitionRef.current,
      phase: 'exit-fade',
      start: clockRef.current.elapsedTime,
    }
    setFade(true)
  }, [])
  exitRef.current = exitHouse

  const toggleAudio = async () => {
    if (audioRef.current) {
      const audio = audioRef.current
      audioRef.current = null
      setAudioEnabled(false)
      await audio.dispose()
      return
    }
    try {
      audioRef.current = createAudio()
      audioRef.current.update({ ...weatherRef.current, inside: insideRef.current })
      await audioRef.current.context.resume()
      setAudioEnabled(true)
      setAudioError('')
    } catch (error) {
      setAudioError(error instanceof Error ? error.message : 'Le son n’a pas pu être activé.')
    }
  }

  const controlDown = (key) => (event) => {
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    keysRef.current.add(key)
    if (key !== 'shift') {
      targetRef.current = null
      setWelcomeOpen(false)
    }
  }
  const controlUp = (key) => (event) => {
    event.preventDefault()
    keysRef.current.delete(key)
  }

  useEffect(() => {
    const canvas = canvasRef.current
    let renderer
    let animation
    let clock
    let camera
    let scene
    let interior = null
    const lookDirection = new THREE.Vector3()
    let buttons = []
    let raycaster
    let lastHudUpdate = 0
    let footstepDistance = 0
    let stepSide = false
    const projectedPosition = new THREE.Vector3()

    try {
      renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
      const maxRatio = Math.min(window.devicePixelRatio || 1, 2)
      // Plancher à 1,5 (la définition d'origine du site) : on ne descend jamais en dessous, sinon le décor devient flou.
      const minRatio = Math.min(1.5, maxRatio)
      const quality = { ratio: maxRatio, max: maxRatio, min: minRatio, total: 0, frames: 0 }
      renderer.setPixelRatio(maxRatio)
      renderer.outputColorSpace = THREE.SRGBColorSpace
      renderer.toneMapping = THREE.ACESFilmicToneMapping
      renderer.toneMappingExposure = 1.0
      renderer.shadowMap.enabled = true
      renderer.shadowMap.type = THREE.PCFSoftShadowMap

      scene = new THREE.Scene()
      createStreet(scene)
      buttons = houses.map((house, index) => makeHouse(scene, house, index))
      finishStreet(scene, buttons)
      refreshHouseSigns()
      camera = new THREE.PerspectiveCamera(76, canvas.clientWidth / Math.max(canvas.clientHeight, 1), 0.08, 230)
      camera.rotation.order = 'YXZ'
      clock = { elapsedTime: 0 }
      let previousFrame = performance.now()
      clockRef.current = clock
      raycaster = new THREE.Raycaster()
      runtimeRef.current = { renderer, camera, scene, raycaster, buttons }

      const resize = () => {
        const width = canvas.clientWidth
        const height = Math.max(canvas.clientHeight, 1)
        renderer.setSize(width, height, false)
        camera.aspect = width / height
        camera.updateProjectionMatrix()
        if (interior) {
          interior.camera.aspect = width / height
          interior.camera.updateProjectionMatrix()
        }
      }
      resize()
      window.addEventListener('resize', resize)

      const onKeyDown = (event) => {
        const key = event.key.toLowerCase()
        // Écran titre : n'importe quelle touche fait entrer dans la ruelle.
        if (introRef.current) {
          event.preventDefault()
          introRef.current = false
          setIntroOpen(false)
          return
        }
        // Tutoriel affiché : Entrée ou → pour continuer, Échap pour passer.
        if (tutorialRef.current) {
          if (['enter', ' ', 'arrowright', 'escape'].includes(key)) {
            event.preventDefault()
            if (key === 'escape') tutorialRef.current.skip()
            else tutorialRef.current.next()
          }
          return
        }
        // Image agrandie : Échap ferme, les flèches passent d'une image à l'autre.
        if (focusRef.current) {
          event.preventDefault()
          if (key === 'escape') focusRef.current.close()
          else if (key === 'arrowright' || key === 'd') { if (!flipRef.current?.(1)) focusRef.current.step(1) }
          else if (key === 'arrowleft' || key === 'q' || key === 'a') { if (!flipRef.current?.(-1)) focusRef.current.step(-1) }
          return
        }
        if (key === 'e' && insideRef.current && nearWorkRef.current !== null) {
          event.preventDefault()
          setFocusImage(nearWorkRef.current)
          return
        }
        // Dans une maison avec des œuvres, E sert seulement à les regarder : on sort avec Échap.
        if (key === 'e' && insideRef.current && runtimeRef.current?.interior?.works.length) return
        if ((key === 'e' || key === 'escape') && insideRef.current) {
          event.preventDefault()
          exitRef.current()
          return
        }
        if (key === 'e' && activeDoorRef.current && !insideRef.current) {
          event.preventDefault()
          enterRef.current(activeDoorRef.current)
          return
        }
        if (['w', 'a', 's', 'd', 'z', 'q', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'shift'].includes(key)) {
          event.preventDefault()
          keysRef.current.add(key)
          targetRef.current = null
          setWelcomeOpen(false)
          setHouseListOpen(false)
        }
      }
      const onKeyUp = (event) => keysRef.current.delete(event.key.toLowerCase())
      const clearKeys = () => keysRef.current.clear()
      window.addEventListener('keydown', onKeyDown)
      window.addEventListener('keyup', onKeyUp)
      window.addEventListener('blur', clearKeys)

      const render = () => {
        animation = window.requestAnimationFrame(render)
        const now = performance.now()
        const frameTime = now - previousFrame
        const delta = Math.min(frameTime / 1000, 0.045)
        previousFrame = now
        // Résolution adaptative : si l'ordinateur peine, on baisse un peu la définition (et on la remonte ensuite).
        if (document.visibilityState === 'visible' && frameTime < 250) {
          quality.total += frameTime
          quality.frames += 1
          if (quality.frames >= 90) {
            const average = quality.total / quality.frames
            // Baisse seulement si ça rame vraiment (< 30 images/s), remonte dès que c'est fluide (60 images/s).
            const next = average > 33 ? Math.max(quality.min, quality.ratio - 0.25) : average < 19 ? Math.min(quality.max, quality.ratio + 0.25) : quality.ratio
            if (Math.abs(next - quality.ratio) > 0.01) {
              quality.ratio = next
              renderer.setPixelRatio(next)
              resize()
            }
            quality.total = 0
            quality.frames = 0
          }
        }
        clock.elapsedTime += delta
        const player = playerRef.current
        const keys = keysRef.current
        const forward = keys.has('w') || keys.has('z') || keys.has('arrowup')
        const backward = keys.has('s') || keys.has('arrowdown')
        const left = keys.has('a') || keys.has('q')
        const right = keys.has('d')
        const turnLeft = keys.has('arrowleft')
        const turnRight = keys.has('arrowright')
        let travel = 0
        const transition = transitionRef.current

        if (transition?.phase === 'cut') {
          const elapsed = clock.elapsedTime - transition.start
          if (!transition.moved && elapsed > 0.5) {
            // Dans la rue, face à la maison, à quelques pas de son allée.
            const { streetSpot, yaw } = transition.button.userData
            Object.assign(player, { x: streetSpot.x, z: streetSpot.z, yaw, pitch: 0 })
            transition.moved = true
          }
          if (elapsed > 1.15) {
            transitionRef.current = null
            setFade(false)
            enterRef.current(transition.button)
          }
        } else if (transition?.phase === 'walk') {
          const elapsed = clock.elapsedTime - transition.start
          const progress = THREE.MathUtils.smoothstep(elapsed / transition.duration, 0, 1)
          player.x = THREE.MathUtils.lerp(transition.fromX, transition.toX, progress)
          player.z = THREE.MathUtils.lerp(transition.fromZ, transition.toZ, progress)
          const yawChange = ((transition.toYaw - transition.fromYaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI
          player.yaw = transition.fromYaw + yawChange * progress
          transition.door.rotation.y = 1.4 * THREE.MathUtils.smoothstep(elapsed, 0.15, 0.8)
          travel = Math.hypot(transition.toX - transition.fromX, transition.toZ - transition.fromZ) * delta / transition.duration
          if (elapsed >= transition.duration) {
            transition.phase = 'fade-in'
            transition.start = clock.elapsedTime
            setFade(true)
          }
        } else if (transition?.phase === 'fade-in' && clock.elapsedTime - transition.start > 0.6) {
          insideRef.current = true
          setCurrentHouse(transition.house)
          // Dans chaque maison, le texte de la partie est ouvert en grand dès l'arrivée.
          // Les œuvres, on les ouvre ensuite soi-même.
          setStoryCollapsed(false)
          setStoryExpanded(true)
          autoOpenRef.current = null
          setIsEntering(false)
          interior = createInterior(transition.house, interiorSkyFor(weatherRef.current))
          if (runtimeRef.current) runtimeRef.current.interior = interior
          interior.camera.aspect = canvas.clientWidth / Math.max(canvas.clientHeight, 1)
          interior.camera.updateProjectionMatrix()
          Object.assign(player, { x: 0, z: 4.1, yaw: 0, pitch: 0 })
          transition.phase = 'inside'
          transition.start = clock.elapsedTime
        } else if (transition?.phase === 'inside' && clock.elapsedTime - transition.start > 1.15) {
          setFade(false)
          transition.phase = 'settled'
        } else if (autoOpenRef.current && clock.elapsedTime > autoOpenRef.current) {
          autoOpenRef.current = null
          // Si le visiteur a déjà ouvert une œuvre ou le texte lui-même, on ne rouvre rien par-dessus.
          if (insideRef.current && !focusRef.current) setStoryCollapsed(false)
        } else if (transition?.phase === 'exit-fade' && clock.elapsedTime - transition.start > 0.6) {
          insideRef.current = false
          autoOpenRef.current = null
          interior = null
          if (runtimeRef.current) runtimeRef.current.interior = null
          nearWorkRef.current = null
          setNearWork(null)
          setStoryCollapsed(false)
          Object.assign(player, outsideRef.current)
          transition.door.rotation.set(0, 0, 0)
          setCurrentHouse(null)
          setStoryExpanded(false)
          setFocusImage(null)
          transition.phase = 'exit-show'
          transition.start = clock.elapsedTime
        } else if (transition?.phase === 'exit-show' && clock.elapsedTime - transition.start > 0.75) {
          transitionRef.current = null
          setFade(false)
          if (pickerReturnRef.current) {
            pickerReturnRef.current = false
            setHouseListOpen(true)
          }
        } else if (!transition || transition.phase === 'settled') {
          if (turnLeft) player.yaw -= delta * 1.5
          if (turnRight) player.yaw += delta * 1.5
          const move = new THREE.Vector3(Number(right) - Number(left), 0, Number(backward) - Number(forward))
          if (move.lengthSq()) {
            move.normalize().applyAxisAngle(new THREE.Vector3(0, 1, 0), player.yaw)
            const speed = keys.has('shift') ? 8 : fastWalkRef.current ? 5.6 : 3.6
            const step = speed * delta
            let nextX = player.x + move.x * step
            let nextZ = player.z + move.z * step
            if (insideRef.current) {
              nextX = THREE.MathUtils.clamp(nextX, -3.25, 3.25)
              nextZ = THREE.MathUtils.clamp(nextZ, -5.8, 4.2)
            } else {
              // Dehors, on reste sur les rues et le rond-point ; on glisse le long des bords.
              const current = outsideStreets(player.x, player.z)
              const allowed = (x, z) => outsideStreets(x, z) <= current + 0.0001
              if (!allowed(nextX, nextZ)) {
                if (allowed(nextX, player.z)) nextZ = player.z
                else if (allowed(player.x, nextZ)) nextX = player.x
                else { nextX = player.x; nextZ = player.z }
              }
            }
            travel = Math.hypot(nextX - player.x, nextZ - player.z)
            player.x = nextX
            player.z = nextZ
          } else if (targetRef.current && !insideRef.current) {
            const target = targetRef.current
            const dx = target.x - player.x
            const dz = target.z - player.z
            const remaining = Math.hypot(dx, dz)
            if (remaining < 0.42) {
              const targetYaw = target.button.userData.yaw
              const yawDelta = ((targetYaw - player.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI
              player.yaw += Math.sign(yawDelta) * Math.min(Math.abs(yawDelta), delta * 2.8)
              if (Math.abs(yawDelta) < 0.08) targetRef.current = null
            } else {
              const targetYaw = Math.atan2(-dx, -dz)
              const yawDelta = ((targetYaw - player.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI
              player.yaw += Math.sign(yawDelta) * Math.min(Math.abs(yawDelta), delta * 2.1)
              const step = Math.min(remaining, 7.8 * delta)
              player.x += (dx / remaining) * step
              player.z += (dz / remaining) * step
              travel = step
            }
          }
        }

        if (travel > 0) {
          footstepDistance += travel
          const stride = keys.has('shift') ? 1.35 : fastWalkRef.current ? 1.15 : 0.92
          if (footstepDistance >= stride) {
            footstepDistance = 0
            stepSide = !stepSide
            playFootstep(audioRef.current, stepSide, insideRef.current ? 'bois' : weatherRef.current.rain > 0.35 ? 'mouille' : 'feuilles')
          }
        }

        const weather = getWeather(lightModeRef.current)
        weatherRef.current = weather
        if (!insideRef.current) updateWorld(scene, player, delta, clock.elapsedTime, weather)
        if (insideRef.current && interior) interior.update(clock.elapsedTime)
        const activeCamera = insideRef.current && interior ? interior.camera : camera
        activeCamera.position.set(player.x, 1.66 + (travel > 0 ? Math.sin(clock.elapsedTime * 10) * 0.025 : 0), player.z)
        activeCamera.rotation.set(player.pitch, player.yaw, 0, 'YXZ')
        renderer.render(insideRef.current && interior ? interior.scene : scene, activeCamera)
        // Œuvre la plus proche, devant soi : la touche E l'ouvre.
        if (insideRef.current && interior?.works.length && transitionRef.current?.phase === 'settled') {
          activeCamera.getWorldDirection(lookDirection)
          let nearest = null
          let nearestDistance = 2.8
          for (const work of interior.works) {
            const dx = work.position.x - player.x
            const dz = work.position.z - player.z
            const distance = Math.hypot(dx, dz)
            const facing = (lookDirection.x * dx + lookDirection.z * dz) / Math.max(distance, 0.001) / Math.max(Math.hypot(lookDirection.x, lookDirection.z), 0.001)
            if (distance < nearestDistance && facing > 0.55) {
              nearest = work.index
              nearestDistance = distance
            }
          }
          if (nearest !== nearWorkRef.current) {
            nearWorkRef.current = nearest
            setNearWork(nearest)
          }
        }

        if (clock.elapsedTime - lastHudUpdate > 0.15) {
          lastHudUpdate = clock.elapsedTime
          audioRef.current?.update({ ...weather, inside: insideRef.current })
          setWeatherInfo((previous) => (previous.clock === weather.clock && previous.label === weather.label && previous.phase === weather.phase
            ? previous
            : { phase: weather.phase, label: weather.label, icon: weather.icon, clock: weather.clock }))
          setIsWalking(travel > 0)
          if (!insideRef.current && infoOpenRef.current) setDistance(Math.floor(Math.hypot(player.x - startPoint.x, player.z - startPoint.z)))

          let closest = null
          let closestDistance = 5.2
          if (!insideRef.current && !transitionRef.current) {
            const forwardDirection = new THREE.Vector3(-Math.sin(player.yaw), 0, -Math.cos(player.yaw))
            for (const button of buttons) {
              const point = button.userData.bellPosition
              const dx = point.x - player.x
              const dz = point.z - player.z
              const distance = Math.hypot(dx, dz)
              const facing = (dx * forwardDirection.x + dz * forwardDirection.z) / Math.max(distance, 0.01)
              if (distance < closestDistance && facing > 0.18) {
                closest = button
                closestDistance = distance
              }
            }
          }

          if (closest) {
            projectedPosition.copy(closest.userData.bellPosition).project(camera)
            const bounds = canvas.getBoundingClientRect()
            const prompt = {
              id: closest.userData.house.id,
              title: closest.userData.house.shortName,
              number: closest.userData.house.title,
              button: closest,
              x: THREE.MathUtils.clamp((projectedPosition.x + 1) * bounds.width / 2, 120, bounds.width - 120),
              y: THREE.MathUtils.clamp((1 - projectedPosition.y) * bounds.height / 2, 105, bounds.height - 96),
            }
            activeDoorRef.current = closest
            setActiveDoor((previous) => previous?.id === prompt.id
              && Math.abs(previous.x - prompt.x) < 4
              && Math.abs(previous.y - prompt.y) < 4
              ? previous
              : prompt)
          } else {
            activeDoorRef.current = null
            setActiveDoor(null)
          }
        }
      }
      render()

      return () => {
        window.cancelAnimationFrame(animation)
        window.removeEventListener('resize', resize)
        window.removeEventListener('keydown', onKeyDown)
        window.removeEventListener('keyup', onKeyUp)
        window.removeEventListener('blur', clearKeys)
        clockRef.current = null
        runtimeRef.current = null
        if (audioRef.current) {
          audioRef.current.dispose()
          audioRef.current = null
        }
        renderer.dispose()
      }
    } catch (error) {
      setTimeout(() => setSceneError(error instanceof Error ? error.message : 'La scène 3D ne peut pas être affichée.'), 0)
    }
  }, [])

  const pointerDown = (event) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return
    event.currentTarget.setPointerCapture(event.pointerId)
    dragRef.current = {
      pointerId: event.pointerId,
      type: event.pointerType,
      x: event.clientX,
      y: event.clientY,
      startX: event.clientX,
      startY: event.clientY,
      moved: false,
    }
  }

  const pointerMove = (event) => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    const dx = event.clientX - drag.x
    const dy = event.clientY - drag.y
    if (!drag.moved && Math.abs(event.clientX - drag.startX) + Math.abs(event.clientY - drag.startY) > 4) {
      drag.moved = true
      setWelcomeOpen(false)
      targetRef.current = null
    }
    playerRef.current.yaw += dx * 0.003
    playerRef.current.pitch = THREE.MathUtils.clamp(playerRef.current.pitch - dy * 0.002, -0.32, 0.32)
    dragRef.current = { ...drag, x: event.clientX, y: event.clientY }
  }

  const pointerUp = (event) => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    dragRef.current = null
    if (drag.moved) return
    const runtime = runtimeRef.current
    if (!runtime) return
    const bounds = canvasRef.current.getBoundingClientRect()
    const pointer = new THREE.Vector2(
      ((event.clientX - bounds.left) / bounds.width) * 2 - 1,
      -((event.clientY - bounds.top) / bounds.height) * 2 + 1,
    )
    if (insideRef.current) {
      // Clic sur une planche : on ouvre la fiche de l'œuvre.
      const works = runtime.interior?.works || []
      if (!works.length) return
      runtime.raycaster.setFromCamera(pointer, runtime.interior.camera)
      const workHit = runtime.raycaster.intersectObjects(works.map((work) => work.hitArea), false)[0]
      if (workHit) setFocusImage(workHit.object.userData.workIndex)
      return
    }
    runtime.raycaster.setFromCamera(pointer, runtime.camera)
    const hit = runtime.raycaster.intersectObjects(runtime.buttons, false)[0]
    if (hit?.object.userData.house) enterRef.current(hit.object)
  }

  const narration = {
    'COUCHER DE SOLEIL': 'Le soleil se couche sur le quartier, les lampes s’allument…',
    SOIR: 'Le soir tombe, les fenêtres brillent dans la rue.',
    'FIN DE JOURNÉE': 'Une douce lumière de fin de journée sur le quartier.',
    SOLEIL: 'Le soleil réchauffe la ruelle.',
    'CIEL ÉTOILÉ': 'Les étoiles s’allument une à une…',
    'VENT & FEUILLES': 'Le vent fait danser les feuilles…',
    NUAGEUX: 'De gros nuages passent sur les toits.',
    PLUIE: 'Il pleut sur la ruelle…',
  }[weatherInfo.label] || ''
  const content = currentHouse?.content
  const legacyBlocks = [
    ...(content?.paragraphs || []).map((text) => ({ type: 'text', text })),
    ...(content?.images || []).map((image) => ({ type: 'image', ...image })),
  ]
  const storyBlocks = content?.blocks?.length ? content.blocks : legacyBlocks
  const textBlocks = storyBlocks.filter((block) => block.type !== 'image')
  const imageBlocks = storyBlocks.filter((block) => block.type === 'image')
  const hasStoryContent = storyBlocks.length > 0
  // Une maison avec des images s'affiche en deux blocs distincts : le texte et les images.
  const isDuo = imageBlocks.length > 0
  const focusedImage = focusImage !== null ? imageBlocks[focusImage] : null
  const bookLarge = Boolean(focusedImage?.book) && bookLargeSrc === focusedImage.src
  const stepFocus = (direction) => setFocusImage((index) => (index === null ? null : (index + direction + imageBlocks.length) % imageBlocks.length))
  // Fermer une fiche ramène dans la pièce (pas de nouveau pop-up par-dessus).
  const closeFocus = () => {
    autoOpenRef.current = null
    setMoreSrc(null)
    setFocusImage(null)
    setStoryCollapsed(true)
  }
  focusRef.current = focusedImage ? { close: closeFocus, step: stepFocus } : null

  // Le menu rond se referme quand on clique ailleurs.
  useEffect(() => {
    if (!infoOpen) return undefined
    const close = (event) => { if (!infoRef.current?.contains(event.target)) setInfoOpen(false) }
    window.addEventListener('pointerdown', close)
    return () => window.removeEventListener('pointerdown', close)
  }, [infoOpen])

  // Quel tutoriel montrer maintenant ? Chacun ne s'affiche qu'à la première fois (ou sur demande).
  const tutorialContext = focusedImage ? 'oeuvre' : currentHouse ? 'maison' : 'rue'
  // Dans une maison dont le texte va s'ouvrir tout seul, on attend qu'il soit ouvert.
  const tutorialReady = !introOpen && !isEntering && !fade && !houseListOpen && (tutorialContext !== 'maison' || !storyCollapsed || !autoOpenRef.current)
  const activeTutorial = tutorialReady && !tutoDone[tutorialContext] ? tutorialContext : null
  const finishTutorial = useCallback(() => {
    setTutoDone((done) => ({ ...done, [tutorialContext]: true }))
    if (tutorialContext === 'rue') setWelcomeOpen(false)
  }, [tutorialContext])
  const replayTutorial = () => {
    setInfoOpen(false)
    setTutoDone((done) => ({ ...done, [tutorialContext]: false }))
  }

  const toggleEasyRead = () => {
    setEasyRead((value) => {
      try {
        window.localStorage?.setItem('sunny-side-easy-read', value ? 'off' : 'on')
      } catch {
        // Stockage indisponible : le réglage vaut pour la visite en cours.
      }
      return !value
    })
  }

  // Petite phrase qui accompagne la visite : ce qu'on peut faire, selon l'endroit où l'on est.
  const guide = (() => {
    if (introOpen || isEntering || fade || focusImage !== null) return null
    if (houseListOpen) return <>Clique sur une maison : tu arrives directement devant sa porte.</>
    if (currentHouse) {
      if (!isDuo) return <>Fais défiler le texte pour tout lire · <kbd>Échap</kbd> pour sortir de la maison.</>
      if (!storyCollapsed) return <>Lis le texte, puis <b>Passer aux œuvres</b> · <kbd>Échap</kbd> pour sortir de la maison.</>
      if (nearWork !== null) return <>Appuie sur <kbd>E</kbd> ou clique sur la planche pour voir l’œuvre.</>
      return <>Avance avec <kbd>Z</kbd><kbd>Q</kbd><kbd>S</kbd><kbd>D</kbd> et clique sur une planche pour voir l’œuvre · <kbd>Échap</kbd> pour sortir.</>
    }
    if (welcomeOpen && !activeTutorial) return null
    if (activeDoor) return <>Appuie sur <kbd>E</kbd> ou clique sur la bulle pour entrer.</>
    return <>Avance avec <kbd>Z</kbd><kbd>Q</kbd><kbd>S</kbd><kbd>D</kbd>, glisse la souris pour regarder, approche-toi d’une porte pour sonner.</>
  })()

  return (
    <main className={`game-shell ${!controlsVisible ? 'hud-collapsed' : ''}`}>
      <canvas
        ref={canvasRef}
        className="world-canvas"
        aria-label="Ruelle d’automne en 3D, vue à la première personne"
        onPointerDown={pointerDown}
        onPointerMove={pointerMove}
        onPointerUp={pointerUp}
        onPointerCancel={() => { dragRef.current = null }}
      />

      <header className="topbar">
        <div className="brand">
          <span className="brand-monogram">C</span>
          <span><strong>CRÉA'STORY</strong><small>LA BD À L’ÈRE DU NUMÉRIQUE</small></span>
        </div>
        <div className="header-actions">
          {!currentHouse && !isEntering && (
            <button
              className={`houses-toggle ${houseListOpen ? 'is-open' : ''}`}
              onClick={() => setHouseListOpen((open) => !open)}
              aria-expanded={houseListOpen}
              aria-label="Ouvrir la liste des maisons"
            >
              <span aria-hidden="true">✦</span><strong>CHOISIR UNE MAISON</strong>
            </button>
          )}
          {/* Réglages secondaires : de petits boutons ronds qui se déroulent au clic */}
          <div className={`round-pop ${infoOpen ? 'is-open' : ''}`} ref={infoRef}>
            <button
              className="round-button info-round"
              onClick={() => setInfoOpen((open) => !open)}
              aria-expanded={infoOpen}
              aria-controls="hud-info"
              aria-label={`Heure et météo : ${weatherInfo.clock}, ${weatherInfo.label.toLowerCase()}`}
              title="Heure, météo et parcours"
            >
              <span aria-hidden="true">{weatherInfo.icon}</span>
              <small aria-hidden="true">{weatherInfo.clock}</small>
              <span className="round-caption" aria-hidden="true">MÉTÉO</span>
            </button>
            {infoOpen && (
              <div className="round-drop" id="hud-info" role="group" aria-label="Heure, météo et parcours">
                <div className="round-drop-time">
                  <b>{weatherInfo.clock}</b>
                  <span>{weatherInfo.phase.charAt(0) + weatherInfo.phase.slice(1).toLowerCase()} · {weatherInfo.label.toLowerCase()}</span>
                </div>
                <p className="round-drop-text" aria-live="polite">{narration}</p>
                <div className="light-modes" role="radiogroup" aria-label="Lumière du quartier">
                  {lightModes.map((mode) => (
                    <button
                      key={mode.id}
                      role="radio"
                      aria-checked={lightMode === mode.id}
                      className={`light-mode ${lightMode === mode.id ? 'is-on' : ''}`}
                      onClick={() => chooseLight(mode.id)}
                    >
                      <strong>{mode.label}</strong><small>{mode.hint}</small>
                    </button>
                  ))}
                </div>
                {!currentHouse && <p className="round-drop-distance">Distance parcourue <b>{String(Math.max(distance, 0)).padStart(2, '0')} m</b></p>}
              </div>
            )}
          </div>
          <button className="round-button help-round" onClick={replayTutorial} aria-label="Revoir l’aide" title="Revoir l’aide">
            <span className="round-icon" aria-hidden="true">?</span>
            <span className="round-caption" aria-hidden="true">AIDE</span>
          </button>
          <button
            className={`round-button audio-round ${audioEnabled ? 'is-on' : ''}`}
            onClick={toggleAudio}
            aria-pressed={audioEnabled}
            aria-label={audioEnabled ? 'Désactiver le son d’ambiance' : 'Activer le son d’ambiance'}
          >
            <span className="round-icon" aria-hidden="true">{audioEnabled ? '♫' : '♪'}</span>
            <span className="round-caption" aria-hidden="true">{audioEnabled ? 'SON ON' : 'SON'}</span>
            {audioEnabled && <span className="audio-bars" aria-hidden="true"><i /><i /><i /></span>}
          </button>
        </div>
      </header>

      <div className="aim" aria-hidden="true"><i /><i /></div>

      {introOpen && (
        <div className="intro-screen" role="dialog" aria-modal="true" aria-labelledby="intro-title" onClick={closeIntro}>
          <div className="intro-card">
            <p className="intro-kicker">Projet de fin d’études · Célia Guérin</p>
            <h1 id="intro-title" className="intro-title">Créa'<em>Story</em></h1>
            <p className="intro-subtitle">La bande dessinée à l’ère du numérique</p>
            <div className="intro-about">
              <p>Bienvenue dans mon <strong>web-documentaire</strong> : un site qu’on explore pour découvrir mes recherches de projet de fin d’études.</p>
              <p>Il prend la forme d’un petit quartier : un rond-point et trois rues, une par grand thème. <mark>Chaque maison est une partie de mes recherches</mark> : on y entre, on lit, puis on découvre les œuvres qui m’ont aidée.</p>
            </div>
            <button className="intro-start" onClick={closeIntro} autoFocus>
              ENTRER DANS LA RUELLE <strong aria-hidden="true">➜</strong>
            </button>
          </div>
        </div>
      )}

      {welcomeOpen && !introOpen && !houseListOpen && !currentHouse && !activeTutorial && (
        <section className="welcome-panel" aria-label="Bienvenue">
          <button className="welcome-close" onClick={() => setWelcomeOpen(false)} aria-label="Fermer le message">×</button>
          <span className="comic-note" aria-hidden="true">SALUT !</span>
          <p className="section-label">Projet de fin d’études</p>
          <div className="speech-bubble">
            <p className="bubble-kicker">Bienvenue, voisin·e !</p>
            <h1>Créa'<em>Story</em></h1>
            <p className="welcome-tagline">La bande dessinée à l’ère du numérique</p>
          </div>
          <div className="intro">
            <p className="intro-steps">{houses.length} maisons : les {houses.length - 1} parties de ma présentation et les sources. Sonne à la porte qui t’intrigue !</p>
          </div>
          <button className="welcome-cta" onClick={() => setHouseListOpen(true)}>
            <span>C’EST PARTI !</span><strong aria-hidden="true">➜</strong>
          </button>
          <div className="welcome-footnote"><span>ou promène-toi librement avec ZQSD</span><i aria-hidden="true">✦</i></div>
        </section>
      )}

      {houseListOpen && (
        <section className="house-picker" aria-label="Choisir une maison">
          <div className="picker-heading">
            <div><p className="section-label">Sommaire · {houses.length} portes</p><h2>Où va-t-on ?</h2></div>
            <button onClick={() => setHouseListOpen(false)} aria-label="Fermer la liste">×</button>
          </div>
          <p className="picker-intro">Choisis une maison et je t’y emmène en quelques secondes.</p>
          <div className="house-picker-list">
            {streets.map((street, streetIndex) => (
              <div key={street.id} className="picker-street" role="group" aria-label={`${street.name} : ${street.theme}`}>
                <p className={`picker-street-name is-street-${streetIndex}`}><strong>{street.name}</strong><small>{street.theme}</small></p>
                {houses.filter((house) => house.street === streetIndex).map((house) => (
                  <button key={house.id} onClick={() => goToHouse(house)}>
                    <span className="picker-number">{String(house.number).padStart(2, '0')}</span>
                    <span className="picker-copy"><strong>{house.shortName}</strong><small>{house.name === house.shortName ? house.title : `${house.title} · ${house.name}`}</small></span>
                    <span className="picker-arrow" aria-hidden="true">➜</span>
                  </button>
                ))}
              </div>
            ))}
          </div>
          <p className="picker-footnote">Tu arrives directement devant la porte, puis tu entres dans la maison.</p>
        </section>
      )}

      {activeDoor && !currentHouse && (
        <button
          className="door-hint"
          style={{ left: `${activeDoor.x}px`, top: `${activeDoor.y}px` }}
          onClick={() => enterRef.current(activeDoor.button)}
          aria-label={`Cliquer sur la sonnette de ${activeDoor.title} pour entrer`}
        >
          <span className="door-hint-icon" aria-hidden="true">🔔</span>
          <span><small>DING DONG ?</small><strong>{activeDoor.title}</strong><em>{activeDoor.number} · clique ou appuie sur <kbd>E</kbd></em></span>
        </button>
      )}

      {guide && <p className="guide" role="status"><span className="guide-icon" aria-hidden="true">?</span><span>{guide}</span></p>}

      {currentHouse && storyCollapsed && (
        // Pendant l'exploration, pas d'encadré qui cache la pièce : seulement les deux boutons utiles.
        <nav className="house-actions is-exploring" aria-label={`Exploration de la pièce : ${content?.title || currentHouse.title}`}>
          <button className="house-action is-primary story-mini-read" onClick={() => { autoOpenRef.current = null; setStoryCollapsed(false) }}>
            <span aria-hidden="true">📖</span> LIRE LE TEXTE
          </button>
          <button className="house-action is-exit story-mini-exit" onClick={exitHouse}>
            <span aria-hidden="true">⟵</span> SORTIR DE LA MAISON <kbd>ÉCHAP</kbd>
          </button>
        </nav>
      )}

      {currentHouse && storyCollapsed && nearWork !== null && imageBlocks[nearWork] && focusImage === null && (
        <button className="door-hint work-hint" onClick={() => setFocusImage(nearWork)}>
          <span className="work-hint-index" aria-hidden="true">{nearWork + 1}</span>
          <span><small>ŒUVRE N° {nearWork + 1}</small><strong>{imageBlocks[nearWork].title || imageBlocks[nearWork].caption}</strong><em>clique ou appuie sur <kbd>E</kbd></em></span>
        </button>
      )}

      {currentHouse && !storyCollapsed && (
        <section className={`house-story ${isDuo ? 'is-duo' : ''} ${storyExpanded && !isDuo ? 'is-expanded' : ''} ${easyRead ? 'easy-read' : ''}`} aria-label={`Intérieur de ${currentHouse.title}`}>
          <div className="story-part part-text">
            <p className="section-label">{storyExpanded || isDuo ? `${currentHouse.title} · ${currentHouse.room.room}` : currentHouse.title}</p>
            {hasStoryContent && !isDuo && (
              <button className="story-expand" onClick={() => setStoryExpanded((expanded) => !expanded)} aria-expanded={storyExpanded}>
                {storyExpanded ? 'RÉDUIRE ⤡' : 'LIRE EN GRAND ⤢'}
              </button>
            )}
            {content?.chapter && <span className="story-chapter">{content.chapter}</span>}
            <h2>{content?.title || currentHouse.room.room}</h2>
            {hasStoryContent && (
              <div className="story-tools" role="group" aria-label="Aide à la lecture">
                <button className={`tool-easy ${easyRead ? 'is-on' : ''}`} onClick={toggleEasyRead} aria-pressed={easyRead} title="Police plus grande et plus lisible">
                  <span aria-hidden="true">Aa</span>TEXTE LISIBLE
                </button>
              </div>
            )}
            {hasStoryContent ? (
              <div className="story-text">
                  {textBlocks.map((block, index) => {
                    const key = `${currentHouse.id}-block-${index}`
                    if (block.type === 'heading') return <h3 key={key}>{block.text}</h3>
                    if (block.type === 'list') {
                      return (
                        <ul key={key} className="story-list">
                          {block.items.map((item, itemIndex) => <li key={`${key}-${itemIndex}`}>{renderRichText(item)}</li>)}
                        </ul>
                      )
                    }
                    if (block.type === 'definition') {
                      return (
                        <div key={key} className="story-definition">
                          <span className="story-definition-tag">Définition</span>
                          <dfn>{block.term}</dfn>
                          <p>{renderRichText(block.text)}</p>
                        </div>
                      )
                    }
                    if (block.type === 'question') {
                      return (
                        <div key={key} className="story-question speech-bubble">
                          <strong>{block.title}</strong>
                          <p>{renderRichText(block.text)}</p>
                        </div>
                      )
                    }
                    return <p key={key}>{renderRichText(block.text)}</p>
                  })}
              </div>
            ) : (
              <p className="story-placeholder speech-bubble">Cet espace accueillera bientôt votre texte et vos images.</p>
            )}
            <button className="story-exit" onClick={exitHouse}>RETOUR DANS LA RUELLE ! <kbd>ÉCHAP</kbd></button>
          </div>
        </section>
      )}

      {/* Les sorties restent toujours visibles au-dessus du texte de la maison */}
      {currentHouse && !storyCollapsed && !focusedImage && (
        <nav className="house-actions" aria-label="Que faire ensuite ?">
          {isDuo && (
            <button className="house-action is-primary" onClick={() => setFocusImage(0)}>
              PASSER AUX ŒUVRES <span aria-hidden="true">➜</span>
            </button>
          )}
          <button className="house-action is-explore" onClick={() => { autoOpenRef.current = null; setStoryCollapsed(true) }}>
            <span aria-hidden="true">👀</span> EXPLORER LA PIÈCE
          </button>
          <button className="house-action is-exit" onClick={exitHouse}>
            <span aria-hidden="true">⟵</span> SORTIR DE LA MAISON <kbd>ÉCHAP</kbd>
          </button>
        </nav>
      )}

      {currentHouse && focusedImage && (
        <div className="image-focus" role="dialog" aria-modal="true" aria-labelledby="work-title" onClick={closeFocus}>
          <article className={`work-card ${focusedImage.embed ? 'has-embed' : ''} ${focusedImage.book ? 'has-book' : ''} ${focusedImage.book?.ratio > 1 ? 'is-landscape-book' : ''} ${focusedImage.book && bookLarge ? 'is-book-large' : ''}`} onClick={(event) => event.stopPropagation()}>
            <figure className={`work-card-image ${focusedImage.video ? 'has-video' : ''} ${focusedImage.book ? 'has-flipbook' : ''}`}>
              {focusedImage.embed ? (
                <div className="work-card-embed">
                  <div className="work-card-embed-bar" aria-hidden="true"><i /><i /><i /><span>{focusedImage.embed.replace(/^https?:\/\//, '')}</span></div>
                  <iframe
                    key={focusedImage.embed}
                    src={focusedImage.embed}
                    title={`Site web : ${focusedImage.title || focusedImage.caption}`}
                    sandbox="allow-scripts allow-same-origin allow-popups allow-forms"
                    loading="lazy"
                  />
                </div>
              ) : focusedImage.video ? (
                <div className="work-card-video">
                  <iframe
                    key={focusedImage.video}
                    src={`https://www.youtube-nocookie.com/embed/${focusedImage.video}?autoplay=1&mute=1&loop=1&playlist=${focusedImage.video}&rel=0&modestbranding=1&playsinline=1`}
                    title={`Vidéo : ${focusedImage.title || focusedImage.caption}`}
                    allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
                    allowFullScreen
                  />
                </div>
              ) : focusedImage.book ? (
                <Book key={focusedImage.src} work={focusedImage} controlRef={flipRef} large={bookLarge} onToggleLarge={() => setBookLargeSrc(bookLarge ? null : focusedImage.src)} />
              ) : (
                <img src={focusedImage.src} alt={focusedImage.alt || ''} />
              )}
              <figcaption>{focusedImage.caption}{(focusedImage.book?.credit || focusedImage.credit) && <small>{focusedImage.book?.credit || focusedImage.credit}</small>}</figcaption>
            </figure>
            <div className="work-card-text">
              <span className="image-focus-count">ŒUVRE N° {focusImage + 1} / {imageBlocks.length}</span>
              <h2 id="work-title">{focusedImage.title || focusedImage.caption}</h2>
              {focusedImage.meta && <p className="work-card-meta">{focusedImage.meta}</p>}
              {focusedImage.about && <p className="work-card-about">{focusedImage.about}</p>}
              {focusedImage.points?.length > 0 && (
                <dl className="work-card-points">
                  {focusedImage.points.map((point) => (
                    <div key={point.term}><dt>{point.term}</dt><dd>{point.text}</dd></div>
                  ))}
                </dl>
              )}
              {focusedImage.more?.length > 0 && (moreSrc === focusedImage.src ? (
                <div className="work-card-more" id="work-more">
                  {focusedImage.more.map((text) => <p key={text}>{text}</p>)}
                  <button className="work-card-more-toggle is-open" onClick={() => setMoreSrc(null)} aria-expanded="true" aria-controls="work-more">RÉDUIRE ▲</button>
                </div>
              ) : (
                <button className="work-card-more-toggle" onClick={() => setMoreSrc(focusedImage.src)} aria-expanded="false" aria-controls="work-more">EN SAVOIR PLUS ▼</button>
              ))}
              {focusedImage.link && (
                <a className="work-card-link" href={focusedImage.link} target="_blank" rel="noopener noreferrer">VOIR LE SITE ↗</a>
              )}
            </div>
          </article>
          {imageBlocks.length > 1 && (
            <>
              <button className="image-focus-nav is-prev" onClick={(event) => { event.stopPropagation(); stepFocus(-1) }} aria-label="Œuvre précédente">‹</button>
              <button className="image-focus-nav is-next" onClick={(event) => { event.stopPropagation(); stepFocus(1) }} aria-label="Œuvre suivante">›</button>
            </>
          )}
          <div className="image-focus-actions" onClick={(event) => event.stopPropagation()}>
            <button className="image-focus-exit" onClick={() => { setFocusImage(null); exitHouse() }}>⟵ SORTIR DE LA MAISON</button>
            <button className="image-focus-close" onClick={closeFocus} autoFocus>✕ FERMER L’ŒUVRE <kbd>ÉCHAP</kbd></button>
          </div>
        </div>
      )}

      {isEntering && (
        <div className="entry-copy">
          <span className="entry-burst" aria-hidden="true">TOC TOC !</span>
          <strong>{enteringTitle}</strong>
          <small>La porte s’ouvre…</small>
        </div>
      )}
      {fade === 'cut' && (
        <div className="transition-fade is-cut" aria-hidden="true">
          <span className="cut-caption">{enteringTitle}</span>
        </div>
      )}
      {fade && fade !== 'cut' && <div className="transition-fade" aria-hidden="true" />}
      {sceneError && <div className="error-message" role="alert">La scène 3D ne peut pas être affichée : {sceneError}</div>}
      {audioError && <div className="error-message" role="status">{audioError}</div>}

      <footer className={`bottom-hud ${controlsVisible ? 'is-expanded' : 'is-collapsed'} ${controlsClosing ? 'is-closing' : ''}`} hidden={Boolean(currentHouse && !storyCollapsed && (storyExpanded || isDuo))}>
        <div className="walking-state" hidden={!controlsVisible}><span className={isWalking ? 'moving' : ''} />{currentHouse ? 'À L’INTÉRIEUR' : isWalking ? 'EN PROMENADE' : 'EXPLORATION LIBRE'}</div>
        <div id="movement-controls" className="movement-tools" hidden={!controlsVisible}>
          <div className="keyboard-hint">
            <span className="hint-row"><kbd>Z</kbd><kbd>Q</kbd><kbd>S</kbd><kbd>D</kbd><span>se déplacer</span></span>
            <span className="hint-row"><kbd className="wide">SHIFT</kbd><span>courir</span></span>
            <span className="hint-row"><kbd className="wide">SOURIS</kbd><span>glisser pour regarder</span></span>
          </div>
          <div className="touch-controls">
            <div className="direction-pad" role="group" aria-label="Se déplacer dans le quartier">
              <span />
              <button onPointerDown={controlDown('arrowup')} onPointerUp={controlUp('arrowup')} onPointerCancel={controlUp('arrowup')} aria-label="Avancer">↑</button>
              <span />
              <button onPointerDown={controlDown('q')} onPointerUp={controlUp('q')} onPointerCancel={controlUp('q')} aria-label="Aller à gauche">←</button>
              <span className="pad-center" aria-hidden="true">✦</span>
              <button onPointerDown={controlDown('d')} onPointerUp={controlUp('d')} onPointerCancel={controlUp('d')} aria-label="Aller à droite">→</button>
              <span />
              <button onPointerDown={controlDown('arrowdown')} onPointerUp={controlUp('arrowdown')} onPointerCancel={controlUp('arrowdown')} aria-label="Reculer">↓</button>
              <span />
            </div>
            <div className="pace-controls" role="group" aria-label="Choisir une vitesse">
              <button className={`pace-toggle ${fastWalk ? 'is-on' : ''}`} onClick={toggleFastWalk} aria-pressed={fastWalk}>
                <span>ALLURE</span><strong>{fastWalk ? 'MARCHE RAPIDE' : 'MARCHE'}</strong><small>{fastWalk ? '5,6 m/s' : '3,6 m/s'}</small>
              </button>
              <button
                className="sprint-control"
                onPointerDown={controlDown('shift')}
                onPointerUp={controlUp('shift')}
                onPointerCancel={controlUp('shift')}
                aria-label="Maintenir pour sprinter à 8 mètres par seconde"
              >
                <span>MAINTENIR</span><strong>COURIR</strong><small>8 m/s</small>
              </button>
            </div>
          </div>
          <div className="chapter"><small>MAISONS À VISITER</small><strong>{String(houses.length).padStart(2, '0')}</strong></div>
        </div>
        <button
          className={`round-button controls-toggle ${controlsVisible ? 'is-open' : ''}`}
          onClick={toggleControls}
          aria-expanded={controlsVisible && !controlsClosing}
          aria-controls="movement-controls"
          aria-label={controlsVisible ? 'Masquer les commandes' : 'Afficher les commandes'}
        >
          <span className="round-icon" aria-hidden="true">
            {controlsVisible ? '×' : (
              <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3" />
              </svg>
            )}
          </span>
          <span className="round-caption" aria-hidden="true">{controlsVisible ? 'FERMER' : 'COMMANDES'}</span>
        </button>
      </footer>

      {activeTutorial && <Tutorial key={activeTutorial} kind={activeTutorial} onDone={finishTutorial} controlRef={tutorialRef} />}
      {/* Mention discrète, toujours visible : les visuels du site ont été réalisés avec l'aide de l'IA. */}
      <p className="ai-credit">Visuels assistés par IA</p>
    </main>
  )
}

export default App
