package service

import (
	"context"
	"errors"
	"fmt"
	"net"
	"net/http"
	"net/netip"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"

	infraerrors "github.com/Wei-Shaw/sub2api/internal/pkg/errors"
	"github.com/Wei-Shaw/sub2api/internal/util/urlvalidator"
	"github.com/google/uuid"
)

const (
	subsiteMaxLoginImageBytes = 8 * 1024 * 1024
	subsiteMaxLoginVideoBytes = 25 * 1024 * 1024
	subsiteMediaPublicPrefix  = "/api/v1/public/subsite-media/"
	subsiteEncryptedPrefix    = "enc:"
)

var (
	subsiteSMTPHostRe       = regexp.MustCompile(`^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*$`)
	subsiteMediaNameRe      = regexp.MustCompile(`^[a-zA-Z0-9_-]+\.(jpg|png|webp|mp4|webm)$`)
	subsiteSMTPEmailRe      = regexp.MustCompile(`^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$`)
	ErrSubsiteMediaTooLarge = infraerrors.BadRequest("SUBSITE_MEDIA_TOO_LARGE", "上传文件超过大小限制（图片最大 8MB，视频最大 25MB）")
	ErrSubsiteMediaInvalid  = infraerrors.BadRequest("SUBSITE_MEDIA_INVALID", "仅支持上传 JPG、PNG、WebP 图片或 MP4、WebM 视频")
	ErrSubsiteSMTPInvalid   = infraerrors.BadRequest("SUBSITE_SMTP_INVALID", "分站 SMTP 配置参数无效")
)

type SubsiteSMTPUpdateInput struct {
	Enabled           bool    `json:"enabled"`
	Host              string  `json:"host"`
	Port              int     `json:"port"`
	Username          string  `json:"username"`
	Password          string  `json:"password"`
	ClearPassword     bool    `json:"clear_password"`
	FromEmail         string  `json:"from_email"`
	FromName          string  `json:"from_name"`
	UseTLS            bool    `json:"use_tls"`
	PasswordEncrypted *string `json:"-"`
}

type SubsiteSMTPTestInput struct {
	Host      string `json:"host"`
	Port      int    `json:"port"`
	Username  string `json:"username"`
	Password  string `json:"password"`
	FromEmail string `json:"from_email"`
	FromName  string `json:"from_name"`
	UseTLS    *bool  `json:"use_tls"`
}

func resolveSubsiteMediaDir() string {
	base := strings.TrimSpace(os.Getenv("DATA_DIR"))
	if base == "" {
		base = "./data"
	}
	return filepath.Clean(filepath.Join(base, "subsite-media"))
}

func inferSubsiteLoginMediaTypeFromURL(rawURL string) string {
	lower := strings.ToLower(strings.TrimSpace(rawURL))
	if q := strings.IndexByte(lower, '?'); q >= 0 {
		lower = lower[:q]
	}
	if strings.HasSuffix(lower, ".mp4") || strings.HasSuffix(lower, ".webm") {
		return SubsiteLoginMediaTypeVideo
	}
	if lower == "" {
		return ""
	}
	return SubsiteLoginMediaTypeImage
}

func validateSubsiteSMTPHost(rawHost string) (string, error) {
	host := strings.TrimSpace(rawHost)
	if host == "" {
		return "", infraerrors.BadRequest("SUBSITE_SMTP_INVALID", "SMTP 服务器地址不能为空")
	}
	if hasUnsafeSubsiteChars(host) || strings.ContainsAny(host, " \t:/@#?") {
		return "", infraerrors.BadRequest("SUBSITE_SMTP_INVALID", "SMTP 服务器地址格式无效")
	}
	lower := strings.TrimSuffix(strings.ToLower(host), ".")
	if lower == "" {
		return "", infraerrors.BadRequest("SUBSITE_SMTP_INVALID", "SMTP 服务器地址不能为空")
	}
	if ipAddr, err := netip.ParseAddr(lower); err == nil {
		if !urlvalidator.IsPublicIP(net.IP(ipAddr.AsSlice())) {
			return "", infraerrors.BadRequest("SUBSITE_SMTP_INVALID", "不允许使用内网、回环或保留 IP 作为 SMTP 服务器")
		}
		return lower, nil
	}
	if lower == "localhost" ||
		strings.HasSuffix(lower, ".localhost") ||
		strings.HasSuffix(lower, ".local") ||
		strings.HasSuffix(lower, ".internal") ||
		strings.HasSuffix(lower, ".arpa") {
		return "", infraerrors.BadRequest("SUBSITE_SMTP_INVALID", "不允许使用本机或内网域名作为 SMTP 服务器")
	}
	if len(lower) > 253 || !subsiteSMTPHostRe.MatchString(lower) || !strings.Contains(lower, ".") {
		return "", infraerrors.BadRequest("SUBSITE_SMTP_INVALID", "请输入有效的 SMTP 服务器域名")
	}
	return lower, nil
}

