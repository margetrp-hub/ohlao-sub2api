// Image Agent Studio — Author: ohlao (dual-host React 19 component: standalone + native Pearl mount)
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { KeyRound } from 'lucide-react';
import './studio.css';
import './styles/studio.polish-legacy.css';
import './styles/studio.canvas-workspace.css';
import './styles/studio.composer-workspace.css';
import './styles/studio.composer-shell.css';
import './styles/studio.queue-progress.css';
import './styles/studio.composer-layout.css';
import './styles/studio.reference-panel.css';
import './styles/studio.composer-conversation.css';
import './styles/studio.interactions.css';
import './styles/studio.final-state.css';
import './styles/studio.composer-final.css';
import './styles/studio.imageforge-polish.css';
import './styles/studio.composer-codex.css';
import './styles/studio.workstation-shell.css';
import './styles/studio.composer-state-polish.css';
import './styles/studio.apple-refinement.css';
import './styles/studio.single-flow.css';
import './styles/studio.typography.css';
import './styles/studio.media-polish.css';
import {
  getLoginUrl,
  hasSameOriginGatewaySession,
  isEmbeddedStudioLaunch,
  loadSession,
  STUDIO_GATEWAY_PROXY,
  STUDIO_STANDALONE
} from './aiGatewayClient';
import { WORKSPACES } from './studio/util/studioHelpers.js';
import { CreationDesk } from './studio/components/CreationDesk.jsx';
import { buildCreationDeskProps, buildGalleryWorkspaceProps } from './studio/state/deskPropsContract.js';
import { StudioAppModals } from './studio/components/StudioModalHost.jsx';
import { createTranslator, loadStudioLanguage, nextLanguage, saveStudioLanguage, SUPPORTED_LANGUAGES } from './studio/i18n.js';
import { LeftRail } from './studio/components/leftRail.jsx';
import { apiKeyDisplay, providerLabel } from './studio/util/providerSettings.js';
import { loadTheme, saveTheme } from './studio/storage/themeStorage.js';
import { Topbar } from './studio/components/topbar.jsx';
import { StudioErrorBoundary } from './studio/components/StudioErrorBoundary.jsx';
import { loadFirstRunState } from './studio/util/firstRun.js';
import {
  FALLBACK_VIDEO_INSPIRATIONS,
  loadActiveCurrentSession,
  loadCurrentSession,
  PROMPT_PRESETS
} from './studio/runtime/studioShared.js';
import { useStudioAuthAndProviders } from './studio/hooks/useStudioAuthAndProviders.js';
import { useStudioLibraryAndHistory } from './studio/hooks/useStudioLibraryAndHistory.js';
import { navigateStudioHost, registerStudioHostBridge } from './studio/util/hostBridge.js';

const GalleryWorkspacePanel = React.lazy(() => import('./studio/components/galleryWorkspace.jsx').then((module) => ({
  default: module.GalleryWorkspacePanel
})));

const BASE_PATH = import.meta.env.BASE_URL || '/';
const STUDIO_BACK_URL = import.meta.env.VITE_STUDIO_BACK_URL || '/';
const STUDIO_ADMIN_URL = new URL('admin.html', new URL(BASE_PATH, window.location.origin)).pathname;
const LIBRARY_AUTH_REQUIRED = String(import.meta.env.VITE_STUDIO_LIBRARY_AUTH_REQUIRED || '').toLowerCase() === 'true';

function canUseClientGenerationFallback() {
  return Boolean(import.meta.env.DEV && !STUDIO_STANDALONE && !STUDIO_GATEWAY_PROXY);
}

const isIframeEmbedded = typeof window !== 'undefined' && window.self !== window.top;
if (isIframeEmbedded && typeof document !== 'undefined') {
  document.documentElement.dataset.studioEmbedded = '1';
}

