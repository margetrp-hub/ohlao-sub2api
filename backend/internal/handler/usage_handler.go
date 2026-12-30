package handler

import (
	"encoding/json"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/handler/dto"
	"github.com/Wei-Shaw/sub2api/internal/pkg/pagination"
	"github.com/Wei-Shaw/sub2api/internal/pkg/response"
	"github.com/Wei-Shaw/sub2api/internal/pkg/timezone"
	"github.com/Wei-Shaw/sub2api/internal/pkg/usagestats"
	middleware2 "github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"

	"github.com/gin-gonic/gin"
	"golang.org/x/sync/errgroup"
	"golang.org/x/sync/singleflight"
)

const (
	userUsageCacheTTL        = 20 * time.Second
	userUsageCacheMaxEntries = 1024
)

type userUsageCacheEntry struct {
	payload   any
	expiresAt time.Time
}

type userUsageResponseCache struct {
	mu    sync.RWMutex
	items map[string]userUsageCacheEntry
	sf    singleflight.Group
}

func newUserUsageResponseCache() *userUsageResponseCache {
	return &userUsageResponseCache{
		items: make(map[string]userUsageCacheEntry),
	}
}

func (c *userUsageResponseCache) getOrLoad(key string, load func() (any, error)) (any, bool, error) {
	if c == nil || key == "" {
		val, err := load()
		return val, false, err
	}
	now := time.Now()
	c.mu.RLock()
	if entry, ok := c.items[key]; ok && now.Before(entry.expiresAt) {
		c.mu.RUnlock()
		return entry.payload, true, nil
	}
	c.mu.RUnlock()

	type sfRes struct {
		payload any
		hit     bool
	}
	resAny, err, _ := c.sf.Do(key, func() (any, error) {
		nowInner := time.Now()
		c.mu.RLock()
		if entry, ok := c.items[key]; ok && nowInner.Before(entry.expiresAt) {
			c.mu.RUnlock()
			return sfRes{payload: entry.payload, hit: true}, nil
		}
		c.mu.RUnlock()

		payload, err := load()
		if err != nil {
			return nil, err
		}
		c.mu.Lock()
		if len(c.items) >= userUsageCacheMaxEntries {
			for k, v := range c.items {
				if !nowInner.Before(v.expiresAt) {
					delete(c.items, k)
				}
			}
			for len(c.items) >= userUsageCacheMaxEntries {
				var oldestKey string
				var oldestExp time.Time
				for k, v := range c.items {
					if oldestKey == "" || v.expiresAt.Before(oldestExp) {
						oldestKey = k
						oldestExp = v.expiresAt
					}
				}
				if oldestKey == "" {
					break
				}
				delete(c.items, oldestKey)
			}
		}
		c.items[key] = userUsageCacheEntry{
			payload:   payload,
			expiresAt: nowInner.Add(userUsageCacheTTL),
		}
		c.mu.Unlock()
		return sfRes{payload: payload, hit: false}, nil
	})
	if err != nil {
		return nil, false, err
	}
	r, ok := resAny.(sfRes)
	if !ok {
		return nil, false, nil
	}
	return r.payload, r.hit, nil
}

func buildUserUsageCacheKey(endpoint string, parsed *userUsageFilters, extra any) string {
	var startKey, endKey int64
	if parsed != nil {
		s := parsed.StartTime.UTC()
		e := parsed.EndTime.UTC()
		if parsed.ExactEndTime {
			// Bucket rolling exact-time windows (e.g. last 24h) to 20s so rapid group/filter switches hit cache.
			s = s.Truncate(userUsageCacheTTL)
			e = e.Truncate(userUsageCacheTTL)
		}
		startKey = s.Unix()
		endKey = e.Unix()
	}
	var f usagestats.UsageLogFilters
	if parsed != nil {
		f = parsed.Filters
	}
	raw, err := json.Marshal(struct {
		Ep string `json:"ep"`
		U  int64  `json:"u"`
		K  int64  `json:"k,omitempty"`
		G  int64  `json:"g,omitempty"`
		M  string `json:"m,omitempty"`
		RT *int16 `json:"rt,omitempty"`
		St *bool  `json:"st,omitempty"`
		NC *bool  `json:"nc,omitempty"`
		BT *int8  `json:"bt,omitempty"`
		BM string `json:"bm,omitempty"`
		S  int64  `json:"s"`
		E  int64  `json:"e"`
		X  any    `json:"x,omitempty"`
	}{
		Ep: endpoint, U: f.UserID, K: f.APIKeyID, G: f.GroupID, M: f.Model,
		RT: f.RequestType, St: f.Stream, NC: f.NativeCompactionV2, BT: f.BillingType, BM: f.BillingMode,
		S: startKey, E: endKey, X: extra,
	})
	if err != nil {
		return ""
	}
	return string(raw)
}

