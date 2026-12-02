package service

import (
	"context"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

func TestOpenAIWSDrainReadContextPreservesDeadline(t *testing.T) {
	parent, cancelParent := context.WithDeadline(context.Background(), time.Now().Add(-time.Second))
	defer cancelParent()
	readCtx, cleanup := openAIWSDrainReadContext(parent, time.Hour)
	defer cleanup()
	select {
	case <-readCtx.Done():
		require.ErrorIs(t, context.Cause(readCtx), context.DeadlineExceeded)
	case <-time.After(time.Second):
		t.Fatal("request deadline must not become a client-cancellation drain")
	}
}

func TestOpenAIWSDrainReadContextCleanupEndsPendingDrain(t *testing.T) {
	parent, cancelParent := context.WithCancel(context.Background())
	readCtx, cleanup := openAIWSDrainReadContext(parent, time.Hour)
	cancelParent()
	cleanup()
	select {
	case <-readCtx.Done():
		require.ErrorIs(t, context.Cause(readCtx), context.Canceled)
	case <-time.After(time.Second):
		t.Fatal("normal completion must release the read lifecycle and pending timer")
	}
}
