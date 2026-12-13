import type { MainContext } from "@opencode/plugin/gui/main"
import { avatarsOf } from "./contract"

const CLIP = /^[a-z0-9_-]+\.(mp4|webm)$/i

/**
 * メインプロセスの入口。Node の部品はここで初めて読み込む
 * （同じバンドルがウィンドウでも評価されるので、先頭では読まない）。
 */
export function main(ctx: MainContext) {
  // バンドルは CommonJS として評価されるので、require がそのまま使える。
  const fs = require("node:fs") as typeof import("node:fs")
  const os = require("node:os") as typeof import("node:os")
  const path = require("node:path") as typeof import("node:path")

  const given = typeof ctx.options.folder === "string" ? ctx.options.folder : ""
  const root = given || path.join(os.homedir(), ".config", "opencode", "muse-avatar")

  // フォルダに name.txt があれば、その1行目を名前にする。なければフォルダ名。
  const nameOf = (who: string) => {
    const file = path.join(root, who, "name.txt")
    if (!fs.existsSync(file)) return who
    const first = fs.readFileSync(file, "utf8").replace(/^\uFEFF/, "").split(/\r?\n/)[0].trim().slice(0, 40)
    return first || who
  }

  const list = () => {
    if (!fs.existsSync(root)) return []
    return fs
      .readdirSync(root)
      .filter((who) => fs.statSync(path.join(root, who)).isDirectory())
      .map((who) => ({
        who,
        name: nameOf(who),
        clips: fs
          .readdirSync(path.join(root, who))
          .filter((file) => CLIP.test(file))
          .map((file) => file.replace(/\.(mp4|webm)$/i, "")),
      }))
      .filter((avatar) => avatar.clips.includes("idle"))
      .sort((a, b) => a.who.localeCompare(b.who))
  }

  ctx.provide(avatarsOf(ctx.id), {
    list,
    folder: () => root,
    clip: ({ who, clip }) => {
      // 一覧にある名前だけを読む。フォルダの外は読まない。
      const avatar = list().find((item) => item.who === who)
      if (!avatar || !avatar.clips.includes(clip)) throw new Error(`no clip: ${who}/${clip}`)
      const file = ["mp4", "webm"].map((ext) => path.join(root, who, `${clip}.${ext}`)).find((f) => fs.existsSync(f))
      if (!file) throw new Error(`no clip: ${who}/${clip}`)
      const mime = file.endsWith(".webm") ? "video/webm" : "video/mp4"
      return `data:${mime};base64,${fs.readFileSync(file).toString("base64")}`
    },
  })
}