type userUsageFilters struct {
	Filters      usagestats.UsageLogFilters
	StartTime    time.Time
	EndTime      time.Time
	ExactEndTime bool
}

func (f *userUsageFilters) EndDateString() string {
	if f == nil || f.EndTime.IsZero() {
		return ""
	}
	if f.ExactEndTime {
		return f.EndTime.Format("2006-01-02")
	}
	return f.EndTime.Add(-24 * time.Hour).Format("2006-01-02")
}

type userModelStat struct {
	Model               string  `json:"model"`
	Requests            int64   `json:"requests"`
	InputTokens         int64   `json:"input_tokens"`
	OutputTokens        int64   `json:"output_tokens"`
	CacheCreationTokens int64   `json:"cache_creation_tokens"`
	CacheReadTokens     int64   `json:"cache_read_tokens"`
	TotalTokens         int64   `json:"total_tokens"`
	Cost                float64 `json:"cost"`
	ActualCost          float64 `json:"actual_cost"`
}

type userGroupStat struct {
	GroupID     int64   `json:"group_id"`
	GroupName   string  `json:"group_name"`
	Requests    int64   `json:"requests"`
	TotalTokens int64   `json:"total_tokens"`
	Cost        float64 `json:"cost"`
	ActualCost  float64 `json:"actual_cost"`
}

// UsageHandler handles usage-related requests
type UsageHandler struct {
	usageService   *service.UsageService
	apiKeyService  *service.APIKeyService
	opsService     *service.OpsService
	settingService *service.SettingService
	channelService *service.ChannelService
	responseCache  *userUsageResponseCache
}

// NewUsageHandler creates a new UsageHandler
func NewUsageHandler(
	usageService *service.UsageService,
	apiKeyService *service.APIKeyService,
	opsService *service.OpsService,
	settingService *service.SettingService,
	channelService *service.ChannelService,
) *UsageHandler {
	return &UsageHandler{
		usageService:   usageService,
		apiKeyService:  apiKeyService,
		opsService:     opsService,
		settingService: settingService,
		channelService: channelService,
		responseCache:  newUserUsageResponseCache(),
	}
}

// userUsageLogs 将使用记录转换为普通用户 DTO。对于所属渠道开启了
// "向用户显示实际响应模型"的记录，额外填充 response_model。
// 渠道开关一次性从渠道内存缓存中批量读取，不产生额外数据库查询。
func (h *UsageHandler) userUsageLogs(c *gin.Context, records []service.UsageLog) ([]dto.UsageLog, error) {
	if h.apiKeyService != nil && len(records) > 0 {
		if subject, ok := middleware2.GetAuthSubjectFromContext(c); ok && subject.UserID > 0 {
			cloned := make([]service.UsageLog, len(records))
			copy(cloned, records)
			if err := h.apiKeyService.EnrichUsageLogsForUser(c.Request.Context(), subject.UserID, cloned); err != nil {
				return nil, err
			}
			records = cloned
		}
	}

	var exposed map[int64]bool
	if h.channelService != nil && len(records) > 0 {
		seen := make(map[int64]struct{}, 2)
		ids := make([]int64, 0, 2)
		for i := range records {
			if records[i].ChannelID == nil {
				continue
			}
			id := *records[i].ChannelID
			if _, ok := seen[id]; ok {
				continue
			}
			seen[id] = struct{}{}
			ids = append(ids, id)
		}
		exposed = h.channelService.ResponseModelExposedChannels(c.Request.Context(), ids)
	}

	acceptLanguage := c.GetHeader("Accept-Language")
	out := make([]dto.UsageLog, 0, len(records))
	for i := range records {
		item := dto.UsageLogFromService(&records[i]).Localized(acceptLanguage)
		if records[i].ChannelID != nil && exposed[*records[i].ChannelID] {
			item.ApplyResponseModel(&records[i])
		}
		out = append(out, *item)
	}
	return out, nil
}

