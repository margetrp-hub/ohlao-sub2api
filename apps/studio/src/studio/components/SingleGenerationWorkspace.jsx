import React, { useState } from 'react';
import {
  ChevronDown,
  KeyRound,
  LoaderCircle,
  RefreshCw,
  ScanSearch,
  Server,
  Upload,
  WandSparkles,
  X
} from 'lucide-react';
import { STUDIO_GATEWAY_PROXY, STUDIO_STANDALONE } from '../../aiGatewayClient.js';
import '../../styles/studio.motion-polish.css';
import { clampCountForProvider, STARTER_PROMPT_PRESETS } from '../providers/index.js';
import { providerLabel, usesGatewayAccount } from '../util/providerSettings.js';
import {
  isInsufficientBalanceError,
  isSingleGatewayProxyMode,
  navigateStudioHost
} from '../util/hostBridge.js';
import { compact } from '../util/formatters.js';
import { MODERATION, normalizeCount, normalizeSize } from '../util/imageOptions.js';
import { OUTPUT_FORMAT_LABELS } from '../util/resultFiles.js';
import { VIDEO_ASPECT_OPTIONS, VIDEO_DURATIONS, VIDEO_FPS_OPTIONS, VIDEO_MOTIONS, VIDEO_QUALITY, VIDEO_STYLES } from '../util/videoOptions.js';
import { GenerationTimingPanel, ProgressBar } from './generationStatus.jsx';
import { AutoTuneControlBar, AutoTuneCritiqueCard } from './AutoTunePanel.jsx';
import { LazyImage } from './media.jsx';
import { ResultGrid, VideoResultGrid } from './resultDisplay.jsx';

const VIDEO_STARTER_PRESETS = [
  {
    id: 'video-cinematic-follow',
    title: '电影感跟随',
    prompt: '黄昏金色光线穿过东京街头霓虹与蒸汽，低角度稳定器平稳跟随奔跑的少女背影，电影级浅景深与轻微胶片颗粒，慢动作细节'
  },
  {
    id: 'video-product-macro',
    title: '产品微距光影',
    prompt: '深色火山石桌面上一瓶磨砂玻璃香水，一束冷冽轮廓光缓缓扫过瓶身与悬浮水雾粒子，超微距推近镜头，极简高级商业广告质感'
  },
  {
    id: 'video-cyber-timelapse',
    title: '赛博夜景延时',
    prompt: '高空俯瞰雨夜未来都市高架车流尾灯拉出霓虹光轨，云雾快速掠过摩天楼顶，平滑航拍下坠摇镜，4K 电影宽银幕色调'
  },
  {
    id: 'video-hardware-explode',
    title: '硬件悬浮拆解',
    prompt: '深石墨棚拍空间中旗舰降噪耳机沿对角线悬浮爆炸拆解，阳极氧化铝外壳、芯片与紫铜振膜精准展开，镜头缓慢环绕捕捉金属高光'
  },
  {
    id: 'video-latte-slowmo',
    title: '冰萃拿铁慢镜',
    prompt: '9:16 竖屏高速慢动作：琥珀浓缩咖啡缓缓倒入满杯冰块与燕麦奶，炸开丝滑云雾漩涡，晨光侧逆光折射晶亮水珠'
  },
  {
    id: 'video-wabi-sunlight',
    title: '侘寂斜阳漫游',
    prompt: '16:9 日式侘寂风微水泥客厅，镜头沿羊羔绒沙发平稳横移，午后金色阳光穿过百叶窗投下的几何光斑轻柔流转'
  },
  {
    id: 'video-ink-gold-flow',
    title: '水墨流金演化',
    prompt: '温润生宣纸肌理上浓淡墨韵与细碎金粉随水流自然晕染舒展，镜头微幅环绕，东方意境片头包装质感，无水印'
  },
  {
    id: 'video-fpv-waterfall',
    title: 'FPV 峡谷飞瀑',
    prompt: '第一视角无人机贴近陡峭岩壁与飞瀑高速稳定穿梭，阳光穿透水雾形成丁达尔光束，空间纵深强烈，真实航拍质感'
  },
  {
    id: 'video-rain-cozy-loop',
    title: '治愈雨窗循环',
    prompt: '细雨滑落玻璃窗倒映远方城市散景，暖色书桌台灯照亮翻开的书本与冒着轻烟的热茶，宁静治愈的慢节奏氛围短片'
  }
];

