package repository

import (
	"context"
	"database/sql"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/pkg/pagination"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/stretchr/testify/require"
	_ "modernc.org/sqlite"
)

func TestTicketRepo_ListTickets_SeparatesClosedIntoHistory(t *testing.T) {
	ctx := context.Background()
	db, err := sql.Open("sqlite", "file:"+t.Name()+"?mode=memory&cache=shared")
	require.NoError(t, err)
	t.Cleanup(func() { _ = db.Close() })

	ddl := []string{
		`CREATE TABLE users (id INTEGER PRIMARY KEY, email TEXT, username TEXT)`,
		`CREATE TABLE subsites (id INTEGER PRIMARY KEY, site_name TEXT)`,
		`CREATE TABLE support_tickets (
			id INTEGER PRIMARY KEY,
			ticket_no TEXT NOT NULL,
			user_id INTEGER NOT NULL,
			subsite_id INTEGER,
			handler_scope TEXT NOT NULL,
			escalated_at TIMESTAMP,
			category TEXT NOT NULL,
			priority TEXT NOT NULL,
			status TEXT NOT NULL,
			subject TEXT NOT NULL,
			related_order_no TEXT NOT NULL DEFAULT '',
			related_request_id TEXT NOT NULL DEFAULT '',
			last_reply_at TIMESTAMP,
			last_reply_role TEXT NOT NULL DEFAULT 'user',
			user_unread BOOLEAN NOT NULL DEFAULT FALSE,
			staff_unread BOOLEAN NOT NULL DEFAULT FALSE,
			resolved_at TIMESTAMP,
			closed_at TIMESTAMP,
			created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
			updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
		)`,
		`CREATE TABLE support_ticket_messages (id INTEGER PRIMARY KEY, ticket_id INTEGER NOT NULL, is_internal_note BOOLEAN NOT NULL DEFAULT FALSE)`,
		`CREATE TABLE support_ticket_attachments (id INTEGER PRIMARY KEY, ticket_id INTEGER)`,
	}
	for _, stmt := range ddl {
		_, err = db.ExecContext(ctx, stmt)
		require.NoError(t, err)
	}

	_, err = db.ExecContext(ctx, `INSERT INTO users (id, email, username) VALUES (1, 'main@test.com', 'main'), (2, 'sub@test.com', 'sub')`)
	require.NoError(t, err)
	_, err = db.ExecContext(ctx, `INSERT INTO subsites (id, site_name) VALUES (10, 'xmarch.xyz')`)
	require.NoError(t, err)

	seed := `INSERT INTO support_tickets
		(id, ticket_no, user_id, subsite_id, handler_scope, category, priority, status, subject, staff_unread, closed_at, updated_at)
		VALUES
		(1, 'TK-OPEN-ADMIN', 1, NULL, 'admin', 'billing', 'normal', 'open', '主站待处理', 1, NULL, '2026-12-20 10:00:00'),
		(2, 'TK-CLOSED-ADMIN-OLD', 1, NULL, 'admin', 'other', 'urgent', 'closed', '退款已关闭', 1, '2026-12-19 08:00:00', '2026-12-19 08:00:00'),
		(3, 'TK-CLOSED-ADMIN-NEW', 1, NULL, 'admin', 'invoice', 'normal', 'closed', '测试已关闭', 0, '2026-12-20 12:00:00', '2026-12-20 12:00:00'),
		(4, 'TK-OPEN-SUB', 2, 10, 'subsite_owner', 'api_error', 'high', 'in_progress', '分站排查中', 1, NULL, '2026-12-20 11:00:00'),
		(5, 'TK-CLOSED-SUB', 2, 10, 'subsite_owner', 'other', 'normal', 'closed', '分站已关单', 0, '2026-12-20 09:00:00', '2026-12-20 09:00:00')`
	_, err = db.ExecContext(ctx, seed)
	require.NoError(t, err)

	repo := &ticketRepository{db: db}
	pgParams := pagination.PaginationParams{Page: 1, PageSize: 20}

	// 1. Platform queue ("待平台处理") excludes closed tickets & counts active unread only
	adminItems, adminSummary, _, err := repo.ListTickets(ctx, service.TicketListFilter{
		Scope:        service.TicketHandlerScopeAdmin,
		IncludeStats: true,
		Params:       pgParams,
	})
	require.NoError(t, err)
	require.Len(t, adminItems, 1)
	require.Equal(t, "TK-OPEN-ADMIN", adminItems[0].TicketNo)
	require.NotNil(t, adminSummary)
	require.Equal(t, int64(1), adminSummary.Total)
	require.Equal(t, int64(1), adminSummary.Open)
	require.Equal(t, int64(2), adminSummary.Closed)
	require.Equal(t, int64(1), adminSummary.Unread, "closed ticket with staff_unread=1 must not inflate active unread count")

	// 2. Subsite queue ("分站处理中") excludes closed subsite tickets
	subQueueItems, subQueueSummary, _, err := repo.ListTickets(ctx, service.TicketListFilter{
		Scope:        service.TicketHandlerScopeSubsiteOwner,
		IncludeStats: true,
		Params:       pgParams,
	})
	require.NoError(t, err)
	require.Len(t, subQueueItems, 1)
	require.Equal(t, "TK-OPEN-SUB", subQueueItems[0].TicketNo)
	require.Equal(t, int64(1), subQueueSummary.Total)
	require.Equal(t, int64(1), subQueueSummary.InProgress)

	// 3. Active queue ("进行中工单") combines non-closed admin + subsite tickets
	activeItems, activeSummary, _, err := repo.ListTickets(ctx, service.TicketListFilter{
		Scope:        service.TicketListScopeActive,
		IncludeStats: true,
		Params:       pgParams,
	})
	require.NoError(t, err)
	require.Len(t, activeItems, 2)
	for _, it := range activeItems {
		require.NotEqual(t, service.TicketStatusClosed, it.Status)
	}
	require.Equal(t, int64(2), activeSummary.Total)
	require.Equal(t, int64(3), activeSummary.Closed)
	require.Equal(t, int64(2), activeSummary.Unread)

	// 4. History queue ("历史工单") contains all closed tickets ordered by closed_at DESC
	historyItems, historySummary, _, err := repo.ListTickets(ctx, service.TicketListFilter{
		Scope:        service.TicketListScopeHistory,
		IncludeStats: true,
		Params:       pgParams,
	})
	require.NoError(t, err)
	require.Len(t, historyItems, 3)
	require.Equal(t, "TK-CLOSED-ADMIN-NEW", historyItems[0].TicketNo)
	require.Equal(t, "TK-CLOSED-SUB", historyItems[1].TicketNo)
	require.Equal(t, "TK-CLOSED-ADMIN-OLD", historyItems[2].TicketNo)
	require.Equal(t, int64(3), historySummary.Total)
	require.Equal(t, int64(3), historySummary.Closed)
	require.Equal(t, int64(0), historySummary.Open)
	require.Equal(t, int64(0), historySummary.Unread)

	// 5. Subsite workspace history excludes invoice category and only returns subsite closed tickets
	subHistoryItems, subHistorySummary, _, err := repo.ListTickets(ctx, service.TicketListFilter{
		SubsiteID:       10,
		Scope:           service.TicketListScopeHistory,
		ExcludeCategory: service.TicketCategoryInvoice,
		IncludeStats:    true,
		Params:          pgParams,
	})
	require.NoError(t, err)
	require.Len(t, subHistoryItems, 1)
	require.Equal(t, "TK-CLOSED-SUB", subHistoryItems[0].TicketNo)
	require.Equal(t, int64(1), subHistorySummary.Total)
}