func parseUserUsageDateBoundary(raw, userTZ string, isEnd bool) (time.Time, bool, error) {
	trimmed := strings.TrimSpace(raw)
	if strings.Contains(trimmed, "T") {
		if t, err := timezone.ParseInUserLocation("2006-01-02T15:04:05", trimmed, userTZ); err == nil {
			if isEnd {
				return t.Add(time.Second), true, nil
			}
			return t, true, nil
		}
		t, err := timezone.ParseTimestampInUserLocation(trimmed, userTZ)
		if err != nil {
			return time.Time{}, false, err
		}
		if isEnd {
			return t.Add(time.Second), true, nil
		}
		return t, true, nil
	}
	t, err := timezone.ParseInUserLocation("2006-01-02", trimmed, userTZ)
	if err != nil {
		return time.Time{}, false, err
	}
	if isEnd {
		return t.AddDate(0, 0, 1), false, nil
	}
	return t, false, nil
}

func (h *UsageHandler) parseUserUsageFilters(c *gin.Context, requireRange bool) (*userUsageFilters, bool) {
	subject, ok := middleware2.GetAuthSubjectFromContext(c)
	if !ok {
		response.Unauthorized(c, "User not authenticated")
		return nil, false
	}

	var apiKeyID int64
	if apiKeyIDStr := strings.TrimSpace(c.Query("api_key_id")); apiKeyIDStr != "" {
		id, err := strconv.ParseInt(apiKeyIDStr, 10, 64)
		if err != nil {
			response.BadRequest(c, "Invalid api_key_id")
			return nil, false
		}
		if h.apiKeyService == nil {
			response.InternalError(c, "API key service not available")
			return nil, false
		}
		apiKey, err := h.apiKeyService.GetByID(c.Request.Context(), id)
		if err != nil {
			response.ErrorFrom(c, err)
			return nil, false
		}
		if apiKey.UserID != subject.UserID {
			response.Forbidden(c, "Not authorized to access this API key's usage records")
			return nil, false
		}
		apiKeyID = id
	}

	var groupID int64
	if groupIDStr := strings.TrimSpace(c.Query("group_id")); groupIDStr != "" {
		id, err := strconv.ParseInt(groupIDStr, 10, 64)
		if err != nil {
			response.BadRequest(c, "Invalid group_id")
			return nil, false
		}
		groupID = id
	}

	var requestType *int16
	var stream *bool
	if requestTypeStr := strings.TrimSpace(c.Query("request_type")); requestTypeStr != "" {
		parsed, err := service.ParseUsageRequestType(requestTypeStr)
		if err != nil {
			response.BadRequest(c, err.Error())
			return nil, false
		}
		value := int16(parsed)
		requestType = &value
	} else if streamStr := strings.TrimSpace(c.Query("stream")); streamStr != "" {
		val, err := strconv.ParseBool(streamStr)
		if err != nil {
			response.BadRequest(c, "Invalid stream value, use true or false")
			return nil, false
		}
		stream = &val
	}

	var nativeCompactionV2 *bool
	if raw := strings.TrimSpace(c.Query("native_compaction_v2")); raw != "" {
		value, err := strconv.ParseBool(raw)
		if err != nil {
			response.BadRequest(c, "Invalid native_compaction_v2 value, use true or false")
			return nil, false
		}
		nativeCompactionV2 = &value
	}

	var billingType *int8
	if billingTypeStr := strings.TrimSpace(c.Query("billing_type")); billingTypeStr != "" {
		val, err := strconv.ParseInt(billingTypeStr, 10, 8)
		if err != nil {
			response.BadRequest(c, "Invalid billing_type")
			return nil, false
		}
		bt := int8(val)
		billingType = &bt
	}

	billingMode := strings.TrimSpace(c.Query("billing_mode"))
	if billingMode != "" && !service.BillingMode(billingMode).IsValidUsageFilter() {
		response.BadRequest(c, "Invalid billing_mode")
		return nil, false
	}

	userTZ := c.Query("timezone")
	now := timezone.NowInUserLocation(userTZ)
	var startTime, endTime time.Time
	var startPtr, endPtr *time.Time
	exactEndTime := false
	startTimeStr := strings.TrimSpace(c.Query("start_time"))
	endTimeStr := strings.TrimSpace(c.Query("end_time"))
	startDateStr := strings.TrimSpace(c.Query("start_date"))
	endDateStr := strings.TrimSpace(c.Query("end_date"))

	if startTimeStr != "" {
		t, err := timezone.ParseTimestampInUserLocation(startTimeStr, userTZ)
		if err != nil {
			response.BadRequest(c, "Invalid start_time format, use RFC3339")
			return nil, false
		}
		startTime = t
		startPtr = &startTime
	} else if startDateStr != "" {
		t, _, err := parseUserUsageDateBoundary(startDateStr, userTZ, false)
		if err != nil {
			response.BadRequest(c, "Invalid start_date format, use YYYY-MM-DD or YYYY-MM-DDTHH:mm:ss")
			return nil, false
		}
		startTime = t
		startPtr = &startTime
	}
	if endTimeStr != "" {
		t, err := timezone.ParseTimestampInUserLocation(endTimeStr, userTZ)
		if err != nil {
			response.BadRequest(c, "Invalid end_time format, use RFC3339")
			return nil, false
		}
		endTime = t
		endPtr = &endTime
		exactEndTime = true
	} else if endDateStr != "" {
		t, isExact, err := parseUserUsageDateBoundary(endDateStr, userTZ, true)
		if err != nil {
			response.BadRequest(c, "Invalid end_date format, use YYYY-MM-DD or YYYY-MM-DDTHH:mm:ss")
			return nil, false
		}
		endTime = t
		endPtr = &endTime
		if isExact {
			exactEndTime = true
		}
	}

	if startPtr != nil && endPtr != nil && !startPtr.Before(*endPtr) && (!exactEndTime || !startPtr.Equal(*endPtr)) {
		response.BadRequest(c, "Invalid time range: start_time must be <= end_time")
		return nil, false
	}

	if requireRange {
		if startPtr == nil {
			switch c.DefaultQuery("period", "") {
			case "today":
				startTime = timezone.StartOfDayInUserLocation(now, userTZ)
			case "24h":
				startTime = now.Add(-24 * time.Hour)
			case "week":
				startTime = now.AddDate(0, 0, -7)
			case "month":
				startTime = now.AddDate(0, -1, 0)
			default:
				startTime = timezone.StartOfDayInUserLocation(now.AddDate(0, 0, -7), userTZ)
			}
			startPtr = &startTime
		}
		if endPtr == nil {
			if strings.TrimSpace(c.Query("period")) != "" {
				endTime = now
				exactEndTime = true
			} else {
				endTime = timezone.StartOfDayInUserLocation(now.AddDate(0, 0, 1), userTZ)
			}
			endPtr = &endTime
		}
	}

	return &userUsageFilters{
		Filters: usagestats.UsageLogFilters{
			UserID:             subject.UserID,
			APIKeyID:           apiKeyID,
			GroupID:            groupID,
			RequestID:          strings.TrimSpace(c.Query("request_id")),
			Model:              strings.TrimSpace(c.Query("model")),
			ModelFilterSource:  usagestats.ModelSourceRequested,
			RequestType:        requestType,
			Stream:             stream,
			NativeCompactionV2: nativeCompactionV2,
			BillingType:        billingType,
			BillingMode:        billingMode,
			StartTime:          startPtr,
			EndTime:            endPtr,
		},
		StartTime:    derefTime(startPtr),
		EndTime:      derefTime(endPtr),
		ExactEndTime: exactEndTime,
	}, true
}

