import { Component, type ErrorInfo, type ReactNode } from "react";
import { normalizeBunkerLocale, type BunkerLocale } from "../i18n";
import { BunkerIcon } from "./BunkerIcon";

interface Props {
  children: ReactNode;
  locale?: BunkerLocale;
  onReset?: () => void;
}

interface State {
  hasError: boolean;
  message: string;
}

export class BunkerErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: "" };

  static getDerivedStateFromError(error: unknown): State {
    return {
      hasError: true,
      message: error instanceof Error ? error.message : String(error || ""),
    };
  }

  componentDidCatch(_error: unknown, _info: ErrorInfo): void {
    // Error captured in state for clean inline recovery UI.
  }

  private handleRetry = () => {
    this.setState({ hasError: false, message: "" });
    this.props.onReset?.();
  };

  render(): ReactNode {
    if (!this.state.hasError) return this.props.children;
    const isEn =
      normalizeBunkerLocale(
        this.props.locale || (typeof document !== "undefined" ? document.documentElement?.lang : "zh-CN"),
      ) === "en";
    return (
      <div className="bunker-error-stage" role="alert">
        <div className="brass-panel craft-surface bunker-error-card">
          <div className="bunker-error-icon">
            <BunkerIcon name="bolt" size={26} />
          </div>
          <strong>{isEn ? "3A Compute Bunker encountered a temporary issue" : "3A 地下算力地堡遇到临时异常"}</strong>
          <span>
            {this.state.message ||
              (isEn
                ? "Rendering was interrupted. Recover now — your server save is safe."
                : "页面渲染中断，请重试恢复当前存档，不会影响您的服务器数据。")}
          </span>
          <div className="bunker-error-actions">
            <button type="button" className="action-btn is-gold" onClick={this.handleRetry}>
              {isEn ? "Recover Bunker" : "立即恢复地堡"}
            </button>
            <button
              type="button"
              className="action-btn is-ghost"
              onClick={() => window.location.reload()}
            >
              {isEn ? "Reload Page" : "刷新页面"}
            </button>
          </div>
        </div>
      </div>
    );
  }
}
