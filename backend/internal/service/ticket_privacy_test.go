package service

import (
	"testing"

	"github.com/stretchr/testify/require"
)

func TestSanitizeTicketForUser_StripsStaffIdentity(t *testing.T) {
	escalatedBy := int64(1)
	ticket := &SupportTicket{
		ID:          101,
		UserID:      42,
		EscalatedBy: &escalatedBy,
		Messages: []TicketMessage{
			{
				ID:           1,
				SenderUserID: 42,
				SenderRole:   TicketRoleUser,
				SenderName:   "alice",
				SenderEmail:  "alice@example.com",
				Body:         "Need refund",
				Attachments: []TicketAttachment{
					{ID: 10, UploaderUserID: 42, OriginalFilename: "user.png"},
				},
			},
			{
				ID:           2,
				SenderUserID: 1,
				SenderRole:   TicketRoleAdmin,
				SenderName:   "superadmin",
				SenderEmail:  "7066237@qq.com",
				Body:         "已退",
				Attachments: []TicketAttachment{
					{ID: 11, UploaderUserID: 1, OriginalFilename: "receipt.png"},
				},
			},
			{
				ID:           3,
				SenderUserID: 7,
				SenderRole:   TicketRoleSubsiteOwner,
				SenderName:   "owner",
				SenderEmail:  "owner@example.com",
				Body:         "Checking",
			},
		},
	}

	sanitizeTicketForUser(ticket)

	require.Nil(t, ticket.EscalatedBy)
	// User's own message preserved
	require.Equal(t, int64(42), ticket.Messages[0].SenderUserID)
	require.Equal(t, "alice@example.com", ticket.Messages[0].SenderEmail)
	require.Equal(t, int64(42), ticket.Messages[0].Attachments[0].UploaderUserID)

	// Admin identity completely redacted
	require.Zero(t, ticket.Messages[1].SenderUserID)
	require.Empty(t, ticket.Messages[1].SenderName)
	require.Empty(t, ticket.Messages[1].SenderEmail)
	require.Zero(t, ticket.Messages[1].Attachments[0].UploaderUserID)

	// Subsite owner identity also redacted from end user
	require.Zero(t, ticket.Messages[2].SenderUserID)
	require.Empty(t, ticket.Messages[2].SenderName)
	require.Empty(t, ticket.Messages[2].SenderEmail)
}

func TestSanitizeTicketForSubsiteOwner_StripsAdminNotesAndAdminIdentity(t *testing.T) {
	ticket := &SupportTicket{
		ID:     102,
		UserID: 42,
		Messages: []TicketMessage{
			{
				ID:           1,
				SenderUserID: 42,
				SenderRole:   TicketRoleUser,
				SenderEmail:  "alice@example.com",
				Body:         "Help",
			},
			{
				ID:             2,
				SenderUserID:   1,
				SenderRole:     TicketRoleAdmin,
				SenderEmail:    "7066237@qq.com",
				Body:           "Internal admin secret note",
				IsInternalNote: true,
			},
			{
				ID:           3,
				SenderUserID: 1,
				SenderRole:   TicketRoleAdmin,
				SenderName:   "superadmin",
				SenderEmail:  "7066237@qq.com",
				Body:         "Public admin reply",
			},
			{
				ID:             4,
				SenderUserID:   7,
				SenderRole:     TicketRoleSubsiteOwner,
				SenderEmail:    "owner@example.com",
				Body:           "Subsite internal note",
				IsInternalNote: true,
			},
		},
	}

	sanitizeTicketForSubsiteOwner(ticket)

	require.Len(t, ticket.Messages, 3)
	// User message retained
	require.Equal(t, "alice@example.com", ticket.Messages[0].SenderEmail)
	// Public admin reply retained without admin account email/name/id
	require.Equal(t, "Public admin reply", ticket.Messages[1].Body)
	require.Zero(t, ticket.Messages[1].SenderUserID)
	require.Empty(t, ticket.Messages[1].SenderName)
	require.Empty(t, ticket.Messages[1].SenderEmail)
	// Subsite owner's own internal note retained
	require.Equal(t, "Subsite internal note", ticket.Messages[2].Body)
}