func derefTime(value *time.Time) time.Time {
	if value == nil {
		return time.Time{}
	}
	return *value
}

// List handles listing usage records with pagination
// GET /api/v1/usage
func (h *UsageHandler) List(c *gin.Context) {
	page, pageSize := response.ParsePagination(c)
	parsed, ok := h.parseUserUsageFilters(c, false)
	if !ok {
		return
	}

	params := pagination.PaginationParams{
		Page:      page,
		PageSize:  pageSize,
		SortBy:    c.DefaultQuery("sort_by", "created_at"),
		SortOrder: c.DefaultQuery("sort_order", "desc"),
	}

	parsed.Filters.SkipAccountHydration = true
	records, result, err := h.usageService.ListWithFilters(c.Request.Context(), params, parsed.Filters)
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}

	items, err := h.userUsageLogs(c, records)
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Paginated(c, items, result.Total, page, pageSize)
}

// ListErrors handles listing the current user's failed requests (redacted).
// GET /api/v1/usage/errors
func (h *UsageHandler) ListErrors(c *gin.Context) {
	subject, ok := middleware2.GetAuthSubjectFromContext(c)
	if !ok {
		response.Unauthorized(c, "User not authenticated")
		return
	}

	// Visibility switch (fail-closed). Defense-in-depth: frontend also hides the tab.
	if h.settingService == nil || !h.settingService.IsUserErrorViewAllowed(c.Request.Context()) {
		response.Forbidden(c, "Error requests view is disabled")
		return
	}
	if h.opsService == nil {
		response.Error(c, http.StatusServiceUnavailable, "Ops service not available")
		return
	}

	page, pageSize := response.ParsePagination(c)
	if pageSize > 100 {
		pageSize = 100
	}

	filter := &service.OpsErrorLogFilter{Page: page, PageSize: pageSize}

	// Date range (half-open [start, end)), reuse usage-list semantics.
	userTZ := c.Query("timezone")
	if startTimeStr := strings.TrimSpace(c.Query("start_time")); startTimeStr != "" {
		t, err := timezone.ParseTimestampInUserLocation(startTimeStr, userTZ)
		if err != nil {
			response.BadRequest(c, "Invalid start_time format, use RFC3339")
			return
		}
		filter.StartTime = &t
	} else if startDateStr := strings.TrimSpace(c.Query("start_date")); startDateStr != "" {
		t, _, err := parseUserUsageDateBoundary(startDateStr, userTZ, false)
		if err != nil {
			response.BadRequest(c, "Invalid start_date format, use YYYY-MM-DD or YYYY-MM-DDTHH:mm:ss")
			return
		}
		filter.StartTime = &t
	}
	if endTimeStr := strings.TrimSpace(c.Query("end_time")); endTimeStr != "" {
		t, err := timezone.ParseTimestampInUserLocation(endTimeStr, userTZ)
		if err != nil {
			response.BadRequest(c, "Invalid end_time format, use RFC3339")
			return
		}
		filter.EndTime = &t
	} else if endDateStr := strings.TrimSpace(c.Query("end_date")); endDateStr != "" {
		t, _, err := parseUserUsageDateBoundary(endDateStr, userTZ, true)
		if err != nil {
			response.BadRequest(c, "Invalid end_date format, use YYYY-MM-DD or YYYY-MM-DDTHH:mm:ss")
			return
		}
		filter.EndTime = &t
	}
	if filter.StartTime != nil && filter.EndTime != nil && filter.StartTime.After(*filter.EndTime) {
		response.BadRequest(c, "Invalid time range: start_time must be <= end_time")
		return
	}

	filter.Model = strings.TrimSpace(c.Query("model"))

	if k := strings.TrimSpace(c.Query("api_key_id")); k != "" {
		n, err := strconv.ParseInt(k, 10, 64)
		if err != nil || n < 0 {
			response.BadRequest(c, "Invalid api_key_id")
			return
		}
		if n > 0 {
			filter.APIKeyID = &n
		}
	}

	if sc := strings.TrimSpace(c.Query("status_code")); sc != "" {
		n, err := strconv.Atoi(sc)
		if err != nil || n < 0 {
			response.BadRequest(c, "Invalid status_code")
			return
		}
		filter.StatusCodes = []int{n}
	}

	if cat := strings.TrimSpace(c.Query("category")); cat != "" {
		phases, types := service.CategoryToFilter(cat)
		filter.ErrorPhasesAny = phases
		filter.ErrorTypesAny = types
	}

	// 排序对齐用量明细:列白名单与方向归一在 repo 层,非法值回退 created_at DESC。
	filter.SetSort(c.Query("sort_by"), c.Query("sort_order"))

	result, err := h.opsService.ListUserErrorRequests(c.Request.Context(), subject.UserID, filter)
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Paginated(c, result.Items, int64(result.Total), result.Page, result.PageSize)
}

