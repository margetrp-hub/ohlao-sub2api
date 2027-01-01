/**
 * PublicStreamDemo — 1:1 mirror of Vue frontend/src/ui/public/PublicStreamDemo.vue.
 */
import { useEffect, useMemo, useState } from 'react'
import { ArrowUpRight, CodeXml, Image as ImageIcon, MessageCircle, Pause, Play, RotateCcw, Video } from 'lucide-react'
import { PlaneLink } from '@/app/PlaneLink'
import { PublicCopy } from '@/components/PublicCopy'

export type DemoId = 'code' | 'chat' | 'image' | 'video'

const DEMOS = [
  { id: 'code' as const, Icon: CodeXml, title: ['AI 编程', 'Code'], link: '/docs/codex', cta: ['接入 Codex', 'Set up Codex'], prompt: ['用 Python 写一个流式对话，边生成边打印。', 'Write a Python script that prints the reply as it streams.'] },
  { id: 'chat' as const, Icon: MessageCircle, title: ['AI 对话', 'Chat'], link: '/docs/chat-completions', cta: ['对话接口', 'Chat API'], prompt: ['为什么流式回复看起来更快？用生活里的例子讲讲。', 'Why do streaming replies feel faster? Give me an everyday example.'] },
  { id: 'image' as const, Icon: ImageIcon, title: ['AI 生图', 'Image'], link: '/image', cta: ['探索生图', 'Explore images'], prompt: ['做一张复古新加坡海报，把地标画进 SINGAPORE 字母里。', 'Make a vintage poster with landmarks inside the letters of SINGAPORE.'] },
  { id: 'video' as const, Icon: Video, title: ['AI 视频', 'Video'], link: '/video', cta: ['探索视频', 'Explore video'], prompt: ['镜头缓慢推进，夕阳穿过山间石门，湖面泛起涟漪。', 'Push in slowly on a sunset through a stone arch above a rippling lake.'] },
]

