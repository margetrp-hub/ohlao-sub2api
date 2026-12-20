//go:build unit

package provider

import (
	"testing"

	"github.com/stretchr/testify/require"
)

func TestWxpayRefundIDWithSeq_MatchesBetweenRefundAndQueryFallback(t *testing.T) {
	require.Equal(t, "ORD123-refund-5000", wxpayRefundIDWithSeq("ORD123", "50.00", 1))
	require.Equal(t, "ORD123-refund-5000", wxpayRefundIDWithSeq("ORD123", "50.00", 0))
	require.Equal(t, "ORD123-refund-5000-s2", wxpayRefundIDWithSeq("ORD123", "50.00", 2))
	require.NotEqual(t, wxpayRefundIDWithSeq("ORD123", "50.00", 1), wxpayRefundIDWithSeq("ORD123", "50.00", 2))
}