// GetErrorDetail handles fetching one of the current user's failed-request details (redacted).
// GET /api/v1/usage/errors/:id
func (h *UsageHandler) GetErrorDetail(c *gin.Context) {
	subject, ok := middleware2.GetAuthSubjectFromContext(c)
	if !ok {
		response.Unauthorized(c, "User not authenticated")
		return
	}
	if h.settingService == nil || !h.settingService.IsUserErrorViewAllowed(c.Request.Context()) {
		response.Forbidden(c, "Error requests view is disabled")
		return
	}
	if h.opsService == nil {
		response.Error(c, http.StatusServiceUnavailable, "Ops service not available")
		return
	}
	id, err := strconv.ParseInt(strings.TrimSpace(c.Param("id")), 10, 64)
	if err != nil || id <= 0 {
		response.BadRequest(c, "Invalid id")
		return
	}
	detail, err := h.opsService.GetUserErrorRequestDetail(c.Request.Context(), subject.UserID, id)
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, detail)
}

// GetByID handles getting a single usage record
// GET /api/v1/usage/:id
func (h *UsageHandler) GetByID(c *gin.Context) {
	subject, ok := middleware2.GetAuthSubjectFromContext(c)
	if !ok {
		response.Unauthorized(c, "User not authenticated")
		return
	}

	usageID, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil {
		response.BadRequest(c, "Invalid usage ID")
		return
	}

	record, err := h.usageService.GetByID(c.Request.Context(), usageID)
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}

	// 验证所有权
	if record.UserID != subject.UserID {
		response.Forbidden(c, "Not authorized to access this record")
		return
	}

	items, err := h.userUsageLogs(c, []service.UsageLog{*record})
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, &items[0])
}

