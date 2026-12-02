package service

import (
	"context"
	"errors"
	"time"
)

// coder/websocket closes the connection when a Read context is canceled.
// Own the read context from the first read, so cancellation during a blocked
// read cannot destroy the upstream socket before its terminal usage arrives.
// A client cancellation starts one bounded drain window; other termination
// causes (including request deadlines) still stop the upstream read promptly.
func openAIWSDrainReadContext(parent context.Context, drainTimeout time.Duration) (context.Context, context.CancelFunc) {
	if parent == nil {
		parent = context.Background()
	}
	readCtx, cancelRead := context.WithCancelCause(context.WithoutCancel(parent))
	stopParentWatch := context.AfterFunc(parent, func() {
		cause := parent.Err()
		if errors.Is(cause, context.Canceled) && drainTimeout > 0 {
			timer := time.NewTimer(drainTimeout)
			defer timer.Stop()
			select {
			case <-timer.C:
			case <-readCtx.Done():
				return
			}
		}
		cancelRead(cause)
	})
	return readCtx, func() {
		stopParentWatch()
		cancelRead(context.Canceled)
	}
}
