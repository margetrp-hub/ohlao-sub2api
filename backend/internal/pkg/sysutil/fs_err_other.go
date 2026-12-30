//go:build !unix

package sysutil

import (
	"errors"
	"os"
)

// IsReadOnlyOrPermissionError reports whether err indicates a read-only
// filesystem or permission denial.
func IsReadOnlyOrPermissionError(err error) bool {
	if err == nil {
		return false
	}
	return errors.Is(err, os.ErrPermission)
}