// Stats handles getting usage statistics
// GET /api/v1/usage/stats
func (h *UsageHandler) Stats(c *gin.Context) {
	parsed, ok := h.parseUserUsageFilters(c, true)
	if !ok {
		return
	}

	cacheKey := buildUserUsageCacheKey("stats", parsed, nil)
	payload, hit, err := h.responseCache.getOrLoad(cacheKey, func() (any, error) {
		stats, err := h.usageService.GetStatsWithFilters(c.Request.Context(), parsed.Filters)
		if err != nil {
			return nil, err
		}
		stats.TotalAccountCost = nil
		for i := range stats.Endpoints {
			stats.Endpoints[i].AccountCost = 0
		}
		stats.UpstreamEndpoints = nil
		stats.EndpointPaths = nil
		return stats, nil
	})
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	if hit {
		c.Header("X-Snapshot-Cache", "hit")
	} else {
		c.Header("X-Snapshot-Cache", "miss")
	}
	response.Success(c, payload)
}

const (
	defaultAPIKeyDailyUsageDays = 30
	maxAPIKeyDailyUsageDays     = 90
)

func parseAPIKeyDailyUsageDays(raw string) (int, bool) {
	if strings.TrimSpace(raw) == "" {
		return defaultAPIKeyDailyUsageDays, true
	}
	days, err := strconv.Atoi(raw)
	if err != nil || days <= 0 || days > maxAPIKeyDailyUsageDays {
		return 0, false
	}
	return days, true
}

func apiKeyDailyUsageRange(days int, userTZ string) (time.Time, time.Time) {
	now := timezone.NowInUserLocation(userTZ)
	startTime := timezone.StartOfDayInUserLocation(now.AddDate(0, 0, -(days-1)), userTZ)
	endTime := timezone.StartOfDayInUserLocation(now.AddDate(0, 0, 1), userTZ)
	return startTime, endTime
}

// DashboardStats handles getting user dashboard statistics
// GET /api/v1/usage/dashboard/stats
func (h *UsageHandler) DashboardStats(c *gin.Context) {
	subject, ok := middleware2.GetAuthSubjectFromContext(c)
	if !ok {
		response.Unauthorized(c, "User not authenticated")
		return
	}

	cacheKey := "user_dash_stats:" + strconv.FormatInt(subject.UserID, 10) + ":" + timezone.Today().Format("2006-01-02")
	payload, hit, err := h.responseCache.getOrLoad(cacheKey, func() (any, error) {
		return h.usageService.GetUserDashboardStats(c.Request.Context(), subject.UserID)
	})
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	if hit {
		c.Header("X-Snapshot-Cache", "hit")
	} else {
		c.Header("X-Snapshot-Cache", "miss")
	}
	response.Success(c, payload)
}

// DashboardTrend handles getting user usage trend data
// GET /api/v1/usage/dashboard/trend
func (h *UsageHandler) DashboardTrend(c *gin.Context) {
	parsed, ok := h.parseUserUsageFilters(c, true)
	if !ok {
		return
	}
	granularity := c.DefaultQuery("granularity", "day")

	cacheKey := buildUserUsageCacheKey("dash_trend", parsed, granularity)
	payload, hit, err := h.responseCache.getOrLoad(cacheKey, func() (any, error) {
		trend, err := h.usageService.GetUsageTrendWithFilters(c.Request.Context(), parsed.StartTime, parsed.EndTime, granularity, parsed.Filters)
		if err != nil {
			return nil, err
		}
		return gin.H{
			"trend":       trend,
			"start_date":  parsed.StartTime.Format("2006-01-02"),
			"end_date":    parsed.EndDateString(),
			"granularity": granularity,
		}, nil
	})
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	if hit {
		c.Header("X-Snapshot-Cache", "hit")
	} else {
		c.Header("X-Snapshot-Cache", "miss")
	}
	response.Success(c, payload)
}

