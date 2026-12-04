package handler

import (
	"testing"

	"github.com/stretchr/testify/require"
)

func TestSanitizeCSVCell_PreventsFormulaInjection(t *testing.T) {
	cases := []struct {
		in   string
		want string
	}{
		{"=CMD('calc')", "'=CMD('calc')"},
		{"+1+1", "'+1+1"},
		{"-2+3", "'-2+3"},
		{"@SUM(A1)", "'@SUM(A1)"},
		{"\t=1", "'\t=1"},
		{"\r=1", "'\r=1"},
		{"normal@example.com", "normal@example.com"},
		{"", ""},
	}
	for _, tc := range cases {
		require.Equal(t, tc.want, sanitizeCSVCell(tc.in))
	}
}