func (s *SubsiteService) encryptSubsiteSMTPPassword(plain string) (string, error) {
	trimmed := strings.TrimSpace(plain)
	if trimmed == "" {
		return "", nil
	}
	if s == nil || s.encryptor == nil {
		return "", infraerrors.InternalServer("SUBSITE_SMTP_ENCRYPTOR_MISSING", "系统加密服务未初始化，无法保存 SMTP 密码")
	}
	cipherText, err := s.encryptor.Encrypt(trimmed)
	if err != nil {
		return "", fmt.Errorf("encrypt subsite smtp password: %w", err)
	}
	return subsiteEncryptedPrefix + cipherText, nil
}

func (s *SubsiteService) decryptSubsiteSMTPPassword(stored string) (string, error) {
	trimmed := strings.TrimSpace(stored)
	if trimmed == "" {
		return "", nil
	}
	if !strings.HasPrefix(trimmed, subsiteEncryptedPrefix) {
		return trimmed, nil
	}
	if s == nil || s.encryptor == nil {
		return "", infraerrors.InternalServer("SUBSITE_SMTP_ENCRYPTOR_MISSING", "系统加密服务未初始化，无法读取 SMTP 密码")
	}
	plain, err := s.encryptor.Decrypt(strings.TrimPrefix(trimmed, subsiteEncryptedPrefix))
	if err != nil {
		return "", fmt.Errorf("decrypt subsite smtp password: %w", err)
	}
	return plain, nil
}

// UpdateOwnerSMTPConfig validates, encrypts and saves the subsite's dedicated SMTP settings.
func (s *SubsiteService) UpdateOwnerSMTPConfig(ctx context.Context, subsite *Subsite, actorID int64, input SubsiteSMTPUpdateInput, ip string) (*Subsite, error) {
	if s == nil || s.repo == nil || subsite == nil {
		return nil, ErrSubsiteNotFound
	}
	port := input.Port
	if port == 0 {
		port = 587
	}
	if port < 1 || port > 65535 {
		return nil, infraerrors.BadRequest("SUBSITE_SMTP_INVALID", "SMTP 端口必须在 1 到 65535 之间")
	}

	rawHost := strings.TrimSpace(input.Host)
	cleanHost := ""
	if input.Enabled || rawHost != "" {
		validated, err := validateSubsiteSMTPHost(rawHost)
		if err != nil {
			return nil, err
		}
		cleanHost = validated
	}

	username := SanitizeSubsitePlainText(input.Username, 255)
	fromEmail := SanitizeSubsitePlainText(input.FromEmail, 255)
	fromName := SanitizeSubsitePlainText(input.FromName, 120)

	if fromEmail == "" && username != "" && subsiteSMTPEmailRe.MatchString(username) {
		fromEmail = username
	}
	if fromEmail != "" && !subsiteSMTPEmailRe.MatchString(fromEmail) {
		return nil, infraerrors.BadRequest("SUBSITE_SMTP_INVALID", "发件人邮箱格式无效")
	}
	if input.Enabled {
		if cleanHost == "" {
			return nil, infraerrors.BadRequest("SUBSITE_SMTP_INVALID", "启用分站邮箱时必须填写 SMTP 服务器地址")
		}
		if fromEmail == "" {
			return nil, infraerrors.BadRequest("SUBSITE_SMTP_INVALID", "启用分站邮箱时必须填写有效的发件人邮箱")
		}
	}

	sameSMTPTarget := strings.EqualFold(cleanHost, strings.TrimSpace(subsite.SMTPHost)) &&
		port == subsite.SMTPPort &&
		username == strings.TrimSpace(subsite.SMTPUsername)

	var passwordEncrypted *string
	if input.ClearPassword {
		empty := ""
		passwordEncrypted = &empty
	} else if trimmedPwd := strings.TrimSpace(input.Password); trimmedPwd != "" {
		enc, err := s.encryptSubsiteSMTPPassword(trimmedPwd)
		if err != nil {
			return nil, err
		}
		passwordEncrypted = &enc
	} else if !sameSMTPTarget && strings.TrimSpace(subsite.SMTPPasswordEncrypted) != "" {
		// 更换 SMTP 主机/端口/用户名且未提供新密码时清空旧凭据，防止通过改 host 窃取已存密码。
		empty := ""
		passwordEncrypted = &empty
	}

	repoInput := SubsiteSMTPUpdateInput{
		Enabled:           input.Enabled,
		Host:              cleanHost,
		Port:              port,
		Username:          username,
		ClearPassword:     input.ClearPassword,
		FromEmail:         fromEmail,
		FromName:          fromName,
		UseTLS:            input.UseTLS,
		PasswordEncrypted: passwordEncrypted,
	}

	updated, err := s.repo.UpdateSubsiteSMTP(ctx, subsite.ID, repoInput)
	if err != nil {
		return nil, err
	}
	s.recordAudit(ctx, subsite.ID, actorID, "owner.smtp.update", "subsite", fmt.Sprintf("%d", subsite.ID), map[string]any{
		"smtp_enabled": updated.SMTPEnabled,
		"smtp_host":    updated.SMTPHost,
		"smtp_port":    updated.SMTPPort,
		"smtp_use_tls": updated.SMTPUseTLS,
	}, ip)
	s.invalidateClusterCaches(ctx)
	return updated, nil
}