// DashboardModels handles getting user model usage statistics
// GET /api/v1/usage/dashboard/models
func (h *UsageHandler) DashboardModels(c *gin.Context) {
	parsed, ok := h.parseUserUsageFilters(c, true)
	if !ok {
		return
	}

	modelSource := strings.TrimSpace(c.Query("model_source"))
	if modelSource != "" && modelSource != usagestats.ModelSourceRequested {
		response.BadRequest(c, "Invalid model_source, user usage only supports requested")
		return
	}

	cacheKey := buildUserUsageCacheKey("dash_models", parsed, usagestats.ModelSourceRequested)
	payload, hit, err := h.responseCache.getOrLoad(cacheKey, func() (any, error) {
		stats, err := h.usageService.GetModelStatsWithFiltersBySource(c.Request.Context(), parsed.StartTime, parsed.EndTime, parsed.Filters, usagestats.ModelSourceRequested)
		if err != nil {
			return nil, err
		}
		return gin.H{
			"models":     userModelStatsFromUsageStats(stats),
			"start_date": parsed.StartTime.Format("2006-01-02"),
			"end_date":   parsed.EndDateString(),
		}, nil
	})
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	if hit {
		c.Header("X-Snapshot-Cache", "hit")
	} else {
		c.Header("X-Snapshot-Cache", "miss")
	}
	response.Success(c, payload)
}

// DashboardSnapshotV2 returns usage-page chart data scoped to the current user.
// GET /api/v1/usage/dashboard/snapshot-v2
func (h *UsageHandler) DashboardSnapshotV2(c *gin.Context) {
	parsed, ok := h.parseUserUsageFilters(c, true)
	if !ok {
		return
	}

	granularity := strings.TrimSpace(c.DefaultQuery("granularity", "day"))
	if granularity != "hour" {
		granularity = "day"
	}
	includeTrend, ok := parseBoolQueryWithDefault(c, "include_trend", true)
	if !ok {
		return
	}
	includeModels, ok := parseBoolQueryWithDefault(c, "include_model_stats", true)
	if !ok {
		return
	}
	includeGroups, ok := parseBoolQueryWithDefault(c, "include_group_stats", false)
	if !ok {
		return
	}

	cacheKey := buildUserUsageCacheKey("dash_snap_v2", parsed, struct {
		G string `json:"g"`
		T bool   `json:"t"`
		M bool   `json:"m"`
		R bool   `json:"r"`
	}{G: granularity, T: includeTrend, M: includeModels, R: includeGroups})

	payload, hit, err := h.responseCache.getOrLoad(cacheKey, func() (any, error) {
		var (
			trend  []usagestats.TrendDataPoint
			models []userModelStat
			groups []userGroupStat
		)
		g, gctx := errgroup.WithContext(c.Request.Context())
		if includeTrend {
			g.Go(func() error {
				res, err := h.usageService.GetUsageTrendWithFilters(gctx, parsed.StartTime, parsed.EndTime, granularity, parsed.Filters)
				if err != nil {
					return err
				}
				trend = res
				return nil
			})
		}
		if includeModels {
			g.Go(func() error {
				res, err := h.usageService.GetModelStatsWithFiltersBySource(gctx, parsed.StartTime, parsed.EndTime, parsed.Filters, usagestats.ModelSourceRequested)
				if err != nil {
					return err
				}
				models = userModelStatsFromUsageStats(res)
				return nil
			})
		}
		if includeGroups {
			g.Go(func() error {
				res, err := h.usageService.GetGroupStatsWithFilters(gctx, parsed.StartTime, parsed.EndTime, parsed.Filters)
				if err != nil {
					return err
				}
				if h.apiKeyService != nil && parsed.Filters.UserID > 0 && len(res) > 0 {
					if views, isSub, subErr := h.apiKeyService.GetSubsiteGroupViewsForUser(gctx, parsed.Filters.UserID); subErr == nil && isSub {
						for i := range res {
							if view, ok := views[res[i].GroupID]; ok && strings.TrimSpace(view.DisplayName) != "" {
								res[i].GroupName = view.DisplayName
							}
						}
					}
				}
				groups = userGroupStatsFromUsageStats(res)
				return nil
			})
		}
		if err := g.Wait(); err != nil {
			return nil, err
		}

		resp := gin.H{
			"generated_at": time.Now().UTC().Format(time.RFC3339),
			"start_date":   parsed.StartTime.Format("2006-01-02"),
			"end_date":     parsed.EndDateString(),
			"granularity":  granularity,
		}
		if includeTrend {
			resp["trend"] = trend
		}
		if includeModels {
			resp["models"] = models
		}
		if includeGroups {
			resp["groups"] = groups
		}
		return resp, nil
	})
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	if hit {
		c.Header("X-Snapshot-Cache", "hit")
	} else {
		c.Header("X-Snapshot-Cache", "miss")
	}
	response.Success(c, payload)
}

