import type { Html } from "@effect/ui/html"
import { SPRITES, type SpriteName } from "../generated/sprites.ts"

export type { SpriteName }

type Style = Html.Style

interface Strip {
  readonly src: string
  readonly w: number
  readonly h: number
  readonly frames: number
  readonly fw: number
  readonly fh: number
}

interface Sliced {
  readonly src: string
  readonly w: number
  readonly h: number
  readonly slice: ReadonlyArray<number>
}

const meta = (name: SpriteName) => SPRITES[name] as unknown as Strip & Sliced

/** Width over height of one frame, for sizing a sprite box. */
export const aspect = (name: SpriteName): number => {
  const image = meta(name)
  return image.frames === undefined ? image.w / image.h : image.fw / image.fh
}

/**
 * An animated strip played at Tiny Swords' 10 frames a second, or a still
 * image. Pair with the `sprite` class, which runs the frames.
 */
export const sprite = (
  name: SpriteName,
  options: { readonly fps?: number; readonly delay?: string; readonly once?: boolean } = {}
): Style => {
  const image = meta(name)
  const frames = image.frames ?? 1
  return {
    backgroundImage: `url("${image.src}")`,
    aspectRatio: `${image.frames === undefined ? image.w : image.fw} / ${image.frames === undefined ? image.h : image.fh}`,
    "--frames": String(frames),
    "--dur": `${Math.round((frames * 1000) / (options.fps ?? 10))}ms`,
    "--delay": options.delay,
    "--count": options.once ? "1" : "infinite"
  }
}

/**
 * A stretchable panel cut from a nine-slice image. Each source pixel is drawn
 * `scale` units wide: pixels by default, or `cqw` to grow with the map.
 */
export const nine = (name: SpriteName, scale: number, unit: "px" | "cqw" = "px"): Style => {
  const image = meta(name)
  const [top, right, bottom, left] = image.slice as [number, number, number, number]
  const widths = [top, right, bottom, left].map((n) => `${(n * scale).toFixed(unit === "px" ? 1 : 3)}${unit}`).join(" ")
  return {
    borderStyle: "solid",
    borderWidth: widths,
    borderImage: `url("${image.src}") ${top} ${right} ${bottom} ${left} fill / ${widths} / 0 stretch`
  }
}

/** A horizontally stretchable ribbon or bar cut from a three-slice image, `height` units tall. */
export const three = (name: SpriteName, height: number, unit: "px" | "cqw" = "px"): Style => {
  const image = meta(name)
  const [left, right] = image.slice as [number, number]
  const scale = height / image.h
  const l = `${(left * scale).toFixed(2)}${unit}`
  const r = `${(right * scale).toFixed(2)}${unit}`
  return {
    height: `${height}${unit}`,
    borderStyle: "solid",
    borderWidth: `0 ${r} 0 ${l}`,
    borderImage: `url("${image.src}") 0 ${right} 0 ${left} fill / 0 ${r} 0 ${l} / 0 stretch`
  }
}

export const src = (name: SpriteName): string => meta(name).src

/** Every image the game shows, so the browser can fetch them before they're needed. */
export const allSources = (): ReadonlyArray<string> => Object.values(SPRITES).map((image) => image.src)
