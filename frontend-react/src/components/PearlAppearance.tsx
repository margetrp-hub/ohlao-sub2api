/**
 * PearlAppearance — CraftUI UiAppearancePicker popover with live sidebar morphology
 * (悬浮 / 无界 / 磁吸 / 胶囊 / 流光) and organic ambient light field controls,
 * plus the 3-state Light / Dark / System pill toggle.
 */
import { Monitor, Moon, Palette, Sun } from 'lucide-react'
import {
  DEFAULT_BUNDLES,
  UiAppearancePicker,
  UiPopover,
  type UiLocale,
} from '@ai-design-system/react/primitives'
import { useLocale } from '@/app/useLocale'
import { PearlLiquidLens } from '@/components/PearlLiquidLens'
import {
  useAppearanceStore,
  type AmbientBreath,
  type LiquidBackdrop,
  type ModePreference,
  type SidebarVariant,
} from '@/stores/appearance'

const SIDEBAR_OPTIONS: ReadonlyArray<{
  value: SidebarVariant
  zh: string
  en: string
  descZh: string
  descEn: string
}> = [
  { value: 'floating-islands', zh: '悬浮', en: 'Islands', descZh: '悬浮玻璃岛 + 柔光滑行胶囊', descEn: 'Floating glass islands' },
  { value: 'frameless', zh: '无界', en: 'Frameless', descZh: '左侧去框融光场，主画布浮起', descEn: 'Frameless canvas sidebar' },
  { value: 'magnetic-rail', zh: '磁吸', en: 'Magnetic', descZh: '68px 纤细轨，悬停丝滑呼出', descEn: 'Hover-expand magnetic rail' },
  { value: 'spatial-capsule', zh: '胶囊', en: 'Capsule', descZh: '垂直居中空间胶囊 + 顶栏二级条', descEn: 'Spatial vertical capsule' },
  { value: 'fluid-ribbon', zh: '流光', en: 'Ribbon', descZh: '丝线轨道 + 弹性流动液滴光柱', descEn: 'Fluid silk ribbon rail' },
]

const AMBIENT_OPTIONS: ReadonlyArray<{
  value: AmbientBreath
  zh: string
  en: string
}> = [
  { value: 'off', zh: '静止', en: 'Still' },
  { value: 'soft', zh: '轻柔', en: 'Soft' },
]

const LIQUID_BACKDROP_OPTIONS: ReadonlyArray<{
  value: LiquidBackdrop
  zh: string
  shortZh: string
  en: string
  kindZh: string
  kindEn: string
}> = [
  { value: 'none', zh: '无背景', shortZh: '无', en: 'None', kindZh: '极简纯底', kindEn: 'Clean' },
  { value: 'fluid', zh: '大尺度流体', shortZh: '流体', en: 'Fluid', kindZh: '流动渐变', kindEn: 'Flow' },
  { value: 'obsidian', zh: '深色光影', shortZh: '光影', en: 'Shadow', kindZh: '光影流动', kindEn: 'Drift' },
  { value: 'pastel', zh: '低饱和粉彩', shortZh: '粉彩', en: 'Pastel', kindZh: '柔光流动', kindEn: 'Flow' },
  { value: 'nature', zh: '自然风光', shortZh: '自然', en: 'Nature', kindZh: '缓移摄影', kindEn: 'Pan' },
]

const BUNDLE_EN_LABELS: Record<string, string> = {
  paper: 'Warm Paper',
  liquid: 'Liquid Glass',
  'frost-gold': 'Frost Gold',
  gold: 'Frost Gold',
  ink: 'Minimal Ink',
}

