/**
 * /image & /video — 1:1 mirror of Vue PublicImagePage.vue, PublicVideoPage.vue, PublicMediaShowcase.vue.
 */
import { useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowUpRight,
  BookOpen,
  Clapperboard,
  FileClock,
  Image as ImageIcon,
  ImagePlus,
  Layers3,
  WandSparkles,
} from 'lucide-react'
import { PublicSiteLayout } from '@/app/PublicSiteLayout'
import { PlaneLink } from '@/app/PlaneLink'
import { useLocale } from '@/app/useLocale'
import { useAuthStore } from '@/stores/auth'

const IMAGE_SAMPLE_SRC = '/media/ohlao-image-generation-sample-20260817.jpg'
const VIDEO_SAMPLE_SRC = '/media/ohlao-generative-media-grok-20260817.mp4'
const VIDEO_POSTER_SRC = '/media/ohlao-generative-media-grok-poster-20260824.jpg'

export function MediaShowcasePage({ kind }: { kind: 'image' | 'video' }) {
  const { locale } = useLocale()
  const isZh = locale === 'zh'
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated)
  const isImage = kind === 'image'
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false,
  )

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    const sync = () => {
      setPrefersReducedMotion(mq.matches)
      if (mq.matches) {
        try {
          videoRef.current?.pause()
        } catch {
          // ignore
        }
      }
    }
    sync()
    mq.addEventListener?.('change', sync)
    return () => mq.removeEventListener?.('change', sync)
  }, [])

  const startHref = isAuthenticated ? (isImage ? '/studio' : '/studio?mode=video') : '/register'
  const docsHref = isImage ? '/docs/image-generation' : '/docs/video-generation'
  const siblingHref = isImage ? '/video' : '/image'

  const cards = isImage
    ? [
        {
          Icon: WandSparkles,
          code: '01',
          title: isZh ? '文生图' : 'Text to image',
          desc: isZh
            ? '一句自然语言描述直接生成海报、插画与商业摄影级成片，支持多画幅与透明底。'
            : 'Generate posters, editorial visuals, and studio photography from natural prompts.',
          cue: 'POST /v1/images/generations',
        },
        {
          Icon: ImagePlus,
          code: '02',
          title: isZh ? '参考图' : 'Reference image',
          desc: isZh
            ? '上传多张构图、人物或色板参考图，稳定锁定风格、角色一致性与版式结构。'
            : 'Keep character identity, palette, and layout consistent across multi-image references.',
          cue: 'Nano Banana · GPT Image · Gemini',
        },
        {
          Icon: Layers3,
          code: '03',
          title: isZh ? '局部编辑' : 'Local editing',
          desc: isZh
            ? '精准替换文字、背景、材质或光影细节，保留原图主体不变，迭代无需推倒重来。'
            : 'Edit lighting, typography, or objects in-place without regenerating the entire frame.',
          cue: 'POST /v1/images/edits',
        },
      ]
    : [
        {
          Icon: Clapperboard,
          code: '01',
          title: isZh ? '文生视频' : 'Text to video',
          desc: isZh
            ? '输入分镜、运镜节奏与光影情绪，一键生成连贯电影感短片，自动对齐物理光效。'
            : 'Direct camera motion, pacing, and lighting directly from a storyboard prompt.',
          cue: 'Grok Video · Veo · Sora',
        },
        {
          Icon: ImageIcon,
          code: '02',
          title: isZh ? '图生视频' : 'Image to video',
          desc: isZh
            ? '传入首帧或首尾关键帧，让静态海报与分镜稿自然延展出流畅的推拉摇移运动。'
            : 'Animate a single keyframe or start/end frames into smooth cinematic camera movement.',
          cue: 'Keyframe · First/Last Frame',
        },
        {
          Icon: FileClock,
          code: '03',
          title: isZh ? '异步任务' : 'Async tasks',
          desc: isZh
            ? '提交任务即刻返回 task_id，轮询状态并按实际成片扣费，支持批量并发生产。'
            : 'Submit once for a task_id, poll progress cleanly, and track exact per-job cost.',
          cue: 'POST /v1/videos → GET /v1/videos/{id}',
        },
      ]

  return (
    <PublicSiteLayout label={isImage ? 'IMAGE · 02' : 'VIDEO · 03'}>
      <div className={`oh-media-page ${isImage ? 'is-image' : 'is-video'}`}>
        <section className={`oh-media-hero ${isImage ? 'is-image' : 'is-video'}`}>
          {!isImage && (
            <div className="oh-media-frame">
              <video
                ref={videoRef}
                src={VIDEO_SAMPLE_SRC}
                poster={VIDEO_POSTER_SRC}
                autoPlay={!prefersReducedMotion}
                controls
                aria-label={isZh ? '山间湖面短片示例' : 'Mountain lake video example'}
                muted
                loop
                playsInline
                preload="metadata"
              />
            </div>
          )}

          <div className="oh-media-copy">
            <p className="oh-media-kicker">{isImage ? '02  /  IMAGE' : '03  /  FILM'}</p>
            {isImage ? (
              <h1>
                {isZh ? (
                  <>
                    把想法
                    <br />
                    <em>展开成画面。</em>
                  </>
                ) : (
                  <>
                    Turn ideas
                    <br />
                    <em>into images.</em>
                  </>
                )}
              </h1>
            ) : (
              <h1>
                {isZh ? (
                  <>
                    让一帧画面
                    <br />
                    <em>开始运动。</em>
                  </>
                ) : (
                  <>
                    Put every frame
                    <br />
                    <em>in motion.</em>
                  </>
                )}
              </h1>
            )}
            <div className="oh-media-actions">
              {isAuthenticated ? (
                <PlaneLink className="oh-media-btn-primary" to={startHref}>
                  {isImage
                    ? isZh
                      ? '开始生成'
                      : 'Start Creating'
                    : isZh
                      ? '开始生成视频'
                      : 'Generate Video'}
                  <ArrowUpRight size={16} />
                </PlaneLink>
              ) : (
                <PlaneLink className="oh-media-btn-primary" to={startHref}>
                  {isImage
                    ? isZh
                      ? '开始生成'
                      : 'Start Creating'
                    : isZh
                      ? '开始接入'
                      : 'Start Building'}
                  <ArrowUpRight size={16} />
                </PlaneLink>
              )}
              <PlaneLink className="oh-media-btn-secondary" to={docsHref}>
                <BookOpen size={15} />
                {isZh ? '接口文档' : 'API Docs'}
              </PlaneLink>
              <PlaneLink className="oh-media-back-link" to="/">
                <ArrowLeft size={15} />
                {isZh ? '返回首页' : 'Home'}
              </PlaneLink>
            </div>
          </div>

          {isImage && (
            <div className="oh-media-frame">
              <img
                src={IMAGE_SAMPLE_SRC}
                alt={isZh ? 'AI 生成的新加坡未来城市视觉' : 'AI generated futuristic Singapore cityscape'}
                loading="eager"
              />
            </div>
          )}
        </section>

        <section className="oh-media-toolkit">
          <div className="oh-media-bar">
            <div className="oh-media-bar-left">
              <span>{isImage ? 'CAPABILITIES' : 'WORKFLOW'}</span>
              <strong>
                {isImage ? (isZh ? '生成工具箱' : 'Image toolkit') : isZh ? '视频创作方式' : 'Video tools'}
              </strong>
            </div>
          </div>

          <div className="oh-media-grid">
            {cards.map((item) => (
              <article key={item.code} className="oh-media-card">
                <div className="oh-media-card-top">
                  <span>{item.code}</span>
                  <item.Icon size={22} />
                </div>
                <h2>{item.title}</h2>
                <p className="oh-media-card-desc">{item.desc}</p>
                <span className="oh-media-card-cue">{item.cue}</span>
              </article>
            ))}
          </div>
        </section>

        <div className="oh-media-switch-bar">
          <div className="oh-media-switch-links">
            <PlaneLink to="/catalog" className="oh-media-switch-link">
              {isZh ? '模型与价格' : 'Models & pricing'}
              <ArrowUpRight size={14} />
            </PlaneLink>
            <PlaneLink to={siblingHref} className="oh-media-switch-link">
              {isImage ? (isZh ? '看视频示例' : 'Watch a video') : isZh ? '看生图示例' : 'See an image'}
              <ArrowUpRight size={14} />
            </PlaneLink>
          </div>
        </div>
      </div>
    </PublicSiteLayout>
  )
}