function applyHostStudioTokens(tokens) {
  if (typeof document === 'undefined' || !tokens || typeof tokens !== 'object') return;
  const root = document.documentElement;
  for (const [key, value] of Object.entries(tokens)) {
    if ((key.startsWith('--studio-') || key.startsWith('--ias-')) && typeof value === 'string' && value.length <= 220) {
      root.style.setProperty(key, value);
    }
  }
}

function syncInitialHostThemeFromParent() {
  if (!isIframeEmbedded || typeof window === 'undefined') return null;
  try {
    const pDoc = window.parent.document.documentElement;
    const scheme = pDoc.getAttribute('data-theme') === 'dark' || pDoc.classList.contains('dark') ? 'dark' : 'light';
    const cs = window.parent.getComputedStyle(pDoc);
    const pick = (name) => cs.getPropertyValue(name).trim();
    const bg = pick('--canvas');
    const surface = pick('--surface');
    const soft = pick('--surface-soft');
    const border = pick('--border');
    const text = pick('--text');
    const muted = pick('--muted');
    const accent = pick('--accent');
    const onAccent = pick('--on-accent');
    const accentSoft = pick('--accent-soft');
    const radiusPanel = pick('--radius-panel');
    const radiusCtrl = pick('--radius-control');
    const fontSans = pick('--font-sans');
    const tokens = {};
    if (bg) { tokens['--studio-bg'] = bg; tokens['--ias-bg'] = bg; tokens['--studio-stage-bg'] = bg; }
    if (surface) {
      tokens['--studio-surface'] = surface;
      tokens['--studio-surface-strong'] = surface;
      tokens['--ias-surface'] = surface;
    }
    if (soft) { tokens['--studio-surface-soft'] = soft; tokens['--studio-surface-hover'] = soft; }
    if (border) { tokens['--studio-border'] = border; tokens['--studio-border-strong'] = border; tokens['--ias-line'] = border; }
    if (text) { tokens['--studio-text'] = text; tokens['--studio-text-strong'] = text; tokens['--ias-ink'] = text; }
    if (muted) { tokens['--studio-muted'] = muted; tokens['--ias-copy'] = muted; }
    if (accent) {
      tokens['--studio-primary'] = accent;
      tokens['--studio-primary-strong'] = accent;
      tokens['--studio-cta-bg'] = accent;
      tokens['--studio-cta-hover'] = accent;
      tokens['--studio-accent'] = accent;
      tokens['--studio-info'] = accent;
      tokens['--ias-accent'] = accent;
    }
    if (onAccent) tokens['--studio-on-primary'] = onAccent;
    if (accentSoft) tokens['--studio-accent-soft'] = accentSoft;
    if (radiusPanel) tokens['--studio-radius-panel'] = radiusPanel;
    if (radiusCtrl) tokens['--studio-radius-control'] = radiusCtrl;
    if (fontSans) tokens['--studio-font-sans'] = fontSans;
    applyHostStudioTokens(tokens);
    const design = pDoc.getAttribute('data-ui-design');
    const pack = pDoc.getAttribute('data-ui-pack');
    const palette = pDoc.getAttribute('data-palette');
    if (design) document.documentElement.dataset.uiDesign = design;
    if (pack) document.documentElement.dataset.uiPack = pack;
    if (palette) {
      document.documentElement.dataset.palette = palette;
      document.documentElement.dataset.uiPalette = palette;
    }
    return scheme;
  } catch {
    return null;
  }
}

const initialParentTheme = syncInitialHostThemeFromParent();

function resolveInitialWorkspace(initialCurrentSession, requestedModeOverride) {
  const override = String(requestedModeOverride || '').trim().toLowerCase();
  if (override === 'video' || override === 'image') return override;
  if (typeof window !== 'undefined') {
    const requestedMode = String(new URLSearchParams(window.location.search).get('mode') || '').trim().toLowerCase();
    if (requestedMode === 'video' || requestedMode === 'image') return requestedMode;
  }
  return initialCurrentSession?.mode === 'video' ? 'video' : 'image';
}