export function PearlAppearance({
  compact = false,
  hideWorkspaceLayout = false,
}: {
  compact?: boolean
  hideWorkspaceLayout?: boolean
}) {
  const { locale } = useLocale()
  const isEn = locale === 'en'
  const uiLocale: UiLocale = isEn ? 'en-US' : 'zh-CN'

  const mode = useAppearanceStore((s) => s.mode)
  const modePreference = useAppearanceStore((s) => s.modePreference)
  const design = useAppearanceStore((s) => s.design)
  const palette = useAppearanceStore((s) => s.palette)
  const pack = useAppearanceStore((s) => s.pack)
  const decoration = useAppearanceStore((s) => s.decoration)
  const glassVariant = useAppearanceStore((s) => s.glassVariant)
  const transparency = useAppearanceStore((s) => s.transparency)
  const density = useAppearanceStore((s) => s.density)
  const font = useAppearanceStore((s) => s.font)
  const fontSize = useAppearanceStore((s) => s.fontSize)
  const sidebarVariant = useAppearanceStore((s) => s.sidebarVariant)
  const ambientBreath = useAppearanceStore((s) => s.ambientBreath)
  const liquidBackdrop = useAppearanceStore((s) => s.liquidBackdrop)

  const setModePreference = useAppearanceStore((s) => s.setModePreference)
  const applyBundle = useAppearanceStore((s) => s.applyBundle)
  const setDesign = useAppearanceStore((s) => s.setDesign)
  const setPalette = useAppearanceStore((s) => s.setPalette)
  const setDecoration = useAppearanceStore((s) => s.setDecoration)
  const setGlassVariant = useAppearanceStore((s) => s.setGlassVariant)
  const setTransparency = useAppearanceStore((s) => s.setTransparency)
  const setDensity = useAppearanceStore((s) => s.setDensity)
  const setFont = useAppearanceStore((s) => s.setFont)
  const setFontSize = useAppearanceStore((s) => s.setFontSize)
  const setSidebarVariant = useAppearanceStore((s) => s.setSidebarVariant)
  const setAmbientBreath = useAppearanceStore((s) => s.setAmbientBreath)
  const setLiquidBackdrop = useAppearanceStore((s) => s.setLiquidBackdrop)
  const resetAppearance = useAppearanceStore((s) => s.reset)

  const forceGlass = design === 'ios' || design === 'glass' || palette === 'liquid-glass'
  const pickerFontPx = Math.round((15 * fontSize) / 100)

  const matchedBundle = DEFAULT_BUNDLES.find(
    (b) => b.id === pack || (b.design === design && b.palette === palette),
  )
  const activeThemeLabel =
    (isEn ? (matchedBundle ? BUNDLE_EN_LABELS[matchedBundle.id] : undefined) : matchedBundle?.label) ||
    matchedBundle?.label ||
    (isEn ? 'Theme' : '主题')
  const activeSidebarOption =
    SIDEBAR_OPTIONS.find((opt) => opt.value === sidebarVariant) ?? SIDEBAR_OPTIONS[0]
  const activeBackdropOption =
    LIQUID_BACKDROP_OPTIONS.find((opt) => opt.value === liquidBackdrop) ?? LIQUID_BACKDROP_OPTIONS[0]

  const cycleMode = () => {
    const order: ModePreference[] = ['light', 'dark', 'system']
    const next = order[(order.indexOf(modePreference) + 1) % order.length]
    setModePreference(next)
  }

  const cycleLabel =
    modePreference === 'light'
      ? isEn
        ? 'Light mode (click to switch)'
        : '当前浅色（点击切换明暗）'
      : modePreference === 'dark'
        ? isEn
          ? 'Dark mode (click to switch)'
          : '当前深色（点击切换明暗）'
        : isEn
          ? 'Follow system (click to switch)'
          : '当前跟随系统（点击切换明暗）'

  return (
    <div className="pearl-appearance">
      {!compact ? (
        <UiPopover
          label={isEn ? 'Appearance & theme' : '外观设置'}
          align="end"
          side="bottom"
          className="pearl-ui pearl-popover pearl-appearance-popover"
          trigger={
            <button
              type="button"
              className="pearl-icon-button ui-ap-trigger"
              aria-label={isEn ? 'Appearance & theme' : '外观与主题'}
              title={isEn ? 'Appearance & theme' : '外观与主题'}
            >
              <Palette size={17} aria-hidden="true" />
            </button>
          }
        >
          <div className="ui-ap-panel pearl-ap-shell" data-slot="appearance-picker">
            <PearlLiquidLens depth={0.56} bend={1.16} zoom={1.18} />
            <div className="pearl-ap-scroll">
              <UiAppearancePicker
                inline
                mode={mode}
                modePreference={modePreference}
                allowSystemMode
                design={design}
                palette={palette}
                pack={pack || undefined}
                decoration={decoration}
                glassVariant={glassVariant}
                transparency={transparency}
                forceGlass={forceGlass}
                showGlassControls={forceGlass}
                adaptivePreview
                font={font}
                fontSize={pickerFontPx}
                minFontSize={14}
                maxFontSize={18}
                defaultFontSize={15}
                density={density}
                bundles={DEFAULT_BUNDLES}
                locale={uiLocale}
                showReset={false}
                className="pearl-ap-inner"
                onModePreferenceChange={setModePreference}
                onBundleSelect={applyBundle}
                onDesignChange={setDesign}
                onPaletteChange={setPalette}
                onDecorationChange={setDecoration}
                onGlassVariantChange={setGlassVariant}
                onTransparencyChange={setTransparency}
                onFontChange={setFont}
                onFontSizeChange={(nextPx) => {
                  const pct = Math.round((nextPx / 15) * 100)
                  setFontSize(pct)
                }}
                onDensityChange={setDensity}
              />

              {!hideWorkspaceLayout ? (
              <div className="pearl-ap-extension">
                {forceGlass ? (
                  <div className="ui-ap-section pearl-ap-backdrop-section">
                    <div className="ui-ap-section-head">
                      <span className="ui-ap-section-label">
                        {isEn ? 'Glass Backdrop' : '液态背景'}
                      </span>
                      <span className="ui-ap-section-meta">
                        {isEn
                          ? `${activeBackdropOption.en} · ${activeBackdropOption.kindEn}`
                          : `${activeBackdropOption.zh} · ${activeBackdropOption.kindZh}`}
                      </span>
                    </div>
                    <div
                      className="ui-ap-seg-group pearl-ap-backdrop-seg"
                      role="group"
                      aria-label={isEn ? 'Glass Backdrop' : '液态背景'}
                    >
                      {LIQUID_BACKDROP_OPTIONS.map((opt) => {
                        const active = liquidBackdrop === opt.value
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            className="ui-ap-seg-btn"
                            data-active={active ? 'true' : undefined}
                            aria-pressed={active}
                            title={isEn ? `${opt.en} (${opt.kindEn})` : `${opt.zh}（${opt.kindZh}）`}
                            onClick={() => setLiquidBackdrop(opt.value)}
                          >
                            {isEn ? opt.en : opt.shortZh}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                ) : null}

                <div className="ui-ap-section pearl-ap-sidebar-section">
                  <div className="ui-ap-section-head">
                    <span className="ui-ap-section-label">
                      {isEn ? 'Navigation Layout' : '导航栏形态'}
                    </span>
                    <span className="ui-ap-section-meta">
                      {isEn ? activeSidebarOption.en : activeSidebarOption.zh}
                    </span>
                  </div>
                  <div
                    className="ui-ap-seg-group pearl-ap-sidebar-seg"
                    role="group"
                    aria-label={isEn ? 'Navigation Layout' : '导航栏形态'}
                  >
                    {SIDEBAR_OPTIONS.map((opt) => {
                      const active = sidebarVariant === opt.value
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          className="ui-ap-seg-btn"
                          data-active={active ? 'true' : undefined}
                          aria-pressed={active}
                          title={isEn ? opt.descEn : opt.descZh}
                          onClick={() => setSidebarVariant(opt.value)}
                        >
                          {isEn ? opt.en : opt.zh}
                        </button>
                      )
                    })}
                  </div>
                </div>

                <div className="ui-ap-compact-row">
                  <span className="ui-ap-section-label">
                    {isEn ? 'Ambient Light' : '呼吸光场'}
                  </span>
                  <div
                    className="ui-ap-seg-group"
                    role="group"
                    aria-label={isEn ? 'Ambient Light' : '呼吸光场'}
                  >
                    {AMBIENT_OPTIONS.map((opt) => {
                      const active = ambientBreath === opt.value
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          className="ui-ap-seg-btn"
                          data-active={active ? 'true' : undefined}
                          aria-pressed={active}
                          onClick={() => setAmbientBreath(opt.value)}
                        >
                          {isEn ? opt.en : opt.zh}
                        </button>
                      )
                    })}
                  </div>
                </div>
              </div>
              ) : null}
            </div>

            <div className="ui-ap-foot">
              <span>
                {activeThemeLabel}
                {!hideWorkspaceLayout ? (
                  <span className="pearl-ap-foot-sb">
                    {' '}· {isEn ? activeSidebarOption.en : activeSidebarOption.zh}
                  </span>
                ) : null}
                {' '}· {pickerFontPx}px
              </span>
              <button
                type="button"
                className="ui-ap-reset-btn"
                onClick={resetAppearance}
              >
                {isEn ? 'Reset' : '恢复默认'}
              </button>
            </div>
          </div>
        </UiPopover>
      ) : null}

      <button
        type="button"
        className="pearl-icon-button pearl-mode-cycle-btn"
        aria-label={cycleLabel}
        title={cycleLabel}
        onClick={cycleMode}
      >
        {modePreference === 'light' ? (
          <Sun size={15} aria-hidden="true" />
        ) : modePreference === 'dark' ? (
          <Moon size={15} aria-hidden="true" />
        ) : (
          <Monitor size={15} aria-hidden="true" />
        )}
      </button>

      <div
        className="pearl-mode-segment"
        role="group"
        aria-label={isEn ? 'Page theme mode' : '明暗外观'}
      >
        <button
          type="button"
          className={`pearl-mode-segment-btn${modePreference === 'light' ? ' is-active' : ''}`}
          aria-pressed={modePreference === 'light'}
          aria-label={isEn ? 'Light mode' : '浅色模式'}
          title={isEn ? 'Light mode' : '浅色模式'}
          onClick={() => setModePreference('light')}
        >
          <Sun size={13} aria-hidden="true" />
        </button>
        <button
          type="button"
          className={`pearl-mode-segment-btn${modePreference === 'dark' ? ' is-active' : ''}`}
          aria-pressed={modePreference === 'dark'}
          aria-label={isEn ? 'Dark mode' : '深色模式'}
          title={isEn ? 'Dark mode' : '深色模式'}
          onClick={() => setModePreference('dark')}
        >
          <Moon size={13} aria-hidden="true" />
        </button>
        <button
          type="button"
          className={`pearl-mode-segment-btn${modePreference === 'system' ? ' is-active' : ''}`}
          aria-pressed={modePreference === 'system'}
          aria-label={isEn ? 'Follow system' : '跟随系统'}
          title={isEn ? 'Follow system' : '跟随系统'}
          onClick={() => setModePreference('system')}
        >
          <Monitor size={13} aria-hidden="true" />
        </button>
      </div>
    </div>
  )
}
