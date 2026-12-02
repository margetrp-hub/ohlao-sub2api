package openai_ws_v2

import (
	"context"
	"errors"
	"testing"
	"time"

	coderws "github.com/coder/websocket"
	"github.com/stretchr/testify/require"
)

func TestRelayPartialUsageExcludesAlreadySettledTurns(t *testing.T) {
	resetErr := errors.New("upstream connection reset")
	client := newPassthroughTestFrameConn(nil, false)
	upstream := &eofReplacementFrameConn{FrameConn: newPassthroughTestFrameConn([]passthroughTestFrame{
		{msgType: coderws.MessageText, payload: []byte(`{"type":"response.completed","response":{"id":"resp_done","usage":{"input_tokens":100,"output_tokens":20}}}`)},
		{msgType: coderws.MessageText, payload: []byte(`{"type":"response.in_progress","response":{"id":"resp_partial","model":"gpt-5.5","usage":{"input_tokens":9,"output_tokens":4}}}`)},
	}, true), err: resetErr}
	var completed []RelayTurnResult
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	result, exit := Relay(ctx, client, upstream, []byte(`{"type":"response.create","model":"gpt-5.5"}`), RelayOptions{OnTurnComplete: func(turn RelayTurnResult) { completed = append(completed, turn) }})
	require.NotNil(t, exit)
	require.ErrorIs(t, exit.Err, resetErr)
	require.Len(t, completed, 1)
	require.Equal(t, "resp_done", completed[0].RequestID)
	require.Equal(t, Usage{InputTokens: 100, OutputTokens: 20}, result.Usage)
	require.NotNil(t, result.PartialTurn)
	require.Equal(t, "resp_partial", result.PartialTurn.RequestID)
	require.Equal(t, Usage{InputTokens: 9, OutputTokens: 4}, result.PartialTurn.Usage)
}

func TestRelayPartialUsageEmptyAfterTerminalOrWithoutUsage(t *testing.T) {
	now := time.Now()
	state := &relayState{}
	openAIWSRelayGetOrInitTurnTiming(state, "resp_1", now)
	require.Nil(t, snapshotPartialRelayTurn(state, now))
	parseUsageAndAccumulate(state, []byte(`{"usage":{"input_tokens":9,"output_tokens":4}}`), "response.in_progress", nil)
	require.NotNil(t, snapshotPartialRelayTurn(state, now))
	observeUpstreamMessage(state, []byte(`{"type":"response.completed","response":{"id":"resp_1","usage":{"input_tokens":12,"output_tokens":6}}}`), now, func() time.Time { return now }, nil)
	require.Nil(t, snapshotPartialRelayTurn(state, now), "terminal callback already owns the bill")
}