export function StudioApp({ nativeHost } = {}) {
  const isNativeHost = Boolean(nativeHost);
  const embedded = Boolean(nativeHost?.embedded ?? isIframeEmbedded);

  const authorizingOnEntry = useMemo(() => {
    const explicit = (STUDIO_STANDALONE || STUDIO_GATEWAY_PROXY) && isEmbeddedStudioLaunch();
    const sameOrigin = !explicit && hasSameOriginGatewaySession();
    return explicit || sameOrigin;
  }, []);

  const initialSession = useMemo(() => (authorizingOnEntry ? null : loadSession()), [authorizingOnEntry]);
  const initialCurrentSession = useMemo(() => (
    authorizingOnEntry ? null : (initialSession?.accessToken ? loadActiveCurrentSession() : loadCurrentSession())
  ), [initialSession?.accessToken, authorizingOnEntry]);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [billingOpen, setBillingOpen] = useState(false);
  const [inspirationUploadOpen, setInspirationUploadOpen] = useState(false);
  const [inspirationUploadDraft, setInspirationUploadDraft] = useState(null);
  const [language, setLanguage] = useState(() => (
    nativeHost?.locale
      ? (String(nativeHost.locale).toLowerCase().startsWith('en') ? 'en' : 'zh-CN')
      : loadStudioLanguage()
  ));
  const t = useMemo(() => createTranslator(language), [language]);
  const [theme, setTheme] = useState(() => nativeHost?.theme || initialParentTheme || loadTheme());
  const [railCollapsed, setRailCollapsed] = useState(false);
  const [mobileRailOpen, setMobileRailOpen] = useState(false);
  const [activeWorkspace, setActiveWorkspace] = useState(() => resolveInitialWorkspace(initialCurrentSession, nativeHost?.mode));
  const [canvasFocusSignal, setCanvasFocusSignal] = useState(0);

  useEffect(() => {
    if (!isNativeHost) return undefined;
    return registerStudioHostBridge({
      navigate: nativeHost.onNavigate,
      onBalanceUpdated: nativeHost.onBalanceUpdated,
      onRefreshAuthToken: nativeHost.onRefreshAuthToken
    });
  }, [isNativeHost, nativeHost?.onNavigate, nativeHost?.onBalanceUpdated, nativeHost?.onRefreshAuthToken]);

  useEffect(() => {
    if (nativeHost?.theme === 'dark' || nativeHost?.theme === 'light') {
      setTheme(nativeHost.theme);
    }
  }, [nativeHost?.theme]);

  useEffect(() => {
    if (typeof nativeHost?.locale === 'string' && nativeHost.locale) {
      setLanguage(nativeHost.locale.toLowerCase().startsWith('en') ? 'en' : 'zh-CN');
    }
  }, [nativeHost?.locale]);

  useEffect(() => {
    const requested = String(nativeHost?.mode || '').trim().toLowerCase();
    if (requested === 'image' || requested === 'video') {
      setActiveWorkspace(requested);
    }
  }, [nativeHost?.mode]);

  const localRuntimeDetected = !STUDIO_STANDALONE && !STUDIO_GATEWAY_PROXY && typeof document !== 'undefined' && (
    document.querySelector('meta[name="studio-auth-mode"]')?.getAttribute('content') === 'local'
    || Boolean(window?.studioDesktop)
    || import.meta.env.VITE_DEV_LOCAL_RUNTIME === 'true'
  );

  const resetLibraryRef = useRef(null);
  const auth = useStudioAuthAndProviders({
    authorizingOnEntry,
    initialSession,
    localRuntimeDetected,
    embedded,
    settingsOpen,
    setSettingsOpen,
    setActiveWorkspace,
    onResetLibraryForLogout: () => resetLibraryRef.current?.(),
    t
  });

  const lib = useStudioLibraryAndHistory({
    initialCurrentSession,
    session: auth.session,
    profile: auth.profile,
    activeWorkspace,
    setActiveWorkspace,
    setSettingsOpen,
    setCreditsEnabled: auth.setCreditsEnabled,
    setBootError: auth.setBootError,
    handleRequireLogin: auth.handleRequireLogin,
    setInspirationUploadOpen,
    setInspirationUploadDraft,
    STUDIO_STANDALONE,
    t
  });
  resetLibraryRef.current = lib.resetLibraryForLogout;

  useEffect(() => {
    if (isNativeHost) return;
    document.documentElement.dataset.theme = theme;
    document.documentElement.dataset.iasTheme = theme;
    document.documentElement.style.colorScheme = theme;
    saveTheme(theme);
  }, [isNativeHost, theme]);

  useEffect(() => {
    if (isNativeHost || typeof window === 'undefined') return undefined;
    if (window.self !== window.top) {
      document.documentElement.dataset.studioEmbedded = '1';
    }
    const onHostTheme = (event) => {
      if (event.origin !== window.location.origin) return;
      const data = event.data;
      if (!data || (data.type !== 'ohlao:theme-sync' && data.type !== 'ohlao:theme')) return;
      const nextScheme = data.scheme === 'dark' || data.theme === 'dark'
        ? 'dark'
        : (data.scheme === 'light' || data.theme === 'light' ? 'light' : null);
      if (nextScheme) {
        setTheme(nextScheme);
      }
      if (data.palette) {
        document.documentElement.dataset.palette = data.palette;
        document.documentElement.dataset.uiPalette = data.palette;
      }
      if (data.design) document.documentElement.dataset.uiDesign = data.design;
      if (data.pack) document.documentElement.dataset.uiPack = data.pack;
      else if ('pack' in data) delete document.documentElement.dataset.uiPack;
      if (data.uiTheme) document.documentElement.dataset.uiTheme = data.uiTheme;
      if (data.decoration) document.documentElement.dataset.decoration = data.decoration;
      if (data.font) document.documentElement.dataset.font = data.font;
      if (data.fontSize) document.documentElement.style.fontSize = data.fontSize;
      if (data.tokens) applyHostStudioTokens(data.tokens);
      if (typeof data.locale === 'string' && data.locale) {
        const mappedLocale = data.locale.toLowerCase().startsWith('en') ? 'en' : 'zh-CN';
        setLanguage(mappedLocale);
      }
    };
    window.addEventListener('message', onHostTheme);
    return () => window.removeEventListener('message', onHostTheme);
  }, [isNativeHost]);

  useEffect(() => {
    if (isNativeHost) return;
    document.documentElement.lang = language;
    document.title = t('app.title', '创作工作台');
    saveStudioLanguage(language);
  }, [isNativeHost, language, t]);

  const handleThemeToggle = () => {
    if (typeof nativeHost?.onThemeToggle === 'function') {
      nativeHost.onThemeToggle();
      return;
    }
    setTheme((value) => (value === 'dark' ? 'light' : 'dark'));
  };

  const isLibraryLocked = LIBRARY_AUTH_REQUIRED && !auth.session?.accessToken;
  const workspaceIsDesk = activeWorkspace === 'image' || activeWorkspace === 'video';

  if (!STUDIO_GATEWAY_PROXY && auth.bootError && lib.libraryRequested && !lib.siteData) {
    return <main className="studioError">{t('errors.loadFailedPrefix', '加载失败：')}{auth.bootError}</main>;
  }

  if ((STUDIO_STANDALONE || STUDIO_GATEWAY_PROXY) && !auth.session?.accessToken) {
    if (embedded && auth.bootError) {
      return (
        <main className="studioError">
          <div className="studioErrorCard" role="alert">
            <KeyRound size={22} className="studioErrorIcon" aria-hidden="true" />
            <strong>{t('auth.gatewayReconnectTitle', '创作台连接尚未就绪')}</strong>
            <span>{t('auth.gatewayReconnectNotice', '登录状态尚未同步，请点击右上角刷新重试。')}</span>
            <div className="studioErrorActions">
              <button
                type="button"
                className="studioErrorPrimary"
                onClick={() => navigateStudioHost('/login')}
              >
                {t('auth.reconnect', '重新连接')}
              </button>
              <button
                type="button"
                className="studioErrorSecondary"
                onClick={() => window.location.reload()}
              >
                {t('common.refresh', '刷新页面')}
              </button>
            </div>
          </div>
        </main>
      );
    }
    return (
      <main className="studioError">
        <div className="studioErrorCard" role="status">
          <span>
            {authorizingOnEntry
              ? t('auth.syncingSession', '正在同步账号会话...')
              : t('auth.redirectingToLogin', '正在前往登录...')}
          </span>
        </div>
      </main>
    );
  }

  const creationDeskProps = buildCreationDeskProps({
    sessionState: {
      sessionId: lib.deskSessionId,
      activeWorkspace,
      remoteSession: lib.remoteSession,
      remoteSessionReady: lib.remoteSessionReady,
      persistenceKey: lib.persistenceKey,
      sessionSnapshot: lib.currentSessionSnapshot,
      promptPresets: lib.siteData?.promptPresets || PROMPT_PRESETS,
      focusSignal: canvasFocusSignal,
      language,
      t
    },
    libraryState: {
      selectedCase: lib.selectedCase,
      selectedHistory: lib.selectedHistory,
      appendTemplateRequest: lib.appendTemplateRequest
    },
    providerState: {
      apiKey: auth.apiKey,
      client: auth.client,
      assistantClient: auth.assistantClient,
      assistantProviderSettings: auth.assistantProviderSettings,
      providerSettings: auth.providerSettings,
      providerProfiles: auth.workspaceProviderProfiles,
      activeProviderProfileId: auth.workspaceProviderId,
      modelOptions: auth.modelOptions,
      modelsStatus: auth.modelsStatus,
      usageSummary: auth.usageSummary,
      isAuthenticated: Boolean(auth.session?.accessToken),
      gatewayKeyMissing: auth.gatewayKeyMissing,
      canClientGenerationFallback: canUseClientGenerationFallback()
    },
    onboardingState: {
      firstRunRequest: auth.firstRunRequest
    },
    deskActions: {
      onResolveCase: lib.resolveLibraryCase,
      onProviderChange: auth.handleProviderChange,
      onSelectProvider: auth.handleSelectProvider,
      onRequireLogin: auth.handleRequireLogin,
      onOpenSettings: () => setSettingsOpen(true),
      onOpenMissingConnection: () => {
        if (!['completed', 'dismissed'].includes(loadFirstRunState())) auth.handleOpenFirstRun();
        else setSettingsOpen(true);
      },
      onProfileRefresh: auth.refreshProfile,
      onHistoryAdd: lib.handleHistoryAdd,
      onSessionSnapshot: lib.handleSessionSnapshot,
      onAppendTemplateConsumed: (requestId) => {
        lib.setAppendTemplateRequest((current) => (current?.id === requestId ? null : current));
      },
      onOpenWorkspace: (workspace) => lib.handleWorkspaceChange(workspace, { preserveHistory: true }),
      onFirstRunRequestConsumed: (requestId) => auth.setFirstRunRequest((current) => (current?.id === requestId ? null : current)),
      onShareResult: lib.handleOpenCommunityShare,
      onOpenMobileRail: () => setMobileRailOpen(true)
    }
  });

  const buildGalleryBundle = (type, overrides = {}) => buildGalleryWorkspaceProps({
    viewState: {
      type,
      query: lib.query,
      category: lib.category,
      showFavoritesOnly: lib.showFavoritesOnly,
      loading: !lib.siteData
    },
    catalogState: {
      cases: lib.visibleCases,
      categoryGroups: lib.categoryGroups,
      selected: lib.selectedCase,
      totalCaseCount: lib.siteData?.cases?.length || 0,
      videoInspirations: lib.siteData?.videoInspirations || FALLBACK_VIDEO_INSPIRATIONS,
      favoriteTemplates: lib.favoriteTemplates,
      licenseNotice: lib.siteData?.license
    },
    historyState: {
      historyItems: lib.filteredHistoryItems,
      historyStatus: lib.historyStatus,
      historyHasMore: lib.historyNextOffset !== null,
      historyLoadingMore: lib.historyLoadingMore,
      selectedHistoryId: lib.selectedHistory?.id
    },
    galleryActions: {
      onSelect: lib.handleSelectCase,
      setQuery: lib.setQuery,
      setCategory: lib.setCategory,
      onSelectHistory: overrides.onSelectHistory || lib.handleSelectHistory,
      onDeleteHistory: lib.handleDeleteHistory,
      onClearHistory: lib.handleClearHistory,
      onLoadMoreHistory: lib.handleLoadMoreHistory,
      onToggleFavoritesOnly: () => lib.setShowFavoritesOnly((value) => !value),
      onToggleTemplateFavorite: lib.handleToggleTemplateFavorite,
      onReactTemplate: lib.handleReactTemplate,
      onAppendTemplate: lib.handleAppendTemplate,
      onOpenUpload: () => { setInspirationUploadDraft(null); setInspirationUploadOpen(true); },
      onShareResult: lib.handleOpenCommunityShare,
      onOpenWorkspace: (workspace) => lib.handleWorkspaceChange(workspace, { preserveHistory: true }),
      onCloseHistoryDetail: overrides.onCloseHistoryDetail,
      onOpenMobileRail: () => setMobileRailOpen(true)
    },
    t
  });
  const inspirationGalleryProps = buildGalleryBundle('inspiration');
  const historyGalleryProps = buildGalleryBundle('history', {
    onSelectHistory: (item) => lib.handleSelectHistory(item, { openWorkspace: false }),
    onCloseHistoryDetail: () => lib.setSelectedHistory(null)
  });

  return (
    <main>
      {STUDIO_GATEWAY_PROXY && auth.gatewayKeyMissing ? (
        !workspaceIsDesk ? (
          <div className="libraryLockNotice studioRecoveryNotice" role="alert">
            <KeyRound size={15} />
            <span>{t('statusMessages.gatewayKeyMissing', '当前账号还没有可用的 API Key，创建后即可开始生图与视频创作。')}</span>
            <button
              type="button"
              className="studioRecoveryPrimaryBtn"
              onClick={() => navigateStudioHost('/keys?action=create')}
            >
              {t('auth.createApiKey', '去创建 API Key')}
            </button>
          </div>
        ) : null
      ) : STUDIO_GATEWAY_PROXY && auth.bootError ? (
        <div className="libraryLockNotice" role="alert">
          <span>{auth.bootError.startsWith('GATEWAY_') ? t('auth.gatewayReconnectNotice', '网关连接失效或暂时不可用，请检查凭据后重新连接。') : auth.bootError}</span>
          {auth.session?.gatewaySiteUrl ? <a href={auth.session.gatewaySiteUrl} target="_blank" rel="noopener noreferrer">{t('auth.openGateway', '打开网关')}</a> : null}
          <button
            type="button"
            onClick={() => {
              if (embedded) navigateStudioHost('/login');
              else window.location.href = getLoginUrl();
            }}
          >
            {t('auth.reconnect', '重新连接')}
          </button>
        </div>
      ) : null}
      {isLibraryLocked ? (
        <div className="libraryLockNotice">
          <KeyRound size={15} />
          <span>{t('lock.protected', '受保护素材登录后加载，公开模板可继续使用。')}</span>
          <button type="button" onClick={auth.handleRequireLogin}>{t('topbar.login', '登录')}</button>
        </div>
      ) : null}
      <Topbar
        profile={auth.profile}
        apiKey={auth.apiKey}
        providerSettings={auth.providerSettings}
        isAuthenticated={Boolean(auth.session?.accessToken)}
        activeWorkspace={activeWorkspace}
        onWorkspaceChange={lib.handleWorkspaceChange}
        t={t}
        theme={theme}
        onLogin={auth.handleRequireLogin}
        onLogout={auth.handleLogout}
        onOpenSettings={() => setSettingsOpen(true)}
        onThemeToggle={handleThemeToggle}
        workspaces={WORKSPACES}
        studioBackUrl={STUDIO_BACK_URL}
        imageGenerationRouteLabel={t('statusMessages.autoRoute', '自动选择')}
        embedded={embedded}
      />
      <div className={`studioLayout ${railCollapsed ? 'railCollapsed' : ''}`}>
        <LeftRail
          workspaceState={{
            activeWorkspace,
            onWorkspaceChange: lib.handleWorkspaceChange,
            onNewSession: lib.handleNewSession
          }}
          accountState={{
            accountLabel: Boolean(auth.session?.accessToken) ? (auth.profile?.email || auth.profile?.username || auth.session?.user?.email || auth.session?.user?.username || t('rail.loggedIn', '已登录用户')) : t('rail.notLoggedIn', '未登录'),
            accountDetail: Boolean(auth.session?.accessToken)
              ? (STUDIO_STANDALONE
                ? (auth.providerSettings.apiKeySource === 'manual'
                  ? (auth.providerSettings.manualGatewayBaseUrl ? t('rail.customProvider', '自定义接口') : t('rail.providerNotConfigured', '请配置 URL 与 Key'))
                  : t('rail.serverManaged', 'Server managed'))
                : (auth.apiKey?.name || apiKeyDisplay(auth.apiKey) || t('rail.hiddenKey', 'Key 已隐藏')))
              : (auth.providerSettings.apiKeySource === 'manual' && auth.providerSettings.manualGatewayBaseUrl
                ? providerLabel(auth.providerSettings, auth.apiKey, t)
                : t('rail.notLoggedIn', '未登录')),
            gatewayKeyMissing: auth.gatewayKeyMissing,
            hasActiveKey: Boolean(auth.apiKey),
            accountCredits: STUDIO_STANDALONE && auth.creditsEnabled && auth.profile?.credits
              ? Number(auth.profile.credits.balance || 0).toLocaleString(language === 'en' ? 'en-US' : 'zh-CN')
              : null,
            isAdmin: STUDIO_STANDALONE && auth.profile?.role === 'admin',
            onOpenSettings: () => setSettingsOpen(true),
            onOpenFirstRun: auth.handleOpenFirstRun,
            onOpenBilling: () => setBillingOpen(true),
            onOpenAdmin: () => { window.location.href = STUDIO_ADMIN_URL; },
            onLogout: auth.session?.accessToken ? auth.handleLogout : undefined
          }}
          historyState={{
            currentProject: lib.currentProject,
            historyItems: lib.historyItems,
            selectedHistoryId: lib.selectedHistory?.id,
            onSelectHistory: lib.handleSelectHistory,
            onDeleteHistory: lib.handleDeleteHistory,
            onFocusCurrentProject: () => setCanvasFocusSignal((value) => value + 1)
          }}
          shellState={{
            theme,
            onThemeToggle: handleThemeToggle,
            currentLanguage: SUPPORTED_LANGUAGES.find((item) => item.value === language) || SUPPORTED_LANGUAGES[0],
            onLanguageToggle: () => setLanguage((current) => nextLanguage(current)),
            collapsed: railCollapsed,
            onToggleCollapse: () => setRailCollapsed((value) => !value),
            mobileOpen: mobileRailOpen,
            onCloseMobile: () => setMobileRailOpen(false),
            embedded
          }}
          t={t}
        />
        {workspaceIsDesk ? (
          <StudioErrorBoundary scope="panel" t={t}>
            <CreationDesk
              key={lib.deskSessionId}
              sessionState={creationDeskProps.sessionState}
              libraryState={creationDeskProps.libraryState}
              providerState={creationDeskProps.providerState}
              onboardingState={creationDeskProps.onboardingState}
              deskActions={creationDeskProps.deskActions}
            />
          </StudioErrorBoundary>
        ) : activeWorkspace === 'inspiration' ? (
          <StudioErrorBoundary scope="panel" t={t}>
            <React.Suspense fallback={null}>
              <GalleryWorkspacePanel
                viewState={inspirationGalleryProps.viewState}
                catalogState={inspirationGalleryProps.catalogState}
                historyState={inspirationGalleryProps.historyState}
                galleryActions={inspirationGalleryProps.galleryActions}
                t={inspirationGalleryProps.t}
              />
            </React.Suspense>
          </StudioErrorBoundary>
        ) : (
          <StudioErrorBoundary scope="panel" t={t}>
            <React.Suspense fallback={null}>
              <GalleryWorkspacePanel
                viewState={historyGalleryProps.viewState}
                catalogState={historyGalleryProps.catalogState}
                historyState={historyGalleryProps.historyState}
                galleryActions={historyGalleryProps.galleryActions}
                t={historyGalleryProps.t}
              />
            </React.Suspense>
          </StudioErrorBoundary>
        )}
      </div>
      <StudioAppModals
        onboardingState={{
          firstRunOpen: auth.firstRunOpen,
          handleCloseFirstRun: auth.handleCloseFirstRun,
          handleFirstRunComplete: auth.handleFirstRunComplete,
          handleFirstRunTestConnection: auth.handleFirstRunTestConnection,
          platformCatalog: auth.platformCatalog,
          handleFirstRunPlatformSelection: auth.handleFirstRunPlatformSelection
        }}
        settingsState={{
          settingsOpen,
          setSettingsOpen,
          settingsProps: {
            apiKey: auth.apiKey,
            keys: auth.keys,
            onSelectKey: auth.handleSelectKey,
            providerSettings: auth.providerSettings,
            onProviderChange: auth.handleProviderChange,
            onSelectPlatformProvider: auth.handleSelectPlatformProvider,
            providerProfiles: auth.providerLibrary.profiles,
            activeProviderProfileId: auth.workspaceProviderId,
            assistantProviderProfileId: auth.assistantConfig.providerProfileId,
            assistantModel: auth.assistantConfig.model,
            onAssistantConfigChange: auth.handleAssistantConfigChange,
            onSelectProvider: auth.handleSelectProvider,
            onSaveProvider: auth.handleSaveProvider,
            onDeleteProvider: auth.handleDeleteProvider,
            providerConnections: auth.providerConnections,
            providerConnectionsEnabled: auth.billingConfig.providerConnections?.enabled === true,
            onBindProvider: auth.handleBindProviderConnection,
            onDeleteProviderConnection: auth.handleDeleteProviderConnection,
            onTestProviderConnection: auth.handleTestProviderConnection,
            modelOptions: auth.modelOptions,
            modelsStatus: auth.modelsStatus,
            modelSyncError: auth.modelSyncError,
            onSyncModels: auth.syncProviderModels,
            onTestActiveConnection: auth.testActiveConnection,
            onOpenOnboarding: auth.handleOpenFirstRun,
            isAuthenticated: Boolean(auth.session?.accessToken),
            onLogin: auth.handleRequireLogin
          }
        }}
        billingState={{
          billingOpen,
          setBillingOpen,
          setProfile: auth.setProfile,
          client: auth.client,
          profile: auth.profile,
          billingConfig: auth.billingConfig
        }}
        communityState={{
          inspirationUploadOpen,
          setInspirationUploadOpen,
          inspirationUploadDraft,
          setInspirationUploadDraft,
          handleCreateCommunityPrompt: lib.handleCreateCommunityPrompt
        }}
        t={t}
      />
    </main>
  );
}

export default StudioApp;
