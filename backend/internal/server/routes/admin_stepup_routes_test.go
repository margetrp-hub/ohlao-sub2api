package routes

import (
	"os"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestAdminSensitiveRoutesIncludeStepUpMiddleware(t *testing.T) {
	src, err := os.ReadFile("admin.go")
	require.NoError(t, err)
	text := string(src)

	expectedLines := []string{
		`dataManagement.DELETE("/s3/profiles/:profile_id", gin.HandlerFunc(stepUpAuth), h.Admin.DataManagement.DeleteS3Profile)`,
		`backup.PUT("/schedule", gin.HandlerFunc(stepUpAuth), h.Admin.Backup.UpdateSchedule)`,
		`backup.DELETE("/:id", gin.HandlerFunc(stepUpAuth), h.Admin.Backup.DeleteBackup)`,
		`system.POST("/update", gin.HandlerFunc(stepUpAuth), h.Admin.System.PerformUpdate)`,
		`system.POST("/rollback", gin.HandlerFunc(stepUpAuth), h.Admin.System.Rollback)`,
		`system.POST("/restart", gin.HandlerFunc(stepUpAuth), h.Admin.System.RestartService)`,
	}
	for _, line := range expectedLines {
		require.Truef(t, strings.Contains(text, line), "missing stepUpAuth protection on route: %s", line)
	}
}
