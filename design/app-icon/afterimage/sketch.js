const size = 1024
const grid = document.querySelector('main')
const input = document.querySelector('#seed')
const seed = Number(new URLSearchParams(location.search).get('seed') ?? 0)
const weights = [
  ['Fine', 62, 0.56, 0.78],
  ['Classic', 105, 0.89, 1],
  ['Bold', 151, 0.98, 0.86],
]
const backgrounds = [
  ['Midnight', [8.7, 11.6, 24.65], [3.9, 5.2, 11.05], (x, y) => y],
  ['Cobalt', [5, 14, 49], [36, 78, 213], (x, y) => (1 - y) ** 2],
  ['Ember', [24, 10, 32], [158, 41, 65], (x, y) => (0.32 * x + 0.68 * y) ** 2.5],
]
const inks = [
  [-42, -51, [68, 101, 233]],
  [-17, -16, [9, 146, 104]],
  [13, 22, [241, 172, 75]],
  [42, 51, [224, 49, 49]],
].map(([x, y, rgb]) => [x, y, rgb.map(c => (c / Math.max(...rgb)) ** 1.85)])

function gesture(p, variation) {
  const points = [
    [670, 308], [485, 227], [128, 427], [121, 624],
    [115, 834], [536, 832], [760, 658],
    [1010, 464], [898, 200], [634, 208],
    [476, 210], [312, 272], [209, 367],
  ].map(point => point.map(v => v - 512 + variation * p.random(-28, 28)))
  const path = []
  for (let i = 0; i < points.length - 1; i += 3) {
    const segment = points.slice(i, i + 4)
    for (let j = 0; j < 150; j++) {
      const t = j / 150
      const [x, y] = [0, 1].map(axis => p.bezierPoint(...segment.map(pt => pt[axis]), t))
      const [dx, dy] = [0, 1].map(axis => p.bezierTangent(...segment.map(pt => pt[axis]), t))
      const u = path.length / 600
      const pressure = (0.84 + 0.14 * Math.sin(11*u) + 0.09 * Math.cos(23*u)) * (1 - 0.44 * u**12)
      const normal = pressure / Math.hypot(dx, dy)
      path.push([x, y, -dy * normal, dx * normal])
    }
  }
  return path
}

function marker(p, path, width, tilt, scale) {
  const g = p.createGraphics(size, size)
  g.translate(512, 512)
  g.rotate(tilt)
  g.noFill()
  g.strokeCap(p.SQUARE)
  g.strokeWeight(2)
  for (let i = 0; i < 220; i++) {
    const f = i / 219 - 0.5
    const start = Math.floor(p.random(9) + 10 * Math.abs(f))
    const end = Math.min(path.length, path.length - Math.floor(p.random(19) + 22*f))
    g.stroke(255, p.random(Math.abs(f) > 0.44 ? 90 : 170, 255))
    g.beginShape()
    for (let j = start; j < end; j++) {
      const [x, y, nx, ny] = path[j]
      g.vertex(x * scale + nx * width * f, y * scale + ny * width * f)
    }
    g.endShape()
  }
  return g
}

// All four inks share one felt-tip impression and its soft halo.
function illuminate(p, stroke, separation, gain) {
  const halo = p.createGraphics(size, size)
  const ctx = halo.drawingContext
  ctx.globalCompositeOperation = 'lighter'
  for (const [radius, opacity] of [[14, 0.19], [64, 0.23], [145, 0.12]]) {
    ctx.filter = `blur(${radius}px)`
    ctx.globalAlpha = opacity
    ctx.drawImage(stroke.canvas, 0, 0)
  }
  stroke.loadPixels()
  halo.loadPixels()
  const light = new Float32Array(size * size * 4)
  for (const [dx, dy, rgb] of inks) {
    const ox = Math.round(dx * separation)
    const oy = Math.round(dy * separation)
    for (let y = Math.max(0, -oy); y < Math.min(size, size - oy); y++) {
      for (let x = Math.max(0, -ox); x < Math.min(size, size - ox); x++) {
        const i = 4 * (y * size + x)
        const dest = i + 4 * (oy * size + ox)
        const alpha = stroke.pixels[i + 3] / 255
        const intensity = 0.94 * alpha + gain * halo.pixels[i + 3] / 255
        for (let k = 0; k < 3; k++) {
          light[dest + k] += intensity * rgb[k]
          light[dest + 3] += alpha * rgb[k]
        }
      }
    }
  }
  stroke.remove()
  halo.remove()
  return light
}

function tile(light, [, from, to, gradient]) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')
  const image = ctx.createImageData(size, size)
  const rgb = [0, 0, 0]
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = 4 * (y * size + x)
      const t = gradient(x / size, y / size)
      for (let k = 0; k < 3; k++) {
        rgb[k] = light[i + k] + (from[k] + t * (to[k] - from[k])) / 255
      }
      // Compress highlights without losing the colored fringes at crossings.
      const peak = Math.max(1, rgb[0], rgb[1], rgb[2]) ** 0.78
      const white = Math.max(0, light[i + 3] - 3.65) * 0.13
      for (let k = 0; k < 3; k++) image.data[i + k] = 255 * (rgb[k] / peak + white)
      image.data[i + 3] = 255
    }
  }
  ctx.putImageData(image, 0, 0)
  return canvas
}

if (window.p5) new p5(p => {
  p.setup = () => {
    p.noCanvas()
    p.pixelDensity(1)
    document.querySelector('#next').onclick = () => {
      location.search = `?seed=${(seed + 1) >>> 0}`
    }
    if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) {
      grid.textContent = 'Enter a whole seed from 0 to 4294967295.'
      return
    }
    input.value = seed
    p.randomSeed(seed)
    const variation = seed === 0 ? 0 : 1
    const path = gesture(p, variation)
    const tilt = variation * p.random(-0.28, 0.28)
    const width = 1 + variation * p.random(-0.2, 0.2)
    const spread = 1 + variation * p.random(-0.32, 0.32)
    const glow = 1 + variation * p.random(-0.55, 0.85)
    grid.replaceChildren()
    const buttons = Array.from({length: 9}, () => grid.appendChild(document.createElement('button')))
    weights.forEach(([weight, w, separation, gain], col) => {
      const scale = (weight === 'Bold' ? 0.87 : 0.925) - variation * 0.065
      const stroke = marker(p, path, w * width, tilt, scale)
      const light = illuminate(p, stroke, separation * spread, gain * glow)
      backgrounds.forEach((bg, row) => {
        const code = 'ABC'[row] + (col + 1)
        const canvas = tile(light, bg)
        const button = buttons[row * 3 + col]
        button.append(canvas, `${code} · ${bg[0]} / ${weight}`)
        button.onclick = () => p.saveCanvas(canvas, `afterimage-${seed}-${code}`, 'png')
      })
    })
  }
})