func userModelStatsFromUsageStats(stats []usagestats.ModelStat) []userModelStat {
	out := make([]userModelStat, 0, len(stats))
	for _, stat := range stats {
		out = append(out, userModelStat{
			Model:               stat.Model,
			Requests:            stat.Requests,
			InputTokens:         stat.InputTokens,
			OutputTokens:        stat.OutputTokens,
			CacheCreationTokens: stat.CacheCreationTokens,
			CacheReadTokens:     stat.CacheReadTokens,
			TotalTokens:         stat.TotalTokens,
			Cost:                stat.Cost,
			ActualCost:          stat.ActualCost,
		})
	}
	return out
}

func userGroupStatsFromUsageStats(stats []usagestats.GroupStat) []userGroupStat {
	out := make([]userGroupStat, 0, len(stats))
	for _, stat := range stats {
		out = append(out, userGroupStat{
			GroupID:     stat.GroupID,
			GroupName:   stat.GroupName,
			Requests:    stat.Requests,
			TotalTokens: stat.TotalTokens,
			Cost:        stat.Cost,
			ActualCost:  stat.ActualCost,
		})
	}
	return out
}

func parseBoolQueryWithDefault(c *gin.Context, key string, fallback bool) (bool, bool) {
	raw := c.Query(key)
	if strings.TrimSpace(raw) == "" {
		return fallback, true
	}
	parsed, err := strconv.ParseBool(raw)
	if err != nil {
		response.BadRequest(c, "Invalid "+key+" value, use true or false")
		return false, false
	}
	return parsed, true
}

// BatchAPIKeysUsageRequest represents the request for batch API keys usage
type BatchAPIKeysUsageRequest struct {
	APIKeyIDs []int64 `json:"api_key_ids" binding:"required"`
}

// DashboardAPIKeysUsage handles getting usage stats for user's own API keys
// POST /api/v1/usage/dashboard/api-keys-usage
func (h *UsageHandler) DashboardAPIKeysUsage(c *gin.Context) {
	subject, ok := middleware2.GetAuthSubjectFromContext(c)
	if !ok {
		response.Unauthorized(c, "User not authenticated")
		return
	}

	var req BatchAPIKeysUsageRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Invalid request: "+err.Error())
		return
	}

	if len(req.APIKeyIDs) == 0 {
		response.Success(c, gin.H{"stats": map[string]any{}})
		return
	}

	// Limit the number of API key IDs to prevent SQL parameter overflow
	if len(req.APIKeyIDs) > 100 {
		response.BadRequest(c, "Too many API key IDs (maximum 100 allowed)")
		return
	}

	validAPIKeyIDs, err := h.apiKeyService.VerifyOwnership(c.Request.Context(), subject.UserID, req.APIKeyIDs)
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}

	if len(validAPIKeyIDs) == 0 {
		response.Success(c, gin.H{"stats": map[string]any{}})
		return
	}

	stats, err := h.usageService.GetBatchAPIKeyUsageStats(c.Request.Context(), validAPIKeyIDs, time.Time{}, time.Time{})
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}

	response.Success(c, gin.H{"stats": stats})
}

// GetMyAPIKeyDailyUsage handles getting daily usage details for the current user's API key.
// GET /api/v1/user/api-keys/:id/usage/daily?days=30
func (h *UsageHandler) GetMyAPIKeyDailyUsage(c *gin.Context) {
	subject, ok := middleware2.GetAuthSubjectFromContext(c)
	if !ok {
		response.Unauthorized(c, "User not authenticated")
		return
	}

	apiKeyID, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil {
		response.BadRequest(c, "Invalid API key ID")
		return
	}

	days, ok := parseAPIKeyDailyUsageDays(c.DefaultQuery("days", ""))
	if !ok {
		response.BadRequest(c, "Invalid days, allowed range is 1-90")
		return
	}

	if h.apiKeyService == nil {
		response.InternalError(c, "API key service is not configured")
		return
	}

	apiKey, err := h.apiKeyService.GetByID(c.Request.Context(), apiKeyID)
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	if apiKey.UserID != subject.UserID {
		response.Forbidden(c, "Not authorized to access this API key's usage")
		return
	}

	userTZ := c.Query("timezone")
	startTime, endTime := apiKeyDailyUsageRange(days, userTZ)
	items, err := h.usageService.GetAPIKeyDailyUsage(c.Request.Context(), subject.UserID, apiKeyID, startTime, endTime)
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}

	response.Success(c, gin.H{
		"items":      items,
		"days":       days,
		"start_date": startTime.Format("2006-01-02"),
		"end_date":   endTime.AddDate(0, 0, -1).Format("2006-01-02"),
	})
}
