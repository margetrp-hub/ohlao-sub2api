package repository

import (
	"context"
	"database/sql"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/stretchr/testify/require"
	_ "modernc.org/sqlite"
)

// Non-owner invoice-profile deletion must surface ErrInvoiceProfileNotFound
// (HTTP 404) instead of a misleading 200 {"deleted":true}. Regression for
// 2026-12-15 audit F-6.
func TestDeleteInvoiceProfileOwnership(t *testing.T) {
	ctx := context.Background()
	db, err := sql.Open("sqlite", "file:"+t.Name()+"?mode=memory&cache=shared")
	require.NoError(t, err)
	t.Cleanup(func() { _ = db.Close() })
	_, err = db.ExecContext(ctx, `CREATE TABLE user_invoice_profiles (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		user_id INTEGER NOT NULL,
		invoice_type TEXT NOT NULL,
		title TEXT NOT NULL,
		tax_id TEXT NOT NULL DEFAULT '',
		receive_email TEXT NOT NULL,
		bank_name TEXT NOT NULL DEFAULT '',
		bank_account TEXT NOT NULL DEFAULT '',
		company_address TEXT NOT NULL DEFAULT '',
		company_phone TEXT NOT NULL DEFAULT '',
		is_default BOOLEAN NOT NULL DEFAULT FALSE,
		created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
		updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
	)`)
	require.NoError(t, err)
	res, err := db.ExecContext(ctx, `INSERT INTO user_invoice_profiles (user_id, invoice_type, title, receive_email) VALUES (1445, 'personal_normal', 'QA RT', 'qa@example.com')`)
	require.NoError(t, err)
	id, err := res.LastInsertId()
	require.NoError(t, err)

	repo := &ticketRepository{db: db}

	// Another user cannot delete it.
	err = repo.DeleteInvoiceProfile(ctx, 1446, id)
	require.ErrorIs(t, err, service.ErrInvoiceProfileNotFound)

	var count int
	require.NoError(t, db.QueryRowContext(ctx, `SELECT COUNT(*) FROM user_invoice_profiles WHERE id = ?`, id).Scan(&count))
	require.Equal(t, 1, count, "non-owner deletion must not remove the row")

	// Owner deletes successfully; repeating the delete is a 404.
	require.NoError(t, repo.DeleteInvoiceProfile(ctx, 1445, id))
	require.ErrorIs(t, repo.DeleteInvoiceProfile(ctx, 1445, id), service.ErrInvoiceProfileNotFound)
}
