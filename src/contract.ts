import { Schema } from "effect"
import { Ipc } from "@opencode/plugin/gui"

const spec = {
  methods: {
    /** アバターのフォルダ名、出す名前（name.txt、なければフォルダ名）、それぞれにある動画の名前。 */
    list: {
      output: Schema.Array(Schema.Struct({ who: Schema.String, name: Schema.String, clips: Schema.Array(Schema.String) })),
    },
    /** 1本の動画を data URL で返す。 */
    clip: {
      input: Schema.Struct({ who: Schema.String, clip: Schema.String }),
      output: Schema.String,
    },
    /** アバターを置くフォルダ。 */
    folder: { output: Schema.String },
  },
} as const

/**
 * パネル（ウィンドウ側）とメインプロセスの間の取り決め。動画はメイン側でディスクから読む。
 * Ipc の id はプラグインの id と同じでないといけない。id は入れ方で変わる
 * （パッケージ名のときも、フォルダのパスのときもある）ので、実行時の ctx.id から作る。
 */
const made = new Map<string, ReturnType<typeof make>>()
const make = (id: string) => Ipc.define({ id, ...spec })
export const avatarsOf = (id: string) => {
  if (!made.has(id)) made.set(id, make(id))
  return made.get(id)!
}
