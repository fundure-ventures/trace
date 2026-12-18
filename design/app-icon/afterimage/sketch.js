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

function fibers(p, texture) {
  return Array.from({ length: 220 }, (_, i) => {
    const f = i / 219 - 0.5
    const start = Math.floor(texture * (p.random(9) + 10 * Math.abs(f)))
    const trim = Math.max(0, Math.floor(texture * (p.random(19) + 22 * f)))
    const opacity = p.random(Math.abs(f) > 0.44 ? 90 : 170, 255)
    return { f, start, trim, alpha: Math.max(0, 255 - texture * (255 - opacity)) }
  })
}

function marker(p, path, width, tilt, scale, strands, size) {
  const g = p.createGraphics(size, size)
  g.scale(size / 1024)
  g.translate(512, 512)
  g.rotate(tilt)
  g.noFill()
  g.strokeCap(p.SQUARE)
  g.strokeWeight(2)
  for (const { f, start, trim, alpha } of strands) {
    g.stroke(255, alpha)
    g.beginShape()
    for (let j = start; j < path.length - trim; j++) {
      const [x, y, nx, ny] = path[j]
      g.vertex(x * scale + nx * width * f, y * scale + ny * width * f)
    }
    g.endShape()
  }
  return g
}

// All four inks share one felt-tip impression and its soft halo.
function illuminate(p, stroke, separation, gain) {
  const size = stroke.width
  const halo = p.createGraphics(size, size)
  const ctx = halo.drawingContext
  ctx.globalCompositeOperation = 'lighter'
  for (const [radius, opacity] of [[14, 0.19], [64, 0.23], [145, 0.12]]) {
    ctx.filter = `blur(${radius * size / 1024}px)`
    ctx.globalAlpha = opacity
    ctx.drawImage(stroke.canvas, 0, 0)
  }
  stroke.loadPixels()
  halo.loadPixels()
  const light = new Float32Array(size * size * 4)
  for (const [dx, dy, rgb] of inks) {
    const ox = Math.round(dx * separation * size / 1024)
    const oy = Math.round(dy * separation * size / 1024)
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

function dotGrid(size, { dotOpacity, dotSize, dotSpacing }) {
  if (!dotOpacity) return null
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')
  ctx.scale(size / 1024, size / 1024)
  ctx.globalAlpha = dotOpacity
  const start = 512 % dotSpacing - dotSpacing
  for (let y = start; y < 1024 + dotSize; y += dotSpacing) {
    for (let x = start; x < 1024 + dotSize; x += dotSpacing) {
      ctx.beginPath()
      ctx.arc(x, y, dotSize / 2, 0, 2 * Math.PI)
      ctx.fill()
    }
  }
  return ctx.getImageData(0, 0, size, size).data
}

function tile(light, [, from, to, gradient], size, dots, brightness) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')
  const image = ctx.createImageData(size, size)
  const rgb = [0, 0, 0]
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = 4 * (y * size + x)
      const t = gradient(x / size, y / size)
      const dot = dots ? dots[i + 3] / 255 * Math.max(0, 1 - light[i + 3]) : 0
      for (let k = 0; k < 3; k++) {
        const base = brightness * (from[k] + t * (to[k] - from[k])) / 255
        rgb[k] = light[i + k] + base + dot * (1 - base)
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

const controls = {
  shape: [1, 0, 2, 0.01],
  tilt: [0, -90, 90, 1],
  thickness: [1, 0.4, 1.6, 0.01],
  texture: [1, 0, 3, 0.01],
  colorSeparation: [1, 0, 2, 0.01],
  glow: [1, 0, 3, 0.01],
  backgroundBrightness: [1, 0, 3, 0.05],
  dotOpacity: [0, 0, 0.5, 0.01],
  dotSize: [8, 2, 20, 1],
  dotSpacing: [56, 24, 128, 1],
}

function render(p, values, exportIndex) {
  const exporting = exportIndex !== undefined
  const size = exporting ? 1024 : 320
  const dots = dotGrid(size, values)
  p.randomSeed(seed)
  const variation = seed === 0 ? 0 : 1
  const path = gesture(p, variation + values.shape - 1)
  const tilt = variation * p.random(-0.28, 0.28) + p.radians(values.tilt)
  const width = (1 + variation * p.random(-0.2, 0.2)) * values.thickness
  const spread = (1 + variation * p.random(-0.32, 0.32)) * values.colorSeparation
  const glow = (1 + variation * p.random(-0.55, 0.85)) * values.glow
  weights.forEach(([weight, w, separation, gain], col) => {
    // Consume the same random sequence for every column during single-tile export.
    const strands = fibers(p, values.texture)
    if (exporting && col !== exportIndex % 3) return
    const scale = (weight === 'Bold' ? 0.87 : 0.925) - variation * 0.065
    const stroke = marker(p, path, w * width, tilt, scale, strands, size)
    const light = illuminate(p, stroke, separation * spread, gain * glow)
    backgrounds.forEach((bg, row) => {
      const index = row * 3 + col
      if (exporting && index !== exportIndex) return
      const code = 'ABC'[row] + (col + 1)
      const canvas = tile(light, bg, size, dots, values.backgroundBrightness)
      if (exporting) {
        p.saveCanvas(canvas, `afterimage-${seed}-${code}`, 'png')
        return
      }
      const button = grid.children[index]
      button.replaceChildren(canvas, `${code} · ${bg[0]} / ${weight}`)
      button.onclick = () => render(p, values, index)
    })
  })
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
    document.querySelector('#reset').onclick = () => location.replace(`?seed=${seed}`)
    document.querySelector('form').onsubmit = event => {
      event.preventDefault()
      location.search = `?seed=${input.value}`
    }
    grid.replaceChildren()
    for (let i = 0; i < 9; i++) grid.appendChild(document.createElement('button'))
    const params = new URLSearchParams(location.hash.slice(1))
    const config = {}
    for (const [key, [base, min, max, step]] of Object.entries(controls)) {
      const value = Number(params.get(key) ?? base)
      config[key] = [value >= min && value <= max ? value : base, min, max, step]
    }
    if (!window.DialKit) {
      render(p, Object.fromEntries(Object.entries(config).map(([key, range]) => [key, range[0]])))
      return
    }
    DialKit.createDialRoot({ position: 'top-right', defaultOpen: true })
    const dial = DialKit.createDialKit('Afterimage', config)
    let frame
    dial.subscribe(values => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const tweaks = new URLSearchParams()
        for (const key of Object.keys(controls)) {
          if (values[key] !== controls[key][0]) tweaks.set(key, values[key])
        }
        history.replaceState(null, '', `#${tweaks}`)
        render(p, values)
      })
    })
  }
})