// ResolveDraftSMTPConfig builds a ready-to-dial *SMTPConfig from owner form input + stored fallback secret.
func (s *SubsiteService) ResolveDraftSMTPConfig(subsite *Subsite, input SubsiteSMTPTestInput) (*SMTPConfig, error) {
	if s == nil || subsite == nil {
		return nil, ErrSubsiteNotFound
	}
	hostRaw := strings.TrimSpace(input.Host)
	if hostRaw == "" {
		hostRaw = strings.TrimSpace(subsite.SMTPHost)
	}
	host, err := validateSubsiteSMTPHost(hostRaw)
	if err != nil {
		return nil, err
	}
	port := input.Port
	if port <= 0 {
		if subsite.SMTPPort > 0 {
			port = subsite.SMTPPort
		} else {
			port = 587
		}
	}
	if port < 1 || port > 65535 {
		return nil, infraerrors.BadRequest("SUBSITE_SMTP_INVALID", "SMTP 端口必须在 1 到 65535 之间")
	}

	username := strings.TrimSpace(input.Username)
	if username == "" {
		username = strings.TrimSpace(subsite.SMTPUsername)
	}
	password := strings.TrimSpace(input.Password)
	sameSMTPTarget := strings.EqualFold(host, strings.TrimSpace(subsite.SMTPHost)) &&
		port == subsite.SMTPPort &&
		username == strings.TrimSpace(subsite.SMTPUsername)
	if password == "" && sameSMTPTarget && strings.TrimSpace(subsite.SMTPPasswordEncrypted) != "" {
		dec, err := s.decryptSubsiteSMTPPassword(subsite.SMTPPasswordEncrypted)
		if err != nil {
			return nil, err
		}
		password = dec
	}
	from := strings.TrimSpace(input.FromEmail)
	if from == "" {
		from = strings.TrimSpace(subsite.SMTPFromEmail)
	}
	if from == "" && subsiteSMTPEmailRe.MatchString(username) {
		from = username
	}
	fromName := strings.TrimSpace(input.FromName)
	if fromName == "" {
		fromName = strings.TrimSpace(subsite.SMTPFromName)
	}
	if fromName == "" {
		fromName = strings.TrimSpace(subsite.SiteName)
	}
	useTLS := subsite.SMTPUseTLS
	if input.UseTLS != nil {
		useTLS = *input.UseTLS
	}

	return &SMTPConfig{
		Host:             host,
		Port:             port,
		Username:         username,
		Password:         password,
		From:             from,
		FromName:         fromName,
		UseTLS:           useTLS,
		RestrictPublicIP: true,
	}, nil
}

type cachedSubsiteSMTPEntry struct {
	configured bool
	config     *SMTPConfig
}

