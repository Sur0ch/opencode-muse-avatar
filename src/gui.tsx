import { Schema } from "effect"
import { Command, MenuItem, Panel, Plugin, Style, type MountedSession, type PanelTab } from "@opencode/plugin/gui"
import { createEffect, createSignal, For, on, onCleanup, Show } from "solid-js"
import { avatarsOf } from "./contract"
import { main } from "./main"

type Clip = "idle" | "working" | "making" | "levelup"

/** 同じ動きをこれより短く切り替えない（ちらつき防止）。 */
const HOLD_MS = 2500
/** クロスフェードの長さ。 */
const FADE_MS = 400

const css = `
.muse-avatar { display: flex; flex-direction: column; align-items: center; gap: 10px; padding: 16px; height: 100%; overflow: auto; box-sizing: border-box; }
.muse-avatar .stage { position: relative; width: 100%; max-width: 480px; aspect-ratio: 1; border-radius: 16px; overflow: hidden; background: #fff; }
.muse-avatar video { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; animation: muse-avatar-in ${FADE_MS}ms ease-out both; }
@keyframes muse-avatar-in { from { opacity: 0 } to { opacity: 1 } }
.muse-avatar .name { font-size: 16px; font-weight: 600; }
.muse-avatar .status { font-size: 13px; opacity: 0.75; min-height: 1.4em; text-align: center; }
.muse-avatar .tokens { font-size: 12px; opacity: 0.6; }
.muse-avatar .row { display: flex; gap: 8px; }
.muse-avatar .empty { font-size: 13px; opacity: 0.8; line-height: 1.6; white-space: pre-wrap; }
`