export function PublicStreamDemo({
  zh,
  apiBase,
  brandName = 'AI Gateway',
  onSelect,
}: {
  zh: boolean
  apiBase: string
  brandName?: string
  onSelect?: (id: DemoId) => void
}) {
  const [selected, setSelected] = useState(0)
  const [paused, setPaused] = useState(false)
  const [elapsed, setElapsed] = useState(1)
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false,
  )
  const [pageHidden, setPageHidden] = useState(() =>
    typeof document !== 'undefined' ? document.hidden : false,
  )

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    const onMotion = () => setPrefersReducedMotion(mq.matches)
    onMotion()
    mq.addEventListener?.('change', onMotion)
    const onVisibility = () => setPageHidden(document.hidden)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      mq.removeEventListener?.('change', onMotion)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [])

  const current = DEMOS[selected]
  const lang = zh ? 0 : 1
  const prompt = current.prompt[lang]
  const isMedia = current.id === 'image' || current.id === 'video'

  const code = useMemo(
    () =>
      `import os\nfrom openai import OpenAI\nclient = OpenAI(\n    base_url=${JSON.stringify(`${apiBase}/v1`)},\n    api_key=os.environ["SUB2API_API_KEY"],\n)\nstream = client.responses.create(\n    model="YOUR_MODEL_ID",\n    input="${zh ? '你好' : 'Hello'}", stream=True\n)\nfor event in stream:\n    if event.type == "response.output_text.delta":\n        print(event.delta, end="", flush=True)`,
    [apiBase, zh],
  )

  const answer = zh
    ? '想象你在餐厅点了三道菜。\n\n普通回复要等厨房把三道菜全部做好，才一起端上桌。流式回复会先端上刚出锅的第一道菜，你可以边吃边等。\n\n做菜的总时间差不多，但你更早吃到了第一口。'
    : 'Imagine ordering three courses.\n\nA regular response waits until the kitchen has finished the entire meal. A stream brings out the starter as soon as it’s ready. You can eat while the main course cooks.\n\nThe kitchen takes about as long, but you get the first bite sooner.'

  const output = current.id === 'code' ? code : answer
  const typingTime = Math.min(1750, prompt.length * (zh ? 58 : 24))
  const responseTime = isMedia ? 3000 : 4350
  const effectiveElapsed = prefersReducedMotion ? typingTime + 220 + responseTime : elapsed
  const progress = Math.max(0, Math.min(1, (effectiveElapsed - typingTime - 220) / responseTime))
  const done = progress === 1
  const typing = effectiveElapsed < typingTime
  const typed = prompt.slice(0, Math.ceil((prompt.length * Math.min(effectiveElapsed, typingTime)) / Math.max(1, typingTime)))
  const streamed = output.slice(0, Math.floor(progress * output.length))
  const codeLines = useMemo(
    () =>
      streamed
        .split('\n')
        .map((line) => line.split(/("[^"]*"|\b(?:from|import|for|in|if|True|print|OpenAI)\b)/g)),
    [streamed],
  )

  useEffect(() => {
    if (paused || done || pageHidden || prefersReducedMotion) return
    const timer = window.setInterval(() => {
      setElapsed((v) => v + 60)
    }, 60)
    return () => window.clearInterval(timer)
  }, [done, pageHidden, paused, prefersReducedMotion])

  function selectDemo(idx: number) {
    setSelected(idx)
    setPaused(false)
    setElapsed(1)
    onSelect?.(DEMOS[idx].id)
  }

  return (
    <div className="stream-demo" data-demo={current.id} data-done={String(done)}>
      <div className="demo-tabs" role="group" aria-label={zh ? '选择演示' : 'Select demo'}>
        {DEMOS.map((d, idx) => (
          <button
            key={d.id}
            type="button"
            aria-pressed={selected === idx}
            onClick={() => selectDemo(idx)}
          >
            <d.Icon size={17} />
            {d.title[lang]}
          </button>
        ))}
      </div>
      <div className="demo-panel">
        <div className="demo-prompt">
          <span aria-hidden="true">›</span>
          <p className={typing ? 'cursor' : ''}>{typed}</p>
        </div>

        {isMedia ? (
          <div className="demo-media">
            {current.id === 'video' && done ? (
              <video
                poster="/ohlao-home-assets/mountain-gate-20261218.webp"
                src="/ohlao-home-assets/mountain-gate-20261218.mp4"
                controls
                playsInline
                muted
                loop
                preload="metadata"
                aria-label={prompt}
              />
            ) : (
              <img
                src={
                  current.id === 'image'
                    ? '/media/ohlao-image-generation-sample-20260817.jpg'
                    : '/ohlao-home-assets/mountain-gate-20261218.webp'
                }
                alt={prompt}
                style={{ filter: `blur(${(1 - progress) * 20}px)`, opacity: 0.2 + progress * 0.8 }}
              />
            )}
            {!done && (
              <div className="demo-progress">
                <span>
                  {zh ? '生成中' : 'Generating'} · {Math.floor(progress * 100)}%
                </span>
                <progress value={progress} max={1} />
              </div>
            )}
          </div>
        ) : current.id === 'code' ? (
          <div className="demo-code">
            <div className="demo-file">
              <CodeXml size={15} />
              stream.py <small>{zh ? '替换 YOUR_MODEL_ID 后运行' : 'Replace YOUR_MODEL_ID'}</small>
              <PublicCopy label={zh ? '完整代码' : 'complete code'} value={code} />
            </div>
            <pre aria-busy={!done}>
              <code>
                {codeLines.map((line, i) => (
                  <span
                    key={i}
                    className={`demo-line${!typing && !done && i === codeLines.length - 1 ? ' cursor' : ''}`}
                  >
                    {line.map((part, j) => (
                      <span
                        key={j}
                        className={
                          j % 2 === 1
                            ? part.startsWith('"')
                              ? 'keyword literal'
                              : 'keyword'
                            : part.startsWith('"')
                              ? 'literal'
                              : undefined
                        }
                      >
                        {part}
                      </span>
                    ))}
                  </span>
                ))}
              </code>
            </pre>
          </div>
        ) : (
          <div className="demo-chat">
            <strong>
              {brandName}
              <span>.</span>
            </strong>
            <p>{streamed}</p>
            {done && <PublicCopy label={zh ? '回复' : 'reply'} value={answer} />}
          </div>
        )}

        <div className="demo-foot">
          <span role="status">
            {zh ? '模拟演示' : 'Demo'} · {done ? (zh ? '生成完成' : 'Complete') : paused ? (zh ? '已暂停' : 'Paused') : zh ? '正在生成' : 'Streaming'}
          </span>
          {!done && (
            <button
              type="button"
              onClick={() => setPaused((v) => !v)}
              aria-label={paused ? (zh ? '继续演示' : 'Resume') : zh ? '暂停演示' : 'Pause'}
            >
              {paused ? <Play size={15} /> : <Pause size={15} />}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setPaused(false)
              setElapsed(1)
            }}
          >
            <RotateCcw size={14} />
            {zh ? '重播' : 'Replay'}
          </button>
          <PlaneLink to={current.link}>
            {current.cta[lang]}
            <ArrowUpRight size={15} />
          </PlaneLink>
        </div>
      </div>
    </div>
  )
}