// ResolveSubsiteSMTPConfig returns a copy of the active subsite's custom SMTP config if enabled.
// When disabled or not configured, returns (nil, false, nil) so callers fall back to platform SMTP.
func (s *SubsiteService) ResolveSubsiteSMTPConfig(ctx context.Context, subsiteID int64) (*SMTPConfig, bool, error) {
	if s == nil || s.repo == nil || subsiteID <= 0 {
		return nil, false, nil
	}
	cacheKey := fmt.Sprintf("smtp:%d", subsiteID)
	if s.smtpCache != nil {
		if cached, hit := s.smtpCache.Get(cacheKey); hit {
			if entry, ok := cached.(*cachedSubsiteSMTPEntry); ok && entry != nil {
				if !entry.configured || entry.config == nil {
					return nil, false, nil
				}
				cp := *entry.config
				return &cp, true, nil
			}
		}
	}

	gen := s.smtpCacheGen.Load()
	sub, err := s.repo.GetSubsiteByID(ctx, subsiteID)
	if err != nil {
		if errors.Is(err, ErrSubsiteNotFound) {
			return nil, false, nil
		}
		return nil, false, err
	}
	if sub == nil || sub.Status != SubsiteStatusActive || !sub.SMTPEnabled || strings.TrimSpace(sub.SMTPHost) == "" {
		if s.smtpCache != nil && s.smtpCacheGen.Load() == gen {
			s.smtpCache.Set(cacheKey, &cachedSubsiteSMTPEntry{configured: false}, subsitePricingCacheTTL)
		}
		return nil, false, nil
	}
	pwd, err := s.decryptSubsiteSMTPPassword(sub.SMTPPasswordEncrypted)
	if err != nil {
		return nil, true, err
	}
	from := strings.TrimSpace(sub.SMTPFromEmail)
	if from == "" {
		from = strings.TrimSpace(sub.SMTPUsername)
	}
	fromName := strings.TrimSpace(sub.SMTPFromName)
	if fromName == "" {
		fromName = strings.TrimSpace(sub.SiteName)
	}
	port := sub.SMTPPort
	if port <= 0 {
		port = 587
	}
	cfg := &SMTPConfig{
		Host:             strings.TrimSpace(sub.SMTPHost),
		Port:             port,
		Username:         strings.TrimSpace(sub.SMTPUsername),
		Password:         pwd,
		From:             from,
		FromName:         fromName,
		UseTLS:           sub.SMTPUseTLS,
		RestrictPublicIP: true,
	}
	if s.smtpCache != nil && s.smtpCacheGen.Load() == gen {
		cp := *cfg
		s.smtpCache.Set(cacheKey, &cachedSubsiteSMTPEntry{configured: true, config: &cp}, subsitePricingCacheTTL)
	}
	return cfg, true, nil
}

// ResolveActiveTenantBySubsiteID returns an active SubsiteTenant by subsite ID (picking its primary/active domain).
func (s *SubsiteService) ResolveActiveTenantBySubsiteID(ctx context.Context, subsiteID int64) (*SubsiteTenant, bool, error) {
	if s == nil || s.repo == nil || subsiteID <= 0 {
		return nil, false, nil
	}
	sub, err := s.repo.GetSubsiteByID(ctx, subsiteID)
	if err != nil {
		if errors.Is(err, ErrSubsiteNotFound) {
			return nil, false, nil
		}
		return nil, false, err
	}
	if sub == nil || sub.Status != SubsiteStatusActive {
		return nil, false, nil
	}
	domain := ""
	domainStatus := ""
	for _, d := range sub.Domains {
		if d.Status == SubsiteDomainStatusActive {
			if d.IsPrimary || domain == "" {
				domain = d.Domain
				domainStatus = d.Status
			}
			if d.IsPrimary {
				break
			}
		}
	}
	tenant := sub.ToTenant(domain, domainStatus)
	if tenant == nil || !tenant.IsActive() {
		return nil, false, nil
	}
	return tenant, true, nil
}

// ResolveActiveTenantByUserID resolves the user's bound active SubsiteTenant (if any) for async email jobs.
func (s *SubsiteService) ResolveActiveTenantByUserID(ctx context.Context, userID int64) (*SubsiteTenant, bool, error) {
	if s == nil || s.repo == nil || userID <= 0 {
		return nil, false, nil
	}
	subsiteID, err := s.GetUserSubsiteID(ctx, userID)
	if err != nil || subsiteID <= 0 {
		return nil, false, err
	}
	return s.ResolveActiveTenantBySubsiteID(ctx, subsiteID)
}