export function SingleGenerationWorkspace({
  t,
  promptState,
  referenceState,
  providerState,
  paramState,
  generationState,
  resultState
}) {
  const {
    prompt, setPrompt, handleComposerPromptPaste, handleSinglePromptKeyDown,
    handleReversePromptFromReference, reversingPrompt, optimizeCurrentPrompt, optimizingPrompt
  } = promptState;
  const {
    isVideoSingleMode, singleReferenceCount, singleReferenceLimit, selectedCanvasNode,
    detectedPngMeta, applyDetectedPngMeta, setDetectedPngMeta, singleReferenceDropActive,
    setVideoDropActive, setReferenceDropActive, appendVideoReferenceImage, appendReferenceImages,
    videoReferencePasteFiles, referencePasteFiles, singleReferencePreviews,
    selectedLibraryReferenceThumb, selectedLibraryReferenceFull, selectedLibraryReferenceFallback,
    selectedLibraryReferenceTitle, selectedCase, singleReferenceFiles,
    removeVideoReferenceImage, removeReferenceImage
  } = referenceState;
  const {
    providerProfiles, activeProviderProfileId, gatewayKeyMissing = false, onSelectProvider, onOpenSettings,
    providerSettings, apiKey, hasVideoModels, videoModel, setVideoModel, videoModelOptions,
    model, setModel, imageModelOptions, currentImageProvider
  } = providerState;
  const {
    videoAspect, setVideoAspect, videoDuration, setVideoDuration, videoFps, setVideoFps,
    videoMotion, setVideoMotion, videoMotionLabel, videoStyle, setVideoStyle, videoStyleLabel,
    videoQuality, setVideoQuality, aspect, setAspect, aspectLabel, imageAspectOptions,
    setCustomSize, customSize, customSizeOptions, customSizeLabel, quality, setQuality,
    imageQualityOptions, qualityLabel, resolutionTier, setResolutionTier,
    imageResolutionTierOptions, resolutionTierLabel, imageCountRange, countValue, setCount,
    singleAdvancedOpen, setSingleAdvancedOpen, outputFormat, setOutputFormat,
    imageOutputFormatOptions, moderation, setModeration, moderationLabel
  } = paramState;
  const {
    handleGenerateAction, generationActionClass, generationActionDisabled,
    generationActionIcon, generationActionLabel, isGenerating, lastError = null, message, timing,
    progress, status, stopGeneration, autoTune
  } = generationState;
  const {
    hasPrimaryResult, singleResultCount, videoResults, currentDownloadMeta,
    setPreviewVideo, setPreviewImage, handleShareResult, results, compareBeforeUrl,
    openCompareForResult, handleExtendResultToCanvas, onCritiqueResult
  } = resultState;
  const hideProviderSelector = isSingleGatewayProxyMode(providerProfiles, providerSettings);
  const showGatewayKeyCta = Boolean(
    STUDIO_GATEWAY_PROXY
    && gatewayKeyMissing
    && usesGatewayAccount(providerSettings)
  );
  const showRechargeCta = Boolean(
    status === 'error'
    && isInsufficientBalanceError(lastError, message)
  );
  const showStatusPanel = Boolean(
    isGenerating
    || message
    || showRechargeCta
    || (timing && (timing.startedAt || timing.completedAt || timing.firstByteAt))
  );

  const [starterPage, setStarterPage] = useState(0);
  const [videoStarterPage, setVideoStarterPage] = useState(0);
  const visibleImageStarters = STARTER_PROMPT_PRESETS.slice(starterPage * 3, starterPage * 3 + 3);
  const visibleVideoStarters = VIDEO_STARTER_PRESETS.slice(videoStarterPage * 3, videoStarterPage * 3 + 3);

  return (
    <div className="singleGenerationWorkspace">
      <div className="singleGenerationShell">
        <div className="singleGenerationControlColumn">
          <section className="singleGenerationPanel singleGenerationFormPanel">
            <label className="singlePromptBox">
              <span>{t('single.promptLabel', '描述')}</span>
              <textarea
                value={prompt}
                onChange={(event) => setPrompt(event.target.value)}
                onPaste={handleComposerPromptPaste}
                onKeyDown={handleSinglePromptKeyDown}
                placeholder={isVideoSingleMode ? t('single.videoPromptPlaceholder', '描述你要生成的视频画面、镜头运动、节奏和风格...') : t('single.promptPlaceholder', '描述你想生成的图片，包含主体、场景、风格、光线和构图...')}
              />
            </label>
            {!String(prompt || '').trim() && !isVideoSingleMode ? (
              <div className="singleStarterBar">
                <span className="singleStarterLabel">
                  {t('single.tryStarter', '试试示例：')}
                </span>
                {visibleImageStarters.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className="singleHeadGhostBtn singleStarterPresetBtn"
                    onClick={() => setPrompt(t(item.promptKey, item.fallbackPrompt))}
                  >
                    {t(item.titleKey, item.fallbackTitle)}
                  </button>
                ))}
                {STARTER_PROMPT_PRESETS.length > 3 ? (
                  <button
                    type="button"
                    className="singleHeadGhostBtn singleStarterPresetBtn singleStarterShuffleBtn"
                    onClick={() => setStarterPage((page) => (page + 1) % Math.ceil(STARTER_PROMPT_PRESETS.length / 3))}
                    title={t('presets.shuffleStarters', '换一批')}
                  >
                    <RefreshCw size={12} />
                    <span>{t('presets.shuffleStarters', '换一批')}</span>
                  </button>
                ) : null}
              </div>
            ) : null}
            {!String(prompt || '').trim() && isVideoSingleMode ? (
              <div className="singleStarterBar">
                <span className="singleStarterLabel">
                  {t('single.tryVideoStarter', '镜头示例：')}
                </span>
                {visibleVideoStarters.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className="singleHeadGhostBtn singleStarterPresetBtn"
                    onClick={() => setPrompt(item.prompt)}
                  >
                    {item.title}
                  </button>
                ))}
                {VIDEO_STARTER_PRESETS.length > 3 ? (
                  <button
                    type="button"
                    className="singleHeadGhostBtn singleStarterPresetBtn singleStarterShuffleBtn"
                    onClick={() => setVideoStarterPage((page) => (page + 1) % Math.ceil(VIDEO_STARTER_PRESETS.length / 3))}
                    title={t('presets.shuffleStarters', '换一批')}
                  >
                    <RefreshCw size={12} />
                    <span>{t('presets.shuffleStarters', '换一批')}</span>
                  </button>
                ) : null}
              </div>
            ) : null}
            <div className="singleReferenceBlock">
              <div className="singleBlockTitle">
                <span>{t('references.title', '参考图')}</span>
                <div className="singleRefTitleActions">
                  {singleReferenceCount > 0 ? (
                    <button
                      type="button"
                      className="singleHeadGhostBtn"
                      onClick={handleReversePromptFromReference}
                      disabled={reversingPrompt}
                      title={t('references.reversePromptTitle', '用多模态模型从参考图反推提示词')}
                    >
                      <ScanSearch size={13} />
                      {reversingPrompt ? t('composer.optimizing', '分析中') : t('references.reversePrompt', '反推提示词')}
                    </button>
                  ) : null}
                  <em>{singleReferenceCount}/{singleReferenceLimit}</em>
                </div>
              </div>
              {detectedPngMeta ? (
                <div className="singlePngMetaBanner">
                  <span>{t('references.pngMetaTitle', '检测到 PNG 内嵌创作参数')}{detectedPngMeta.prompt ? ` · ${compact(detectedPngMeta.prompt, 44)}` : ''}</span>
                  <div className="singlePngMetaActions">
                    <button type="button" className="singleHeadGhostBtn" onClick={applyDetectedPngMeta}>{t('references.pngMetaApply', '一键套用参数')}</button>
                    <button type="button" className="singleHeadGhostBtn" onClick={() => setDetectedPngMeta(null)}>{t('references.pngMetaDismiss', '忽略')}</button>
                  </div>
                </div>
              ) : null}
              <label
                className={`singleUploadDrop ${singleReferenceDropActive ? 'isDragging' : ''}`}
                tabIndex={0}
                onDragEnter={(event) => {
                  event.preventDefault();
                  if (isVideoSingleMode) setVideoDropActive(true);
                  else setReferenceDropActive(true);
                }}
                onDragOver={(event) => {
                  event.preventDefault();
                  if (isVideoSingleMode) setVideoDropActive(true);
                  else setReferenceDropActive(true);
                }}
                onDragLeave={() => {
                  setReferenceDropActive(false);
                  setVideoDropActive(false);
                }}
                onDrop={(event) => {
                  event.preventDefault();
                  setReferenceDropActive(false);
                  setVideoDropActive(false);
                  if (isVideoSingleMode) appendVideoReferenceImage(event.dataTransfer?.files);
                  else appendReferenceImages(event.dataTransfer?.files);
                }}
                onPaste={isVideoSingleMode ? videoReferencePasteFiles : referencePasteFiles}
              >
                <Upload size={16} />
                <span>{singleReferenceCount ? t('references.addMore', '继续添加 / 拖入更多') : t('references.upload', '拖拽 / 粘贴 / 上传参考图')}</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  multiple={!isVideoSingleMode}
                  onChange={(event) => {
                    if (isVideoSingleMode) appendVideoReferenceImage(event.target.files);
                    else appendReferenceImages(event.target.files);
                    event.target.value = '';
                  }}
                />
              </label>
              {singleReferencePreviews.length || selectedLibraryReferenceThumb ? (
                <div className="singleReferenceThumbs">
                  {selectedLibraryReferenceThumb && !isVideoSingleMode ? (
                    <figure>
                      <button
                        type="button"
                        onClick={() => setPreviewImage({
                          url: selectedLibraryReferenceFull || selectedLibraryReferenceThumb,
                          fallbackSrc: selectedLibraryReferenceFallback,
                          index: 0,
                          downloadMeta: {
                            mode: 'library-reference',
                            providerId: model,
                            prompt: selectedCase?.prompt || selectedCase?.promptPreview || prompt.trim(),
                            createdAt: new Date().toISOString()
                          }
                        })}
                      >
                        <LazyImage src={selectedLibraryReferenceThumb} alt={selectedCase?.imageAlt || selectedLibraryReferenceTitle} />
                      </button>
                      <figcaption>{t('references.libraryPreview', '灵感图')}</figcaption>
                    </figure>
                  ) : null}
                  {singleReferencePreviews.map((url, index) => (
                    <figure key={url}>
                      <button
                        type="button"
                        onClick={() => setPreviewImage({
                          url,
                          index,
                          downloadMeta: {
                            mode: 'reference',
                            providerId: isVideoSingleMode ? videoModel : model,
                            prompt: prompt.trim(),
                            createdAt: new Date().toISOString()
                          }
                        })}
                      >
                        <LazyImage src={url} alt={singleReferenceFiles[index]?.name || t('references.referenceIndex', '参考 {index}', { index: index + 1 })} />
                      </button>
                      <button
                        type="button"
                        className="singleReferenceRemove"
                        onClick={() => isVideoSingleMode ? removeVideoReferenceImage() : removeReferenceImage(index)}
                        aria-label={t('references.remove', '移除参考图')}
                      >
                        <X size={13} />
                      </button>
                      <figcaption>{singleReferenceFiles[index]?.name || t('references.referenceIndex', '参考 {index}', { index: index + 1 })}</figcaption>
                    </figure>
                  ))}
                </div>
              ) : null}
            </div>
            <div className={`singleFieldGrid ${hideProviderSelector ? 'singleFieldGrid--single' : ''}`}>
              {!hideProviderSelector ? (
                <label className="singleField">
                  <span>{t('settings.provider', '供应商')}</span>
                  {providerProfiles.length ? (
                    <select value={activeProviderProfileId} onChange={(event) => onSelectProvider?.(event.target.value)}>
                      {providerProfiles.map((profile) => <option key={profile.id} value={profile.id} disabled={profile.disabled}>{profile.name}</option>)}
                    </select>
                  ) : (
                    <button type="button" className="singleKeyButton" onClick={onOpenSettings}>
                      {STUDIO_STANDALONE ? <Server size={14} /> : <KeyRound size={14} />}
                      <strong>{STUDIO_STANDALONE && !['manual', 'platform'].includes(providerSettings.apiKeySource)
                        ? t('settings.studioManagedProvider', '服务端托管')
                        : providerLabel(providerSettings, apiKey, t)}</strong>
                    </button>
                  )}
                </label>
              ) : null}
              {isVideoSingleMode ? (
                <label className="singleField">
                  <span>{t('params.videoModel', '视频模型')}</span>
                  <select value={hasVideoModels ? videoModel : ''} onChange={(event) => setVideoModel(event.target.value)} disabled={!hasVideoModels}>
                    {hasVideoModels ? videoModelOptions.map((item) => <option key={item.id} value={item.id}>{item.label || item.id}</option>) : (
                      <option value="">{t('params.currentKeyNoVideo', '当前 Key 未开放视频模型')}</option>
                    )}
                  </select>
                </label>
              ) : (
                <label className="singleField">
                  <span>{t('params.imageModel', '图片模型')}</span>
                  <select value={model} onChange={(event) => setModel(event.target.value)} disabled={!imageModelOptions.length}>
                    {!imageModelOptions.length ? <option value="">{providerSettings.apiKeySource === 'platform' ? t('params.noAvailableModels', '暂无可用模型') : t('params.defaultModels', '默认模型')}</option> : null}
                    {imageModelOptions.map((item) => <option key={item.id} value={item.id}>{item.label || item.id}</option>)}
                  </select>
                </label>
              )}
            </div>
            <div className="singleParamsGrid">
              {isVideoSingleMode ? (
                <>
                  <label className="singleField">
                    <span>{t('params.videoAspect', '视频比例')}</span>
                    <select value={videoAspect} onChange={(event) => setVideoAspect(event.target.value)}>
                      {VIDEO_ASPECT_OPTIONS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
                    </select>
                  </label>
                  <label className="singleField">
                    <span>{t('params.duration', '时长')}</span>
                    <select value={videoDuration} onChange={(event) => setVideoDuration(Number(event.target.value))}>
                      {VIDEO_DURATIONS.map((item) => <option key={item} value={item}>{item}s</option>)}
                    </select>
                  </label>
                  <label className="singleField">
                    <span>{t('params.fps', '帧率')}</span>
                    <select value={videoFps} onChange={(event) => setVideoFps(Number(event.target.value))}>
                      {VIDEO_FPS_OPTIONS.map((item) => <option key={item} value={item}>{item} fps</option>)}
                    </select>
                  </label>
                  <label className="singleField">
                    <span>{t('params.motion', '镜头运动')}</span>
                    <select value={videoMotion} onChange={(event) => setVideoMotion(event.target.value)}>
                      {VIDEO_MOTIONS.map((item) => <option key={item.value} value={item.value}>{videoMotionLabel(item)}</option>)}
                    </select>
                  </label>
                  <label className="singleField">
                    <span>{t('params.style', '风格')}</span>
                    <select value={videoStyle} onChange={(event) => setVideoStyle(event.target.value)}>
                      {VIDEO_STYLES.map((item) => <option key={item.value} value={item.value}>{videoStyleLabel(item)}</option>)}
                    </select>
                  </label>
                  <label className="singleField">
                    <span>{t('params.videoQuality', '视频画质')}</span>
                    <select value={videoQuality} onChange={(event) => setVideoQuality(event.target.value)}>
                      {VIDEO_QUALITY.map((item) => <option key={item} value={item}>{item === 'auto' ? t('params.auto', '自动') : item === 'high' ? t('params.high', '高') : t('params.standard', '标准')}</option>)}
                    </select>
                  </label>
                </>
              ) : (
                <>
                  <label className="singleField">
                    <span>{t('params.aspect', '尺寸比例')}</span>
                    <select
                      value={aspect}
                      onChange={(event) => {
                        const nextAspect = event.target.value;
                        setAspect(nextAspect);
                        const matched = imageAspectOptions.find((item) => item.value === nextAspect);
                        if (matched?.size) setCustomSize(matched.size);
                      }}
                    >
                      {imageAspectOptions.map((item) => <option key={item.value} value={item.value}>{aspectLabel ? aspectLabel(item) : item.label}</option>)}
                    </select>
                  </label>
                  {aspect === 'custom' ? (
                    <label className="singleField">
                      <span>{t('params.apiSize', '接口尺寸')}</span>
                      <select value={customSize} onChange={(event) => setCustomSize(normalizeSize(event.target.value))}>
                        {customSizeOptions.map((item) => <option key={item.value} value={item.value}>{customSizeLabel(item)}</option>)}
                      </select>
                    </label>
                  ) : null}
                  <label className="singleField">
                    <span>{t('params.quality', '质量')}</span>
                    <select value={quality} onChange={(event) => setQuality(event.target.value)}>
                      {imageQualityOptions.map((item) => <option key={item} value={item}>{qualityLabel(item)}</option>)}
                    </select>
                  </label>
                  <label className="singleField">
                    <span>{t('params.resolution', '分辨率')}</span>
                    <select value={resolutionTier} onChange={(event) => setResolutionTier(event.target.value)}>
                      {imageResolutionTierOptions.map((item) => <option key={item.value} value={item.value}>{resolutionTierLabel(item)}</option>)}
                    </select>
                  </label>
                  <div className="singleField">
                    <span>{t('params.imageCount', '图片数量')}</span>
                    <div className="singleCountStepper">
                      <button
                        type="button"
                        className="singleCountBtn"
                        disabled={countValue <= imageCountRange.min}
                        onClick={() => setCount(clampCountForProvider(countValue - 1, currentImageProvider, normalizeCount))}
                        aria-label={`${t('params.imageCount', '图片数量')} -`}
                      >-</button>
                      <input
                        type="number"
                        aria-label={t('params.imageCount', '图片数量')}
                        min={imageCountRange.min}
                        max={imageCountRange.max}
                        value={countValue}
                        onChange={(event) => setCount(clampCountForProvider(event.target.value, currentImageProvider, normalizeCount))}
                      />
                      <button
                        type="button"
                        className="singleCountBtn"
                        disabled={countValue >= imageCountRange.max}
                        onClick={() => setCount(clampCountForProvider(countValue + 1, currentImageProvider, normalizeCount))}
                        aria-label={`${t('params.imageCount', '图片数量')} +`}
                      >+</button>
                    </div>
                  </div>
                </>
              )}
            </div>
            {!isVideoSingleMode ? (
              <div className={`singleAdvancedParams ${singleAdvancedOpen ? 'isOpen' : ''}`}>
                <button
                  type="button"
                  className="singleAdvancedToggle"
                  aria-expanded={singleAdvancedOpen}
                  onClick={() => setSingleAdvancedOpen((open) => !open)}
                >
                  <span>{t('params.moreOptions', '更多选项')}</span>
                  <em>{`${OUTPUT_FORMAT_LABELS[outputFormat] || outputFormat} · ${moderationLabel(moderation)}`}</em>
                  <ChevronDown size={14} className={singleAdvancedOpen ? 'isRotated' : ''} />
                </button>
                <div
                  className={`singleAdvancedCollapse ${singleAdvancedOpen ? 'isOpen' : ''}`}
                  inert={!singleAdvancedOpen}
                  aria-hidden={!singleAdvancedOpen}
                >
                  <div className="singleAdvancedCollapseInner">
                    <div className="singleAdvancedGrid">
                      <label className="singleField">
                        <span>{t('params.format', '格式')}</span>
                        <select value={outputFormat} onChange={(event) => setOutputFormat(event.target.value)}>
                          {imageOutputFormatOptions.map((item) => <option key={item} value={item}>{OUTPUT_FORMAT_LABELS[item] || item}</option>)}
                        </select>
                      </label>
                      <label className="singleField">
                        <span>{t('params.moderation', '审核')}</span>
                        <select value={moderation} onChange={(event) => setModeration(event.target.value)}>
                          {MODERATION.map((item) => <option key={item} value={item}>{moderationLabel(item)}</option>)}
                        </select>
                      </label>
                    </div>
                  </div>
                </div>
              </div>
            ) : null}
            {!isVideoSingleMode ? (
              <AutoTuneControlBar compact autoTune={autoTune} t={t} />
            ) : null}
            {showGatewayKeyCta ? (
              <div className="studioRecoveryBanner" role="status">
                <span>{t('statusMessages.gatewayKeyMissing', '当前账号还没有可用的 API Key，创建后即可开始生图与视频创作。')}</span>
                <button
                  type="button"
                  className="studioRecoveryCta"
                  onClick={() => navigateStudioHost('/keys?action=create')}
                >
                  <KeyRound size={14} />
                  <span>{t('auth.createApiKey', '去创建 API Key')}</span>
                </button>
              </div>
            ) : null}
            <div className={`singleActionBar${showGatewayKeyCta ? ' isKeyMissing' : ''}`}>
              <button type="button" onClick={optimizeCurrentPrompt} disabled={optimizingPrompt}>
                {optimizingPrompt ? <LoaderCircle className="spin" size={18} /> : <WandSparkles size={18} />}
                {optimizingPrompt ? t('composer.optimizing', '优化中') : t('composer.optimize', '优化')}
              </button>
              <button
                type="button"
                className={`singleGenerateButton ${generationActionClass}`}
                onClick={handleGenerateAction}
                disabled={generationActionDisabled}
                title={typeof navigator !== 'undefined' && /mac/i.test(navigator.platform || '') ? '⌘ + Enter' : 'Ctrl + Enter'}
              >
                {generationActionIcon}
                {generationActionLabel}
              </button>
            </div>
          </section>
          {showStatusPanel ? (
            <section className="singleGenerationPanel singleStatusPanel">
              <div className="singleGenerationHead">
                <div>
                  <strong>{t('single.statusTitle', '生成状态')}</strong>
                </div>
                {isGenerating ? (
                  <button type="button" onClick={stopGeneration}>
                    <X size={14} />
                    {t('composer.stopWaiting', '停止')}
                  </button>
                ) : null}
              </div>
              <ProgressBar progress={progress} active={status === 'loading' || status === 'success' || progress.stage === 'failed' || progress.stage === 'pending_review'} t={t} />
              <GenerationTimingPanel timing={timing} t={t} />
              {message ? <p className={`singleStatusLine ${status}`}>{message}</p> : null}
              {showRechargeCta ? (
                <div className="studioRecoveryActions">
                  <button
                    type="button"
                    className="studioRecoveryCta"
                    onClick={() => navigateStudioHost('/purchase')}
                  >
                    {t('errors.goRecharge', '去充值余额')}
                  </button>
                </div>
              ) : null}
            </section>
          ) : null}
        </div>
        <div className="singleGenerationSide">
          <section className={`singleGenerationPanel singleLatestResult ${hasPrimaryResult ? 'hasResult' : ''}`}>
            {hasPrimaryResult && (isVideoSingleMode || singleResultCount > 1) ? (
              <div className="singleGenerationHead singleStageCompactHead">
                <div>
                  <span>{t('composer.resultCount', '共 {count} 张', { count: singleResultCount })}</span>
                </div>
              </div>
            ) : null}
            {isVideoSingleMode ? (
              <VideoResultGrid
                urls={videoResults}
                downloadMeta={currentDownloadMeta}
                generatingCount={isGenerating ? 1 : 0}
                onPreview={(url, index) => setPreviewVideo({ url, index })}
                onShare={handleShareResult}
                t={t}
              />
            ) : (
              <ResultGrid
                urls={results}
                featured
                carousel
                outputFormat={outputFormat}
                downloadMeta={currentDownloadMeta}
                generatingCount={isGenerating ? Math.max(1, countValue) : 0}
                compareAvailable={Boolean(compareBeforeUrl)}
                onCompare={openCompareForResult}
                onExtendToCanvas={handleExtendResultToCanvas}
                onCritique={!isVideoSingleMode ? onCritiqueResult : undefined}
                critiquing={Boolean(autoTune?.isCritiquing ?? autoTune?.critiquing)}
                onPreview={(url, index) => setPreviewImage({ url, index })}
                onShare={handleShareResult}
                t={t}
              />
            )}
          </section>
          {!isVideoSingleMode ? (
            <AutoTuneCritiqueCard autoTune={autoTune} t={t} />
          ) : null}
        </div>
      </div>
    </div>
  );
}
