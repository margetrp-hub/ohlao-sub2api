//go:build unix

package sysutil

import (
	"errors"
	"os"
	"syscall"
)

// IsReadOnlyOrPermissionError reports whether err indicates a read-only
// filesystem (EROFS) or permission denial (EACCES / EPERM).
func IsReadOnlyOrPermissionError(err error) bool {
	if err == nil {
		return false
	}
	return errors.Is(err, os.ErrPermission) ||
		errors.Is(err, syscall.EROFS) ||
		errors.Is(err, syscall.EACCES) ||
		errors.Is(err, syscall.EPERM)
}