// IsUserPlatformPaymentDisabled checks whether platform online payment is disabled for this context or user's subsite.
func (s *SubsiteService) IsUserPlatformPaymentDisabled(ctx context.Context, userID int64) (bool, error) {
	if s == nil {
		return false, nil
	}
	if tenant, ok := SubsiteTenantFromContext(ctx); ok && tenant != nil {
		if !tenant.IsActive() {
			return true, nil
		}
		if NormalizeSubsitePaymentMode(tenant.PaymentMode) == SubsitePaymentModeRedeemOnly {
			return true, nil
		}
	}
	if userID > 0 && s.repo != nil {
		subsiteID, err := s.GetUserSubsiteID(ctx, userID)
		if err != nil {
			return false, err
		}
		if subsiteID > 0 {
			sub, err := s.repo.GetSubsiteByID(ctx, subsiteID)
			if err != nil {
				if errors.Is(err, ErrSubsiteNotFound) {
					return true, nil
				}
				return false, err
			}
			if sub == nil || sub.Status != SubsiteStatusActive {
				return true, nil
			}
			return NormalizeSubsitePaymentMode(sub.PaymentMode) == SubsitePaymentModeRedeemOnly, nil
		}
	}
	return false, nil
}

func detectSubsiteMediaTypeAndExt(origFilename string, data []byte) (mediaType, ext, contentType string, err error) {
	if len(data) == 0 {
		return "", "", "", ErrSubsiteMediaInvalid
	}
	origExt := strings.ToLower(filepath.Ext(strings.TrimSpace(origFilename)))
	detected := strings.ToLower(http.DetectContentType(data))
	switch {
	case (origExt == ".jpg" || origExt == ".jpeg") && strings.HasPrefix(detected, "image/jpeg"):
		mediaType, ext, contentType = SubsiteLoginMediaTypeImage, ".jpg", "image/jpeg"
	case origExt == ".png" && strings.HasPrefix(detected, "image/png"):
		mediaType, ext, contentType = SubsiteLoginMediaTypeImage, ".png", "image/png"
	case origExt == ".webp" && strings.HasPrefix(detected, "image/webp"):
		mediaType, ext, contentType = SubsiteLoginMediaTypeImage, ".webp", "image/webp"
	case origExt == ".mp4" && isValidMP4Header(data):
		mediaType, ext, contentType = SubsiteLoginMediaTypeVideo, ".mp4", "video/mp4"
	case origExt == ".webm" && isValidWebMHeader(data):
		mediaType, ext, contentType = SubsiteLoginMediaTypeVideo, ".webm", "video/webm"
	default:
		return "", "", "", ErrSubsiteMediaInvalid
	}

	if mediaType == SubsiteLoginMediaTypeImage && len(data) > subsiteMaxLoginImageBytes {
		return "", "", "", ErrSubsiteMediaTooLarge
	}
	if mediaType == SubsiteLoginMediaTypeVideo && len(data) > subsiteMaxLoginVideoBytes {
		return "", "", "", ErrSubsiteMediaTooLarge
	}
	return mediaType, ext, contentType, nil
}

func isValidMP4Header(data []byte) bool {
	if len(data) < 12 {
		return false
	}
	return string(data[4:8]) == "ftyp"
}

func isValidWebMHeader(data []byte) bool {
	if len(data) < 4 {
		return false
	}
	return data[0] == 0x1A && data[1] == 0x45 && data[2] == 0xDF && data[3] == 0xA3
}

func (s *SubsiteService) removeLocalLoginMediaIfOwned(subsiteID int64, mediaURL string) {
	if s == nil || subsiteID <= 0 {
		return
	}
	m := subsiteLocalMediaPathRe.FindStringSubmatch(strings.TrimSpace(mediaURL))
	if len(m) != 3 {
		return
	}
	parsedID, err := strconv.ParseInt(m[1], 10, 64)
	if err != nil || parsedID != subsiteID {
		return
	}
	root := s.mediaDir
	if strings.TrimSpace(root) == "" {
		root = resolveSubsiteMediaDir()
	}
	_ = os.Remove(filepath.Join(root, strconv.FormatInt(subsiteID, 10), m[2]))
}