const short = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}k` : `${n}`)

const definition = Plugin.define({
  stores: {
    prefs: { schema: Schema.Struct({ who: Schema.String }), initial: { who: "" }, scope: "global" },
  },
  setup(ctx) {
    // アバターがまだ見つからないときに出す名前。見つかれば、アバターごとの名前を出す。
    const NAME = typeof ctx.options.name === "string" && ctx.options.name ? ctx.options.name : "Po"
    const AUTO_OPEN = ctx.options.autoOpen !== false
    const key = `${ctx.id}:avatar`
    const avatars = ctx.main(avatarsOf(ctx.id))

    // 動画は一度読んだら使い回す。
    const cache = new Map<string, Promise<string>>()
    const clipUrl = (who: string, clip: string) => {
      const id = `${who}/${clip}`
      if (!cache.has(id)) {
        cache.set(
          id,
          avatars.clip({ who, clip }).then((data) => {
            const [head, body] = data.split(",")
            const mime = head.slice(5, head.indexOf(";"))
            const bytes = Uint8Array.from(atob(body), (c) => c.charCodeAt(0))
            return URL.createObjectURL(new Blob([bytes], { type: mime }))
          }),
        )
      }
      return cache.get(id)!
    }
    onCleanup(() => cache.forEach((url) => void url.then(URL.revokeObjectURL, () => {})))

    const [list, setList] = createSignal<readonly { who: string; name: string; clips: readonly string[] }[]>([])
    const [folder, setFolder] = createSignal("")
    const load = () => {
      void avatars.list({ signal: ctx.signal }).then(setList, (error: unknown) => {
        setList([])
        ctx.toast.show({ title: `muse-avatar: 動画の一覧を読めませんでした（${String(error)}）` })
      })
      void avatars.folder({ signal: ctx.signal }).then(setFolder, () => {})
    }
    load()

    const current = () => {
      const all = list()
      return all.find((a) => a.who === ctx.stores.prefs.value.who) ?? all[0]
    }
    const title = () => current()?.name ?? NAME
    const nextAvatar = () => {
      const all = list()
      if (all.length < 2) return
      const at = all.findIndex((a) => a.who === current()?.who)
      ctx.stores.prefs.set({ who: all[(at + 1) % all.length].who })
    }

    function View(props: { session: MountedSession }) {
      type Layer = { id: number; url: string; loop: boolean; clip: Clip }
      const [layers, setLayers] = createSignal<Layer[]>([])
      const [status, setStatus] = createSignal("")
      let serial = 0
      let wanted: Clip = "idle"
      let shown: Clip | undefined
      let shownAt = 0
      let timer: ReturnType<typeof setTimeout> | undefined
      onCleanup(() => clearTimeout(timer))

      const play = async (clip: Clip) => {
        const avatar = current()
        if (!avatar) return
        const name = avatar.clips.includes(clip) ? clip : clip === "making" && avatar.clips.includes("working") ? "working" : "idle"
        const url = await clipUrl(avatar.who, name).catch(() => undefined)
        if (!url || avatar.who !== current()?.who) return
        shown = clip
        shownAt = Date.now()
        const layer = { id: ++serial, url, loop: clip !== "levelup", clip }
        // 新しい層をフェードインで重ね、終わったら古い層を外す。
        setLayers((old) => [...old.slice(-1), layer])
        setTimeout(() => setLayers((old) => old.filter((l) => l.id >= layer.id)), FADE_MS + 50)
      }

      const show = (clip: Clip) => {
        wanted = clip
        clearTimeout(timer)
        if (clip === shown) return
        const wait = shown === undefined || clip === "levelup" ? 0 : HOLD_MS - (Date.now() - shownAt)
        if (wait > 0) {
          timer = setTimeout(() => show(wanted === clip ? clip : wanted), wait)
          return
        }
        void play(clip)
      }

      const ended = (layer: Layer) => {
        if (layer.clip === "levelup" && wanted === "levelup") {
          wanted = "idle"
          void play("idle")
        } else if (layer.clip === "levelup") {
          void play(wanted)
        }
      }

      // セッションの状態を追いかける。セッションが替わったら付け直す。
      createEffect(
        on(
          () => [props.session.server, props.session.id, current()?.who] as const,
          ([server, id]) => {
            const data = server.data
            shown = undefined
            const running = data.session.status(id) === "running"
            setStatus(running ? "考え中" : "")
            show(running ? "working" : "idle")
            const mine = (event: { data: { sessionID: string } }) => event.data.sessionID === id
            const offs = [
              data.on("session.execution.started", (e) => {
                if (!mine(e)) return
                setStatus("考え中")
                show("working")
              }),
              data.on("session.tool.input.started", (e) => {
                if (!mine(e)) return
                setStatus(`${e.data.name} を実行中`)
                show("making")
              }),
              data.on("session.tool.success", (e) => {
                if (!mine(e)) return
                setStatus("考え中")
                show("working")
              }),
              data.on("session.tool.failed", (e) => {
                if (!mine(e)) return
                setStatus("考え中")
                show("working")
              }),
              data.on("session.execution.succeeded", (e) => {
                if (!mine(e)) return
                setStatus("")
                show("levelup")
              }),
              data.on("session.execution.failed", (e) => {
                if (!mine(e)) return
                setStatus("うまくいかなかったみたい")
                show("idle")
              }),
              data.on("session.execution.interrupted", (e) => {
                if (!mine(e)) return
                setStatus("")
                show("idle")
              }),
              data.on("permission.asked", (e) => {
                if (!mine(e as never)) return
                setStatus("許可を待ってる")
              }),
            ]
            onCleanup(() => offs.forEach((off) => off()))
          },
        ),
      )

      const tokens = () => {
        const info = props.session.server.data.session.get(props.session.id)
        const t = info?.tokens
        if (!t) return undefined
        return { input: t.input + t.cache.read + t.cache.write, output: t.output + t.reasoning }
      }

      return (
        <div class="muse-avatar">
          <Show
            when={current()}
            fallback={
              <div class="empty">
                {`アバターの動画が見つからないよ。\n${folder() || "~/.config/opencode/muse-avatar"}\\<名前>\\idle.mp4 を置いてね\n（working / making / levelup.mp4 もあれば使う）。`}
                <div class="row">
                  <ctx.ui.Button onClick={load}>もう一度探す</ctx.ui.Button>
                </div>
              </div>
            }
          >
            <div class="stage">
              <For each={layers()}>
                {(layer) => (
                  <video src={layer.url} autoplay muted playsinline loop={layer.loop} onEnded={() => ended(layer)} />
                )}
              </For>
            </div>
            <div class="name">{title()}</div>
            <div class="status">{status() || "待機中"}</div>
            <Show when={tokens()}>
              {(t) => (
                <div class="tokens">
                  このセッション 入力 {short(t().input)}・出力 {short(t().output)}
                </div>
              )}
            </Show>
            <Show when={list().length > 1}>
              <div class="row">
                <ctx.ui.Button onClick={nextAvatar}>⇄ 着替え</ctx.ui.Button>
              </div>
            </Show>
          </Show>
        </div>
      )
    }

    // 固定タブ：開いているかどうかに関係なく、いつも一覧に載せる（載っていないタブは開けないため）。
    // タブの名前は今のアバターに合わせる。名前ごとに同じタブを使い回す。
    const tabs = new Map<string, PanelTab>()
    const tabFor = (name: string) => {
      if (!tabs.has(name)) tabs.set(name, { id: "avatar", title: name, pinned: true, closable: false })
      return tabs.get(name)!
    }
    ctx.add(Style, css)
    ctx.add(Panel, {
      id: "avatar",
      region: "side",
      width: 380,
      list: () => [tabFor(title())],
      render: (props) => <View session={props.session} />,
    })

    const open = () => {
      const session = ctx.sessions.current()
      if (session) ctx.layout.open(key, session, { tab: "select" })
    }
    ctx.add(MenuItem, { menu: "session.panel", id: "open", title: "アバター", description: "アバターを表示", run: open })
    ctx.add(Command, {
      id: "open",
      title: "アバターを表示",
      keywords: "avatar muse アバター",
      slash: { name: "avatar" },
      run: open,
    })

    // セッションを開いたら、自動でパネルに出す（セッションごとに一度）。
    // 開いた直後はセッションの情報が揃っておらず、開く指示が効かないことがある。
    // 「表示された」のを見届けてから済みにし、それまでは少し間をおいて何度か試す。
    if (AUTO_OPEN) {
      const done = new Set<string>()
      const tries = new Map<string, number>()
      const waiting = new Set<string>()
      const [tick, setTick] = createSignal(0)
      createEffect(() => {
        tick()
        const session = ctx.sessions.current()
        if (!session || !ctx.layout.ready() || !session.location || done.has(session.key)) return
        if (ctx.layout.state(key, session) === "visible") {
          done.add(session.key)
          return
        }
        const count = tries.get(session.key) ?? 0
        if (count >= 5) {
          done.add(session.key)
          return
        }
        if (waiting.has(session.key)) return
        tries.set(session.key, count + 1)
        waiting.add(session.key)
        // サイドバーから1回クリックで開いたセッションは「お試し表示」で、正式なタブがない。
        // OpenCode はプラグインからのサイドパネル操作を正式なタブにしか当てないので、先に正式なタブにする。
        const hasTab = ctx.tabs.list().some((t) => t.key === session.tab)
        if (!hasTab) {
          ctx.tabs.open({ server: session.server.id, id: session.id })
        } else if (ctx.layout.state(key, session) === "active" && !ctx.layout.side.opened(session)) {
          // タブはもう選ばれているのにサイドパネルが閉じているときは、open が何もしないので、パネルのほうを開く。
          ctx.layout.side.toggle(session)
        } else {
          ctx.layout.open(key, session, { tab: "select", background: true })
        }
        // 開いた結果で効果がすぐ走り直しても、次の試行は間をおいてから。
        setTimeout(() => {
          waiting.delete(session.key)
          setTick((n) => n + 1)
        }, 800)
      })
    }
  },
  main,
})

export default definition