// UploadOwnerLoginMedia persists a subsite login background image/video and updates login_media_url.
func (s *SubsiteService) UploadOwnerLoginMedia(
	ctx context.Context,
	subsite *Subsite,
	actorID int64,
	origFilename string,
	data []byte,
	ip string,
) (*Subsite, error) {
	if s == nil || s.repo == nil || subsite == nil {
		return nil, ErrSubsiteNotFound
	}
	mediaType, ext, _, err := detectSubsiteMediaTypeAndExt(origFilename, data)
	if err != nil {
		return nil, err
	}
	root := s.mediaDir
	if strings.TrimSpace(root) == "" {
		root = resolveSubsiteMediaDir()
	}
	subDir := filepath.Join(root, strconv.FormatInt(subsite.ID, 10))
	if err := os.MkdirAll(subDir, 0o750); err != nil {
		return nil, fmt.Errorf("mkdir subsite media dir: %w", err)
	}
	newFilename := strings.ReplaceAll(uuid.NewString(), "-", "") + ext
	fullPath := filepath.Join(subDir, newFilename)
	if err := os.WriteFile(fullPath, data, 0o640); err != nil {
		return nil, fmt.Errorf("write subsite login media: %w", err)
	}
	newURL := fmt.Sprintf("%s%d/%s", subsiteMediaPublicPrefix, subsite.ID, newFilename)
	oldURL := subsite.LoginMediaURL
	updated, err := s.repo.UpdateSubsiteLoginMedia(ctx, subsite.ID, newURL, mediaType)
	if err != nil {
		_ = os.Remove(fullPath)
		return nil, err
	}
	if oldURL != "" && oldURL != newURL {
		s.removeLocalLoginMediaIfOwned(subsite.ID, oldURL)
	}
	s.recordAudit(ctx, subsite.ID, actorID, "owner.login_media.upload", "subsite", fmt.Sprintf("%d", subsite.ID), map[string]any{
		"media_type": mediaType,
		"bytes":      len(data),
	}, ip)
	s.invalidateClusterCaches(ctx)
	return updated, nil
}

// DeleteOwnerLoginMedia clears custom login media override and removes any locally stored upload.
func (s *SubsiteService) DeleteOwnerLoginMedia(ctx context.Context, subsite *Subsite, actorID int64, ip string) (*Subsite, error) {
	if s == nil || s.repo == nil || subsite == nil {
		return nil, ErrSubsiteNotFound
	}
	oldURL := subsite.LoginMediaURL
	updated, err := s.repo.UpdateSubsiteLoginMedia(ctx, subsite.ID, "", "")
	if err != nil {
		return nil, err
	}
	s.removeLocalLoginMediaIfOwned(subsite.ID, oldURL)
	s.recordAudit(ctx, subsite.ID, actorID, "owner.login_media.delete", "subsite", fmt.Sprintf("%d", subsite.ID), nil, ip)
	s.invalidateClusterCaches(ctx)
	return updated, nil
}

// ResolveSubsiteMediaFile validates parameters and returns the disk path + MIME type for public serving.
func (s *SubsiteService) ResolveSubsiteMediaFile(subsiteID int64, filename string) (absPath, contentType string, err error) {
	if s == nil || subsiteID <= 0 {
		return "", "", ErrSubsiteNotFound
	}
	cleanName := strings.TrimSpace(filename)
	if !subsiteMediaNameRe.MatchString(cleanName) {
		return "", "", ErrSubsiteNotFound
	}
	root := s.mediaDir
	if strings.TrimSpace(root) == "" {
		root = resolveSubsiteMediaDir()
	}
	rootAbs, err := filepath.Abs(root)
	if err != nil {
		return "", "", err
	}
	target := filepath.Clean(filepath.Join(rootAbs, strconv.FormatInt(subsiteID, 10), cleanName))
	rel, err := filepath.Rel(rootAbs, target)
	if err != nil || strings.HasPrefix(rel, "..") {
		return "", "", ErrSubsiteNotFound
	}
	if _, statErr := os.Stat(target); statErr != nil {
		return "", "", ErrSubsiteNotFound
	}
	switch strings.ToLower(filepath.Ext(cleanName)) {
	case ".jpg":
		contentType = "image/jpeg"
	case ".png":
		contentType = "image/png"
	case ".webp":
		contentType = "image/webp"
	case ".mp4":
		contentType = "video/mp4"
	case ".webm":
		contentType = "video/webm"
	default:
		return "", "", ErrSubsiteNotFound
	}
	return target, contentType, nil
}
